import type { FieldProps } from '@/components/simple-custom-modal-form';
import {
    Banknote,
    CreditCard,
    Smartphone,
    type LucideIcon,
} from 'lucide-react';

export type PaymentSettingMethod = 'cash' | 'card' | 'mpesa';

export interface PaymentMethodCardMeta {
    id: PaymentSettingMethod;
    label: string;
    tagline: string;
    description: string;
    icon: LucideIcon;
}

export const PAYMENT_METHOD_CARDS: PaymentMethodCardMeta[] = [
    {
        id: 'cash',
        label: 'Cash',
        tagline: 'Notes and coins',
        description:
            'Always accepted at the till. The counter opens on cash, and change is recorded against the sale.',
        icon: Banknote,
    },
    {
        id: 'card',
        label: 'Card',
        tagline: 'Pesapal, ECR bridge or manual terminal',
        description:
            'Charge on Pesapal’s secure card page, drive a bank card terminal through the local ECR bridge, or record an approval code from any terminal. One mode per branch.',
        icon: CreditCard,
    },
    {
        id: 'mpesa',
        label: 'M-Pesa',
        tagline: 'Paybill or Buy Goods',
        description:
            'Each branch runs its own Daraja app. Supports Paybill with an account number and Buy Goods Tills, with STK push and callback confirmation.',
        icon: Smartphone,
    },
];

const MPESA_FIELDS: FieldProps[] = [
    {
        id: 'type',
        key: 'type',
        name: 'type',
        label: 'Account type',
        type: 'single-select',
        colSpan: 2,
        options: [
            {
                value: 'paybill',
                label: 'Paybill — business number + account number',
            },
            { value: 'till', label: 'Buy Goods — Till number' },
        ],
        resetOnChange: {
            till: { account_number: '' },
            paybill: { account_number: '' },
        },
        resetNotice:
            'Account number applies to Paybill only. Till payments skip it.',
    },
    {
        id: 'business_number',
        key: 'business_number',
        name: 'business_number',
        label: 'Paybill / Till number',
        type: 'text',
        placeholder: 'e.g. 174379',
        colSpan: 1,
    },
    {
        id: 'environment',
        key: 'environment',
        name: 'environment',
        label: 'Daraja environment',
        type: 'single-select',
        colSpan: 1,
        options: [
            { value: 'sandbox', label: 'Sandbox' },
            { value: 'production', label: 'Production' },
        ],
    },
    {
        id: 'account_number',
        key: 'account_number',
        name: 'account_number',
        label: 'Default account number',
        type: 'text',
        placeholder: 'e.g. INVOICE or the branch code',
        hint: 'Sent as AccountReference. Keep it under 12 characters.',
        colSpan: 2,
        visibleWhen: (values) => values.type === 'paybill',
    },
    {
        id: 'consumer_key',
        key: 'consumer_key',
        name: 'consumer_key',
        label: 'Consumer key',
        type: 'text',
        placeholder: 'From the Safaricom developer portal',
        colSpan: 1,
    },
    {
        id: 'consumer_secret',
        key: 'consumer_secret',
        name: 'consumer_secret',
        label: 'Consumer secret',
        type: 'password',
        placeholder: 'From the Safaricom developer portal',
        colSpan: 1,
    },
    {
        id: 'passkey',
        key: 'passkey',
        name: 'passkey',
        label: 'Lipa na M-Pesa passkey',
        type: 'password',
        placeholder: 'Passkey for this shortcode',
        hint: 'Leave a secret blank to keep the one already stored.',
        colSpan: 2,
    },
    {
        id: 'callback_url',
        key: 'callback_url',
        name: 'callback_url',
        label: 'Public callback URL (optional)',
        type: 'text',
        placeholder: 'https://your-domain.com/mpesa/callback/...',
        hint: 'Safaricom only calls back over public HTTPS. Leave blank to use this app’s built-in callback shown on the card.',
        colSpan: 2,
    },
    {
        id: 'is_active',
        key: 'is_active',
        name: 'is_active',
        label: 'Accept M-Pesa at the counter',
        type: 'switch',
        hint: 'Turned off during cutover or when the Daraja app is being changed.',
        colSpan: 2,
    },
];

const CARD_FIELDS: FieldProps[] = [
    {
        id: 'provider',
        key: 'provider',
        name: 'provider',
        label: 'How cards are collected',
        type: 'single-select',
        colSpan: 2,
        options: [
            {
                value: 'card',
                label: 'Bank terminal — record the approval code',
            },
            { value: 'pesapal', label: 'Pesapal — automatic card page' },
            {
                value: 'ecr',
                label: 'ECR bridge — charge the PDQ from the till',
            },
        ],
        resetOnChange: {
            card: { consumer_key: '', consumer_secret: '' },
            pesapal: { bank_name: '', terminal_id: '', auth_mode: '' },
            ecr: { consumer_key: '', consumer_secret: '' },
        },
        resetNotice:
            'Pesapal charges the card on a secure page and confirms automatically. The ECR bridge sends the amount to a bank PDQ on the shop network. Manual mode records an approval code the cashier reads from the terminal.',
    },
    {
        id: 'environment',
        key: 'environment',
        name: 'environment',
        label: 'Pesapal environment',
        type: 'single-select',
        colSpan: 1,
        options: [
            { value: 'sandbox', label: 'Sandbox' },
            { value: 'production', label: 'Production' },
        ],
        visibleWhen: (values) => values.provider === 'pesapal',
    },
    {
        id: 'consumer_key',
        key: 'consumer_key',
        name: 'consumer_key',
        label: 'Pesapal consumer key',
        type: 'text',
        placeholder: 'From the Pesapal merchant dashboard',
        colSpan: 1,
        visibleWhen: (values) => values.provider === 'pesapal',
    },
    {
        id: 'consumer_secret',
        key: 'consumer_secret',
        name: 'consumer_secret',
        label: 'Pesapal consumer secret',
        type: 'password',
        placeholder: 'From the Pesapal merchant dashboard',
        hint: 'Leave a secret blank to keep the one already stored.',
        colSpan: 2,
        visibleWhen: (values) => values.provider === 'pesapal',
    },
    {
        id: 'auth_mode',
        key: 'auth_mode',
        name: 'auth_mode',
        label: 'Mode',
        type: 'single-select',
        colSpan: 1,
        options: [
            { value: 'simulated', label: 'Simulated (no PDQ)' },
            { value: 'live', label: 'Live bank terminal' },
        ],
        resetNotice:
            'Simulated mode lets the counter record approvals while testing. Live mode expects a terminal ID from the bank.',
        visibleWhen: (values) => values.provider !== 'pesapal',
    },
    {
        id: 'bank_name',
        key: 'bank_name',
        name: 'bank_name',
        label: 'Acquiring bank',
        type: 'text',
        placeholder: 'e.g. Equity, KCB, NCBA',
        colSpan: 1,
        visibleWhen: (values) => values.provider !== 'pesapal',
    },
    {
        id: 'terminal_id',
        key: 'terminal_id',
        name: 'terminal_id',
        label: 'Terminal ID',
        type: 'text',
        placeholder: 'From the bank',
        hint: 'Required before a live terminal can be tested.',
        colSpan: 2,
        visibleWhen: (values) =>
            values.provider !== 'pesapal' && values.auth_mode === 'live',
    },
    {
        id: 'bridge_url',
        key: 'bridge_url',
        name: 'bridge_url',
        label: 'ECR bridge URL',
        type: 'text',
        placeholder: 'http://127.0.0.1:17890',
        hint: 'The local bridge on the till. One bridge machine can serve tills on the same LAN; the same agent also opens the cash drawer.',
        colSpan: 2,
        visibleWhen: (values) => values.provider === 'ecr',
    },
    {
        id: 'is_active',
        key: 'is_active',
        name: 'is_active',
        label: 'Accept card payments at the counter',
        type: 'switch',
        colSpan: 2,
    },
];

const CASH_FIELDS: FieldProps[] = [
    {
        id: 'is_active',
        key: 'is_active',
        name: 'is_active',
        label: 'Accept cash at the counter',
        type: 'switch',
        hint: 'Cash is the fallback method and opens the payment sheet by default.',
        colSpan: 2,
    },
];

export const PAYMENT_METHOD_FIELDS: Record<PaymentSettingMethod, FieldProps[]> =
    {
        cash: CASH_FIELDS,
        card: CARD_FIELDS,
        mpesa: MPESA_FIELDS,
    };

export const PAYMENT_METHOD_COPY: Record<
    PaymentSettingMethod,
    { title: string; description: string; submit: string }
> = {
    cash: {
        title: 'Cash at the counter',
        description:
            'Cash is accepted at every till. Turning it off only hides it from the payment sheet.',
        submit: 'Save cash settings',
    },
    card: {
        title: 'Card payments',
        description:
            'Turn cards fully automatic with Pesapal: the customer pays on a secure page and the till confirms by itself. Or keep a manual bank terminal and record its approval code.',
        submit: 'Save card settings',
    },
    mpesa: {
        title: 'M-Pesa (Daraja)',
        description:
            'Credentials, shortcode, account type and callback stay with this branch. Changes apply to the next counter transaction without a redeploy.',
        submit: 'Save M-Pesa settings',
    },
};
