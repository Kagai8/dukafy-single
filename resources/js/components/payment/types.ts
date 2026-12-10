import {
    Banknote,
    Building,
    CreditCard,
    Smartphone,
    UserCheck,
    type LucideIcon,
} from 'lucide-react';

export type PaymentMethod =
    | 'cash'
    | 'mpesa'
    | 'card'
    | 'bank_transfer'
    | 'credit_limit'
    | 'other';

export type MpesaMode = 'stk' | 'c2b' | 'manual';

export type StkStatus =
    | 'idle'
    | 'sending'
    | 'verifying'
    | 'waiting_for_pin'
    | 'success'
    | 'failed';

export interface PaymentLine {
    id: number;
    method: PaymentMethod;
    amount: number | string;
    transaction_ref: string;
    mpesaMode?: MpesaMode;
    mpesaPhone?: string;
    cardBrand?: string;
    cardLastFour?: string;
    cardAuthCode?: string;
    cardGateway?: 'pesapal' | 'ecr' | null;
    verified?: boolean;
}

export interface PaymentPayload {
    amount: number;
    method: PaymentMethod;
    transaction_ref: string;
    mpesaMode: MpesaMode | null;
    mpesaPhone: string | null;
    gateway: string | null;
    card_type: string | null;
    card_last_four: string | null;
    card_auth_code: string | null;
    payment_date?: string;
}

export interface PaymentMethodMeta {
    id: PaymentMethod;
    label: string;
    icon: LucideIcon;
    requiresRef: boolean;
    requiresVerification: boolean;
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
    {
        id: 'cash',
        label: 'Cash',
        icon: Banknote,
        requiresRef: false,
        requiresVerification: false,
    },
    {
        id: 'mpesa',
        label: 'M-Pesa',
        icon: Smartphone,
        requiresRef: true,
        requiresVerification: true,
    },
    {
        id: 'card',
        label: 'Card',
        icon: CreditCard,
        requiresRef: true,
        requiresVerification: false,
    },
    {
        id: 'bank_transfer',
        label: 'Bank',
        icon: Building,
        requiresRef: true,
        requiresVerification: false,
    },
    {
        id: 'credit_limit',
        label: 'Credit',
        icon: UserCheck,
        requiresRef: false,
        requiresVerification: true,
    },
];

export const ALL_PAYMENT_METHODS: PaymentMethod[] = PAYMENT_METHODS.map(
    (method) => method.id,
);

export const methodMeta = (method: PaymentMethod) =>
    PAYMENT_METHODS.find((entry) => entry.id === method);

export const methodLabel = (method: PaymentMethod) =>
    methodMeta(method)?.label ?? method;

let lineSequence = 0;

export function createPaymentLine(
    amount: number | string = '',
    method: PaymentMethod = 'cash',
): PaymentLine {
    lineSequence += 1;

    return {
        id: Date.now() + lineSequence,
        method,
        amount,
        transaction_ref: '',
        mpesaMode: 'stk',
        mpesaPhone: '',
        cardBrand: 'Visa',
        cardLastFour: '',
        cardAuthCode: '',
        cardGateway: null,
        verified: false,
    };
}

export function toPaymentPayload(lines: PaymentLine[]): PaymentPayload[] {
    return lines.map((line) => {
        const isCard = line.method === 'card';

        return {
            amount: Number(line.amount),
            method: line.method,
            transaction_ref: line.transaction_ref,
            mpesaMode:
                line.method === 'mpesa' ? (line.mpesaMode ?? 'stk') : null,
            mpesaPhone:
                line.method === 'mpesa' ? (line.mpesaPhone ?? null) : null,
            gateway: isCard ? (line.cardGateway ?? null) : null,
            card_type: isCard ? (line.cardBrand ?? null) : null,
            card_last_four: isCard ? line.cardLastFour || null : null,
            card_auth_code: isCard
                ? line.cardAuthCode || line.transaction_ref || null
                : null,
        };
    });
}
