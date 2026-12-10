import crypto from 'node:crypto';

const MAX_TICKET_LENGTH = 4096;
const CLOCK_SKEW_MS = 5000;
const MAX_FUTURE_MS = 5 * 60 * 1000;

function decodeBase64Url(value) {
    return Buffer.from(value, 'base64url');
}

/**
 * Verify the ticket the till received from the app. The app signs
 * "v1.<payload>" with the branch secret, so the bridge never needs to trust
 * the browser beyond holding a valid, fresh ticket.
 */
export function verifyTicket(secret, ticket, now = Date.now()) {
    if (typeof secret !== 'string' || secret.length < 16) {
        throw new Error('The bridge secret is not configured.');
    }

    if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH) {
        throw new Error('Ticket is malformed.');
    }

    const parts = ticket.split('.');

    if (parts.length !== 3 || parts[0] !== 'v1') {
        throw new Error('Ticket is malformed.');
    }

    const signed = `${parts[0]}.${parts[1]}`;
    const expected = crypto
        .createHmac('sha256', secret)
        .update(signed)
        .digest();
    const given = decodeBase64Url(parts[2]);

    if (
        given.length !== expected.length ||
        !crypto.timingSafeEqual(given, expected)
    ) {
        throw new Error('Ticket signature is invalid.');
    }

    let claims;

    try {
        claims = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
    } catch {
        throw new Error('Ticket payload is invalid.');
    }

    if (!claims || claims.v !== 1) {
        throw new Error('Ticket payload is invalid.');
    }

    if (
        !Number.isFinite(claims.exp) ||
        typeof claims.nonce !== 'string' ||
        claims.nonce.length === 0
    ) {
        throw new Error('Ticket payload is invalid.');
    }

    const expiresAt = claims.exp * 1000;

    if (expiresAt < now - CLOCK_SKEW_MS) {
        throw new Error('Ticket has expired.');
    }

    if (expiresAt > now + MAX_FUTURE_MS) {
        throw new Error('Ticket expiry is too far in the future.');
    }

    return claims;
}

/**
 * The bridge rejects a nonce it has already opened with, so replaying a
 * captured ticket inside its 60-second window still cannot open twice.
 */
export function createNonceCache({ max = 5000 } = {}) {
    const seen = new Map();

    return {
        remember(nonce, expiresAtSeconds, now = Date.now()) {
            for (const [key, expiresAt] of seen) {
                if (expiresAt <= now) seen.delete(key);
            }

            if (seen.has(nonce)) return false;
            if (seen.size >= max) {
                const oldest = seen.keys().next().value;
                seen.delete(oldest);
            }

            seen.set(nonce, expiresAtSeconds * 1000);
            return true;
        },
        size() {
            return seen.size;
        },
    };
}
