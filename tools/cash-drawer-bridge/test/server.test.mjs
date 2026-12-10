import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createBridge, normalizeConfig } from '../src/server.mjs';

const SECRET = 'qa-drawer-secret-0123456789';

function sign(claims) {
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signed = `v1.${body}`;
    const signature = crypto
        .createHmac('sha256', SECRET)
        .update(signed)
        .digest('base64url');

    return `${signed}.${signature}`;
}

function ticket(overrides = {}) {
    return sign({
        v: 1,
        bid: 1,
        uid: 2,
        sid: 30,
        rcp: 'RCP-TEST01',
        tr: 'simulator',
        dev: null,
        baud: 9600,
        exp: Math.floor(Date.now() / 1000) + 60,
        nonce: crypto.randomUUID(),
        ...overrides,
    });
}

async function startBridge(overrides = {}, open) {
    const config = normalizeConfig({ secret: SECRET, ...overrides });
    const server = createBridge({ config, open });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    const { port } = server.address();

    return { server, base: `http://127.0.0.1:${port}` };
}

async function open(base, value) {
    const response = await fetch(`${base}/drawer/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: value }),
    });

    return { status: response.status, body: await response.json() };
}

test('opens in simulator mode and records the open once', async () => {
    const calls = [];
    const { server, base } = await startBridge({}, async (request) => {
        calls.push(request);
    });

    try {
        const value = ticket();
        const first = await open(base, value);
        const second = await open(base, value);

        assert.equal(first.status, 200);
        assert.equal(first.body.ok, true);
        assert.equal(first.body.transport, 'simulator');
        assert.equal(calls.length, 1);
        assert.equal(second.status, 409);
        assert.match(second.body.error, /already used/);

        const state = await (await fetch(`${base}/state`)).json();

        assert.equal(state.opens.length, 1);
        assert.equal(state.opens[0].receipt, 'RCP-TEST01');
        assert.equal(state.opens[0].ok, true);
    } finally {
        server.close();
    }
});

test('rejects a ticket that fails signature verification', async () => {
    const { server, base } = await startBridge();

    try {
        const response = await fetch(`${base}/drawer/open`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticket: 'v1.abc.def' }),
        });

        assert.equal(response.status, 401);
    } finally {
        server.close();
    }
});

test('uses the transport and device carried by the ticket', async () => {
    const calls = [];
    const { server, base } = await startBridge({}, async (request) => {
        calls.push(request);
    });

    try {
        const response = await open(
            base,
            ticket({ tr: 'tcp', dev: '192.168.1.50:9100' }),
        );

        assert.equal(response.status, 200);
        assert.equal(calls[0].transport, 'tcp');
        assert.equal(calls[0].device, '192.168.1.50:9100');
    } finally {
        server.close();
    }
});

test('reports a transport failure and keeps it in the audit list', async () => {
    const { server, base } = await startBridge({}, async () => {
        throw new Error('printer jammed');
    });

    try {
        const response = await open(base, ticket());

        assert.equal(response.status, 502);
        assert.equal(response.body.ok, false);
        assert.match(response.body.error, /jammed/);

        const state = await (await fetch(`${base}/state`)).json();

        assert.equal(state.opens[0].ok, false);
        assert.match(state.opens[0].error, /jammed/);
    } finally {
        server.close();
    }
});

test('lists the simulator as a device so production setup can pick hardware', async () => {
    const { server, base } = await startBridge();

    try {
        const data = await (await fetch(`${base}/devices`)).json();

        assert.ok(data.devices.some((device) => device.transport === 'simulator'));
        assert.ok(
            data.devices.every(
                (device) =>
                    typeof device.id === 'string' &&
                    typeof device.label === 'string',
            ),
        );
    } finally {
        server.close();
    }
});

test('health never exposes the secret', async () => {
    const { server, base } = await startBridge();

    try {
        const text = await (await fetch(`${base}/health`)).text();

        assert.equal(text.includes(SECRET), false);
    } finally {
        server.close();
    }
});
