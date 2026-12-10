import crypto from 'node:crypto';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function randomDigits(length) {
    let value = '';

    for (let index = 0; index < length; index += 1) {
        value += String(crypto.randomInt(0, 10));
    }

    return value;
}

/**
 * Test terminal. Approves after a short wait so the till exercises the real
 * "wait for the customer" flow. Charging an amount that ends in .13 returns a
 * decline, which is how refusal handling is demonstrated.
 */
export function createMockDriver({ delayMs = 2500 } = {}) {
    return {
        name: 'mock',
        async charge({ amount }) {
            if (delayMs > 0) {
                await sleep(delayMs);
            }

            const cents = Math.round(Number(amount) * 100);

            if (cents % 100 === 13) {
                return {
                    approved: false,
                    auth_code: null,
                    rrn: null,
                    last4: null,
                    brand: null,
                    message:
                        'Declined by the test terminal (amount ends in .13).',
                };
            }

            return {
                approved: true,
                auth_code: randomDigits(6),
                rrn: randomDigits(12),
                last4: '4242',
                brand: 'Visa',
                message: 'Approved by the test terminal.',
            };
        },
    };
}

/**
 * Forwards the charge to bank middleware that speaks HTTP/JSON. Any bank
 * adapter (Equity ECR, a vendor PDQ service, an acquiring switch) becomes a
 * thin service in front of this driver, so the app and the bridge stay
 * bank-agnostic.
 */
export function createHttpDriver({
    upstreamUrl = null,
    token = null,
    timeoutMs = 90000,
} = {}) {
    return {
        name: 'http',
        async charge({ amount, currency, reference, terminalId }) {
            if (!upstreamUrl) {
                throw new Error(
                    'Live ECR mode is on but ecr.upstreamUrl is missing from config.json.',
                );
            }

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);

            try {
                const response = await fetch(upstreamUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        ...(token
                            ? { Authorization: `Bearer ${token}` }
                            : {}),
                    },
                    body: JSON.stringify({
                        amount,
                        currency,
                        reference,
                        terminal_id: terminalId,
                    }),
                    signal: controller.signal,
                });

                const data = await response.json().catch(() => null);

                if (!response.ok) {
                    throw new Error(
                        data?.error ||
                            `The terminal service answered HTTP ${response.status}.`,
                    );
                }

                if (!data || typeof data !== 'object') {
                    throw new Error(
                        'The terminal service returned an empty response.',
                    );
                }

                const approved =
                    data.approved === true ||
                    data.status === 'approved' ||
                    data.response_code === '00';

                return {
                    approved,
                    auth_code: data.auth_code ?? null,
                    rrn: data.rrn ?? data.retrieval_reference ?? null,
                    last4:
                        data.last4 ??
                        (typeof data.masked_pan === 'string'
                            ? data.masked_pan.slice(-4)
                            : null),
                    brand: data.brand ?? data.card_brand ?? null,
                    message:
                        data.message ??
                        (approved ? 'Approved.' : 'Declined.'),
                };
            } catch (error) {
                if (error.name === 'AbortError') {
                    throw new Error(
                        'The terminal did not answer in time. The customer may have been charged; check the PDQ before retrying.',
                    );
                }

                throw error;
            } finally {
                clearTimeout(timer);
            }
        },
    };
}

/**
 * Simulated tickets always use the mock terminal. Live tickets use whatever
 * driver the bridge config names, so onboarding a new bank is one config
 * change (and, when needed, one new driver file).
 */
export function resolveDriver(config, mode) {
    if (mode !== 'live') {
        return createMockDriver({ delayMs: config.ecr?.mockDelayMs ?? 2500 });
    }

    const name = config.ecr?.driver ?? 'http';

    switch (name) {
        case 'mock':
            return createMockDriver({
                delayMs: config.ecr?.mockDelayMs ?? 2500,
            });
        case 'http':
            return createHttpDriver(config.ecr ?? {});
        default:
            throw new Error(
                `The bridge does not know the "${name}" ECR driver. Add it in src/ecr/drivers.mjs.`,
            );
    }
}
