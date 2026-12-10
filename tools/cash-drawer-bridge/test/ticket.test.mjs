import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { verifyTicket, createNonceCache } from '../src/ticket.mjs';

const SECRET = 'qa-drawer-secret-0123456789';

function sign(claims, secret = SECRET) {
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signed = `v1.${body}`;
    const signature = crypto
        .createHmac('sha256', secret)
        .update(signed)
        .digest('base64url');

    return `${signed}.${signature}`;
}

function claims(overrides = {}) {
    return {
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
    };
}

test('accepts a ticket the app signed', () => {
    const verified = verifyTicket(SECRET, sign(claims()));

    assert.equal(verified.bid, 1);
    assert.equal(verified.sid, 30);
});

test('rejects a tampered payload', () => {
    const valid = sign(claims());
    const parts = valid.split('.');
    const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    payload.sid = 999;
    const tampered = `${parts[0]}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${parts[2]}`;

    assert.throws(() => verifyTicket(SECRET, tampered), /signature/);
});

test('rejects a ticket signed with another secret', () => {
    assert.throws(
        () => verifyTicket(SECRET, sign(claims(), 'another-secret-987654321')),
        /signature/,
    );
});

test('rejects an expired ticket', () => {
    const old = sign(claims({ exp: Math.floor(Date.now() / 1000) - 30 }));

    assert.throws(() => verifyTicket(SECRET, old), /expired/);
});

test('rejects a malformed ticket', () => {
    assert.throws(() => verifyTicket(SECRET, 'not-a-ticket'), /malformed/);
    assert.throws(() => verifyTicket(SECRET, 'v1.abc'), /malformed/);
    assert.throws(() => verifyTicket(SECRET, ''), /malformed/);
});

test('rejects a nonce that was already used', () => {
    const cache = createNonceCache();
    const exp = Math.floor(Date.now() / 1000) + 60;

    assert.equal(cache.remember('nonce-1', exp), true);
    assert.equal(cache.remember('nonce-1', exp), false);
    assert.equal(cache.remember('nonce-2', exp), true);
});
