import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createBridge, normalizeConfig } from '../src/server.mjs';

const SECRET = 'qa-ecr-secret-0123456789';

function sign(claims) {
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signed = `v1.${body}`;
    const signature = crypto
        .createHmac('sha256', SECRET)
        .update(signed)
        .digest('base64url');

    return `${signed}.${signature}`;
}

function chargeTicket(overrides = {}) {
    return sign({
        v: 1,
        typ: 'ecr',
        bid: 1,
        uid: 2,
        amt: 25000,
        cur: 'KES',
        ref: 'ECR-TEST0001',
        term: 'T1001',
        mode: 'simulated',
        exp: Math.floor(Date.now() / 1000) + 60,
        nonce: crypto.randomUUID(),
        ...overrides,
    });
}

async function startBridge(overrides = {}) {
    const config = normalizeConfig({
        secret: SECRET,
        ecr: { mockDelayMs: 0 },
        ...overrides,
    });
    const server = createBridge({ config });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    const { port } = server.address();

    return { server, base: `http://127.0.0.1:${port}` };
}

async function charge(base, value) {
    const response = await fetch(`${base}/ecr/charge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: value }),
    });

    return { status: response.status, body: await response.json() };
}

test('mock terminal approves and records the charge once', async () => {
    const { server, base } = await startBridge();

    try {
        const value = chargeTicket();
        const first = await charge(base, value);

        assert.equal(first.status, 200);
        assert.equal(first.body.ok, true);
        assert.equal(first.body.approved, true);
        assert.equal(first.body.reference, 'ECR-TEST0001');
        assert.match(first.body.auth_code, /^\d{6}$/);
        assert.match(first.body.rrn, /^\d{12}$/);
        assert.equal(first.body.last4, '4242');
        assert.equal(first.body.brand, 'Visa');

        const replay = await charge(base, value);
        assert.equal(replay.status, 409);
        assert.match(replay.body.error, /already used/);

        const state = await (await fetch(`${base}/state`)).json();
        assert.equal(state.ecr.length, 1);
        assert.equal(state.ecr[0].amount, 250);
        assert.equal(state.ecr[0].driver, 'mock');
    } finally {
        server.close();
    }
});

test('mock terminal declines an amount ending in .13', async () => {
    const { server, base } = await startBridge();

    try {
        const result = await charge(
            base,
            chargeTicket({ amt: 10013, ref: 'ECR-DECLINE01' }),
        );

        assert.equal(result.status, 200);
        assert.equal(result.body.ok, true);
        assert.equal(result.body.approved, false);
        assert.match(result.body.message, /Declined/);
    } finally {
        server.close();
    }
});

test('rejects drawer tickets on the card endpoint', async () => {
    const { server, base } = await startBridge();

    try {
        const result = await charge(base, chargeTicket({ typ: 'drawer' }));

        assert.equal(result.status, 400);
        assert.match(result.body.error, /not a card charge/);
    } finally {
        server.close();
    }
});

test('rejects a charge ticket with a tampered amount', async () => {
    const { server, base } = await startBridge();

    try {
        const value = chargeTicket();
        const [version, body, signature] = value.split('.');
        const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
        claims.amt = 1;
        const tampered = `${version}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`;

        const result = await charge(base, tampered);
        assert.equal(result.status, 401);
    } finally {
        server.close();
    }
});

test('http driver forwards the signed charge to bank middleware', async () => {
    const received = [];
    const upstream = http.createServer((request, response) => {
        const chunks = [];

        request.on('data', (chunk) => chunks.push(chunk));
        request.on('end', () => {
            received.push({
                url: request.url,
                auth: request.headers.authorization,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
            });
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    approved: true,
                    auth_code: '654321',
                    retrieval_reference: '987654321012',
                    masked_pan: '4111111111114242',
                    card_brand: 'Mastercard',
                }),
            );
        });
    });

    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const upstreamUrl = `http://127.0.0.1:${upstream.address().port}/charge`;

    const { server, base } = await startBridge({
        ecr: { driver: 'http', upstreamUrl, token: 'test-token', timeoutMs: 5000 },
    });

    try {
        const result = await charge(
            base,
            chargeTicket({ mode: 'live', ref: 'ECR-LIVE0001' }),
        );

        assert.equal(result.status, 200);
        assert.equal(result.body.approved, true);
        assert.equal(result.body.auth_code, '654321');
        assert.equal(result.body.rrn, '987654321012');
        assert.equal(result.body.last4, '4242');
        assert.equal(result.body.brand, 'Mastercard');

        assert.equal(received.length, 1);
        assert.equal(received[0].auth, 'Bearer test-token');
        assert.deepEqual(received[0].body, {
            amount: 250,
            currency: 'KES',
            reference: 'ECR-LIVE0001',
            terminal_id: 'T1001',
        });
    } finally {
        server.close();
        upstream.close();
    }
});

test('live mode without an upstream fails clearly', async () => {
    const { server, base } = await startBridge({ ecr: { driver: 'http' } });

    try {
        const result = await charge(base, chargeTicket({ mode: 'live' }));

        assert.equal(result.status, 502);
        assert.match(result.body.error, /upstreamUrl/);
    } finally {
        server.close();
    }
});

test('an unknown live driver is named in the error', async () => {
    const { server, base } = await startBridge({ ecr: { driver: 'bank-x' } });

    try {
        const result = await charge(base, chargeTicket({ mode: 'live' }));

        assert.equal(result.status, 502);
        assert.match(result.body.error, /bank-x/);
    } finally {
        server.close();
    }
});
