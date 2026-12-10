import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kickBytes } from './kick.mjs';
import { verifyTicket, createNonceCache } from './ticket.mjs';
import { listDevices, bridgeIdentity } from './devices.mjs';
import { openDevice } from './transports.mjs';
import { renderSimulatorPage } from './simulator-page.mjs';
import { resolveDriver } from './ecr/drivers.mjs';

const MAX_BODY_BYTES = 8 * 1024;

export function createBridge({
    config,
    open = openDevice,
    now = () => Date.now(),
    nonceCache = createNonceCache(),
    state = { opens: [], ecr: [], nextId: 1 },
}) {
    const handler = async (request, response) => {
        applyCors(request, response, config);

        if (request.method === 'OPTIONS') {
            response.writeHead(204).end();
            return;
        }

        const url = new URL(request.url, 'http://bridge.local');

        try {
            if (request.method === 'GET' && url.pathname === '/health') {
                return json(response, 200, {
                    ok: true,
                    transport: config.transport,
                    device: config.device,
                    locked: Boolean(config.lockToConfig),
                    ecr_driver: config.ecr?.driver ?? 'mock',
                    ...bridgeIdentity(),
                });
            }

            if (request.method === 'GET' && url.pathname === '/devices') {
                return json(response, 200, {
                    devices: await listDevices(config),
                });
            }

            if (request.method === 'GET' && url.pathname === '/state') {
                return json(response, 200, {
                    opens: state.opens,
                    ecr: state.ecr ?? [],
                });
            }

            if (request.method === 'GET' && url.pathname === '/') {
                response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                response.end(renderSimulatorPage());
                return;
            }

            if (request.method === 'POST' && url.pathname === '/drawer/open') {
                return await handleOpen(request, response, {
                    config,
                    open,
                    now,
                    nonceCache,
                    state,
                });
            }

            if (request.method === 'POST' && url.pathname === '/ecr/charge') {
                return await handleEcrCharge(request, response, {
                    config,
                    now,
                    nonceCache,
                    state,
                });
            }

            return json(response, 404, { ok: false, error: 'Not found.' });
        } catch (error) {
            return json(response, 500, {
                ok: false,
                error: error.message ?? 'The bridge failed.',
            });
        }
    };

    return http.createServer(handler);
}

async function handleOpen(request, response, { config, open, now, nonceCache, state }) {
    let payload;

    try {
        payload = JSON.parse(await readBody(request));
    } catch {
        return json(response, 400, { ok: false, error: 'Invalid JSON.' });
    }

    let claims;

    try {
        claims = verifyTicket(config.secret, payload.ticket, now());
    } catch (error) {
        return json(response, 401, { ok: false, error: error.message });
    }

    if (!nonceCache.remember(claims.nonce, claims.exp, now())) {
        return json(response, 409, {
            ok: false,
            error: 'This ticket was already used.',
        });
    }

    const transport = config.lockToConfig
        ? config.transport
        : claims.tr || config.transport;
    const device = config.lockToConfig
        ? config.device
        : claims.dev ?? config.device;
    const baud = config.lockToConfig
        ? config.baud
        : Number(claims.baud) || config.baud;

    const record = {
        id: state.nextId++,
        at: new Date(now()).toISOString(),
        receipt: claims.rcp ?? null,
        sale: claims.sid ?? null,
        transport,
        device,
        ok: false,
        error: null,
    };

    try {
        await open({
            transport,
            device,
            baud,
            kick: kickBytes(config.pulse),
        });
    } catch (error) {
        record.error = error.message;
        remember(state, record);
        return json(response, 502, {
            ok: false,
            id: record.id,
            error: error.message,
        });
    }

    record.ok = true;
    remember(state, record);

    return json(response, 200, {
        ok: true,
        id: record.id,
        transport,
        device,
        receipt: record.receipt,
    });
}

function remember(state, record) {
    state.opens.unshift(record);

    if (state.opens.length > 25) {
        state.opens.length = 25;
    }
}

function rememberEcr(state, record) {
    state.ecr ??= [];
    state.ecr.unshift(record);

    if (state.ecr.length > 25) {
        state.ecr.length = 25;
    }
}

/**
 * One signed charge for the card terminal. The ticket carries the amount in
 * minor units, so the browser can never push an amount the app did not sign,
 * and the nonce cache makes a captured ticket single-use.
 */
async function handleEcrCharge(request, response, { config, now, nonceCache, state }) {
    let payload;

    try {
        payload = JSON.parse(await readBody(request));
    } catch {
        return json(response, 400, { ok: false, error: 'Invalid JSON.' });
    }

    let claims;

    try {
        claims = verifyTicket(config.secret, payload.ticket, now());
    } catch (error) {
        return json(response, 401, { ok: false, error: error.message });
    }

    if (claims.typ !== 'ecr') {
        return json(response, 400, {
            ok: false,
            error: 'This ticket is not a card charge.',
        });
    }

    const amountCents = Number(claims.amt);

    if (!Number.isInteger(amountCents) || amountCents <= 0) {
        return json(response, 400, {
            ok: false,
            error: 'The ticket does not carry a valid amount.',
        });
    }

    if (!nonceCache.remember(claims.nonce, claims.exp, now())) {
        return json(response, 409, {
            ok: false,
            error: 'This ticket was already used.',
        });
    }

    const reference = typeof claims.ref === 'string' ? claims.ref : null;
    const record = {
        id: state.nextId++,
        at: new Date(now()).toISOString(),
        reference,
        amount: amountCents / 100,
        terminal: claims.term ?? null,
        driver: null,
        approved: false,
        auth_code: null,
        rrn: null,
        error: null,
    };

    try {
        const driver = resolveDriver(config, claims.mode);
        record.driver = driver.name;

        const result = await driver.charge({
            amount: amountCents / 100,
            currency: claims.cur ?? 'KES',
            reference,
            terminalId: claims.term ?? null,
        });

        record.approved = result.approved === true;
        record.auth_code = result.auth_code ?? null;
        record.rrn = result.rrn ?? null;
        rememberEcr(state, record);

        return json(response, 200, {
            ok: true,
            approved: record.approved,
            reference,
            rrn: record.rrn,
            auth_code: record.auth_code,
            last4: result.last4 ?? null,
            brand: result.brand ?? null,
            message: result.message ?? null,
        });
    } catch (error) {
        record.error = error.message;
        rememberEcr(state, record);

        return json(response, 502, {
            ok: false,
            error: error.message,
        });
    }
}

function readBody(request) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];

        request.on('data', (chunk) => {
            size += chunk.length;

            if (size > MAX_BODY_BYTES) {
                reject(new Error('Request body is too large.'));
                request.destroy();
                return;
            }

            chunks.push(chunk);
        });
        request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        request.on('error', reject);
    });
}

function applyCors(request, response, config) {
    const origin = request.headers.origin;
    const allowed = config.allowedOrigins ?? ['*'];
    let value = 'null';

    if (allowed.includes('*')) {
        value = '*';
    } else if (origin && allowed.includes(origin)) {
        value = origin;
    }

    response.setHeader('Access-Control-Allow-Origin', value);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    response.setHeader('Access-Control-Max-Age', '600');
}

function json(response, status, body) {
    const payload = JSON.stringify(body);

    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(payload),
    });
    response.end(payload);
}

export function normalizeConfig(raw = {}) {
    return {
        port: Number(process.env.DRAWER_PORT || raw.port || 17890),
        host: process.env.DRAWER_HOST || raw.host || '127.0.0.1',
        secret: process.env.DRAWER_SECRET || raw.secret || '',
        transport:
            process.env.DRAWER_TRANSPORT || raw.transport || 'simulator',
        device: process.env.DRAWER_DEVICE || raw.device || null,
        baud: Number(process.env.DRAWER_BAUD || raw.baud || 9600),
        lockToConfig: Boolean(raw.lockToConfig),
        pulse: {
            onTime: Number(raw.pulse?.onTime ?? 25),
            offTime: Number(raw.pulse?.offTime ?? 250),
        },
        allowedOrigins: Array.isArray(raw.allowedOrigins)
            ? raw.allowedOrigins
            : ['*'],
        knownNetworkPrinters: Array.isArray(raw.knownNetworkPrinters)
            ? raw.knownNetworkPrinters
            : [],
        ecr: {
            driver:
                process.env.DRAWER_ECR_DRIVER || raw.ecr?.driver || 'mock',
            upstreamUrl:
                process.env.DRAWER_ECR_UPSTREAM ||
                raw.ecr?.upstreamUrl ||
                null,
            token: process.env.DRAWER_ECR_TOKEN || raw.ecr?.token || null,
            timeoutMs: Number(
                process.env.DRAWER_ECR_TIMEOUT || raw.ecr?.timeoutMs || 90000,
            ),
            mockDelayMs: Number(raw.ecr?.mockDelayMs ?? 2500),
        },
    };
}

const isMain =
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
    const root = path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '..',
    );
    const configPath =
        process.env.DRAWER_CONFIG || path.join(root, 'config.json');

    let raw = {};

    if (fs.existsSync(configPath)) {
        try {
            raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (error) {
            console.error(
                `Could not read ${configPath}: ${error.message}`,
            );
            process.exit(1);
        }
    } else if (!process.env.DRAWER_SECRET) {
        console.error(
            `Missing ${configPath}. Copy config.example.json to config.json and paste the branch secret from Payment Settings.`,
        );
        process.exit(1);
    }

    const config = normalizeConfig(raw);

    if (!config.secret || config.secret.length < 16) {
        console.error(
            'The drawer secret is missing or too short. Reveal it on Payment Settings and paste it into config.json.',
        );
        process.exit(1);
    }

    const server = createBridge({ config });

    server.listen(config.port, config.host, () => {
        console.log('Duka-Fy cash drawer bridge');
        console.log(`  listening  http://${config.host}:${config.port}`);
        console.log(`  simulator  http://${config.host}:${config.port}/`);
        console.log(
            `  transport  ${
                config.lockToConfig
                    ? `${config.transport} (locked)`
                    : 'taken from each signed ticket'
            }`,
        );
        console.log(
            '  secret     loaded, never printed. Press Ctrl+C to stop.',
        );
        console.log(
            `  card       ${config.ecr.driver} driver${
                config.ecr.driver === 'http' && !config.ecr.upstreamUrl
                    ? ' (set ecr.upstreamUrl before live sales)'
                    : ''
            }`,
        );
    });

    const shutdown = () => {
        server.close(() => process.exit(0));
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

