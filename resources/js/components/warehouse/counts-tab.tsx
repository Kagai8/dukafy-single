import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    ClipboardList,
    Loader2,
    MapPin,
    PencilLine,
    Printer,
    ScrollText,
    XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CountDetail, type CountDetailData } from './count-detail';

export type CountSub = 'live' | 'history';

export interface CountRow {
    id: number;
    reference: string;
    scope: 'bin' | 'zone' | 'product';
    scope_label: string;
    status: 'open' | 'posted' | 'cancelled';
    lines: number;
    counted: number;
    created_at: string | null;
    created_by: string | null;
    posted_at: string | null;
    posted_by: string | null;
}

export interface CountScopeOption {
    id: number;
    path: string;
    name: string | null;
}

export interface CountScopes {
    zones: CountScopeOption[];
    bins: CountScopeOption[];
}

export interface CountSummary {
    open: number;
    awaiting: number;
    closed: number;
    last_posted: string | null;
}

export interface CountCan {
    viewCounts: boolean;
    performCounts: boolean;
    postCounts: boolean;
}

const statusTone: Record<CountRow['status'], string> = {
    open: 'border-primary/30 bg-primary/10 text-primary',
    posted: 'border-success/30 bg-success/10 text-success',
    cancelled: 'border-border bg-muted text-muted-foreground',
};

const statusLabel: Record<CountRow['status'], string> = {
    open: 'Open',
    posted: 'Posted',
    cancelled: 'Cancelled',
};

export function CountsTab({
    branchId,
    branchName,
    sub,
    counts,
    scopes,
    summary,
    can,
    detail,
}: {
    branchId: number;
    branchName: string;
    sub: CountSub;
    counts: CountRow[];
    scopes: CountScopes;
    summary: CountSummary;
    can: CountCan;
    detail: CountDetailData | null;
}) {
    const [creating, setCreating] = useState(false);
    const [scope, setScope] = useState<'product' | 'zone' | 'bin'>('product');
    const [locationId, setLocationId] = useState('');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const [cancelling, setCancelling] = useState<CountRow | null>(null);
    const [cancelSaving, setCancelSaving] = useState(false);

    const locationOptions = useMemo(
        () => (scope === 'zone' ? scopes.zones : scopes.bins),
        [scope, scopes],
    );

    const hasLocations = scopes.zones.length > 0 || scopes.bins.length > 0;

    const reset = () => {
        setScope('product');
        setLocationId('');
        setNotes('');
    };

    const openCreate = () => {
        reset();
        setCreating(true);
    };

    const submit = () => {
        if (scope !== 'product' && !locationId) {
            return toast.error(
                scope === 'zone'
                    ? 'Choose the zone to count.'
                    : 'Choose the bin to count.',
            );
        }

        setSaving(true);
        router.post(
            '/warehousing/counts',
            {
                branch_id: branchId,
                scope,
                warehouse_location_id:
                    scope === 'product' ? null : Number(locationId),
                notes: notes.trim() || null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCreating(false);
                    reset();
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not open this count sheet.',
                    ),
                onFinish: () => setSaving(false),
            },
        );
    };

    const confirmCancel = () => {
        if (!cancelling) return;

        setCancelSaving(true);
        router.post(
            `/warehousing/counts/${cancelling.id}/cancel`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => setCancelling(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not cancel this count.',
                    ),
                onFinish: () => setCancelSaving(false),
            },
        );
    };

    const print = (row: CountRow) =>
        window.open(`/warehousing/counts/${row.id}/sheet`, '_blank');

    const openSheet = (id: number) =>
        router.get(
            '/warehousing',
            { branch: branchId, tab: 'counts', sub, count: id },
            { preserveScroll: true, preserveState: true },
        );

    const backToList = () =>
        router.get(
            '/warehousing',
            { branch: branchId, tab: 'counts', sub },
            { preserveScroll: true, preserveState: true },
        );

    const goSub = (next: CountSub) => {
        if (next === sub) return;

        router.get(
            '/warehousing',
            { branch: branchId, tab: 'counts', sub: next },
            { preserveScroll: true, preserveState: true },
        );
    };

    if (detail) {
        return (
            <CountDetail
                detail={detail}
                performCounts={can.performCounts}
                postCounts={can.postCounts}
                onBack={backToList}
            />
        );
    }

    const isHistory = sub === 'history';
    const subTabs: {
        id: CountSub;
        label: string;
        hint: string;
        icon: typeof ClipboardList;
    }[] = [
        {
            id: 'live',
            label: 'Live counts',
            hint: 'Open sheets',
            icon: ClipboardList,
        },
        {
            id: 'history',
            label: 'Count history',
            hint: 'Read-only',
            icon: ScrollText,
        },
    ];

    return (
        <div className="flex flex-col gap-4">
            <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {subTabs.map((entry) => {
                    const Icon = entry.icon;
                    const active = entry.id === sub;

                    return (
                        <button
                            key={entry.id}
                            type="button"
                            onClick={() => goSub(entry.id)}
                            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all ${
                                active
                                    ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                    : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                            }`}
                        >
                            <Icon
                                size={15}
                                className={active ? 'text-primary' : ''}
                            />
                            {entry.label}
                            <span className="text-[10.5px] font-normal text-muted-foreground/80">
                                {entry.hint}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <SummaryCard
                    label="Open counts"
                    value={String(summary.open)}
                    hint={`${summary.open === 1 ? 'Sheet' : 'Sheets'} in progress`}
                    icon={<ClipboardList className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Lines to count"
                    value={String(summary.awaiting)}
                    hint="Still blank on open sheets"
                />
                <SummaryCard
                    label="Last posted"
                    value={
                        summary.last_posted
                            ? formatDate(summary.last_posted)
                            : '—'
                    }
                    hint={
                        summary.last_posted
                            ? 'Most recent reconciled count'
                            : 'Nothing posted yet'
                    }
                />
                <SummaryCard
                    label="Counting mode"
                    value="Blind"
                    hint="System quantities stay off the sheet"
                />
            </div>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
                    <div>
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            {isHistory ? (
                                <ScrollText className="h-4 w-4 text-primary" />
                            ) : (
                                <ClipboardList className="h-4 w-4 text-primary" />
                            )}
                            {isHistory
                                ? `Count history in ${branchName}`
                                : `Cycle counts in ${branchName}`}
                        </h2>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {isHistory
                                ? 'Posted and cancelled sheets, newest first — each one is the evidence of a count that closed.'
                                : 'Start a sheet for a bin, a zone or the whole branch, print it blind, then record what was actually found.'}
                        </p>
                    </div>
                    {!isHistory && can.performCounts && (
                        <Button
                            type="button"
                            size="sm"
                            className="h-8 gap-1.5 text-[11.5px]"
                            onClick={openCreate}
                        >
                            <ClipboardList className="h-3.5 w-3.5" />
                            New count
                        </Button>
                    )}
                </div>

                {counts.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            {isHistory ? (
                                <ScrollText className="h-5 w-5" />
                            ) : (
                                <ClipboardList className="h-5 w-5" />
                            )}
                        </span>
                        <p className="text-sm font-medium text-foreground">
                            {isHistory
                                ? 'No completed counts yet'
                                : 'No sheets open right now'}
                        </p>
                        <p className="max-w-[340px] text-[11.5px] text-muted-foreground">
                            {isHistory
                                ? 'Posted and cancelled sheets land here as read-only evidence, newest first.'
                                : 'Open a count for a bin, zone or the whole branch to print a blind sheet with every line to check.'}
                        </p>
                        {!isHistory && can.performCounts && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="mt-1 h-8 text-[11.5px]"
                                onClick={openCreate}
                            >
                                Start the first count
                            </Button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-[12.5px]">
                                <thead>
                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                        <th className="px-3 py-2 font-semibold">
                                            Sheet
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Scope
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Progress
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            {isHistory ? 'Closed' : 'Started'}
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {counts.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="border-b border-border/60 last:border-0"
                                        >
                                            <td className="px-3 py-2.5">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openSheet(row.id)
                                                    }
                                                    className="font-mono text-[11.5px] font-semibold text-foreground hover:text-primary hover:underline"
                                                >
                                                    {row.reference}
                                                </button>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.lines} line
                                                    {row.lines === 1 ? '' : 's'}
                                                    {row.created_by
                                                        ? ` · ${row.created_by}`
                                                        : ''}
                                                </p>
                                            </td>
                                            <td className="max-w-[220px] px-3 py-2.5">
                                                <p className="truncate text-foreground">
                                                    {row.scope_label}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <Progress
                                                    counted={row.counted}
                                                    lines={row.lines}
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="text-muted-foreground">
                                                    {isHistory
                                                        ? row.posted_at
                                                            ? formatDate(
                                                                  row.posted_at,
                                                              )
                                                            : row.created_at
                                                              ? formatDate(
                                                                    row.created_at,
                                                                )
                                                              : '—'
                                                        : row.created_at
                                                          ? formatDate(
                                                                row.created_at,
                                                            )
                                                          : '—'}
                                                </p>
                                                {isHistory && row.posted_by && (
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        by {row.posted_by}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <span
                                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[row.status]}`}
                                                >
                                                    {statusLabel[row.status]}
                                                </span>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 gap-1 px-2 text-[11px]"
                                                        onClick={() =>
                                                            openSheet(row.id)
                                                        }
                                                    >
                                                        <PencilLine className="h-3 w-3" />
                                                        {row.status ===
                                                            'open' &&
                                                        can.performCounts
                                                            ? 'Count'
                                                            : 'View'}
                                                    </Button>
                                                    {can.viewCounts && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            className="h-7 gap-1 px-2 text-[11px]"
                                                            onClick={() =>
                                                                print(row)
                                                            }
                                                        >
                                                            <Printer className="h-3 w-3" />
                                                            Print
                                                        </Button>
                                                    )}
                                                    {!isHistory &&
                                                        can.performCounts &&
                                                        row.status ===
                                                            'open' && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="ghost"
                                                                className="h-7 gap-1 px-2 text-[11px] text-destructive hover:text-destructive"
                                                                onClick={() =>
                                                                    setCancelling(
                                                                        row,
                                                                    )
                                                                }
                                                            >
                                                                <XCircle className="h-3 w-3" />
                                                                Cancel
                                                            </Button>
                                                        )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <ul className="divide-y divide-border md:hidden">
                            {counts.map((row) => (
                                <li key={row.id} className="px-3 py-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openSheet(row.id)
                                                }
                                                className="font-mono text-[11.5px] font-semibold text-foreground hover:text-primary hover:underline"
                                            >
                                                {row.reference}
                                            </button>
                                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                                                <MapPin className="h-3 w-3 shrink-0" />
                                                <span className="truncate">
                                                    {row.scope_label}
                                                </span>
                                            </p>
                                        </div>
                                        <span
                                            className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[row.status]}`}
                                        >
                                            {statusLabel[row.status]}
                                        </span>
                                    </div>
                                    <div className="mt-2">
                                        <Progress
                                            counted={row.counted}
                                            lines={row.lines}
                                        />
                                    </div>
                                    <div className="mt-2 flex items-center justify-between gap-2">
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {isHistory
                                                ? row.posted_at
                                                    ? formatDate(row.posted_at)
                                                    : row.created_at
                                                      ? formatDate(
                                                            row.created_at,
                                                        )
                                                      : '—'
                                                : row.created_at
                                                  ? formatDate(row.created_at)
                                                  : '—'}
                                            {isHistory && row.posted_by
                                                ? ` · by ${row.posted_by}`
                                                : !isHistory && row.created_by
                                                  ? ` · ${row.created_by}`
                                                  : ''}
                                        </p>
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-7 gap-1 px-2 text-[11px]"
                                                onClick={() =>
                                                    openSheet(row.id)
                                                }
                                            >
                                                {row.status === 'open' &&
                                                can.performCounts
                                                    ? 'Count'
                                                    : 'View'}
                                            </Button>
                                            {can.viewCounts && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 gap-1 px-2 text-[11px]"
                                                    onClick={() => print(row)}
                                                >
                                                    <Printer className="h-3 w-3" />
                                                    Print
                                                </Button>
                                            )}
                                            {!isHistory &&
                                                can.performCounts &&
                                                row.status === 'open' && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                                                        onClick={() =>
                                                            setCancelling(row)
                                                        }
                                                    >
                                                        Cancel
                                                    </Button>
                                                )}
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}

                {counts.length > 0 && (
                    <p className="border-t border-border px-4 py-2 text-[10.5px] text-muted-foreground">
                        {isHistory
                            ? `Showing the latest ${Math.min(25, counts.length)} closed sheet${counts.length === 1 ? '' : 's'} · read-only`
                            : `Showing ${counts.length} open sheet${counts.length === 1 ? '' : 's'} · posted counts write their differences to the stock ledger`}
                    </p>
                )}
            </section>

            <Dialog open={creating} onOpenChange={setCreating}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle>New cycle count</DialogTitle>
                        <DialogDescription>
                            Pick what to count. The sheet snapshots every line
                            holding stock in that scope, without showing the
                            system quantity.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Scope
                            <Select
                                value={scope}
                                onValueChange={(value) => {
                                    setScope(
                                        value as 'product' | 'zone' | 'bin',
                                    );
                                    setLocationId('');
                                }}
                            >
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="product">
                                        Whole branch · every product line
                                    </SelectItem>
                                    {scopes.zones.length > 0 && (
                                        <SelectItem value="zone">
                                            One zone · all bins inside
                                        </SelectItem>
                                    )}
                                    {scopes.bins.length > 0 && (
                                        <SelectItem value="bin">
                                            One bin
                                        </SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        </label>

                        {scope !== 'product' && (
                            <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                                {scope === 'zone' ? 'Zone' : 'Bin'}
                                <Select
                                    value={locationId}
                                    onValueChange={setLocationId}
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue
                                            placeholder={
                                                scope === 'zone'
                                                    ? 'Choose a zone'
                                                    : 'Choose a bin'
                                            }
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {locationOptions.map((option) => (
                                            <SelectItem
                                                key={option.id}
                                                value={String(option.id)}
                                            >
                                                {option.path}
                                                {option.name
                                                    ? ` · ${option.name}`
                                                    : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </label>
                        )}

                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Notes{' '}
                            <span className="text-muted-foreground">
                                (optional)
                            </span>
                            <Textarea
                                value={notes}
                                onChange={(event) =>
                                    setNotes(event.target.value)
                                }
                                rows={3}
                                maxLength={500}
                                placeholder="Who is counting, what prompted the count, anything the counter should know."
                            />
                        </label>

                        {!hasLocations && (
                            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
                                This branch has no zones or bins yet, so counts
                                cover the whole product list.
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCreating(false)}
                            disabled={saving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submit}
                            disabled={saving}
                            className="gap-1.5"
                        >
                            {saving && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            Open count sheet
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={cancelling !== null}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={`Cancel ${cancelling?.reference ?? 'this count'}?`}
                description="The sheet is discarded and its lines stop counting toward the open workload. Nothing is written to stock."
                confirmLabel="Cancel count"
                cancelLabel="Keep counting"
                processing={cancelSaving}
                onConfirm={confirmCancel}
            />
        </div>
    );
}

function Progress({ counted, lines }: { counted: number; lines: number }) {
    const percent =
        lines > 0 ? Math.min(100, Math.round((counted / lines) * 100)) : 0;

    return (
        <div className="flex items-center gap-2">
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${percent}%` }}
                />
            </div>
            <span className="text-[11px] text-muted-foreground tabular-nums">
                {counted}/{lines}
            </span>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    hint,
    icon,
}: {
    label: string;
    value: string;
    hint: string;
    icon?: React.ReactNode;
}) {
    return (
        <div className="card-surface p-3.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {label}
                </p>
                {icon && <span className="text-primary">{icon}</span>}
            </div>
            <p className="mt-1.5 truncate text-lg font-semibold text-foreground tabular-nums">
                {value}
            </p>
            <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
    );
}
