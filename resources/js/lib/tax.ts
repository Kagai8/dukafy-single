export interface TaxClassOption {
    value: string;
    label: string;
    rate: number;
}

export interface TaxSettings {
    enabled: boolean;
    vat_registered: boolean;
    vat_number: string | null;
    default_class: string;
    default_class_label: string;
    prices_include_tax: boolean;
}

export interface TaxLine {
    class: string;
    label: string;
    rate: number;
    net: number;
    tax: number;
    gross: number;
    inclusive: boolean;
}

export const FALLBACK_TAX_SETTINGS: TaxSettings = {
    enabled: false,
    vat_registered: false,
    vat_number: null,
    default_class: 'standard',
    default_class_label: 'VAT 16%',
    prices_include_tax: true,
};

const round2 = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Mirrors App\Support\Tax::compute so the wizard preview matches what the
 * backend will store when tax is switched on.
 */
export function computeTax(
    price: number,
    options: {
        class?: string | null;
        defaultClass?: string;
        inclusive?: boolean;
        quantity?: number;
        discount?: number;
        classes?: TaxClassOption[];
    } = {},
): TaxLine {
    const classes = options.classes ?? [];
    const defaultClass =
        options.defaultClass ?? FALLBACK_TAX_SETTINGS.default_class;
    const resolved =
        options.class && classes.some((entry) => entry.value === options.class)
            ? options.class
            : classes.some((entry) => entry.value === defaultClass)
              ? defaultClass
              : 'standard';
    const definition = classes.find((entry) => entry.value === resolved);
    const rate = definition?.rate ?? (resolved === 'standard' ? 0.16 : 0);
    const inclusive = options.inclusive ?? true;
    const quantity = Math.max(0, options.quantity ?? 1);
    const discount = Math.max(0, options.discount ?? 0);
    const charged = Math.max(0, round2(price * quantity - discount));

    let net: number;
    let tax: number;
    let gross: number;

    if (inclusive) {
        net = rate > 0 ? round2(charged / (1 + rate)) : charged;
        tax = round2(charged - net);
        gross = charged;
    } else {
        net = charged;
        tax = round2(net * rate);
        gross = round2(net + tax);
    }

    return {
        class: resolved,
        label: definition?.label ?? 'VAT 16%',
        rate,
        net,
        tax,
        gross,
        inclusive,
    };
}
