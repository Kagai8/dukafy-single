import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { Button } from '@/components/ui/button';
import { formatQuantity, QUANTITY_STEP } from '@/lib/format';
import { formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    ClipboardList,
    EyeOff,
    Loader2,
    Printer,
    Save,
    XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

export interface CountLineRow {
    id: number;
    location: string;
    product: string;
    sku: string | null;
    counted_qty: number | null;
    counted_by: string | null;
    counted_by_id: number;
    counted_at: string | null;
    system_qty: number | null;
    current_qty: number | null;
    moved: boolean;
}

export interface CountDetailData {
    id: number;
    reference: string;
    scope: 'bin' | 'zone' | 'product';
    scope_label: string;
    status: 'open' | 'posted' | 'cancelled';
    notes: string | null;
    created_by: string | null;
    created_at: string | null;
    posted_by: string | null;
    posted_at: string | null;
    lines: CountLineRow[];
    summary: {
        lines: number;
        counted: number;
        blank: number;
        variation?: number;
        drifted?: number;
    };
    blind: boolean;
    self_counted_variance: boolean;
}

const statusTone: Record<CountDetailData['status'], string> = {
    open: 'border-primary/30 bg-primary/10 text-primary',
    posted: 'border-success/30 bg-success/10 text-success',
    cancelled: 'border-border bg-muted text-muted-foreground',
};

const statusLabel: Record<CountDetailData['status'], string> = {
    open: 'Open',
    posted: 'Posted',
    cancelled: 'Cancelled',
};

export function CountDetail({
    detail,
    performCounts,
    postCounts,
    onBack,
}: {
    detail: CountDetailData;
    performCounts: boolean;
    postCounts: boolean;
    onBack: () => void;
}) {
    const [values, setValues] = useState<Record<number, string>>({});
    const [saving, setSaving] = useState(false);
    const [posting, setPosting] = useState(false);
    const [confirmPost, setConfirmPost] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [confirmCancel, setConfirmCancel] = useState(false);

    const editable = detail.status === 'open' && performCounts;

    useEffect(() => {
        const next: Record<number, string> = {};

        detail.lines.forEach((line) => {
            next[line.id] =
                line.counted_qty === null ? '' : String(line.counted_qty);
        });

        setValues(next);
        // Re-seed only when the sheet identity changes; re-seeding on every
        // prop refresh would wipe digits typed while a visit is in flight.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [detail.id, detail.status]);

    const countedNow = useMemo(
        () =>
            detail.lines.filter(
                (line) => String(values[line.id] ?? '').trim() !== '',
            ).length,
        [detail.lines, values],
    );

    const blanks = detail.lines.length - countedNow;

    const dirty = useMemo(
        () =>
            detail.lines.some((line) => {
                const original =
                    line.counted_qty === null ? '' : String(line.counted_qty);

                return (values[line.id] ?? '') !== original;
            }),
        [detail.lines, values],
    );

    const pendingVariation = useMemo(() => {
        if (!postCounts) return null;

        return detail.lines.reduce((total, line) => {
            const raw = String(values[line.id] ?? '').trim();
            if (raw === '' || line.current_qty === null) return total;

            return total + (Number(raw) - line.current_qty);
        }, 0);
    }, [detail.lines, values, postCounts]);

    const save = () => {
        const lines = detail.lines.map((line) => {
            const raw = String(values[line.id] ?? '').trim();

            return {
                id: line.id,
                counted_qty: raw === '' ? null : Number(raw),
            };
        });

        const invalid = lines.find(
            (line) =>
                line.counted_qty !== null &&
                (!Number.isFinite(line.counted_qty) || line.counted_qty < 0),
        );

        if (invalid) {
            return toast.error('Counted quantities must be zero or more.');
        }

        setSaving(true);
        router.post(
            `/warehousing/counts/${detail.id}/lines`,
            { lines },
            {
                preserveScroll: true,
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not save the counted quantities.',
                    ),
                onFinish: () => setSaving(false),
            },
        );
    };

    const post = () => {
        setPosting(true);
        router.post(
            `/warehousing/counts/${detail.id}/post`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => setConfirmPost(false),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not post this count.',
                    ),
                onFinish: () => setPosting(false),
            },
        );
    };

    const cancel = () => {
        setCancelling(true);
        router.post(
            `/warehousing/counts/${detail.id}/cancel`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => setConfirmCancel(false),
                onFinish: () => setCancelling(false),
            },
        );
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <button
                        type="button"
                        onClick={onBack}
                        className="mb-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        All count sheets
                    </button>
                    <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
                        <span className="font-mono">{detail.reference}</span>
                        <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[detail.status]}`}
                        >
                            {statusLabel[detail.status]}
                        </span>
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                        {detail.scope_label} · {detail.summary.lines} line
                        {detail.summary.lines === 1 ? '' : 's'}
                        {detail.created_by
                            ? ` · opened by ${detail.created_by}`
                            : ''}
                        {detail.created_at
                            ? ` · ${formatDate(detail.created_at)}`
                            : ''}
                    </p>
                    {detail.notes && (
                        <p className="mt-1 max-w-[520px] text-[11px] text-muted-foreground">
                            {detail.notes}
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-[11.5px]"
                        onClick={() =>
                            window.open(
                                `/warehousing/counts/${detail.id}/sheet`,
                                '_blank',
                            )
                        }
                    >
                        <Printer className="h-3.5 w-3.5" />
                        Print sheet
                    </Button>
                    {detail.status === 'open' && performCounts && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 gap-1.5 text-[11.5px] text-destructive hover:text-destructive"
                            onClick={() => setConfirmCancel(true)}
                        >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                        </Button>
                    )}
                </div>
            </div>

            {detail.blind && detail.status === 'open' && (
                <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2 text-[11.5px] text-muted-foreground">
                    <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Blind count — expected quantities are hidden so the count
                    reflects only what is physically on the shelf. Enter zero
                    where a line should be empty.
                </p>
            )}

            {detail.status === 'open' && detail.self_counted_variance && (
                <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[11.5px] text-warning">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    You counted at least one variance on this sheet, so a
                    colleague with posting rights has to post it. Ask them to
                    review and post.
                </p>
            )}

            {detail.status === 'posted' && (
                <p className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-[11.5px] text-success">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Posted{detail.posted_by ? ` by ${detail.posted_by}` : ''}
                    {detail.posted_at
                        ? ` on ${formatDate(detail.posted_at)}`
                        : ''}
                    . Differences were written to the stock ledger.
                </p>
            )}

            {detail.status === 'cancelled' && (
                <p className="rounded-lg border border-border bg-muted/60 px-3 py-2 text-[11.5px] text-muted-foreground">
                    This sheet was cancelled — nothing was written to stock.
                </p>
            )}

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <ClipboardList className="h-4 w-4 text-primary" />
                        Counted quantities
                    </div>
                    <p className="text-[11.5px] text-muted-foreground">
                        {countedNow} of {detail.summary.lines} lines filled
                        {postCounts &&
                        pendingVariation !== null &&
                        pendingVariation !== 0
                            ? ` · net ${pendingVariation > 0 ? '+' : ''}${pendingVariation} vs current`
                            : ''}
                    </p>
                </div>

                <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-[12.5px]">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                <th className="px-3 py-2 font-semibold">
                                    Location
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Product
                                </th>
                                <th className="w-[130px] px-3 py-2 font-semibold">
                                    Counted
                                </th>
                                {postCounts && (
                                    <>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Expected
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Now
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Difference
                                        </th>
                                    </>
                                )}
                                {!postCounts && (
                                    <th className="px-3 py-2 font-semibold">
                                        Last counted
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {detail.lines.map((line) => {
                                const raw = String(
                                    values[line.id] ?? '',
                                ).trim();
                                const value = raw === '' ? null : Number(raw);
                                const baseline =
                                    detail.status === 'posted'
                                        ? line.system_qty
                                        : line.current_qty;
                                const diff =
                                    postCounts &&
                                    value !== null &&
                                    baseline !== null
                                        ? value - baseline
                                        : null;

                                return (
                                    <tr
                                        key={line.id}
                                        className="border-b border-border/60 last:border-0"
                                    >
                                        <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                                            {line.location}
                                        </td>
                                        <td className="px-3 py-2">
                                            <p className="font-medium text-foreground">
                                                {line.product}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {line.sku ?? 'No SKU'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2">
                                            <CountedInput
                                                value={values[line.id] ?? ''}
                                                disabled={!editable}
                                                onChange={(next) =>
                                                    setValues((current) => ({
                                                        ...current,
                                                        [line.id]: next,
                                                    }))
                                                }
                                            />
                                        </td>
                                        {postCounts && (
                                            <>
                                                <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                                                    {line.system_qty ?? '—'}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                    {line.current_qty !== null
                                                        ? formatQuantity(
                                                              line.current_qty,
                                                          )
                                                        : '—'}
                                                    {line.moved &&
                                                        detail.status ===
                                                            'open' && (
                                                            <span className="ml-1.5 rounded bg-warning/15 px-1 py-0.5 text-[9px] font-semibold text-warning">
                                                                moved
                                                            </span>
                                                        )}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <Difference value={diff} />
                                                </td>
                                            </>
                                        )}
                                        {!postCounts && (
                                            <td className="px-3 py-2 text-[11px] text-muted-foreground">
                                                {line.counted_at
                                                    ? `${formatDate(line.counted_at)}${line.counted_by ? ` · ${line.counted_by}` : ''}`
                                                    : '—'}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <ul className="divide-y divide-border md:hidden">
                    {detail.lines.map((line) => {
                        const raw = String(values[line.id] ?? '').trim();
                        const value = raw === '' ? null : Number(raw);
                        const baseline =
                            detail.status === 'posted'
                                ? line.system_qty
                                : line.current_qty;
                        const diff =
                            postCounts && value !== null && baseline !== null
                                ? value - baseline
                                : null;

                        return (
                            <li key={line.id} className="px-3 py-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                            {line.product}
                                        </p>
                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                            {line.location} ·{' '}
                                            {line.sku ?? 'No SKU'}
                                        </p>
                                    </div>
                                    <div className="w-[86px] shrink-0">
                                        <CountedInput
                                            value={values[line.id] ?? ''}
                                            disabled={!editable}
                                            onChange={(next) =>
                                                setValues((current) => ({
                                                    ...current,
                                                    [line.id]: next,
                                                }))
                                            }
                                        />
                                    </div>
                                </div>
                                {postCounts && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                                        <span>
                                            expected{' '}
                                            {line.system_qty !== null
                                                ? formatQuantity(
                                                      line.system_qty,
                                                  )
                                                : '—'}
                                        </span>
                                        <span>
                                            now{' '}
                                            {line.current_qty !== null
                                                ? formatQuantity(
                                                      line.current_qty,
                                                  )
                                                : '—'}
                                        </span>
                                        {line.moved &&
                                            detail.status === 'open' && (
                                                <span className="rounded bg-warning/15 px-1 py-0.5 font-semibold text-warning">
                                                    moved during count
                                                </span>
                                            )}
                                        <span className="ml-auto">
                                            <Difference value={diff} />
                                        </span>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
                    <p className="text-[11px] text-muted-foreground">
                        {detail.status === 'open'
                            ? `${blanks} line${blanks === 1 ? '' : 's'} still blank on the sheet.`
                            : 'This sheet is closed.'}
                    </p>
                    {detail.status === 'open' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {performCounts && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1.5 text-[11.5px]"
                                    disabled={saving || !dirty}
                                    onClick={save}
                                >
                                    {saving ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Save className="h-3.5 w-3.5" />
                                    )}
                                    Save counted
                                </Button>
                            )}
                            {postCounts && (
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 gap-1.5 text-[11.5px]"
                                    disabled={
                                        posting ||
                                        blanks > 0 ||
                                        detail.self_counted_variance
                                    }
                                    title={
                                        detail.self_counted_variance
                                            ? 'A colleague must post a sheet where you counted a variance.'
                                            : blanks > 0
                                              ? 'Count every line before posting.'
                                              : undefined
                                    }
                                    onClick={() => setConfirmPost(true)}
                                >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Post count
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </section>

            <ConfirmDialog
                open={confirmPost}
                onOpenChange={setConfirmPost}
                tone="default"
                title={`Post ${detail.reference}?`}
                description={
                    blanks > 0
                        ? `${blanks} line${blanks === 1 ? ' is' : 's are'} still blank. Count every line before posting.`
                        : `Each difference against current stock becomes a Cycle count movement in the ledger, and bins are set to the counted quantities. This cannot be undone.`
                }
                confirmLabel="Post count"
                cancelLabel="Keep reviewing"
                processing={posting}
                onConfirm={() => {
                    if (blanks > 0) return;
                    post();
                }}
            />

            <ConfirmDialog
                open={confirmCancel}
                onOpenChange={setConfirmCancel}
                title={`Cancel ${detail.reference}?`}
                description="The sheet is discarded and its lines stop counting toward the open workload. Nothing is written to stock."
                confirmLabel="Cancel count"
                cancelLabel="Keep counting"
                processing={cancelling}
                onConfirm={cancel}
            />
        </div>
    );
}

function CountedInput({
    value,
    disabled,
    onChange,
}: {
    value: string;
    disabled: boolean;
    onChange: (value: string) => void;
}) {
    return (
        <input
            type="number"
            inputMode="decimal"
            min={0}
            step={QUANTITY_STEP}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            placeholder="—"
            className="h-8 w-full rounded-md border border-border bg-background px-2 text-right text-[12.5px] tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted/60 disabled:text-muted-foreground"
        />
    );
}

function Difference({ value }: { value: number | null }) {
    if (value === null) {
        return <span className="text-[11px] text-muted-foreground">—</span>;
    }

    if (value === 0) {
        return (
            <span className="text-[11px] font-medium text-muted-foreground">
                matches
            </span>
        );
    }

    return (
        <span
            className={`text-[11.5px] font-semibold tabular-nums ${
                value > 0 ? 'text-success' : 'text-destructive'
            }`}
        >
            {value > 0 ? '+' : ''}
            {value}
        </span>
    );
}
