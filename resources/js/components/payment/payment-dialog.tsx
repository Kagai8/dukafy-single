import { PaymentLineRow } from '@/components/payment/payment-line-row';
import {
    ALL_PAYMENT_METHODS,
    PAYMENT_METHODS,
    type PaymentMethod,
    type PaymentPayload,
} from '@/components/payment/types';
import {
    usePaymentLines,
    type PaymentMode,
    type PaymentTotals,
} from '@/components/payment/use-payment-lines';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import {
    CalendarDays,
    DollarSign,
    Loader2,
    Plus,
    Split,
    Wallet,
} from 'lucide-react';
import React, { useEffect } from 'react';

export interface SummaryRow {
    label: string;
    value: number | 'tendered';
    tone?: 'default' | 'primary';
}

export interface PaymentSubmitContext {
    payments: PaymentPayload[];
    tendered: number;
    remaining: number;
    mode: PaymentMode;
}

interface PaymentDialogProps {
    open: boolean;
    onClose: () => void;
    title: string;
    subtitle?: React.ReactNode;
    amountDue: number;
    creditLimit?: number;
    allowedMethods?: PaymentMethod[];
    skin?: 'finance' | 'terminal';
    layout?: 'split' | 'stacked';
    maxWidthClass?: string;
    headerExtra?: React.ReactNode;
    heroExtra?: (totals: PaymentTotals) => React.ReactNode;
    heroRight?: (totals: PaymentTotals) => React.ReactNode;
    summaryTitle?: string;
    summaryRows?: SummaryRow[] | ((totals: PaymentTotals) => SummaryRow[]);
    balanceAfter?: 'balance' | 'change';
    asideNote?: React.ReactNode;
    footerHint?: React.ReactNode;
    initialAmount?: number;
    initialMethod?: PaymentMethod;
    initialSplit?: boolean;
    requireFull?: boolean;
    disabled?: boolean;
    processing?: boolean;
    submitLabel?: string;
    resetKey?: unknown;
    onSubmit: (context: PaymentSubmitContext) => void;
}

const DEFAULT_NOTE =
    'Cash settles immediately. M-Pesa and credit lines must be verified before the payment can be confirmed.';

interface SharedPaymentMethods {
    methods?: PaymentMethod[];
    card_mode?: 'simulated' | 'live';
    card_gateway?: 'pesapal' | 'ecr' | null;
    card_terminal?: {
        bridge_url?: string | null;
        bank_name?: string | null;
        terminal_id?: string | null;
        auth_mode?: 'simulated' | 'live';
    } | null;
}

function PaymentAllocation({
    lines,
    tendered,
}: {
    lines: { id: number; method: PaymentMethod; amount: number | string }[];
    tendered: number;
}) {
    const label = (method: PaymentMethod) =>
        PAYMENT_METHODS.find((entry) => entry.id === method)?.label ?? method;
    const visible = lines.filter((line) => Number(line.amount) > 0);

    return (
        <ul className="space-y-1.5">
            {visible.map((line) => (
                <li
                    key={line.id}
                    className="flex items-center justify-between gap-2 text-[12px]"
                >
                    <span className="flex min-w-0 items-center gap-1.5">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span className="truncate text-muted-foreground">
                            {label(line.method)}
                        </span>
                    </span>
                    <span className="font-semibold tabular">
                        KSh {formatMoney(line.amount)}
                    </span>
                </li>
            ))}
            {tendered <= 0 && (
                <li className="text-[12px] text-muted-foreground italic">
                    Add an amount to allocate it across methods.
                </li>
            )}
        </ul>
    );
}

export function PaymentDialog({
    open,
    onClose,
    title,
    subtitle,
    amountDue,
    creditLimit,
    allowedMethods,
    skin = 'finance',
    layout = 'split',
    maxWidthClass = 'sm:max-w-[1040px]',
    headerExtra,
    heroExtra,
    heroRight,
    summaryTitle,
    summaryRows,
    balanceAfter = 'balance',
    asideNote = DEFAULT_NOTE,
    footerHint,
    initialAmount,
    initialMethod,
    initialSplit,
    requireFull,
    disabled,
    processing = false,
    submitLabel,
    resetKey,
    onSubmit,
}: PaymentDialogProps) {
    const sharedMethods = usePage<{
        paymentMethods?: SharedPaymentMethods;
    }>().props.paymentMethods;
    const configuredMethods = sharedMethods?.methods;
    const cardSimulated = sharedMethods?.card_mode !== 'live';
    const cardGateway = sharedMethods?.card_gateway ?? null;
    const cardTerminal = sharedMethods?.card_terminal ?? null;
    const effectiveAllowed =
        configuredMethods && configuredMethods.length > 0
            ? (allowedMethods ?? ALL_PAYMENT_METHODS).filter(
                  (method) =>
                      !['cash', 'card', 'mpesa'].includes(method) ||
                      configuredMethods.includes(method),
              )
            : allowedMethods;

    const engine = usePaymentLines({
        amountDue,
        allowedMethods: effectiveAllowed,
    });
    const {
        mode,
        lines,
        chooseMode,
        reset,
        resetSplit,
        updateLine,
        addLine,
        removeLine,
        totals,
        hasUnverified,
        everyLineHasAmount,
        hasCardDetails,
        payments,
    } = engine;

    const methods = PAYMENT_METHODS.filter((method) =>
        effectiveAllowed ? effectiveAllowed.includes(method.id) : true,
    );

    const fallbackMethod = methods[0]?.id ?? 'cash';
    const startingMethod =
        initialMethod &&
        (!effectiveAllowed || effectiveAllowed.includes(initialMethod))
            ? initialMethod
            : fallbackMethod;

    useEffect(() => {
        if (!open) return;

        if (initialSplit) {
            resetSplit(initialAmount ?? amountDue);
        } else {
            reset(initialAmount ?? amountDue, startingMethod);
        }
    }, [
        open,
        resetKey,
        amountDue,
        initialAmount,
        initialSplit,
        startingMethod,
        reset,
        resetSplit,
    ]);

    const isSubmitDisabled =
        processing ||
        disabled ||
        hasUnverified ||
        !hasCardDetails ||
        !everyLineHasAmount ||
        totals.tendered <= 0 ||
        (requireFull && totals.isUnderpaid);

    const label = processing
        ? 'Processing…'
        : hasUnverified
          ? 'Verify first'
          : !hasCardDetails
            ? 'Card details needed'
            : requireFull && totals.isUnderpaid
              ? 'Amount short'
              : (submitLabel ?? 'Confirm payment');

    const rows =
        typeof summaryRows === 'function'
            ? summaryRows(totals)
            : (summaryRows ?? []);

    const balanceValue =
        balanceAfter === 'change'
            ? Math.abs(totals.remaining)
            : Math.max(0, totals.remaining);
    const balanceLabel =
        balanceAfter === 'change'
            ? totals.isOverpaid
                ? 'Change due'
                : 'Remaining'
            : 'Balance after';

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (isSubmitDisabled) return;

        onSubmit({
            payments,
            tendered: totals.tendered,
            remaining: totals.remaining,
            mode,
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next && !processing) onClose();
            }}
        >
            <DialogContent
                className={cn(
                    'max-h-[92vh] gap-0 overflow-hidden p-0',
                    maxWidthClass,
                )}
            >
                <div className="flex items-start gap-3 border-b border-border px-6 pt-6 pb-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Wallet size={19} />
                    </span>
                    <div className="min-w-0">
                        <DialogTitle className="text-[21px] leading-tight font-semibold tracking-tight">
                            {title}
                        </DialogTitle>
                        {subtitle && (
                            <DialogDescription className="mt-0.5 text-[13px]">
                                {subtitle}
                            </DialogDescription>
                        )}
                    </div>
                </div>

                <form onSubmit={handleSubmit}>
                    {headerExtra}
                    <div
                        className={cn(
                            'max-h-[calc(92vh-11.5rem)] overflow-y-auto',
                            layout === 'split' &&
                                'grid lg:grid-cols-[minmax(0,1fr)_320px]',
                        )}
                    >
                        <div className="min-w-0 space-y-4 p-5">
                            {heroExtra ? (
                                heroExtra(totals)
                            ) : (
                                <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/40 p-4">
                                    <div>
                                        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                            Balance due
                                        </p>
                                        <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight tabular">
                                            <span className="mr-1 text-[12px] font-medium text-muted-foreground">
                                                KSh
                                            </span>
                                            {formatMoney(amountDue)}
                                        </p>
                                    </div>
                                    {heroRight && (
                                        <div className="text-right text-[11px] text-muted-foreground">
                                            {heroRight(totals)}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-1 rounded-lg bg-secondary p-1">
                                <button
                                    type="button"
                                    onClick={() => chooseMode('single')}
                                    className={cn(
                                        'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md text-[12px] font-semibold transition-colors',
                                        mode === 'single'
                                            ? 'bg-card text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <DollarSign size={14} />
                                    Settle in full
                                </button>
                                <button
                                    type="button"
                                    onClick={() => chooseMode('split')}
                                    className={cn(
                                        'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md text-[12px] font-semibold transition-colors',
                                        mode === 'split'
                                            ? 'bg-card text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <Split size={14} />
                                    Split across methods
                                </button>
                            </div>

                            <div className="space-y-3">
                                {lines.map((line) => (
                                    <PaymentLineRow
                                        key={line.id}
                                        line={line}
                                        onChange={(updates) =>
                                            updateLine(line.id, updates)
                                        }
                                        onRemove={
                                            mode === 'split' && lines.length > 1
                                                ? () => removeLine(line.id)
                                                : undefined
                                        }
                                        creditLimit={creditLimit}
                                        isSingleMode={mode === 'single'}
                                        methods={methods}
                                        skin={skin}
                                        cardSimulated={cardSimulated}
                                        cardGateway={cardGateway}
                                        cardTerminal={cardTerminal}
                                    />
                                ))}
                            </div>

                            {mode === 'split' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={addLine}
                                    className="h-10 w-full rounded-lg border-dashed border-border text-[12px] font-semibold text-muted-foreground"
                                >
                                    <Plus size={14} />
                                    Add another payment method
                                </Button>
                            )}

                            <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3.5 py-2.5 text-[12px] text-muted-foreground">
                                <span className="flex items-center gap-1.5">
                                    <CalendarDays size={14} /> Payment date
                                </span>
                                <span className="font-medium text-foreground">
                                    {new Date().toLocaleDateString('en-KE', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                    })}
                                </span>
                            </div>

                            {footerHint && (
                                <p className="text-[11.5px] text-muted-foreground italic">
                                    {footerHint}
                                </p>
                            )}

                            {layout === 'stacked' && (
                                <div>
                                    <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Allocation
                                    </p>
                                    <div className="mt-2">
                                        <PaymentAllocation
                                            lines={lines}
                                            tendered={totals.tendered}
                                        />
                                    </div>
                                    <p className="mt-3 rounded-lg border border-border bg-card p-3 text-[11.5px] leading-relaxed text-muted-foreground">
                                        {asideNote}
                                    </p>
                                </div>
                            )}
                        </div>

                        {layout === 'split' && (
                            <aside className="min-w-0 border-t border-border bg-secondary/20 p-5 lg:border-t-0 lg:border-l">
                                {summaryTitle && (
                                    <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        {summaryTitle}
                                    </h3>
                                )}
                                <dl className="mt-2 space-y-2 text-[12px]">
                                    {rows.map((row) => (
                                        <div
                                            key={row.label}
                                            className="flex items-center justify-between"
                                        >
                                            <dt className="text-muted-foreground">
                                                {row.label}
                                            </dt>
                                            <dd
                                                className={cn(
                                                    'font-semibold tabular',
                                                    row.tone === 'primary' &&
                                                        'text-primary',
                                                )}
                                            >
                                                KSh{' '}
                                                {formatMoney(
                                                    row.value === 'tendered'
                                                        ? totals.tendered
                                                        : row.value,
                                                )}
                                            </dd>
                                        </div>
                                    ))}
                                    {rows.length > 0 && (
                                        <div className="flex items-center justify-between border-t border-border pt-2">
                                            <dt className="font-medium">
                                                {balanceLabel}
                                            </dt>
                                            <dd className="text-[17px] font-semibold tabular">
                                                KSh {formatMoney(balanceValue)}
                                            </dd>
                                        </div>
                                    )}
                                </dl>

                                <h3 className="mt-5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    Allocation
                                </h3>
                                <div className="mt-2">
                                    <PaymentAllocation
                                        lines={lines}
                                        tendered={totals.tendered}
                                    />
                                </div>

                                <p className="mt-5 rounded-lg border border-border bg-card p-3 text-[11px] leading-relaxed text-muted-foreground">
                                    {asideNote}
                                </p>
                            </aside>
                        )}
                    </div>

                    <div className="flex flex-col gap-3 border-t border-border bg-card px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-[12px] text-muted-foreground">
                            Tendering{' '}
                            <span className="font-semibold text-foreground tabular">
                                KSh {formatMoney(totals.tendered)}
                            </span>
                            {(totals.tendered > 0 || amountDue > 0) && (
                                <>
                                    {totals.isOverpaid ? (
                                        <>
                                            {' '}
                                            · change{' '}
                                            <span className="font-semibold text-primary tabular">
                                                KSh{' '}
                                                {formatMoney(
                                                    totals.remaining * -1,
                                                )}
                                            </span>
                                        </>
                                    ) : totals.isUnderpaid ? (
                                        <>
                                            {' '}
                                            ·{' '}
                                            <span className="font-semibold text-warning tabular">
                                                KSh{' '}
                                                {formatMoney(totals.remaining)}{' '}
                                                remaining
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            {' '}
                                            ·{' '}
                                            <span className="font-semibold text-primary">
                                                settled in full
                                            </span>
                                        </>
                                    )}
                                </>
                            )}
                        </p>

                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 rounded-lg border-border px-4"
                                onClick={onClose}
                                disabled={processing}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={isSubmitDisabled}
                                className={cn(
                                    'h-10 min-w-[168px] rounded-lg text-[13px] font-semibold',
                                    isSubmitDisabled &&
                                        'bg-muted text-muted-foreground',
                                )}
                            >
                                {processing && (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                )}
                                {label}
                            </Button>
                        </div>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
