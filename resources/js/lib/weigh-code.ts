const WEIGH_PREFIX = '2';

export type ScaleMode = 'weight' | 'price';

export interface DecodedWeighCode {
    plu: string;
    /** kg/units in weight mode, KES total in price mode. */
    value: number;
    quantity?: number;
    mode: ScaleMode;
}

export function weighCheckDigit(twelve: string): number {
    let sum = 0;

    for (let i = 0; i < 12; i++) {
        sum += Number(twelve[i]) * (i % 2 === 0 ? 1 : 3);
    }

    return (10 - (sum % 10)) % 10;
}

export function decodeWeighCode(
    code: string,
    mode: ScaleMode = 'weight',
): DecodedWeighCode | null {
    const digits = code.trim();

    if (!/^\d{13}$/.test(digits) || digits[0] !== WEIGH_PREFIX) {
        return null;
    }

    if (weighCheckDigit(digits.slice(0, 12)) !== Number(digits[12])) {
        return null;
    }

    const raw = Number(digits.slice(6, 12));

    if (raw < 1) {
        return null;
    }

    const decoded: DecodedWeighCode = {
        plu: digits.slice(1, 6),
        value: mode === 'price' ? raw / 100 : raw / 1000,
        mode,
    };

    if (mode === 'weight') {
        decoded.quantity = decoded.value;
    }

    return decoded;
}
