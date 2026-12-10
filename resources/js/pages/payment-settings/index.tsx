/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

import {
    PAYMENT_METHOD_CARDS,
    PAYMENT_METHOD_COPY,
    PAYMENT_METHOD_FIELDS,
    type PaymentSettingMethod,
} from '@/components/config/forms/payment-settings-modal-form';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { PageHeader } from '@/components/page-header';
import SimpleModalForm from '@/components/simple-custom-modal-form';
import { Button } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/inline-alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
    fetchDrawerDevices,
    regenerateDrawerSecret,
    revealDrawerSecret,
    testDrawerBridge,
    type BridgeDevice,
} from '@/lib/cash-drawer';
import { cn } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import {
    CheckCircle2,
    Clock3,
    Copy,
    KeyRound,
    PencilLine,
    PlugZap,
    Power,
    RefreshCw,
    ShieldCheck,
    Trash2,
    Unlock,
    XCircle,
} from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Settings', href: '/settings' },
    { title: 'Payments', href: '/settings/payments' },
];

interface BranchPaymentSetting {
    id: number;
    method: PaymentSettingMethod;
    provider: string | null;
    type: string | null;
    environment: string | null;
    business_number: string | null;
    account_number: string | null;
    is_active: boolean;
    config: Record<string, any>;
    callback_url: string;
    webhook_token: string | null;
    has_credentials: boolean;
    account_type: string | null;
    bank_name: string | null;
    terminal_id: string | null;
    bridge_url: string | null;
    auth_mode: string | null;
    card_return_url: string | null;
    card_ipn_url: string | null;
    last_tested_at: string | null;
    last_test_status: string | null;
}

interface DrawerSettings {
    enabled: boolean;
    trigger: 'all' | 'cash';
    bridge_url: string;
    transport: 'simulator' | 'os' | 'tcp' | 'serial';
    device: string | null;
    baud: number;
    secret_set: boolean;
    last_tested_at: string | null;
    last_test_status: string | null;
}

const DEFAULT_DATA = {
    method: 'cash' as PaymentSettingMethod,
    is_active: true,
    type: 'paybill',
    business_number: '',
    account_number: '',
    environment: 'sandbox',
    consumer_key: '',
    consumer_secret: '',
    passkey: '',
    callback_url: '',
    provider: 'card',
    auth_mode: 'simulated',
    bank_name: '',
    terminal_id: '',
    bridge_url: 'http://127.0.0.1:17890',
};

const formatTested = (value: string | null) => {
    if (!value) return 'Not tested yet';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Not tested yet';

    return new Intl.DateTimeFormat('en-KE', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
};

const methodCopy = (method: PaymentSettingMethod) =>
    PAYMENT_METHOD_COPY[method];
const methodLabel = (method: PaymentSettingMethod) =>
    PAYMENT_METHOD_CARDS.find((card) => card.id === method)?.label ?? method;

const callbackIsPublic = (url: string) =>
    /^https:\/\//i.test(url) &&
    !/(:\/\/localhost|:\/\/127\.0\.0\.1|:\/\/0\.0\.0\.0|:\/\/\[::1\]|:\/\/10\.|:\/\/192\.168\.|:\/\/172\.(1[6-9]|2\d|3[01])\.)/i.test(
        url,
    );

export default function Index({
    settings,
    drawer,
    branch,
}: {
    settings: BranchPaymentSetting[];
    drawer: DrawerSettings;
    branch: { id: number; name: string };
}) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [method, setMethod] = useState<PaymentSettingMethod | null>(null);
    const [editing, setEditing] = useState<BranchPaymentSetting | null>(null);
    const [confirmDelete, setConfirmDelete] =
        useState<BranchPaymentSetting | null>(null);
    const [confirmRotate, setConfirmRotate] =
        useState<BranchPaymentSetting | null>(null);

    const form = useForm<typeof DEFAULT_DATA>({ ...DEFAULT_DATA });

    const drawerForm = useForm<{
        enabled: boolean;
        trigger: 'all' | 'cash';
        bridge_url: string;
        transport: 'simulator' | 'os' | 'tcp' | 'serial';
        device: string;
        baud: number;
    }>({
        enabled: drawer.enabled,
        trigger: drawer.trigger,
        bridge_url: drawer.bridge_url,
        transport: drawer.transport,
        device: drawer.device ?? '',
        baud: drawer.baud,
    });
    const [secret, setSecret] = useState<string | null>(null);
    const [devices, setDevices] = useState<BridgeDevice[]>([]);
    const [scanning, setScanning] = useState(false);
    const [testingBridge, setTestingBridge] = useState(false);
    const [confirmRegenerate, setConfirmRegenerate] = useState(false);

    useEffect(() => {
        drawerForm.setData({
            enabled: drawer.enabled,
            trigger: drawer.trigger,
            bridge_url: drawer.bridge_url,
            transport: drawer.transport,
            device: drawer.device ?? '',
            baud: drawer.baud,
        });
        setSecret(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drawer]);

    const saveDrawer = (event: React.FormEvent) => {
        event.preventDefault();
        drawerForm.put(route('payment-settings.drawer.update'), {
            preserveScroll: true,
        });
    };

    const testBridge = async () => {
        setTestingBridge(true);
        const outcome = await testDrawerBridge(drawerForm.data.bridge_url);
        setTestingBridge(false);

        if (outcome.ok) {
            toast.success('Bridge answered and the drawer opened.');
            router.reload({ only: ['drawer'] });
        } else {
            toast.error(outcome.error ?? 'The bridge did not respond.');
        }
    };

    const scanDevices = async () => {
        setScanning(true);
        const found = await fetchDrawerDevices(drawerForm.data.bridge_url);
        setScanning(false);

        if (!found) {
            toast.error(
                'Could not reach the bridge. Run this on the till, or point the URL at its address.',
            );
            return;
        }

        setDevices(found);
        toast.success(
            `${found.length} device${found.length === 1 ? '' : 's'} reported by the bridge.`,
        );
    };

    const toggleSecret = async () => {
        if (secret) {
            setSecret(null);
            return;
        }

        const value = await revealDrawerSecret();

        if (value) setSecret(value);
        else toast.error('No secret yet. Save the drawer settings first.');
    };

    const copySecret = async () => {
        if (!secret) return;

        try {
            await navigator.clipboard.writeText(secret);
            toast.success('Secret copied. Paste it into the bridge config.');
        } catch {
            toast.error('Select the secret to copy it.');
        }
    };

    const replaceSecret = async () => {
        setConfirmRegenerate(false);
        const value = await regenerateDrawerSecret();

        if (value) {
            setSecret(value);
            toast.success(
                'New secret generated. Update the bridge config before the next sale.',
            );
        } else {
            toast.error('Could not generate a new secret.');
        }
    };

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const byMethod = useMemo(() => {
        const map = new Map<PaymentSettingMethod, BranchPaymentSetting>();
        (settings ?? []).forEach((setting) => map.set(setting.method, setting));
        return map;
    }, [settings]);

    const openConfigure = (id: PaymentSettingMethod) => {
        const setting = byMethod.get(id);

        setEditing(setting ?? null);
        setMethod(id);

        if (!setting) {
            form.setData({ ...DEFAULT_DATA, method: id });
            form.clearErrors();
            return;
        }

        form.setData({
            ...DEFAULT_DATA,
            method: id,
            is_active: setting.is_active,
            type: setting.type ?? 'paybill',
            business_number: setting.business_number ?? '',
            account_number: setting.account_number ?? '',
            environment: setting.environment ?? 'sandbox',
            consumer_key: '',
            consumer_secret: '',
            passkey: '',
            callback_url: setting.callback_url ?? '',
            provider:
                setting.provider === 'pesapal'
                    ? 'pesapal'
                    : setting.provider === 'ecr'
                      ? 'ecr'
                      : 'card',
            auth_mode: setting.auth_mode ?? 'simulated',
            bank_name: setting.bank_name ?? '',
            terminal_id: setting.terminal_id ?? '',
            bridge_url: setting.bridge_url ?? 'http://127.0.0.1:17890',
        });
        form.clearErrors();
    };

    const closeModal = () => {
        setMethod(null);
        setEditing(null);
        form.reset();
        form.clearErrors();
    };

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        if (editing) {
            form.put(route('payment-settings.update', editing.id), {
                preserveScroll: true,
                onSuccess: () => closeModal(),
            });
            return;
        }

        form.post(route('payment-settings.store'), {
            preserveScroll: true,
            onSuccess: () => closeModal(),
        });
    };

    const runTest = (setting: BranchPaymentSetting) => {
        router.post(
            route('payment-settings.test', setting.id),
            {},
            { preserveScroll: true },
        );
    };

    const toggleActive = (setting: BranchPaymentSetting) => {
        router.patch(
            route('payment-settings.toggle', setting.id),
            {},
            { preserveScroll: true },
        );
    };

    const copyCallback = async (url: string, note?: string) => {
        try {
            await navigator.clipboard.writeText(url);
            toast.success(
                note ?? 'Callback URL copied. Paste it in the Daraja app.',
            );
        } catch {
            toast.error(
                'Could not copy automatically. Select the URL to copy it.',
            );
        }
    };

    const deleteSetting = () => {
        if (!confirmDelete) return;
        router.delete(route('payment-settings.destroy', confirmDelete.id), {
            preserveScroll: true,
            onSuccess: () => setConfirmDelete(null),
        });
    };

    const rotateWebhook = () => {
        if (!confirmRotate) return;
        router.post(
            route('payment-settings.webhook', confirmRotate.id),
            {},
            {
                preserveScroll: true,
                onSuccess: () => setConfirmRotate(null),
            },
        );
    };

    const transport = drawerForm.data.transport;
    const devicePlaceholder =
        transport === 'tcp'
            ? '192.168.1.50:9100'
            : transport === 'serial'
              ? '/dev/ttyUSB0 or COM3'
              : transport === 'os'
                ? 'Print queue, e.g. EPSON TM-T20III'
                : 'No hardware needed';
    const deviceHint =
        transport === 'simulator'
            ? 'The simulator verifies tickets and logs opens without touching a printer. Use it to demo or to test the till before hardware arrives.'
            : transport === 'os'
              ? 'USB and Bluetooth printers appear once installed as a system printer; the bridge sends the raw drawer pulse to that queue.'
              : transport === 'tcp'
                ? 'Wi-Fi and LAN printers that accept raw ESC/POS on port 9100. Scan cannot find these, so type the address.'
                : 'USB serial ports reported by the operating system. Set the baud rate the printer expects.';

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Payment settings" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    eyebrow="Branch settings"
                    title="Payment settings"
                    description="Cash, card and M-Pesa at this counter. Each branch configures its own shortcode, credentials and callback — no code changes when details change."
                >
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px]">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 font-medium text-muted-foreground">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                            {branch?.name ?? 'This branch'}
                        </span>
                        <span className="text-muted-foreground">
                            {Math.min(
                                3,
                                byMethod.size + (byMethod.has('cash') ? 0 : 1),
                            )}{' '}
                            of 3 methods configured
                        </span>
                    </div>
                </PageHeader>

                <InlineAlert
                    tone="info"
                    title="Credentials stay on this branch"
                    description="Secrets are encrypted at rest and never shown again after saving. Daraja calls back over public HTTPS — in development, set an ngrok address in the M-Pesa form so confirmations reach this app."
                />

                <div className="grid gap-4 lg:grid-cols-3">
                    {PAYMENT_METHOD_CARDS.map((card) => {
                        const setting = byMethod.get(card.id);
                        const defaultCash = card.id === 'cash' && !setting;
                        const active = setting?.is_active ?? defaultCash;
                        const testedOk = setting?.last_test_status === 'ok';
                        const testedFailed =
                            setting?.last_test_status === 'failed';
                        const Icon = card.icon;

                        return (
                            <section
                                key={card.id}
                                className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                            >
                                <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                            <Icon size={18} />
                                        </span>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h2 className="text-[15px] leading-tight font-semibold tracking-tight">
                                                    {card.label}
                                                </h2>
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                                        !setting && !defaultCash
                                                            ? 'bg-muted text-muted-foreground'
                                                            : active
                                                              ? 'bg-primary/10 text-primary'
                                                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                                                    )}
                                                >
                                                    <span
                                                        className={cn(
                                                            'h-1.5 w-1.5 rounded-full',
                                                            !setting &&
                                                                !defaultCash
                                                                ? 'bg-muted-foreground/50'
                                                                : active
                                                                  ? 'bg-primary'
                                                                  : 'bg-amber-500',
                                                        )}
                                                    />
                                                    {defaultCash
                                                        ? 'Always on'
                                                        : !setting
                                                          ? 'Not set up'
                                                          : active
                                                            ? 'Active'
                                                            : 'Hidden'}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                                                {card.tagline}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-1 flex-col px-5 py-4">
                                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                                        {card.description}
                                    </p>

                                    <dl className="mt-4 space-y-2.5 text-[12px]">
                                        {card.id === 'cash' && (
                                            <>
                                                <Row
                                                    label="Opens the till"
                                                    value="Yes, by default"
                                                />
                                                <Row
                                                    label="Cash handling"
                                                    value="Change recorded per sale"
                                                />
                                            </>
                                        )}

                                        {card.id === 'card' && (
                                            <>
                                                {setting?.provider ===
                                                'pesapal' ? (
                                                    <>
                                                        <Row
                                                            label="Mode"
                                                            value="Automatic (Pesapal)"
                                                        />
                                                        <Row
                                                            label="Environment"
                                                            value={
                                                                setting.environment ===
                                                                'production'
                                                                    ? 'Production'
                                                                    : 'Sandbox'
                                                            }
                                                        />
                                                        <Row
                                                            label="Credentials"
                                                            value={
                                                                setting.has_credentials
                                                                    ? 'Stored'
                                                                    : 'Missing'
                                                            }
                                                            tone={
                                                                setting.has_credentials
                                                                    ? 'default'
                                                                    : 'warning'
                                                            }
                                                        />
                                                    </>
                                                ) : (
                                                    <>
                                                        <Row
                                                            label="Mode"
                                                            value={
                                                                setting?.auth_mode ===
                                                                'live'
                                                                    ? 'Live terminal'
                                                                    : setting?.provider ===
                                                                        'ecr'
                                                                      ? 'Mock terminal'
                                                                      : 'Simulated'
                                                            }
                                                        />
                                                        <Row
                                                            label="Acquiring bank"
                                                            value={
                                                                setting?.bank_name ||
                                                                'Any bank'
                                                            }
                                                        />
                                                        <Row
                                                            label="Terminal ID"
                                                            value={
                                                                setting?.terminal_id ||
                                                                (setting?.auth_mode ===
                                                                'live'
                                                                    ? 'Missing'
                                                                    : 'Not required')
                                                            }
                                                            tone={
                                                                setting?.auth_mode ===
                                                                    'live' &&
                                                                !setting.terminal_id
                                                                    ? 'warning'
                                                                    : 'default'
                                                            }
                                                        />
                                                        {setting?.provider ===
                                                            'ecr' && (
                                                            <Row
                                                                label="Bridge"
                                                                value={
                                                                    setting.bridge_url ||
                                                                    'Missing'
                                                                }
                                                                tone={
                                                                    setting.bridge_url
                                                                        ? 'default'
                                                                        : 'warning'
                                                                }
                                                            />
                                                        )}
                                                    </>
                                                )}
                                            </>
                                        )}

                                        {card.id === 'mpesa' && (
                                            <>
                                                <Row
                                                    label="Account type"
                                                    value={
                                                        setting?.type === 'till'
                                                            ? 'Buy Goods Till'
                                                            : 'Paybill'
                                                    }
                                                />
                                                <Row
                                                    label="Shortcode"
                                                    value={
                                                        setting?.business_number ||
                                                        'Not set'
                                                    }
                                                />
                                                <Row
                                                    label="Environment"
                                                    value={
                                                        setting?.environment ===
                                                        'production'
                                                            ? 'Production'
                                                            : 'Sandbox'
                                                    }
                                                />
                                                <Row
                                                    label="Credentials"
                                                    value={
                                                        setting
                                                            ? setting.has_credentials
                                                                ? 'Stored'
                                                                : 'Missing'
                                                            : 'Not set'
                                                    }
                                                    tone={
                                                        setting &&
                                                        !setting.has_credentials
                                                            ? 'warning'
                                                            : 'default'
                                                    }
                                                />
                                            </>
                                        )}
                                    </dl>

                                    {card.id === 'mpesa' && setting && (
                                        <div className="mt-4 rounded-xl border border-dashed border-border bg-secondary/40 p-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                    Callback URL
                                                </p>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            copyCallback(
                                                                setting.callback_url,
                                                            )
                                                        }
                                                        className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                                    >
                                                        <Copy size={11} />
                                                        Copy
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setConfirmRotate(
                                                                setting,
                                                            )
                                                        }
                                                        className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                                    >
                                                        <RefreshCw size={11} />
                                                        Rotate
                                                    </button>
                                                </div>
                                            </div>
                                            <p className="mt-2 truncate font-mono text-[10.5px] text-foreground/80">
                                                {setting.callback_url}
                                            </p>
                                            {setting.environment ===
                                                'production' &&
                                                !callbackIsPublic(
                                                    setting.callback_url,
                                                ) && (
                                                    <p className="mt-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
                                                        Safaricom cannot reach
                                                        this address. STK
                                                        requests will be
                                                        rejected until you set a
                                                        public HTTPS callback
                                                        URL above.
                                                    </p>
                                                )}
                                            {setting.environment !==
                                                'production' &&
                                                !callbackIsPublic(
                                                    setting.callback_url,
                                                ) && (
                                                    <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground">
                                                        Sandbox callback is
                                                        local, so Safaricom
                                                        cannot call it. The till
                                                        still confirms each
                                                        payment by querying
                                                        Safaricom directly.
                                                    </p>
                                                )}
                                        </div>
                                    )}

                                    {card.id === 'card' &&
                                        setting?.provider === 'pesapal' &&
                                        setting.card_ipn_url && (
                                            <div className="mt-4 rounded-xl border border-dashed border-border bg-secondary/40 p-3">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                        Pesapal notifications
                                                    </p>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            copyCallback(
                                                                setting.card_ipn_url!,
                                                                'Notification URL copied.',
                                                            )
                                                        }
                                                        className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                                    >
                                                        <Copy size={11} />
                                                        Copy
                                                    </button>
                                                </div>
                                                <p className="mt-2 truncate font-mono text-[10.5px] text-foreground/80">
                                                    {setting.card_ipn_url}
                                                </p>
                                                <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground">
                                                    Registered with Pesapal
                                                    automatically when a card
                                                    payment starts. The till
                                                    also checks each order
                                                    directly, so a missed
                                                    notification never blocks a
                                                    sale.
                                                </p>
                                            </div>
                                        )}

                                    {card.id === 'card' &&
                                        setting?.provider === 'ecr' && (
                                            <div className="mt-4 rounded-xl border border-dashed border-border bg-secondary/40 p-3">
                                                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                    Terminal bridge
                                                </p>
                                                <p className="mt-2 truncate font-mono text-[10.5px] text-foreground/80">
                                                    {setting.bridge_url ||
                                                        'No bridge URL saved'}
                                                </p>
                                                <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground">
                                                    Run the bridge agent on the
                                                    till and paste the Bridge
                                                    secret from the Cash drawer
                                                    section into its config. The
                                                    till signs each amount; the
                                                    bridge drives the PDQ.
                                                </p>
                                            </div>
                                        )}

                                    <div className="mt-auto pt-4">
                                        <div className="flex items-center justify-between border-t border-border pt-3">
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 text-[11px]',
                                                    testedOk
                                                        ? 'text-primary'
                                                        : testedFailed
                                                          ? 'text-destructive'
                                                          : 'text-muted-foreground',
                                                )}
                                            >
                                                {testedOk ? (
                                                    <CheckCircle2 size={12} />
                                                ) : testedFailed ? (
                                                    <XCircle size={12} />
                                                ) : (
                                                    <Clock3 size={12} />
                                                )}
                                                {setting
                                                    ? formatTested(
                                                          setting.last_tested_at,
                                                      )
                                                    : 'Not tested yet'}
                                            </span>

                                            <div className="flex items-center gap-1">
                                                {setting && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 px-2 text-[11.5px] font-medium text-muted-foreground"
                                                        onClick={() =>
                                                            runTest(setting)
                                                        }
                                                    >
                                                        <PlugZap size={13} />
                                                        Test
                                                    </Button>
                                                )}
                                                {setting &&
                                                    card.id !== 'cash' && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                toggleActive(
                                                                    setting,
                                                                )
                                                            }
                                                            className={cn(
                                                                'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
                                                                active &&
                                                                    'text-primary',
                                                            )}
                                                            aria-label={
                                                                active
                                                                    ? `Hide ${card.label}`
                                                                    : `Turn on ${card.label}`
                                                            }
                                                            title={
                                                                active
                                                                    ? 'Hide at counter'
                                                                    : 'Turn on at counter'
                                                            }
                                                        >
                                                            <Power size={14} />
                                                        </button>
                                                    )}
                                                {setting &&
                                                    card.id !== 'cash' && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setConfirmDelete(
                                                                    setting,
                                                                )
                                                            }
                                                            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                                            aria-label={`Remove ${card.label}`}
                                                            title="Remove configuration"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    )}
                                            </div>
                                        </div>

                                        <Button
                                            type="button"
                                            variant={
                                                setting ? 'outline' : 'default'
                                            }
                                            className={cn(
                                                'mt-3 h-9 w-full rounded-lg text-[12px] font-semibold',
                                                setting &&
                                                    'border-border text-foreground',
                                            )}
                                            onClick={() =>
                                                openConfigure(card.id)
                                            }
                                        >
                                            {setting ? (
                                                <>
                                                    <PencilLine size={13} />
                                                    Edit details
                                                </>
                                            ) : (
                                                <>
                                                    <ShieldCheck size={13} />
                                                    Set up {card.label}
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                </div>
                            </section>
                        );
                    })}
                </div>

                <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
                        <div className="flex min-w-0 items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Unlock size={18} />
                            </span>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-[15px] leading-tight font-semibold tracking-tight">
                                        Cash drawer
                                    </h2>
                                    <span
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                            drawer.enabled
                                                ? 'bg-primary/10 text-primary'
                                                : 'bg-muted text-muted-foreground',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'h-1.5 w-1.5 rounded-full',
                                                drawer.enabled
                                                    ? 'bg-primary'
                                                    : 'bg-muted-foreground/50',
                                            )}
                                        />
                                        {drawer.enabled ? 'On' : 'Off'}
                                    </span>
                                </div>
                                <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                                    A small bridge on the till pulses the drawer
                                    through the receipt printer. The browser
                                    never sends raw printer commands.
                                </p>
                            </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
                            Open automatically
                            <Switch
                                checked={drawerForm.data.enabled}
                                onCheckedChange={(checked) =>
                                    drawerForm.setData('enabled', checked)
                                }
                                aria-label="Open the cash drawer automatically"
                            />
                        </label>
                    </div>

                    <form
                        onSubmit={saveDrawer}
                        className="grid gap-5 px-5 py-4 lg:grid-cols-[1.5fr_1fr]"
                    >
                        <div className="space-y-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label>When to open</Label>
                                    <Select
                                        value={drawerForm.data.trigger}
                                        onValueChange={(value) =>
                                            drawerForm.setData(
                                                'trigger',
                                                value as 'all' | 'cash',
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Every completed sale
                                            </SelectItem>
                                            <SelectItem value="cash">
                                                Cash sales only
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10.5px] leading-snug text-muted-foreground">
                                        Every sale also covers overpaid card or
                                        M-Pesa tenders where change is handed
                                        back.
                                    </p>
                                </div>

                                <div className="space-y-1.5">
                                    <Label>Connection</Label>
                                    <Select
                                        value={drawerForm.data.transport}
                                        onValueChange={(value) =>
                                            drawerForm.setData(
                                                'transport',
                                                value as
                                                    | 'simulator'
                                                    | 'os'
                                                    | 'tcp'
                                                    | 'serial',
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="simulator">
                                                Simulator (no hardware)
                                            </SelectItem>
                                            <SelectItem value="os">
                                                Installed printer (USB /
                                                Bluetooth)
                                            </SelectItem>
                                            <SelectItem value="tcp">
                                                Network printer (Wi-Fi / LAN)
                                            </SelectItem>
                                            <SelectItem value="serial">
                                                Serial port (USB cable)
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10.5px] leading-snug text-muted-foreground">
                                        {deviceHint}
                                    </p>
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label htmlFor="drawer-device">
                                            Printer or port
                                        </Label>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-[11px] font-medium text-muted-foreground"
                                            onClick={scanDevices}
                                            disabled={
                                                scanning ||
                                                transport === 'simulator'
                                            }
                                        >
                                            <RefreshCw
                                                size={11}
                                                className={cn(
                                                    scanning && 'animate-spin',
                                                )}
                                            />
                                            {scanning
                                                ? 'Scanning'
                                                : 'Scan devices'}
                                        </Button>
                                    </div>
                                    <Input
                                        id="drawer-device"
                                        list="drawer-device-list"
                                        value={drawerForm.data.device}
                                        onChange={(event) =>
                                            drawerForm.setData(
                                                'device',
                                                event.target.value,
                                            )
                                        }
                                        placeholder={devicePlaceholder}
                                        disabled={transport === 'simulator'}
                                    />
                                    <datalist id="drawer-device-list">
                                        {devices
                                            .filter(
                                                (device) =>
                                                    device.transport ===
                                                    transport,
                                            )
                                            .map((device) => (
                                                <option
                                                    key={`${device.transport}:${device.id}`}
                                                    value={device.id}
                                                >
                                                    {device.label}
                                                </option>
                                            ))}
                                    </datalist>
                                    {drawerForm.errors.device && (
                                        <p className="text-[11px] text-destructive">
                                            {drawerForm.errors.device}
                                        </p>
                                    )}
                                    <p className="text-[10.5px] leading-snug text-muted-foreground">
                                        Scan asks the bridge what it can see
                                        right now. The list belongs to the
                                        machine at that bridge URL, so run it on
                                        the till or point it at the till's LAN
                                        address.
                                    </p>
                                </div>

                                {transport === 'serial' && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="drawer-baud">
                                            Baud rate
                                        </Label>
                                        <Input
                                            id="drawer-baud"
                                            type="number"
                                            min={1200}
                                            max={115200}
                                            step={600}
                                            value={drawerForm.data.baud}
                                            onChange={(event) =>
                                                drawerForm.setData(
                                                    'baud',
                                                    Number(event.target.value),
                                                )
                                            }
                                        />
                                    </div>
                                )}

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="drawer-bridge">
                                        Bridge URL
                                    </Label>
                                    <Input
                                        id="drawer-bridge"
                                        value={drawerForm.data.bridge_url}
                                        onChange={(event) =>
                                            drawerForm.setData(
                                                'bridge_url',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="http://127.0.0.1:17890"
                                    />
                                    {drawerForm.errors.bridge_url && (
                                        <p className="text-[11px] text-destructive">
                                            {drawerForm.errors.bridge_url}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={drawerForm.processing}
                                >
                                    {drawerForm.processing
                                        ? 'Saving...'
                                        : 'Save drawer settings'}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={testBridge}
                                    disabled={testingBridge}
                                >
                                    <PlugZap size={13} />
                                    {testingBridge
                                        ? 'Testing...'
                                        : 'Test saved setup'}
                                </Button>
                                <span className="text-[10.5px] text-muted-foreground">
                                    Testing uses the saved device. Save first
                                    after a change.
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-col rounded-xl border border-dashed border-border bg-secondary/40 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                    Bridge secret
                                </p>
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={toggleSecret}
                                        className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                    >
                                        <KeyRound size={11} />
                                        {secret ? 'Hide' : 'Reveal'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setConfirmRegenerate(true)
                                        }
                                        className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                    >
                                        <RefreshCw size={11} />
                                        New
                                    </button>
                                </div>
                            </div>

                            {secret ? (
                                <>
                                    <p className="mt-2 rounded-md bg-card px-2 py-1.5 font-mono text-[10.5px] break-all text-foreground/80">
                                        {secret}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={copySecret}
                                        className="mt-2 flex h-7 w-fit items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                    >
                                        <Copy size={11} />
                                        Copy secret
                                    </button>
                                </>
                            ) : (
                                <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground">
                                    {drawer.secret_set
                                        ? 'Saved on this branch. Reveal it to paste into the bridge config.'
                                        : 'Created the first time you save. The bridge needs it to verify tickets.'}
                                </p>
                            )}

                            <p className="mt-3 border-t border-border pt-3 text-[10.5px] leading-snug text-muted-foreground">
                                Tickets are signed per branch and expire after
                                60 seconds. The bridge rejects replays, so a
                                ticket cannot open the drawer twice.
                            </p>
                        </div>
                    </form>
                </section>
            </div>

            <SimpleModalForm
                open={method !== null}
                onOpenChange={(open) => {
                    if (!open) closeModal();
                }}
                mode="create"
                title={method ? methodCopy(method).title : 'Payment settings'}
                description={
                    method ? methodCopy(method).description : undefined
                }
                fields={method ? PAYMENT_METHOD_FIELDS[method] : []}
                buttons={[
                    {
                        key: 'cancel',
                        label: 'Cancel',
                        type: 'button',
                        variant: 'outline',
                    },
                    {
                        key: 'submit',
                        label: method ? methodCopy(method).submit : 'Save',
                        type: 'submit',
                        variant: 'default',
                    },
                ]}
                data={form.data}
                setData={(key, value) =>
                    form.setData(key as keyof typeof DEFAULT_DATA, value)
                }
                processing={form.processing}
                handleSubmit={handleSubmit}
                errors={form.errors}
                addButton={null}
            />

            <ConfirmDialog
                open={confirmDelete !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmDelete(null);
                }}
                title={`Remove ${confirmDelete ? methodLabel(confirmDelete.method) : 'method'}?`}
                description="The method disappears from the payment sheet at this branch. Past payments and their records stay intact."
                confirmLabel="Remove method"
                onConfirm={deleteSetting}
            />

            <ConfirmDialog
                open={confirmRotate !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmRotate(null);
                }}
                tone="default"
                title="Rotate the callback URL?"
                description="The old URL stops working immediately. Paste the new one into the Daraja app before the next M-Pesa payment."
                confirmLabel="Rotate URL"
                onConfirm={rotateWebhook}
            />

            <ConfirmDialog
                open={confirmRegenerate}
                onOpenChange={(open) => {
                    if (!open) setConfirmRegenerate(false);
                }}
                tone="default"
                title="Generate a new drawer secret?"
                description="The bridge keeps using the old secret until you update its config, so every sale will fail to open the drawer in between."
                confirmLabel="Generate secret"
                onConfirm={replaceSecret}
            />
        </AppLayout>
    );
}

function Row({
    label,
    value,
    tone = 'default',
}: {
    label: string;
    value: string;
    tone?: 'default' | 'warning';
}) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd
                className={cn(
                    'truncate text-right font-medium text-foreground',
                    tone === 'warning' && 'text-amber-600 dark:text-amber-400',
                )}
            >
                {value}
            </dd>
        </div>
    );
}
