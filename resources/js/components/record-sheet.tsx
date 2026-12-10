import { StatusPill } from '@/components/ui/status-pill';
import { formatMoney, formatQuantity } from '@/lib/format';
import { ArrowRightLeft, Building2, UserRound } from 'lucide-react';
import type { ElementType } from 'react';

export interface RecordLine {
    name: string;
    meta?: string;
    qty: number;
    unitPrice: number;
    amount: number;
}

export interface RecordMeta {
    icon: ElementType;
    label: string;
    value: string;
}

export interface RecordTotal {
    label: string;
    value: number;
    strong?: boolean;
}

export interface RecordFact {
    label: string;
    value: string;
    tone?: 'default' | 'success' | 'danger';
}

export interface RecordSheetProps {
    reference: string;
    status: string;
    secondaryStatus?: string;
    tone?: 'success' | 'warning' | 'info' | 'danger' | 'neutral';
    amount?: number;
    amountCaption?: string;
    partyLabel: string;
    partyName: string;
    partyIcon?: ElementType;
    contextLabel?: string;
    contextValue?: string;
    contextIcon?: ElementType;
    meta?: RecordMeta[];
    lines?: RecordLine[];
    linesTitle?: string;
    totals?: RecordTotal[];
    facts?: RecordFact[];
    people?: { label: string; value: string }[];
    note?: string | null;
    noteTitle?: string;
}

const money = (value: number) => `KSh ${formatMoney(value)}`;

export function RecordSheet({
    reference,
    status,
    secondaryStatus,
    tone,
    amount,
    amountCaption = 'Total',
    partyLabel,
    partyName,
    partyIcon = UserRound,
    contextLabel,
    contextValue,
    contextIcon = Building2,
    meta = [],
    lines,
    linesTitle = 'Lines',
    totals = [],
    facts = [],
    people = [],
    note,
    noteTitle = 'Notes',
}: RecordSheetProps) {
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-foreground">
                    {reference}
                </span>
                <StatusPill status={status} tone={tone} />
                {secondaryStatus && <StatusPill status={secondaryStatus} />}
                <div className="ml-auto text-right">
                    {amount !== undefined && (
                        <>
                            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                {amountCaption}
                            </p>
                            <p className="text-[13px] font-semibold text-foreground tabular-nums">
                                {money(amount)}
                            </p>
                        </>
                    )}
                </div>
            </div>

            <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <Card icon={partyIcon} label={partyLabel} value={partyName} />
                {contextValue ? (
                    <>
                        <div className="flex items-center justify-center text-muted-foreground">
                            <ArrowRightLeft size={16} />
                        </div>
                        <Card
                            icon={contextIcon}
                            label={contextLabel ?? 'Branch'}
                            value={contextValue}
                        />
                    </>
                ) : (
                    <div className="hidden sm:block" />
                )}
            </div>

            {meta.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-3">
                    {meta.map((item) => (
                        <Card
                            key={item.label}
                            icon={item.icon}
                            label={item.label}
                            value={item.value}
                        />
                    ))}
                </div>
            )}

            {lines && lines.length > 0 && (
                <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        {linesTitle}
                    </h3>
                    <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                        <div className="divide-y divide-border/70">
                            {lines.map((line, index) => (
                                <div
                                    key={`${line.name}-${index}`}
                                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_110px_100px] sm:items-center"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                            {line.name}
                                        </p>
                                        {line.meta && (
                                            <p className="font-mono text-[11px] text-muted-foreground">
                                                {line.meta}
                                            </p>
                                        )}
                                        <p className="text-[11px] text-muted-foreground sm:hidden">
                                            {formatQuantity(line.qty)} ×{' '}
                                            {money(line.unitPrice)}
                                        </p>
                                    </div>
                                    <span className="hidden text-right text-[12px] text-muted-foreground tabular-nums sm:block">
                                        {formatQuantity(line.qty)} ×{' '}
                                        {money(line.unitPrice)}
                                    </span>
                                    <span className="text-right text-[12.5px] font-semibold text-foreground tabular-nums">
                                        {money(line.amount)}
                                    </span>
                                </div>
                            ))}
                        </div>
                        {totals.length > 0 && (
                            <div className="space-y-1 border-t border-border/70 bg-muted/30 px-3 py-2.5">
                                {totals.map((total) => (
                                    <div
                                        key={total.label}
                                        className="flex items-center justify-between gap-3 text-[12.5px]"
                                    >
                                        <span className="text-muted-foreground">
                                            {total.label}
                                        </span>
                                        <span
                                            className={
                                                total.strong
                                                    ? 'font-semibold text-foreground tabular-nums'
                                                    : 'text-foreground tabular-nums'
                                            }
                                        >
                                            {money(total.value)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </section>
            )}

            {(!lines || lines.length === 0) && totals.length > 0 && (
                <div className="rounded-xl border border-border/80 bg-muted/30 px-3 py-2.5">
                    {totals.map((total) => (
                        <div
                            key={total.label}
                            className="flex items-center justify-between gap-3 py-0.5 text-[12.5px]"
                        >
                            <span className="text-muted-foreground">
                                {total.label}
                            </span>
                            <span
                                className={
                                    total.strong
                                        ? 'font-semibold text-foreground tabular-nums'
                                        : 'text-foreground tabular-nums'
                                }
                            >
                                {money(total.value)}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            {facts.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                    {facts.map((fact) => (
                        <div
                            key={fact.label}
                            className="rounded-xl border border-border/80 bg-card px-3 py-2"
                        >
                            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                {fact.label}
                            </p>
                            <p
                                className={
                                    fact.tone === 'success'
                                        ? 'mt-0.5 truncate text-[12.5px] font-medium text-success'
                                        : fact.tone === 'danger'
                                          ? 'mt-0.5 truncate text-[12.5px] font-medium text-destructive'
                                          : 'mt-0.5 truncate text-[12.5px] text-foreground'
                                }
                            >
                                {fact.value}
                            </p>
                        </div>
                    ))}
                </div>
            )}

            {people.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-3">
                    {people.map((person) => (
                        <div
                            key={person.label}
                            className="rounded-xl border border-border/80 bg-card px-3 py-2"
                        >
                            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                {person.label}
                            </p>
                            <p className="mt-0.5 truncate text-[12.5px] text-foreground">
                                {person.value}
                            </p>
                        </div>
                    ))}
                </div>
            )}

            {note && (
                <div className="rounded-xl border border-border/80 bg-muted/30 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                        {noteTitle}
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed whitespace-pre-line text-foreground">
                        {note}
                    </p>
                </div>
            )}
        </div>
    );
}

function Card({
    icon: Icon,
    label,
    value,
}: {
    icon: ElementType;
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border border-border/80 bg-card px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                <Icon size={12} /> {label}
            </p>
            <p className="mt-0.5 truncate text-[13px] font-semibold text-foreground">
                {value}
            </p>
        </div>
    );
}
