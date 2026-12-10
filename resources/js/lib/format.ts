const moneyFormatter = new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
});

const preciseFormatter = new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

const quantityFormatter = new Intl.NumberFormat('en-KE', {
    maximumFractionDigits: 3,
});

/** Smallest stock quantity the backend stores. */
export const QUANTITY_STEP = 0.001;

export function formatQuantity(value: number | string | null | undefined) {
    return quantityFormatter.format(Number(value || 0));
}

/** Stepper granularity: whole numbers for counted units, 0.001 for measured ones. */
export function quantityStep(soldBy?: string | null) {
    return soldBy === 'count' ? 1 : QUANTITY_STEP;
}

export function formatMoney(value: number | string | null | undefined) {
    return moneyFormatter.format(Number(value || 0));
}

export function formatPreciseMoney(value: number | string | null | undefined) {
    return preciseFormatter.format(Number(value || 0));
}

export function formatTime(value: string | Date | null | undefined) {
    if (!value) return '—';
    return new Date(value).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    });
}
