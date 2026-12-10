import { toast } from '@/components/custom-toast';
import { MpesaStatusDialog } from '@/components/payment/mpesa-status-dialog';
import {
    methodMeta,
    type MpesaMode,
    type PaymentLine,
    type PaymentMethodMeta,
} from '@/components/payment/types';
import { useEcrCharge } from '@/components/payment/use-ecr-charge';
import { useMpesaVerification } from '@/components/payment/use-mpesa-verification';
import { usePesapalCharge } from '@/components/payment/use-pesapal-charge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    AlertCircle,
    CheckCircle2,
    CreditCard,
    Lock,
    RefreshCw,
    Search,
    ShieldCheck,
    Sparkles,
    X,
} from 'lucide-react';
import React from 'react';

interface PaymentLineRowProps {
    line: PaymentLine;
    onChange: (updates: Partial<PaymentLine>) => void;
    onRemove?: () => void;
    creditLimit?: number;
    isSingleMode?: boolean;
    methods: PaymentMethodMeta[];
    skin?: 'finance' | 'terminal';
    cardSimulated?: boolean;
    cardGateway?: 'pesapal' | 'ecr' | null;
    cardTerminal?: {
        bridge_url?: string | null;
        bank_name?: string | null;
        terminal_id?: string | null;
        auth_mode?: 'simulated' | 'live';
    } | null;
}

const MPESA_MODES: MpesaMode[] = ['stk', 'c2b', 'manual'];
const CARD_BRANDS = ['Visa', 'Mastercard', 'Amex', 'Other'];

export function PaymentLineRow({
    line,
    onChange,
    onRemove,
    creditLimit = 0,
    isSingleMode,
    methods,
    skin = 'finance',
    cardSimulated = false,
    cardGateway = null,
    cardTerminal = null,
}: PaymentLineRowProps) {
    const verified = line.verified ?? false;
    const { status, error, push, verify, dismiss } = useMpesaVerification({
        line,
        onChange,
    });
    const {
        status: cardStatus,
        error: cardError,
        charge: chargeCard,
    } = usePesapalCharge({ line, onChange });
    const {
        status: ecrStatus,
        error: ecrError,
        charge: chargeEcr,
    } = useEcrCharge({ line, onChange, terminal: cardTerminal });

    const meta = methodMeta(line.method);
    const requiresRef = meta?.requiresRef ?? false;
    const isCreditLow =
        line.method === 'credit_limit' && Number(line.amount) > creditLimit;
    const compact = skin === 'terminal';

    const handleKeyDown = (event: React.KeyboardEvent) => {
        if (event.key === 'Enter') event.preventDefault();
    };

    const verifyCredit = () => {
        const amount = Number(line.amount);

        if (amount <= 0) {
            toast.error('Enter an amount first.');
            return;
        }

        if (amount > creditLimit) {
            toast.error(
                `Insufficient credit. Available: KSh ${formatMoney(creditLimit)}.`,
            );
            return;
        }

        onChange({ verified: true });
    };

    return (
        <div
            className={cn(
                'transition-all',
                verified
                    ? 'rounded-xl border border-primary/30 bg-primary/5 p-3.5 ring-1 ring-primary/20'
                    : isSingleMode
                      ? 'border-transparent p-0'
                      : 'rounded-xl border border-border bg-card p-3.5',
            )}
        >
            <MpesaStatusDialog
                status={status}
                error={error}
                onClose={dismiss}
            />

            <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                    {methods.map((method) => {
                        const isActive = line.method === method.id;
                        if (verified && !isActive) return null;

                        return (
                            <button
                                key={method.id}
                                type="button"
                                disabled={verified}
                                onClick={() => onChange({ method: method.id })}
                                className={cn(
                                    'flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors',
                                    isActive
                                        ? 'border-primary bg-card font-semibold text-primary shadow-sm ring-1 ring-primary/20'
                                        : 'border-border bg-card text-muted-foreground hover:bg-secondary/60',
                                    verified && 'cursor-default',
                                )}
                            >
                                <method.icon size={14} />
                                {method.label}
                                {verified && isActive && (
                                    <CheckCircle2
                                        size={13}
                                        className="ml-0.5"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {onRemove && !verified && (
                    <button
                        type="button"
                        onClick={onRemove}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        aria-label="Remove payment line"
                    >
                        <X size={15} />
                    </button>
                )}
                {verified && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold tracking-wide text-primary uppercase">
                        <Lock size={10} /> Verified
                    </span>
                )}
            </div>

            <div className="mt-3 space-y-1.5">
                <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Amount paid
                </span>
                <div className="relative">
                    <span className="absolute top-1/2 left-3 -translate-y-1/2 text-[12px] font-medium text-muted-foreground">
                        KSh
                    </span>
                    <Input
                        type="number"
                        min="0"
                        disabled={verified}
                        onKeyDown={handleKeyDown}
                        className={cn(
                            'rounded-lg border-border bg-card pl-11 font-semibold tabular focus-visible:ring-primary/30',
                            compact ? 'h-10 text-[14px]' : 'h-11 text-[15px]',
                            verified && 'bg-secondary/40 text-muted-foreground',
                        )}
                        value={line.amount}
                        onChange={(event) =>
                            onChange({ amount: event.target.value })
                        }
                        placeholder="0"
                    />
                </div>
                {line.method === 'credit_limit' && (
                    <p
                        className={cn(
                            'flex items-center gap-1.5 text-[11px]',
                            isCreditLow
                                ? 'font-semibold text-destructive'
                                : 'text-muted-foreground',
                        )}
                    >
                        <AlertCircle size={12} />
                        Available credit: KSh {formatMoney(creditLimit)}
                    </p>
                )}
            </div>

            {line.method === 'credit_limit' && !verified && (
                <Button
                    type="button"
                    size="sm"
                    onClick={verifyCredit}
                    className="mt-2.5 h-9 w-full rounded-lg text-[12px] font-semibold"
                >
                    <ShieldCheck size={14} />
                    Check limit &amp; verify
                </Button>
            )}

            {line.method === 'mpesa' && (
                <div
                    className={cn(
                        'mt-3 space-y-2.5',
                        !verified &&
                            'rounded-lg border border-border bg-secondary/30 p-3',
                    )}
                >
                    {!verified && (
                        <div className="flex gap-1 rounded-lg bg-card p-1">
                            {MPESA_MODES.map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    onClick={() =>
                                        onChange({ mpesaMode: mode })
                                    }
                                    className={cn(
                                        'h-8 flex-1 rounded-md text-[11px] font-semibold transition-colors',
                                        line.mpesaMode === mode
                                            ? 'bg-primary text-primary-foreground shadow-sm'
                                            : 'text-muted-foreground hover:bg-secondary/60',
                                    )}
                                >
                                    {mode === 'c2b'
                                        ? 'Paybill'
                                        : mode === 'stk'
                                          ? 'STK push'
                                          : 'Manual'}
                                </button>
                            ))}
                        </div>
                    )}

                    {line.mpesaMode === 'stk' && (
                        <div className="flex gap-2">
                            <Input
                                placeholder="2547XXXXXXXX"
                                value={line.mpesaPhone}
                                disabled={verified}
                                onKeyDown={handleKeyDown}
                                onChange={(event) =>
                                    onChange({ mpesaPhone: event.target.value })
                                }
                                className="h-10 rounded-lg border-border bg-card text-[12px]"
                            />
                            {!verified && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={push}
                                    disabled={
                                        status === 'sending' ||
                                        (line.mpesaPhone || '').length < 10
                                    }
                                    className="h-10 min-w-[86px] rounded-lg text-[12px] font-semibold"
                                >
                                    {status === 'sending' ? (
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        'Push'
                                    )}
                                </Button>
                            )}
                        </div>
                    )}

                    {(line.mpesaMode === 'c2b' ||
                        line.mpesaMode === 'manual') && (
                        <div className="rounded-lg border border-border bg-card p-2.5">
                            {line.mpesaMode === 'c2b' && (
                                <div className="mb-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                                    <span className="font-semibold">
                                        Customer pays via Paybill / Till
                                    </span>
                                    <span className="tabular">
                                        KSh {formatMoney(line.amount)}
                                    </span>
                                </div>
                            )}

                            {!verified ? (
                                <div className="flex gap-2">
                                    <Input
                                        placeholder="Customer phone"
                                        value={line.mpesaPhone}
                                        onKeyDown={handleKeyDown}
                                        onChange={(event) =>
                                            onChange({
                                                mpesaPhone: event.target.value,
                                            })
                                        }
                                        className="h-10 rounded-lg border-border bg-card text-[12px]"
                                    />
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        onClick={verify}
                                        className="h-10 rounded-lg border-border px-2.5 text-[11px] font-semibold whitespace-nowrap"
                                    >
                                        <Search size={13} />
                                        Find payment
                                    </Button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1.5 font-mono text-[12px] text-primary">
                                    <CheckCircle2 size={13} />
                                    {line.transaction_ref}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {line.method === 'card' && cardGateway === 'pesapal' && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-border bg-secondary/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Automatic card payment
                        </span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            Pesapal
                        </span>
                    </div>

                    {line.verified ? (
                        <div className="flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1.5 font-mono text-[12px] text-primary">
                            <CheckCircle2 size={13} />
                            {line.transaction_ref}
                        </div>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            onClick={chargeCard}
                            disabled={
                                cardStatus === 'creating' ||
                                cardStatus === 'waiting'
                            }
                            className="h-10 w-full rounded-lg text-[12px] font-semibold"
                        >
                            {cardStatus === 'creating' ||
                            cardStatus === 'waiting' ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <CreditCard size={14} />
                            )}
                            {cardStatus === 'creating'
                                ? 'Opening Pesapal…'
                                : cardStatus === 'waiting'
                                  ? 'Waiting for the card…'
                                  : cardStatus === 'failed'
                                    ? 'Try again on Pesapal'
                                    : `Charge KSh ${formatMoney(
                                          Number(line.amount) || 0,
                                      )} on Pesapal`}
                        </Button>
                    )}

                    {cardError && !line.verified && (
                        <p className="text-[11px] font-medium text-destructive">
                            {cardError}
                        </p>
                    )}

                    {!line.verified && (
                        <p className="text-[10.5px] leading-snug text-muted-foreground">
                            Opens Pesapal’s secure page in a new tab. The till
                            confirms automatically once the card is charged;
                            keep this window open.
                        </p>
                    )}
                </div>
            )}

            {line.method === 'card' && cardGateway === 'ecr' && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-border bg-secondary/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Bank terminal
                        </span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            {cardTerminal?.bank_name || 'ECR'}
                            {cardTerminal?.auth_mode === 'live'
                                ? ''
                                : ' · simulated'}
                        </span>
                    </div>

                    {line.verified ? (
                        <div className="space-y-1.5">
                            <div className="flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1.5 font-mono text-[12px] text-primary">
                                <CheckCircle2 size={13} />
                                {line.transaction_ref || 'Approved'}
                            </div>
                            <p className="text-[10.5px] text-muted-foreground">
                                Approval {line.cardAuthCode || '—'}
                                {line.cardLastFour
                                    ? ` · ${line.cardBrand ?? 'Card'} •••• ${line.cardLastFour}`
                                    : ''}
                            </p>
                        </div>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            onClick={chargeEcr}
                            disabled={
                                ecrStatus === 'sending' ||
                                ecrStatus === 'waiting'
                            }
                            className="h-10 w-full rounded-lg text-[12px] font-semibold"
                        >
                            {ecrStatus === 'sending' ||
                            ecrStatus === 'waiting' ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <CreditCard size={14} />
                            )}
                            {ecrStatus === 'sending'
                                ? 'Sending to the terminal…'
                                : ecrStatus === 'waiting'
                                  ? 'Waiting for the card…'
                                  : `Charge KSh ${formatMoney(
                                        Number(line.amount) || 0,
                                    )} on the terminal`}
                        </Button>
                    )}

                    {ecrError && !line.verified && (
                        <p className="text-[11px] font-medium text-destructive">
                            {ecrError}
                        </p>
                    )}

                    {!line.verified && (
                        <p className="text-[10.5px] leading-snug text-muted-foreground">
                            The amount goes to the PDQ through the local bridge;
                            the customer pays on the terminal and the till fills
                            in the approval
                            {cardTerminal?.terminal_id
                                ? ` for terminal ${cardTerminal.terminal_id}`
                                : ''}
                            .
                        </p>
                    )}
                </div>
            )}

            {line.method === 'card' &&
                cardGateway !== 'pesapal' &&
                cardGateway !== 'ecr' && (
                    <div className="mt-3 space-y-2.5 rounded-lg border border-border bg-secondary/30 p-3">
                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1.5">
                                <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    Card
                                </span>
                                <Select
                                    value={line.cardBrand ?? 'Visa'}
                                    onValueChange={(value) =>
                                        onChange({ cardBrand: value })
                                    }
                                >
                                    <SelectTrigger className="h-10 w-full rounded-lg border-border bg-card text-[12px]">
                                        <SelectValue placeholder="Brand" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {CARD_BRANDS.map((brand) => (
                                            <SelectItem
                                                key={brand}
                                                value={brand}
                                            >
                                                {brand}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    Last 4 digits
                                </span>
                                <Input
                                    inputMode="numeric"
                                    maxLength={4}
                                    placeholder="1234"
                                    value={line.cardLastFour ?? ''}
                                    onKeyDown={handleKeyDown}
                                    onChange={(event) =>
                                        onChange({
                                            cardLastFour: event.target.value
                                                .replace(/\D/g, '')
                                                .slice(0, 4),
                                        })
                                    }
                                    className="h-10 rounded-lg border-border bg-card font-mono text-[13px] tracking-widest"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Approval code
                            </span>
                            <Input
                                placeholder="From the bank terminal or SMS"
                                value={line.cardAuthCode ?? ''}
                                onKeyDown={handleKeyDown}
                                onChange={(event) =>
                                    onChange({
                                        cardAuthCode: event.target.value,
                                    })
                                }
                                className="h-10 rounded-lg border-border bg-card font-mono text-[12px]"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <p className="text-[10.5px] leading-snug text-muted-foreground">
                                Any bank — record what the terminal or bank app
                                approved.
                            </p>
                            {cardSimulated && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onChange({
                                            cardLastFour:
                                                (line.cardLastFour ?? '')
                                                    .length === 4
                                                    ? line.cardLastFour
                                                    : String(
                                                          Math.floor(
                                                              1000 +
                                                                  Math.random() *
                                                                      9000,
                                                          ),
                                                      ),
                                            cardAuthCode: `TEST-${Math.random()
                                                .toString(36)
                                                .slice(2, 8)
                                                .toUpperCase()}`,
                                        })
                                    }
                                    className="flex shrink-0 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1.5 text-[10.5px] font-semibold text-primary transition-colors hover:bg-primary/15"
                                >
                                    <Sparkles size={11} />
                                    Test approval
                                </button>
                            )}
                        </div>
                    </div>
                )}

            {line.method !== 'mpesa' &&
                line.method !== 'card' &&
                requiresRef && (
                    <div className="mt-3 space-y-1.5">
                        <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Reference / code
                        </span>
                        <Input
                            placeholder="Transaction reference"
                            value={line.transaction_ref}
                            disabled={verified}
                            onKeyDown={handleKeyDown}
                            onChange={(event) =>
                                onChange({
                                    transaction_ref: event.target.value,
                                })
                            }
                            className="h-11 rounded-lg border-border bg-card text-[13px]"
                        />
                    </div>
                )}
        </div>
    );
}
