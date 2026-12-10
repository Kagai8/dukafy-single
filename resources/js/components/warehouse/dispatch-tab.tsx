import { toast } from '@/components/custom-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RichCombobox } from '@/components/ui/rich-combobox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatQuantity, QUANTITY_STEP } from '@/lib/format';
import { cn, formatAmount, formatCurrency, formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    ArrowLeftRight,
    CalendarClock,
    ClipboardList,
    History,
    Package,
    PackageCheck,
    Plus,
    Printer,
    ScrollText,
    Send,
    Trash2,
    Truck,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';
import { SearchField } from './search-field';
import type { Paginated } from './types';

export interface DispatchLine {
    id: number;
    product: string;
    sku: string | null;
    quantity: number;
}

export interface DispatchPickLine {
    id: number;
    product: string;
    sku: string | null;
    location: string | null;
    quantity: number;
    picked_quantity: number | null;
}

export interface DispatchRow {
    id: number;
    reference: string;
    status: string;
    bucket: 'waiting' | 'ready' | 'road' | 'delivered' | 'closed';
    approved_status: string;
    items_count: number;
    destination: string;
    carrier: string | null;
    tracking: string | null;
    scheduled: string | null;
    overdue: boolean;
    days: number;
    delivery_type: 'internal' | 'external' | null;
    vehicle: string | null;
    driver: string | null;
    cost: number | null;
    cost_source: 'carrier' | 'fuel' | null;
    cost_paid: boolean;
    cost_timing: string | null;
    cost_timing_label: string | null;
    cost_date: string | null;
    created_at: string | null;
    approved_at: string | null;
    received_at: string | null;
    items: DispatchLine[];
    notes: string | null;
    picked_at: string | null;
    picked_by: string | null;
    packed_at: string | null;
    packed_by: string | null;
    pick_lines: DispatchPickLine[];
    pack: { boxes: number; sealed: boolean; notes: string | null } | null;
}

export interface DispatchOperator {
    destinationBranches: { id: number; name: string; code: string | null }[];
    products: {
        id: number;
        name: string;
        sku: string | null;
        on_hand: number;
    }[];
    vehicles: { id: number; name: string; driver_today: string | null }[];
}

export interface DispatchCounts {
    all: number;
    waiting: number;
    ready: number;
    road: number;
}

export interface DispatchStats {
    queue: number;
    ready: number;
    road: number;
    overdue: number;
    completed: number;
}

export interface DispatchHistoryCounts {
    all: number;
    delivered: number;
    closed: number;
}

export interface DispatchHistoryStats {
    delivered: number;
    closed: number;
    loads: number;
    spend: number;
}

export type DispatchSub = 'center' | 'history';

interface DispatchTabProps {
    sub: DispatchSub;
    branchId: number;
    branchName: string;
    dispatch: Paginated<DispatchRow> | null;
    counts: DispatchCounts | null;
    stats: DispatchStats | null;
    history: Paginated<DispatchRow> | null;
    historyCounts: DispatchHistoryCounts | null;
    historyStats: DispatchHistoryStats | null;
    status: string | null;
    operator: DispatchOperator | null;
    can: {
        sendTransfers: boolean;
        updateDispatchCost: boolean;
        printTransfers: boolean;
        pickPack: boolean;
    };
    dateFrom: string | null;
    dateTo: string | null;
}

interface DispatchCenterProps {
    branchId: number;
    branchName: string;
    dispatch: Paginated<DispatchRow>;
    counts: DispatchCounts;
    stats: DispatchStats;
    status: string | null;
    operator: DispatchOperator;
    can: DispatchTabProps['can'];
    dateFrom: string | null;
    dateTo: string | null;
}

interface DispatchHistoryProps {
    branchId: number;
    branchName: string;
    history: Paginated<DispatchRow>;
    counts: DispatchHistoryCounts;
    stats: DispatchHistoryStats;
    status: string | null;
    can: DispatchTabProps['can'];
    dateFrom: string | null;
    dateTo: string | null;
}

type Filter = 'all' | 'waiting' | 'ready' | 'road';
type HistoryFilter = 'all' | 'delivered' | 'closed';

const todayIso = () => new Date().toLocaleDateString('en-CA');

const statusMeta = (
    row: DispatchRow,
): {
    label: string;
    variant: 'default' | 'outline' | 'secondary';
    className?: string;
} => {
    switch (row.status) {
        case 'draft':
            return { label: 'Draft', variant: 'outline' };
        case 'initiated':
            return { label: 'Awaiting approval', variant: 'outline' };
        case 'accepted':
            return { label: 'Ready to send', variant: 'default' };
        case 'sent':
            return { label: 'On the road', variant: 'secondary' };
        case 'received':
            return { label: 'Delivered', variant: 'default' };
        case 'denied':
        case 'rejected':
            return {
                label: 'Denied',
                variant: 'outline',
                className: 'text-destructive',
            };
        case 'cancelled':
            return {
                label: 'Cancelled',
                variant: 'outline',
                className: 'text-muted-foreground',
            };
        default:
            return { label: row.status, variant: 'outline' };
    }
};

export function DispatchTab({
    sub,
    branchId,
    branchName,
    dispatch,
    counts,
    stats,
    history,
    historyCounts,
    historyStats,
    status,
    operator,
    can,
    dateFrom,
    dateTo,
}: DispatchTabProps) {
    const subTabs: {
        id: DispatchSub;
        label: string;
        hint: string;
        icon: typeof Truck;
    }[] = [
        {
            id: 'center',
            label: 'Dispatch centre',
            hint: 'Live loads',
            icon: ArrowLeftRight,
        },
        {
            id: 'history',
            label: 'Dispatch history',
            hint: 'Finished loads',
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
                            onClick={() =>
                                !active &&
                                router.get(
                                    '/warehousing',
                                    {
                                        tab: 'dispatch',
                                        sub: entry.id,
                                        branch: branchId,
                                        date_from: dateFrom || undefined,
                                        date_to: dateTo || undefined,
                                    },
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                )
                            }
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

            {sub === 'history'
                ? history &&
                  historyCounts &&
                  historyStats && (
                      <DispatchHistory
                          branchId={branchId}
                          branchName={branchName}
                          history={history}
                          counts={historyCounts}
                          stats={historyStats}
                          status={status}
                          can={can}
                          dateFrom={dateFrom}
                          dateTo={dateTo}
                      />
                  )
                : dispatch &&
                  counts &&
                  stats &&
                  operator && (
                      <DispatchCenter
                          branchId={branchId}
                          branchName={branchName}
                          dispatch={dispatch}
                          counts={counts}
                          stats={stats}
                          status={status}
                          operator={operator}
                          can={can}
                          dateFrom={dateFrom}
                          dateTo={dateTo}
                      />
                  )}
        </div>
    );
}

function DispatchCenter({
    branchId,
    branchName,
    dispatch,
    counts,
    stats,
    status,
    operator,
    can,
    dateFrom,
    dateTo,
}: DispatchCenterProps) {
    const [search, setSearch] = useState('');
    const [detail, setDetail] = useState<DispatchRow | null>(null);
    const [fromDate, setFromDate] = useState(dateFrom ?? '');
    const [toDate, setToDate] = useState(dateTo ?? '');
    const [selected, setSelected] = useState<number[]>([]);

    const [newOpen, setNewOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [newForm, setNewForm] = useState<{
        destination: string;
        date: string;
        notes: string;
        items: { productId: string; quantity: string }[];
    }>({
        destination: '',
        date: todayIso(),
        notes: '',
        items: [{ productId: '', quantity: '' }],
    });

    const [sendTarget, setSendTarget] = useState<DispatchRow | null>(null);
    const [sending, setSending] = useState(false);
    const [sendForm, setSendForm] = useState({
        deliveryType: 'internal' as 'internal' | 'external',
        vehicleId: '',
        carrier: '',
        contact: '',
        tracking: '',
        date: todayIso(),
        cost: '',
        timing: '',
        paid: false,
    });

    const [costTarget, setCostTarget] = useState<DispatchRow | null>(null);
    const [costAmount, setCostAmount] = useState('');
    const [costTiming, setCostTiming] = useState('');
    const [costPaid, setCostPaid] = useState(false);
    const [savingCost, setSavingCost] = useState(false);

    const [pickTarget, setPickTarget] = useState<DispatchRow | null>(null);
    const [pickQtys, setPickQtys] = useState<Record<number, string>>({});
    const [pickBusy, setPickBusy] = useState(false);
    const [packTarget, setPackTarget] = useState<DispatchRow | null>(null);
    const [packBoxes, setPackBoxes] = useState('1');
    const [packSealed, setPackSealed] = useState(false);
    const [packNotes, setPackNotes] = useState('');
    const [packing, setPacking] = useState(false);

    const rows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return dispatch.data.filter((row) => {
            if (term === '') return true;

            return `${row.reference} ${row.destination} ${row.carrier ?? ''} ${row.vehicle ?? ''}`
                .toLowerCase()
                .includes(term);
        });
    }, [dispatch.data, search]);

    useEffect(() => {
        setSelected([]);
    }, [dispatch.current_page]);

    useEffect(() => {
        setFromDate(dateFrom ?? '');
        setToDate(dateTo ?? '');
    }, [dateFrom, dateTo]);

    const dated = Boolean(fromDate || toDate);

    const visit = (
        next: { from?: string; to?: string; status?: string | null } = {},
    ) => {
        const nextStatus = next.status !== undefined ? next.status : status;

        router.get(
            '/warehousing',
            {
                tab: 'dispatch',
                sub: 'center',
                branch: branchId,
                date_from: (next.from ?? fromDate) || undefined,
                date_to: (next.to ?? toDate) || undefined,
                status: nextStatus || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const clearDates = () => {
        setFromDate('');
        setToDate('');
        visit({ from: '', to: '' });
    };

    const visibleIds = rows.map((row) => row.id);
    const allSelected =
        visibleIds.length > 0 &&
        visibleIds.every((id) => selected.includes(id));

    const toggleSelected = (id: number) =>
        setSelected((current) =>
            current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
        );

    const toggleAll = () =>
        setSelected(allSelected ? [] : [...new Set(visibleIds)]);

    const printDispatch = (id: number) =>
        window.open(route('stock-transfers.export.pdf.single', id), '_blank');

    const printSelected = () => {
        if (selected.length === 0) return;

        window.open(
            route('stock-transfers.bulk-export.pdf', {
                ids: selected.join(','),
            }),
            '_blank',
        );
    };

    const openNew = () => {
        setNewForm({
            destination: '',
            date: todayIso(),
            notes: '',
            items: [{ productId: '', quantity: '' }],
        });
        setNewOpen(true);
    };

    const patchNewLine = (
        index: number,
        patch: Partial<{ productId: string; quantity: string }>,
    ) =>
        setNewForm((form) => ({
            ...form,
            items: form.items.map((line, position) =>
                position === index ? { ...line, ...patch } : line,
            ),
        }));

    const productById = useMemo(
        () =>
            new Map(
                operator.products.map((product) => [
                    String(product.id),
                    product,
                ]),
            ),
        [operator.products],
    );

    const stockIssue = useMemo(() => {
        const totals = new Map<string, number>();

        newForm.items.forEach((line) => {
            if (!line.productId) {
                return;
            }

            totals.set(
                line.productId,
                (totals.get(line.productId) ?? 0) +
                    (Number(line.quantity) || 0),
            );
        });

        for (const [id, requested] of totals) {
            const product = productById.get(id);

            if (product && requested > product.on_hand) {
                return {
                    name: product.name,
                    onHand: product.on_hand,
                    requested,
                };
            }
        }

        return null;
    }, [newForm.items, productById]);

    const submitNew = () => {
        const items = newForm.items.filter(
            (line) => line.productId && Number(line.quantity) > 0,
        );

        if (!newForm.destination) {
            toast.error('Pick the branch this load is going to.');
            return;
        }

        if (items.length === 0) {
            toast.error('Add at least one product and quantity.');
            return;
        }

        if (stockIssue) {
            toast.error(
                `Only ${stockIssue.onHand} unit(s) of ${stockIssue.name} are on hand in ${branchName}.`,
            );
            return;
        }

        router.post(
            '/stock-transfers',
            {
                source_branch_id: branchId,
                destination_branch_id: Number(newForm.destination),
                transfer_date: newForm.date,
                notes: newForm.notes.trim() || null,
                items: items.map((line) => ({
                    product_id: Number(line.productId),
                    quantity: Number(line.quantity),
                })),
                auto_approve: true,
                from_warehousing: true,
            },
            {
                preserveScroll: true,
                onStart: () => setCreating(true),
                onFinish: () => setCreating(false),
                onSuccess: () => setNewOpen(false),
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not create the dispatch.',
                    ),
            },
        );
    };

    const openSend = (row: DispatchRow) => {
        setSendTarget(row);
        setSendForm({
            deliveryType: row.delivery_type ?? 'internal',
            vehicleId: '',
            carrier: row.carrier ?? '',
            contact: '',
            tracking: row.tracking ?? '',
            date: row.scheduled ?? row.cost_date ?? todayIso(),
            cost: '',
            timing: '',
            paid: false,
        });
    };

    const submitSend = () => {
        if (!sendTarget) return;

        const internal = sendForm.deliveryType === 'internal';
        const cost = sendForm.cost.trim() === '' ? null : Number(sendForm.cost);

        if (internal && !sendForm.vehicleId) {
            toast.error('Pick the fleet vehicle making the run.');
            return;
        }

        if (!internal && !sendForm.carrier.trim()) {
            toast.error('Enter the carrier taking this load.');
            return;
        }

        if (!internal && cost !== null && cost > 0 && !sendForm.timing) {
            toast.error('Choose when the carrier is paid.');
            return;
        }

        router.post(
            `/stock-transfers/${sendTarget.id}/send`,
            {
                delivery_type: sendForm.deliveryType,
                assigned_to_user_id: null,
                vehicle_id: internal ? Number(sendForm.vehicleId) : null,
                carrier_name: internal ? null : sendForm.carrier.trim(),
                contact_number:
                    internal || !sendForm.contact.trim()
                        ? null
                        : sendForm.contact.trim(),
                tracking_reference:
                    internal || !sendForm.tracking.trim()
                        ? null
                        : sendForm.tracking.trim(),
                delivery_time: sendForm.date || null,
                delivery_cost: internal ? null : cost,
                delivery_cost_paid: internal ? false : sendForm.paid,
                delivery_payment_timing:
                    internal || cost === null || cost <= 0
                        ? null
                        : sendForm.timing,
            },
            {
                preserveScroll: true,
                onStart: () => setSending(true),
                onFinish: () => setSending(false),
                onSuccess: () => {
                    setSendTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not send this dispatch.',
                    ),
            },
        );
    };

    const openCost = (row: DispatchRow) => {
        setCostTarget(row);
        setCostAmount(row.cost === null ? '' : String(row.cost));
        setCostTiming(row.cost_timing ?? '');
        setCostPaid(row.cost_paid);
    };

    const saveCost = () => {
        if (!costTarget) return;

        router.post(
            `/stock-transfers/${costTarget.id}/delivery-cost`,
            {
                delivery_cost:
                    costAmount.trim() === '' ? null : Number(costAmount),
                delivery_payment_timing: costTiming || null,
                delivery_cost_paid: costPaid,
            },
            {
                preserveScroll: true,
                onStart: () => setSavingCost(true),
                onFinish: () => setSavingCost(false),
                onSuccess: () => {
                    toast.success('Delivery cost updated.');
                    setCostTarget(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not update the delivery cost.',
                    ),
            },
        );
    };

    const costLabel = (row: DispatchRow) =>
        row.cost === null ? '—' : formatCurrency(row.cost);

    // Dialogs post and Inertia refreshes `dispatch`; re-read the row so the
    // dialog shows the freshly generated lines without closing.
    const liveRow = (row: DispatchRow | null) =>
        row
            ? (dispatch.data.find((entry) => entry.id === row.id) ?? row)
            : null;
    const pickRow = liveRow(pickTarget);
    const packRow = liveRow(packTarget);

    const openPick = (row: DispatchRow) => {
        setPickTarget(row);
        setPickQtys({});
    };

    const buildPickList = (regenerate: boolean) => {
        if (!pickTarget) return;

        router.post(
            route('warehousing.dispatch.pick', pickTarget.id),
            { regenerate },
            {
                preserveScroll: true,
                onStart: () => setPickBusy(true),
                onFinish: () => setPickBusy(false),
                onSuccess: () => setPickQtys({}),
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not build the pick list.',
                    ),
            },
        );
    };

    const confirmPicks = () => {
        const row = liveRow(pickTarget);
        if (!pickTarget || !row) return;

        if (row.pick_lines.length === 0) {
            toast.error('Build the pick list first.');
            return;
        }

        const lines = row.pick_lines.map((line) => ({
            id: line.id,
            picked_quantity: Number(pickQtys[line.id] ?? line.quantity),
        }));

        if (
            lines.some(
                (line) =>
                    !Number.isFinite(line.picked_quantity) ||
                    line.picked_quantity < 0,
            )
        ) {
            toast.error('Enter the units pulled for every line.');
            return;
        }

        const over = row.pick_lines.filter(
            (line, index) => lines[index].picked_quantity > line.quantity,
        );

        if (over.length > 0) {
            toast.error(
                `${over[0].product} has ${formatQuantity(over[0].quantity)} on the list — you cannot pull more than that.`,
            );
            return;
        }

        router.post(
            route('warehousing.dispatch.pick.confirm', pickTarget.id),
            { lines },
            {
                preserveScroll: true,
                onStart: () => setPickBusy(true),
                onFinish: () => setPickBusy(false),
                onSuccess: () => {
                    setPickTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not confirm the picks.',
                    ),
            },
        );
    };

    const openPack = (row: DispatchRow) => {
        setPackTarget(row);
        setPackBoxes(String(row.pack?.boxes ?? 1));
        setPackSealed(false);
        setPackNotes('');
    };

    const submitPack = () => {
        if (!packTarget) return;

        const boxes = Number(packBoxes);

        if (!Number.isInteger(boxes) || boxes < 1) {
            toast.error('Enter how many packages this load made up.');
            return;
        }

        if (!packSealed) {
            toast.error('Seal every package before packing is complete.');
            return;
        }

        router.post(
            route('warehousing.dispatch.pack', packTarget.id),
            { boxes, sealed: packSealed, notes: packNotes.trim() || null },
            {
                preserveScroll: true,
                onStart: () => setPacking(true),
                onFinish: () => setPacking(false),
                onSuccess: () => {
                    setPackTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ?? 'Could not pack this load.',
                    ),
            },
        );
    };

    const filters: { id: Filter; label: string; count: number }[] = [
        { id: 'all', label: 'All', count: counts.all },
        { id: 'waiting', label: 'Waiting', count: counts.waiting },
        { id: 'ready', label: 'Ready', count: counts.ready },
        { id: 'road', label: 'On the road', count: counts.road },
    ];

    return (
        <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                <MiniStat
                    label="In the queue"
                    value={stats.queue}
                    icon={ArrowLeftRight}
                />
                <MiniStat
                    label="Ready to send"
                    value={stats.ready}
                    icon={Package}
                />
                <MiniStat label="On the road" value={stats.road} icon={Truck} />
                <MiniStat
                    label="Overdue"
                    value={stats.overdue}
                    icon={CalendarClock}
                    tone={stats.overdue > 0 ? 'danger' : undefined}
                />
                <MiniStat
                    label="Finished · 30d"
                    value={stats.completed}
                    icon={History}
                    hint="Open Dispatch history"
                    onClick={() =>
                        router.get(
                            '/warehousing',
                            {
                                tab: 'dispatch',
                                sub: 'history',
                                branch: branchId,
                            },
                            { preserveState: true, preserveScroll: true },
                        )
                    }
                />
            </div>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <ArrowLeftRight className="h-4 w-4 text-primary" />
                                Dispatch centre
                            </h2>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Loads leaving {branchName}. Create one, add its
                                delivery details and send it on the road.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <p className="text-[11.5px] text-muted-foreground">
                                {dispatch.total === 0
                                    ? 'No rows'
                                    : `Showing ${dispatch.from}–${dispatch.to} of ${dispatch.total}`}
                            </p>
                            {can.sendTransfers && (
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 gap-1"
                                    onClick={openNew}
                                >
                                    <Plus className="h-3.5 w-3.5" /> New
                                    dispatch
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <SearchField
                            value={search}
                            onChange={setSearch}
                            placeholder="Search transfer, branch or carrier"
                        />
                        <div className="-mx-1 flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {filters.map((entry) => (
                                <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => visit({ status: entry.id })}
                                    className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                                        (status ?? 'all') === entry.id
                                            ? 'bg-card text-primary shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {entry.label}
                                    <span className="tabular-nums opacity-60">
                                        {entry.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    Delivery from
                                </span>
                                <input
                                    type="date"
                                    value={fromDate}
                                    max={toDate || undefined}
                                    onChange={(event) => {
                                        setFromDate(event.target.value);
                                        visit({ from: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show dispatches scheduled from this date"
                                />
                            </label>
                            <span className="text-[11px] text-muted-foreground/70">
                                →
                            </span>
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    To
                                </span>
                                <input
                                    type="date"
                                    value={toDate}
                                    min={fromDate || undefined}
                                    onChange={(event) => {
                                        setToDate(event.target.value);
                                        visit({ to: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show dispatches scheduled up to this date"
                                />
                            </label>
                            {dated && (
                                <button
                                    type="button"
                                    onClick={clearDates}
                                    className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        {can.printTransfers && selected.length > 0 && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1"
                                onClick={printSelected}
                            >
                                <Printer className="h-3.5 w-3.5" /> Print
                                selected ({selected.length})
                            </Button>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                {can.printTransfers && (
                                    <th className="w-8 px-3 py-2">
                                        <Checkbox
                                            checked={allSelected}
                                            onCheckedChange={toggleAll}
                                            aria-label="Select every dispatch on this page"
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-2 font-semibold">
                                    Transfer
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Destination
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Carrier / vehicle
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Status
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Scheduled
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Cost
                                </th>
                                <th className="px-4 py-2 text-right font-semibold">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={can.printTransfers ? 8 : 7}
                                        className="px-4 py-10 text-center text-muted-foreground"
                                    >
                                        {dispatch.total === 0
                                            ? dated
                                                ? 'No dispatches in this date window.'
                                                : status
                                                  ? 'No dispatches in this bucket.'
                                                  : 'No dispatches yet from this branch.'
                                            : 'Nothing matches this search.'}
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => {
                                    const meta = statusMeta(row);

                                    return (
                                        <tr
                                            key={row.id}
                                            className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/30"
                                            onClick={() => setDetail(row)}
                                        >
                                            {can.printTransfers && (
                                                <td
                                                    className="px-3 py-2.5"
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                >
                                                    <Checkbox
                                                        checked={selected.includes(
                                                            row.id,
                                                        )}
                                                        onCheckedChange={() =>
                                                            toggleSelected(
                                                                row.id,
                                                            )
                                                        }
                                                        aria-label={`Select ${row.reference}`}
                                                    />
                                                </td>
                                            )}
                                            <td className="px-4 py-2.5">
                                                <p className="font-medium text-foreground">
                                                    {row.reference}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.items_count} item
                                                    {row.items_count === 1
                                                        ? ''
                                                        : 's'}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                {row.destination}
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                <CarrierCell row={row} />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <Badge
                                                    variant={meta.variant}
                                                    className={cn(
                                                        'text-[10px]',
                                                        meta.className,
                                                    )}
                                                >
                                                    {meta.label}
                                                </Badge>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <span
                                                    className={
                                                        row.overdue
                                                            ? 'font-medium text-destructive'
                                                            : 'text-foreground'
                                                    }
                                                >
                                                    {formatDate(row.scheduled)}
                                                </span>
                                                {row.overdue && (
                                                    <span className="ml-1.5 text-[10.5px] text-destructive">
                                                        {row.days}d late
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <CostCell row={row} />
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex items-center justify-end gap-2">
                                                    {can.printTransfers && (
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-7 w-7"
                                                            title={`Print ${row.reference}`}
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                printDispatch(
                                                                    row.id,
                                                                );
                                                            }}
                                                        >
                                                            <Printer className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                    {row.status ===
                                                        'accepted' &&
                                                        can.pickPack &&
                                                        !row.picked_at && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7"
                                                                title={`Pick list for ${row.reference}`}
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    event.stopPropagation();
                                                                    openPick(
                                                                        row,
                                                                    );
                                                                }}
                                                            >
                                                                <ClipboardList className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                    {row.status ===
                                                        'accepted' &&
                                                        can.pickPack &&
                                                        row.picked_at &&
                                                        !row.packed_at && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7"
                                                                title={`Pack ${row.reference}`}
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    event.stopPropagation();
                                                                    openPack(
                                                                        row,
                                                                    );
                                                                }}
                                                            >
                                                                <PackageCheck className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                    {row.status ===
                                                        'accepted' &&
                                                        can.sendTransfers && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                className="h-7 gap-1 text-[11.5px]"
                                                                disabled={
                                                                    can.pickPack &&
                                                                    !row.packed_at
                                                                }
                                                                title={
                                                                    can.pickPack &&
                                                                    !row.packed_at
                                                                        ? 'Pick and pack this load first'
                                                                        : undefined
                                                                }
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    event.stopPropagation();
                                                                    openSend(
                                                                        row,
                                                                    );
                                                                }}
                                                            >
                                                                <Send className="h-3 w-3" />
                                                                Send
                                                            </Button>
                                                        )}
                                                    {row.delivery_type ===
                                                        'external' &&
                                                        row.status === 'sent' &&
                                                        can.updateDispatchCost && (
                                                            <button
                                                                type="button"
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    event.stopPropagation();
                                                                    openCost(
                                                                        row,
                                                                    );
                                                                }}
                                                                className="text-[11px] font-medium text-primary hover:underline"
                                                            >
                                                                Cost
                                                            </button>
                                                        )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>

                    <ul className="divide-y divide-border md:hidden">
                        {rows.length === 0 ? (
                            <li className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                {dispatch.total === 0
                                    ? dated
                                        ? 'No dispatches in this date window.'
                                        : status
                                          ? 'No dispatches in this bucket.'
                                          : 'No dispatches yet from this branch.'
                                    : 'Nothing matches this search.'}
                            </li>
                        ) : (
                            rows.map((row) => {
                                const meta = statusMeta(row);

                                return (
                                    <li
                                        key={row.id}
                                        className="px-4 py-3"
                                        onClick={() => setDetail(row)}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-[12.5px] font-medium text-foreground">
                                                    {row.reference}
                                                </p>
                                                <p className="truncate text-[11px] text-muted-foreground">
                                                    {row.destination}
                                                    {row.delivery_type ===
                                                    'internal'
                                                        ? row.vehicle
                                                            ? ` · ${row.vehicle}`
                                                            : ''
                                                        : row.carrier
                                                          ? ` · ${row.carrier}`
                                                          : ''}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1.5">
                                                {can.printTransfers && (
                                                    <span
                                                        onClick={(event) =>
                                                            event.stopPropagation()
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={selected.includes(
                                                                row.id,
                                                            )}
                                                            onCheckedChange={() =>
                                                                toggleSelected(
                                                                    row.id,
                                                                )
                                                            }
                                                            aria-label={`Select ${row.reference}`}
                                                        />
                                                    </span>
                                                )}
                                                {row.overdue && (
                                                    <Badge variant="destructive">
                                                        {row.days}d late
                                                    </Badge>
                                                )}
                                                <Badge
                                                    variant={meta.variant}
                                                    className={cn(
                                                        'text-[10px]',
                                                        meta.className,
                                                    )}
                                                >
                                                    {meta.label}
                                                </Badge>
                                            </div>
                                        </div>
                                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                                            <span
                                                className={
                                                    row.overdue
                                                        ? 'font-medium text-destructive'
                                                        : 'text-muted-foreground'
                                                }
                                            >
                                                {row.scheduled
                                                    ? `Scheduled ${formatDate(row.scheduled)}`
                                                    : `${row.items_count} items · not sent`}
                                            </span>
                                            <span className="text-foreground tabular-nums">
                                                {costLabel(row)}
                                            </span>
                                        </div>
                                        {can.printTransfers && (
                                            <button
                                                type="button"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    printDispatch(row.id);
                                                }}
                                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                            >
                                                <Printer className="h-3 w-3" />
                                                Print dispatch note
                                            </button>
                                        )}
                                        {(row.status === 'accepted' ||
                                            (row.delivery_type === 'external' &&
                                                row.status === 'sent')) && (
                                            <div className="mt-1.5 flex items-center gap-3">
                                                {row.status === 'accepted' &&
                                                    can.pickPack &&
                                                    !row.picked_at && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openPick(row);
                                                            }}
                                                            className="text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            Build pick list
                                                        </button>
                                                    )}
                                                {row.status === 'accepted' &&
                                                    can.pickPack &&
                                                    row.picked_at &&
                                                    !row.packed_at && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openPack(row);
                                                            }}
                                                            className="text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            Pack load
                                                        </button>
                                                    )}
                                                {row.status === 'accepted' &&
                                                    can.sendTransfers &&
                                                    (can.pickPack &&
                                                    !row.packed_at ? (
                                                        <span
                                                            className="text-[11px] font-medium text-muted-foreground"
                                                            title="Pick and pack this load first"
                                                        >
                                                            Pick and pack first
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openSend(row);
                                                            }}
                                                            className="text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            Add delivery & send
                                                        </button>
                                                    ))}
                                                {row.delivery_type ===
                                                    'external' &&
                                                    row.status === 'sent' &&
                                                    can.updateDispatchCost && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openCost(row);
                                                            }}
                                                            className="text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            Edit delivery cost
                                                        </button>
                                                    )}
                                            </div>
                                        )}
                                    </li>
                                );
                            })
                        )}
                    </ul>
                </div>

                {dispatch.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                        <PagerLink link={dispatch.links[0]} label="Previous" />
                        <p className="text-[11.5px] text-muted-foreground">
                            Page {dispatch.current_page} of {dispatch.last_page}
                        </p>
                        <PagerLink
                            link={dispatch.links[dispatch.links.length - 1]}
                            label="Next"
                        />
                    </div>
                )}
            </section>

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2 pr-6">
                            <DialogTitle className="text-[15px]">
                                {detail?.reference}
                            </DialogTitle>
                            {detail && (
                                <Badge
                                    variant={statusMeta(detail).variant}
                                    className={statusMeta(detail).className}
                                >
                                    {statusMeta(detail).label}
                                </Badge>
                            )}
                            {detail?.overdue && (
                                <Badge variant="destructive">
                                    {detail.days}d late
                                </Badge>
                            )}
                            {can.printTransfers && detail && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="ml-auto h-7 gap-1 text-[11.5px]"
                                    onClick={() => printDispatch(detail.id)}
                                >
                                    <Printer className="h-3.5 w-3.5" />
                                    Print
                                </Button>
                            )}
                        </div>
                        <DialogDescription className="text-[12px]">
                            {branchName} → {detail?.destination}
                            {detail?.delivery_type === 'internal'
                                ? detail.vehicle
                                    ? ` · ${detail.vehicle}`
                                    : ' · own vehicle'
                                : detail?.carrier
                                  ? ` · ${detail.carrier}`
                                  : ''}
                            {detail?.driver ? ` · ${detail.driver}` : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <MetaTile
                                label="Items"
                                value={String(detail?.items_count ?? 0)}
                            />
                            <MetaTile
                                label="Scheduled"
                                value={formatDate(detail?.scheduled ?? null)}
                            />
                            <MetaTile
                                label="Delivery cost"
                                value={
                                    detail?.cost == null
                                        ? '—'
                                        : formatCurrency(detail.cost)
                                }
                            />
                            <MetaTile
                                label="Cost status"
                                value={
                                    detail?.cost_source === 'fuel'
                                        ? 'Fuel-based'
                                        : detail?.cost == null
                                          ? 'Not costed'
                                          : detail.cost_paid
                                            ? 'Paid'
                                            : 'Unpaid'
                                }
                                tone={
                                    detail?.cost_source === 'carrier' &&
                                    detail.cost !== null &&
                                    !detail.cost_paid
                                        ? 'warning'
                                        : undefined
                                }
                            />
                        </div>

                        <div>
                            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                Load
                            </h3>
                            <div className="overflow-hidden rounded-lg border border-border">
                                <table className="w-full text-[12px]">
                                    <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-3 py-1.5 font-semibold">
                                                Product
                                            </th>
                                            <th className="px-3 py-1.5 text-right font-semibold">
                                                Quantity
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {detail?.items.length ? (
                                            detail.items.map((line) => (
                                                <tr
                                                    key={line.id}
                                                    className="border-t border-border/60"
                                                >
                                                    <td className="px-3 py-1.5">
                                                        <p className="font-medium text-foreground">
                                                            {line.product}
                                                        </p>
                                                        <p className="text-[10.5px] text-muted-foreground">
                                                            {line.sku ?? '—'}
                                                        </p>
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right tabular-nums">
                                                        {line.quantity}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td
                                                    colSpan={2}
                                                    className="px-3 py-4 text-center text-[11.5px] text-muted-foreground"
                                                >
                                                    No lines captured for this
                                                    transfer.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {(detail?.pick_lines.length ?? 0) > 0 ||
                        (can.pickPack && detail?.status === 'accepted') ? (
                            <div>
                                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                    Pick list
                                </h3>
                                {detail?.pick_lines.length ? (
                                    <div className="overflow-hidden rounded-lg border border-border">
                                        <table className="w-full text-[12px]">
                                            <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                                <tr>
                                                    <th className="px-3 py-1.5 font-semibold">
                                                        Product
                                                    </th>
                                                    <th className="px-3 py-1.5 font-semibold">
                                                        Bin
                                                    </th>
                                                    <th className="px-3 py-1.5 text-right font-semibold">
                                                        Units
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {detail.pick_lines.map(
                                                    (line) => (
                                                        <tr
                                                            key={line.id}
                                                            className="border-t border-border/60"
                                                        >
                                                            <td className="px-3 py-1.5">
                                                                <p className="font-medium text-foreground">
                                                                    {
                                                                        line.product
                                                                    }
                                                                </p>
                                                                <p className="text-[10.5px] text-muted-foreground">
                                                                    {line.sku ??
                                                                        '—'}
                                                                </p>
                                                            </td>
                                                            <td className="px-3 py-1.5 text-muted-foreground">
                                                                {line.location ??
                                                                    'Unassigned stock'}
                                                            </td>
                                                            <td className="px-3 py-1.5 text-right tabular-nums">
                                                                {line.picked_quantity ??
                                                                    line.quantity}
                                                                {line.picked_quantity ===
                                                                    null && (
                                                                    <span className="ml-1 text-[10px] text-muted-foreground">
                                                                        to pull
                                                                    </span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ),
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                                        No pick list yet. Generate one to map
                                        the units to bins before sending this
                                        load.
                                    </p>
                                )}
                                {detail?.pack && (
                                    <p className="mt-2 text-[11.5px] text-muted-foreground">
                                        Packed in {detail.pack.boxes}{' '}
                                        {detail.pack.boxes === 1
                                            ? 'box'
                                            : 'boxes'}
                                        {detail.pack.sealed
                                            ? ', sealed and labelled'
                                            : ''}
                                        .
                                        {detail.pack.notes
                                            ? ` ${detail.pack.notes}`
                                            : ''}
                                    </p>
                                )}
                            </div>
                        ) : null}

                        <div>
                            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                Timeline
                            </h3>
                            <ul className="space-y-1.5 text-[11.5px] text-muted-foreground">
                                {detail?.created_at && (
                                    <TimelineRow
                                        label="Created"
                                        value={detail.created_at}
                                    />
                                )}
                                {detail?.approved_at && (
                                    <TimelineRow
                                        label="Approved"
                                        value={detail.approved_at}
                                    />
                                )}
                                {detail?.scheduled && (
                                    <TimelineRow
                                        label="Delivery date"
                                        value={detail.scheduled}
                                    />
                                )}
                                {detail?.picked_at && (
                                    <TimelineRow
                                        label={
                                            detail.picked_by
                                                ? `Picked · ${detail.picked_by}`
                                                : 'Picked'
                                        }
                                        value={detail.picked_at}
                                    />
                                )}
                                {detail?.packed_at && (
                                    <TimelineRow
                                        label={
                                            detail.packed_by
                                                ? `Packed · ${detail.packed_by}`
                                                : 'Packed'
                                        }
                                        value={detail.packed_at}
                                    />
                                )}
                                {detail?.cost_timing_label && (
                                    <TimelineRow
                                        label="Carrier payment"
                                        value={detail.cost_timing_label}
                                    />
                                )}
                                {detail?.received_at && (
                                    <TimelineRow
                                        label="Received"
                                        value={detail.received_at}
                                    />
                                )}
                            </ul>
                        </div>

                        {detail?.notes && (
                            <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                                {detail.notes}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                        {detail?.delivery_type === 'external' &&
                            detail?.status === 'sent' &&
                            can.updateDispatchCost && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => detail && openCost(detail)}
                                >
                                    Edit delivery cost
                                </Button>
                            )}
                        {detail?.status === 'accepted' &&
                            can.pickPack &&
                            !detail.picked_at && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="gap-1"
                                    onClick={() => detail && openPick(detail)}
                                >
                                    <ClipboardList className="h-3.5 w-3.5" />
                                    Pick list
                                </Button>
                            )}
                        {detail?.status === 'accepted' &&
                            can.pickPack &&
                            detail.picked_at &&
                            !detail.packed_at && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="gap-1"
                                    onClick={() => detail && openPack(detail)}
                                >
                                    <PackageCheck className="h-3.5 w-3.5" />
                                    Pack
                                </Button>
                            )}
                        {detail?.status === 'accepted' && can.sendTransfers && (
                            <Button
                                type="button"
                                className="gap-1"
                                disabled={can.pickPack && !detail.packed_at}
                                title={
                                    can.pickPack && !detail.packed_at
                                        ? 'Pick and pack this load first'
                                        : undefined
                                }
                                onClick={() => detail && openSend(detail)}
                            >
                                <Send className="h-3.5 w-3.5" /> Send
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={newOpen}
                onOpenChange={(open) => !open && setNewOpen(false)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[600px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            New dispatch
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Leaves {branchName}. Created and approved here, then
                            add delivery details to send it.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[62vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <Label className="text-[11.5px]">
                                    Destination branch
                                </Label>
                                <div className="mt-1">
                                    <RichCombobox
                                        options={operator.destinationBranches.map(
                                            (branch) => ({
                                                value: branch.id,
                                                label: branch.name,
                                                subtitle:
                                                    branch.code ?? undefined,
                                            }),
                                        )}
                                        value={newForm.destination}
                                        onChange={(value) =>
                                            setNewForm((form) => ({
                                                ...form,
                                                destination: value,
                                            }))
                                        }
                                        placeholder="Pick a branch"
                                        searchPlaceholder="Search branches…"
                                        icon={<Truck className="h-4 w-4" />}
                                    />
                                </div>
                            </div>
                            <div>
                                <Label className="text-[11.5px]">
                                    Dispatch date
                                </Label>
                                <Input
                                    type="date"
                                    className="mt-1 h-[42px] text-[12px]"
                                    value={newForm.date}
                                    onChange={(event) =>
                                        setNewForm((form) => ({
                                            ...form,
                                            date: event.target.value,
                                        }))
                                    }
                                />
                            </div>
                        </div>

                        <div>
                            <Label className="text-[11.5px]">Items</Label>
                            <div className="mt-1 space-y-2">
                                {newForm.items.map((line, index) => {
                                    const product = productById.get(
                                        line.productId,
                                    );
                                    const over =
                                        product !== undefined &&
                                        Number(line.quantity) > product.on_hand;

                                    return (
                                        <div key={index}>
                                            <div className="grid grid-cols-[1fr_84px_32px] gap-2">
                                                <RichCombobox
                                                    options={operator.products.map(
                                                        (option) => ({
                                                            value: option.id,
                                                            label: option.name,
                                                            subtitle: `${option.on_hand} available${
                                                                option.sku
                                                                    ? ` · ${option.sku}`
                                                                    : ''
                                                            }`,
                                                        }),
                                                    )}
                                                    value={line.productId}
                                                    onChange={(value) =>
                                                        patchNewLine(index, {
                                                            productId: value,
                                                        })
                                                    }
                                                    placeholder="Product"
                                                    searchPlaceholder="Search products…"
                                                    className="py-2"
                                                />
                                                <Input
                                                    type="number"
                                                    min={1}
                                                    max={
                                                        product?.on_hand ||
                                                        undefined
                                                    }
                                                    className="h-[42px] text-[12px]"
                                                    placeholder="Qty"
                                                    value={line.quantity}
                                                    onChange={(event) =>
                                                        patchNewLine(index, {
                                                            quantity:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-[42px] w-8"
                                                    disabled={
                                                        newForm.items.length ===
                                                        1
                                                    }
                                                    onClick={() =>
                                                        setNewForm((form) => ({
                                                            ...form,
                                                            items: form.items.filter(
                                                                (_, position) =>
                                                                    position !==
                                                                    index,
                                                            ),
                                                        }))
                                                    }
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                            {product && (
                                                <p
                                                    className={`mt-1 pl-1 text-[10.5px] ${
                                                        over
                                                            ? 'text-destructive'
                                                            : 'text-muted-foreground'
                                                    }`}
                                                >
                                                    {over
                                                        ? `Only ${product.on_hand} unit(s) on hand — reduce the quantity.`
                                                        : `${product.on_hand} unit(s) available in ${branchName}`}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-2 w-fit gap-1"
                                onClick={() =>
                                    setNewForm((form) => ({
                                        ...form,
                                        items: [
                                            ...form.items,
                                            {
                                                productId: '',
                                                quantity: '',
                                            },
                                        ],
                                    }))
                                }
                            >
                                <Plus className="h-3.5 w-3.5" /> Add line
                            </Button>
                            {stockIssue && (
                                <p className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-[11px] text-destructive">
                                    {stockIssue.name}: only {stockIssue.onHand}{' '}
                                    unit(s) on hand, but {stockIssue.requested}{' '}
                                    requested.
                                </p>
                            )}
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Notes (optional)
                            </Label>
                            <Input
                                className="mt-1 h-9 text-[12px]"
                                placeholder="Anything the receiving branch should know"
                                value={newForm.notes}
                                onChange={(event) =>
                                    setNewForm((form) => ({
                                        ...form,
                                        notes: event.target.value,
                                    }))
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setNewOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitNew}
                            disabled={creating || stockIssue !== null}
                        >
                            {creating ? 'Creating…' : 'Create dispatch'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={sendTarget !== null}
                onOpenChange={(open) => !open && setSendTarget(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Send {sendTarget?.reference}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Stock leaves {branchName} now. Internal runs use a
                            fleet vehicle and are costed from that day's fuel;
                            outsourced runs record the carrier and its cost.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[62vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2">
                            {(
                                [
                                    {
                                        value: 'internal',
                                        title: 'Our vehicle',
                                        hint: 'Fleet run, fuel-costed',
                                        icon: Truck,
                                    },
                                    {
                                        value: 'external',
                                        title: 'External carrier',
                                        hint: 'Paid per trip',
                                        icon: Wallet,
                                    },
                                ] as const
                            ).map((option) => {
                                const Icon = option.icon;
                                const active =
                                    sendForm.deliveryType === option.value;

                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() =>
                                            setSendForm((form) => ({
                                                ...form,
                                                deliveryType: option.value,
                                            }))
                                        }
                                        className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                                            active
                                                ? 'border-primary/60 bg-secondary/60'
                                                : 'border-border hover:border-border/80'
                                        }`}
                                    >
                                        <Icon
                                            className={`mt-0.5 h-4 w-4 ${active ? 'text-primary' : 'text-muted-foreground'}`}
                                        />
                                        <span>
                                            <span className="block text-[12px] font-medium text-foreground">
                                                {option.title}
                                            </span>
                                            <span className="block text-[10.5px] text-muted-foreground">
                                                {option.hint}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Delivery date
                            </Label>
                            <Input
                                type="date"
                                className="mt-1 h-9 text-[12px]"
                                value={sendForm.date}
                                onChange={(event) =>
                                    setSendForm((form) => ({
                                        ...form,
                                        date: event.target.value,
                                    }))
                                }
                            />
                        </div>

                        {sendForm.deliveryType === 'internal' ? (
                            <div>
                                <Label className="text-[11.5px]">
                                    Fleet vehicle
                                </Label>
                                <div className="mt-1">
                                    <RichCombobox
                                        options={operator.vehicles.map(
                                            (vehicle) => ({
                                                value: vehicle.id,
                                                label: vehicle.name,
                                                subtitle: vehicle.driver_today
                                                    ? `${vehicle.driver_today} driving today`
                                                    : 'No driver rostered today',
                                            }),
                                        )}
                                        value={sendForm.vehicleId}
                                        onChange={(value) =>
                                            setSendForm((form) => ({
                                                ...form,
                                                vehicleId: value,
                                            }))
                                        }
                                        placeholder="Pick the vehicle making the run"
                                        searchPlaceholder="Search vehicles…"
                                        icon={<Truck className="h-4 w-4" />}
                                    />
                                </div>
                                <p className="mt-1 text-[10.5px] text-muted-foreground">
                                    The driver booked for the delivery date
                                    vouches for this run and its fuel.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Carrier
                                        </Label>
                                        <Input
                                            className="mt-1 h-9 text-[12px]"
                                            value={sendForm.carrier}
                                            onChange={(event) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    carrier: event.target.value,
                                                }))
                                            }
                                            placeholder="Uber, DHL, a boda…"
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Contact (optional)
                                        </Label>
                                        <Input
                                            className="mt-1 h-9 text-[12px]"
                                            value={sendForm.contact}
                                            onChange={(event) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    contact: event.target.value,
                                                }))
                                            }
                                            placeholder="Phone number"
                                        />
                                    </div>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Tracking ref (optional)
                                        </Label>
                                        <Input
                                            className="mt-1 h-9 text-[12px]"
                                            value={sendForm.tracking}
                                            onChange={(event) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    tracking:
                                                        event.target.value,
                                                }))
                                            }
                                            placeholder="Waybill / tracking"
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Carrier cost (KES)
                                        </Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            className="mt-1 h-9 text-[12px]"
                                            value={sendForm.cost}
                                            onChange={(event) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    cost: event.target.value,
                                                }))
                                            }
                                            placeholder="Leave blank when free"
                                        />
                                    </div>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Payment timing
                                        </Label>
                                        <Select
                                            value={sendForm.timing}
                                            onValueChange={(value) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    timing: value,
                                                }))
                                            }
                                            disabled={
                                                !sendForm.cost ||
                                                Number(sendForm.cost) <= 0
                                            }
                                        >
                                            <SelectTrigger className="mt-1 h-9 rounded-lg">
                                                <SelectValue placeholder="When is the carrier paid?" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="before_departure">
                                                    Before departure
                                                </SelectItem>
                                                <SelectItem value="on_arrival">
                                                    On arrival
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                                        <div>
                                            <p className="text-[12px] font-medium text-foreground">
                                                Paid
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                Settled already?
                                            </p>
                                        </div>
                                        <Switch
                                            checked={sendForm.paid}
                                            onCheckedChange={(checked) =>
                                                setSendForm((form) => ({
                                                    ...form,
                                                    paid: checked,
                                                }))
                                            }
                                            disabled={
                                                !sendForm.cost ||
                                                Number(sendForm.cost) <= 0
                                            }
                                        />
                                    </div>
                                </div>
                            </>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setSendTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitSend}
                            disabled={sending}
                            className="gap-1"
                        >
                            <Send className="h-3.5 w-3.5" />
                            {sending ? 'Sending…' : 'Send dispatch'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={pickTarget !== null}
                onOpenChange={(open) => !open && setPickTarget(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Pick list · {pickRow?.reference}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Bins are suggested oldest putaway first. Pull every
                            unit, then confirm — stock only leaves when the load
                            is sent.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[60vh] space-y-3 overflow-y-auto px-5 py-4">
                        {pickRow?.pick_lines.length ? (
                            <div className="overflow-hidden rounded-lg border border-border">
                                <table className="w-full text-[12px]">
                                    <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-3 py-1.5 font-semibold">
                                                Product
                                            </th>
                                            <th className="px-3 py-1.5 font-semibold">
                                                Bin
                                            </th>
                                            <th className="px-3 py-1.5 text-right font-semibold">
                                                Pulled
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pickRow.pick_lines.map((line) => (
                                            <tr
                                                key={line.id}
                                                className="border-t border-border/60"
                                            >
                                                <td className="px-3 py-2">
                                                    <p className="font-medium text-foreground">
                                                        {line.product}
                                                    </p>
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        {line.sku ?? '—'} ·{' '}
                                                        {line.quantity} to pull
                                                    </p>
                                                </td>
                                                <td className="px-3 py-2 text-muted-foreground">
                                                    {line.location ??
                                                        'Unassigned stock'}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        max={line.quantity}
                                                        step={QUANTITY_STEP}
                                                        inputMode="decimal"
                                                        className="ml-auto h-8 w-16 text-right text-[12px]"
                                                        value={
                                                            pickQtys[line.id] ??
                                                            String(
                                                                line.quantity,
                                                            )
                                                        }
                                                        onChange={(event) =>
                                                            setPickQtys(
                                                                (current) => ({
                                                                    ...current,
                                                                    [line.id]:
                                                                        event
                                                                            .target
                                                                            .value,
                                                                }),
                                                            )
                                                        }
                                                        aria-label={`Units pulled for ${line.product}`}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                                No pick list yet. Generate one to map the units
                                to bins, then pull the units.
                            </p>
                        )}
                        {pickRow?.pick_lines.some(
                            (line) => line.location === 'Unassigned stock',
                        ) && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                Some units sit outside any bin — pull them from
                                the floor and count the line as collected.
                            </p>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPickTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => buildPickList(true)}
                            disabled={pickBusy}
                        >
                            {pickRow?.pick_lines.length
                                ? 'Rebuild list'
                                : 'Build pick list'}
                        </Button>
                        {pickRow?.pick_lines.length ? (
                            <Button
                                type="button"
                                onClick={confirmPicks}
                                disabled={pickBusy}
                            >
                                {pickBusy ? 'Saving…' : 'Confirm picks'}
                            </Button>
                        ) : null}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={packTarget !== null}
                onOpenChange={(open) => !open && setPackTarget(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Pack · {packRow?.reference}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Box the picked units, seal and label every package,
                            then confirm the load is packed before it is sent.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 px-5 py-4">
                        <div>
                            <Label className="text-[11.5px]">
                                Packages made up
                            </Label>
                            <Input
                                type="number"
                                min="1"
                                step="1"
                                inputMode="numeric"
                                className="mt-1 h-9 w-24 text-[12px]"
                                value={packBoxes}
                                onChange={(event) =>
                                    setPackBoxes(event.target.value)
                                }
                            />
                            <p className="mt-1 text-[10.5px] text-muted-foreground">
                                How many boxes or parcels this load turned into.
                            </p>
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <div>
                                <p className="text-[12.5px] font-medium text-foreground">
                                    Sealed and labelled
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Every package taped, labelled and ready to
                                    travel.
                                </p>
                            </div>
                            <Switch
                                checked={packSealed}
                                onCheckedChange={setPackSealed}
                            />
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Packing notes (optional)
                            </Label>
                            <Textarea
                                className="mt-1 min-h-[70px] text-[12px]"
                                rows={3}
                                maxLength={500}
                                placeholder="Fragile items wrapped, spare carton used…"
                                value={packNotes}
                                onChange={(event) =>
                                    setPackNotes(event.target.value)
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPackTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitPack}
                            disabled={packing}
                            className="gap-1"
                        >
                            <PackageCheck className="h-3.5 w-3.5" />
                            {packing ? 'Packing…' : 'Mark packed'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={costTarget !== null}
                onOpenChange={(open) => !open && setCostTarget(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Delivery cost · {costTarget?.reference}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            What the carrier charged, when it was agreed to be
                            paid, and whether it has been settled.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 px-5 py-4">
                        <div>
                            <Label className="text-[11.5px]">
                                Carrier cost (KES)
                            </Label>
                            <Input
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                className="mt-1 h-9 text-[12px]"
                                placeholder="Leave blank when no charge"
                                value={costAmount}
                                onChange={(event) =>
                                    setCostAmount(event.target.value)
                                }
                            />
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Payment timing
                            </Label>
                            <Select
                                value={costTiming}
                                onValueChange={setCostTiming}
                                disabled={
                                    !costAmount || Number(costAmount) <= 0
                                }
                            >
                                <SelectTrigger className="mt-1 h-9 rounded-lg">
                                    <SelectValue placeholder="When is the carrier paid?" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="before_departure">
                                        Before departure
                                    </SelectItem>
                                    <SelectItem value="on_arrival">
                                        On arrival
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <div>
                                <p className="text-[12.5px] font-medium text-foreground">
                                    Paid
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Tick once the carrier has been settled.
                                </p>
                            </div>
                            <Switch
                                checked={costPaid}
                                onCheckedChange={setCostPaid}
                                disabled={
                                    !costAmount || Number(costAmount) <= 0
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCostTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={saveCost}
                            disabled={
                                savingCost ||
                                (costAmount !== '' &&
                                    Number(costAmount) > 0 &&
                                    !costTiming)
                            }
                        >
                            {savingCost ? 'Saving…' : 'Save cost'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function DispatchHistory({
    branchId,
    branchName,
    history,
    counts,
    stats,
    status,
    can,
    dateFrom,
    dateTo,
}: DispatchHistoryProps) {
    const [search, setSearch] = useState('');
    const [detail, setDetail] = useState<DispatchRow | null>(null);
    const [fromDate, setFromDate] = useState(dateFrom ?? '');
    const [toDate, setToDate] = useState(dateTo ?? '');
    const [selected, setSelected] = useState<number[]>([]);

    const rows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return history.data.filter((row) => {
            if (term === '') return true;

            return `${row.reference} ${row.destination} ${row.carrier ?? ''} ${row.vehicle ?? ''}`
                .toLowerCase()
                .includes(term);
        });
    }, [history.data, search]);

    useEffect(() => {
        setSelected([]);
    }, [history.current_page]);

    useEffect(() => {
        setFromDate(dateFrom ?? '');
        setToDate(dateTo ?? '');
    }, [dateFrom, dateTo]);

    const dated = Boolean(fromDate || toDate);

    const visit = (
        next: { from?: string; to?: string; status?: string | null } = {},
    ) => {
        const nextStatus = next.status !== undefined ? next.status : status;

        router.get(
            '/warehousing',
            {
                tab: 'dispatch',
                sub: 'history',
                branch: branchId,
                date_from: (next.from ?? fromDate) || undefined,
                date_to: (next.to ?? toDate) || undefined,
                status: nextStatus || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const clearDates = () => {
        setFromDate('');
        setToDate('');
        visit({ from: '', to: '' });
    };

    const visibleIds = rows.map((row) => row.id);
    const allSelected =
        visibleIds.length > 0 &&
        visibleIds.every((id) => selected.includes(id));

    const toggleSelected = (id: number) =>
        setSelected((current) =>
            current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
        );

    const toggleAll = () =>
        setSelected(allSelected ? [] : [...new Set(visibleIds)]);

    const printDispatch = (id: number) =>
        window.open(route('stock-transfers.export.pdf.single', id), '_blank');

    const printSelected = () => {
        if (selected.length === 0) return;

        window.open(
            route('stock-transfers.bulk-export.pdf', {
                ids: selected.join(','),
            }),
            '_blank',
        );
    };

    const filters: { id: HistoryFilter; label: string; count: number }[] = [
        { id: 'all', label: 'All', count: counts.all },
        { id: 'delivered', label: 'Delivered', count: counts.delivered },
        { id: 'closed', label: 'Closed', count: counts.closed },
    ];

    const closedOn = (row: DispatchRow) =>
        row.received_at
            ? formatDate(row.received_at.slice(0, 10))
            : formatDate(row.scheduled);

    return (
        <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MiniStat
                    label="Delivered"
                    value={stats.delivered}
                    icon={Truck}
                />
                <MiniStat
                    label="Closed"
                    value={stats.closed}
                    icon={CalendarClock}
                />
                <MiniStat label="Loads" value={stats.loads} icon={History} />
                <MiniStat
                    label="Carrier spend"
                    value={formatAmount(stats.spend)}
                    hint="Ksh · finished loads"
                    icon={Wallet}
                />
            </div>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <ScrollText className="h-4 w-4 text-primary" />
                                Dispatch history
                            </h2>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Loads that left {branchName} and are finished —
                                delivered, denied or cancelled. Kept as
                                evidence; nothing here can be sent again.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <p className="text-[11.5px] text-muted-foreground">
                                {history.total === 0
                                    ? 'No rows'
                                    : `Showing ${history.from}–${history.to} of ${history.total}`}
                            </p>
                            {can.printTransfers && selected.length > 0 && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={printSelected}
                                >
                                    <Printer className="h-3.5 w-3.5" /> Print
                                    selected ({selected.length})
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <SearchField
                            value={search}
                            onChange={setSearch}
                            placeholder="Search transfer, branch or carrier"
                        />
                        <div className="-mx-1 flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {filters.map((entry) => (
                                <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => visit({ status: entry.id })}
                                    className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                                        (status ?? 'all') === entry.id
                                            ? 'bg-card text-primary shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {entry.label}
                                    <span className="tabular-nums opacity-60">
                                        {entry.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    Delivered from
                                </span>
                                <input
                                    type="date"
                                    value={fromDate}
                                    max={toDate || undefined}
                                    onChange={(event) => {
                                        setFromDate(event.target.value);
                                        visit({ from: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show finished dispatches from this date"
                                />
                            </label>
                            <span className="text-[11px] text-muted-foreground/70">
                                →
                            </span>
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    To
                                </span>
                                <input
                                    type="date"
                                    value={toDate}
                                    min={fromDate || undefined}
                                    onChange={(event) => {
                                        setToDate(event.target.value);
                                        visit({ to: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show finished dispatches up to this date"
                                />
                            </label>
                            {dated && (
                                <button
                                    type="button"
                                    onClick={clearDates}
                                    className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                {can.printTransfers && (
                                    <th className="w-8 px-3 py-2">
                                        <Checkbox
                                            checked={allSelected}
                                            onCheckedChange={toggleAll}
                                            aria-label="Select every dispatch on this page"
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-2 font-semibold">
                                    Transfer
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Destination
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Carrier / vehicle
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Status
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Finished
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Cost
                                </th>
                                <th className="px-4 py-2 text-right font-semibold">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={can.printTransfers ? 8 : 7}
                                        className="px-4 py-10 text-center text-muted-foreground"
                                    >
                                        {history.total === 0
                                            ? dated
                                                ? 'No finished dispatches in this date window.'
                                                : status
                                                  ? 'No dispatches in this bucket.'
                                                  : 'No finished dispatches yet from this branch.'
                                            : 'Nothing matches this search.'}
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => {
                                    const meta = statusMeta(row);

                                    return (
                                        <tr
                                            key={row.id}
                                            className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/30"
                                            onClick={() => setDetail(row)}
                                        >
                                            {can.printTransfers && (
                                                <td
                                                    className="px-3 py-2.5"
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                >
                                                    <Checkbox
                                                        checked={selected.includes(
                                                            row.id,
                                                        )}
                                                        onCheckedChange={() =>
                                                            toggleSelected(
                                                                row.id,
                                                            )
                                                        }
                                                        aria-label={`Select ${row.reference}`}
                                                    />
                                                </td>
                                            )}
                                            <td className="px-4 py-2.5">
                                                <p className="font-medium text-foreground">
                                                    {row.reference}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.items_count} item
                                                    {row.items_count === 1
                                                        ? ''
                                                        : 's'}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                {row.destination}
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                <CarrierCell row={row} />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <Badge
                                                    variant={meta.variant}
                                                    className={cn(
                                                        'text-[10px]',
                                                        meta.className,
                                                    )}
                                                >
                                                    {meta.label}
                                                </Badge>
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                {closedOn(row)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <CostCell row={row} />
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex items-center justify-end gap-2">
                                                    {can.printTransfers && (
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-7 w-7"
                                                            title={`Print ${row.reference}`}
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                printDispatch(
                                                                    row.id,
                                                                );
                                                            }}
                                                        >
                                                            <Printer className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>

                    <ul className="divide-y divide-border md:hidden">
                        {rows.length === 0 ? (
                            <li className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                {history.total === 0
                                    ? dated
                                        ? 'No finished dispatches in this date window.'
                                        : status
                                          ? 'No dispatches in this bucket.'
                                          : 'No finished dispatches yet from this branch.'
                                    : 'Nothing matches this search.'}
                            </li>
                        ) : (
                            rows.map((row) => {
                                const meta = statusMeta(row);

                                return (
                                    <li
                                        key={row.id}
                                        className="px-4 py-3"
                                        onClick={() => setDetail(row)}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-[12.5px] font-medium text-foreground">
                                                    {row.reference}
                                                </p>
                                                <p className="truncate text-[11px] text-muted-foreground">
                                                    {row.destination}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1.5">
                                                {can.printTransfers && (
                                                    <span
                                                        onClick={(event) =>
                                                            event.stopPropagation()
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={selected.includes(
                                                                row.id,
                                                            )}
                                                            onCheckedChange={() =>
                                                                toggleSelected(
                                                                    row.id,
                                                                )
                                                            }
                                                            aria-label={`Select ${row.reference}`}
                                                        />
                                                    </span>
                                                )}
                                                <Badge
                                                    variant={meta.variant}
                                                    className={cn(
                                                        'text-[10px]',
                                                        meta.className,
                                                    )}
                                                >
                                                    {meta.label}
                                                </Badge>
                                            </div>
                                        </div>
                                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                                            <span className="text-muted-foreground">
                                                Finished {closedOn(row)}
                                            </span>
                                            <span className="text-foreground tabular-nums">
                                                {row.cost === null
                                                    ? '—'
                                                    : formatCurrency(row.cost)}
                                            </span>
                                        </div>
                                        {can.printTransfers && (
                                            <button
                                                type="button"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    printDispatch(row.id);
                                                }}
                                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                            >
                                                <Printer className="h-3 w-3" />
                                                Print dispatch note
                                            </button>
                                        )}
                                    </li>
                                );
                            })
                        )}
                    </ul>
                </div>

                {history.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                        <PagerLink link={history.links[0]} label="Previous" />
                        <p className="text-[11.5px] text-muted-foreground">
                            Page {history.current_page} of {history.last_page}
                        </p>
                        <PagerLink
                            link={history.links[history.links.length - 1]}
                            label="Next"
                        />
                    </div>
                )}
            </section>

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2 pr-6">
                            <DialogTitle className="text-[15px]">
                                {detail?.reference}
                            </DialogTitle>
                            {detail && (
                                <Badge
                                    variant={statusMeta(detail).variant}
                                    className={statusMeta(detail).className}
                                >
                                    {statusMeta(detail).label}
                                </Badge>
                            )}
                            {can.printTransfers && detail && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="ml-auto h-7 gap-1 text-[11.5px]"
                                    onClick={() => printDispatch(detail.id)}
                                >
                                    <Printer className="h-3.5 w-3.5" />
                                    Print
                                </Button>
                            )}
                        </div>
                        <DialogDescription className="text-[12px]">
                            {branchName} → {detail?.destination}
                            {detail?.delivery_type === 'internal'
                                ? detail.vehicle
                                    ? ` · ${detail.vehicle}`
                                    : ' · own vehicle'
                                : detail?.carrier
                                  ? ` · ${detail.carrier}`
                                  : ''}
                            {detail?.driver ? ` · ${detail.driver}` : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <MetaTile
                                label="Items"
                                value={String(detail?.items_count ?? 0)}
                            />
                            <MetaTile
                                label="Finished"
                                value={
                                    detail ? closedOn(detail) : formatDate(null)
                                }
                            />
                            <MetaTile
                                label="Delivery cost"
                                value={
                                    detail?.cost == null
                                        ? '—'
                                        : formatCurrency(detail.cost)
                                }
                            />
                            <MetaTile
                                label="Cost status"
                                value={
                                    detail?.cost_source === 'fuel'
                                        ? 'Fuel-based'
                                        : detail?.cost == null
                                          ? 'Not costed'
                                          : detail.cost_paid
                                            ? 'Paid'
                                            : 'Unpaid'
                                }
                            />
                        </div>

                        <div>
                            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                Load
                            </h3>
                            <div className="overflow-hidden rounded-lg border border-border">
                                <table className="w-full text-[12px]">
                                    <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-3 py-1.5 font-semibold">
                                                Product
                                            </th>
                                            <th className="px-3 py-1.5 text-right font-semibold">
                                                Quantity
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {detail?.items.length ? (
                                            detail.items.map((line) => (
                                                <tr
                                                    key={line.id}
                                                    className="border-t border-border/60"
                                                >
                                                    <td className="px-3 py-1.5">
                                                        <p className="font-medium text-foreground">
                                                            {line.product}
                                                        </p>
                                                        <p className="text-[10.5px] text-muted-foreground">
                                                            {line.sku ?? '—'}
                                                        </p>
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right tabular-nums">
                                                        {line.quantity}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td
                                                    colSpan={2}
                                                    className="px-3 py-4 text-center text-[11.5px] text-muted-foreground"
                                                >
                                                    No lines captured for this
                                                    transfer.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                Timeline
                            </h3>
                            <ul className="space-y-1.5 text-[11.5px] text-muted-foreground">
                                {detail?.created_at && (
                                    <TimelineRow
                                        label="Created"
                                        value={detail.created_at}
                                    />
                                )}
                                {detail?.approved_at && (
                                    <TimelineRow
                                        label="Approved"
                                        value={detail.approved_at}
                                    />
                                )}
                                {detail?.scheduled && (
                                    <TimelineRow
                                        label="Delivery date"
                                        value={detail.scheduled}
                                    />
                                )}
                                {detail?.received_at && (
                                    <TimelineRow
                                        label="Received"
                                        value={detail.received_at}
                                    />
                                )}
                            </ul>
                        </div>

                        {detail?.notes && (
                            <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                                {detail.notes}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function CarrierCell({ row }: { row: DispatchRow }) {
    if (row.delivery_type === 'internal') {
        return (
            <>
                {row.vehicle ?? 'Own vehicle'}
                {row.driver && (
                    <span className="ml-1 text-[10.5px]">· {row.driver}</span>
                )}
            </>
        );
    }

    if (row.delivery_type === 'external') {
        return (
            <>
                {row.carrier ?? '—'}
                {row.tracking && (
                    <span className="ml-1 text-[10.5px]">({row.tracking})</span>
                )}
            </>
        );
    }

    return <>—</>;
}

function CostCell({ row }: { row: DispatchRow }) {
    return (
        <>
            <span className="text-foreground tabular-nums">
                {row.cost === null ? '—' : formatCurrency(row.cost)}
            </span>
            {row.cost_source === 'fuel' && row.cost_date && (
                <span className="ml-1 text-[10.5px] text-muted-foreground">
                    fuel · {formatDate(row.cost_date)}
                </span>
            )}
            {row.delivery_type === 'external' &&
                row.cost !== null &&
                row.cost > 0 && (
                    <>
                        <Badge
                            variant={row.cost_paid ? 'secondary' : 'outline'}
                            className={
                                row.cost_paid
                                    ? 'ml-1.5 align-middle'
                                    : 'ml-1.5 border-warning/40 align-middle text-warning'
                            }
                        >
                            {row.cost_paid ? 'paid' : 'unpaid'}
                        </Badge>
                        {row.cost_timing_label && (
                            <span className="block text-[10.5px] text-muted-foreground">
                                {row.cost_timing_label}
                            </span>
                        )}
                    </>
                )}
        </>
    );
}

function MiniStat({
    label,
    value,
    icon: Icon,
    tone,
    hint,
    onClick,
}: {
    label: string;
    value: number | string;
    icon: typeof Truck;
    tone?: 'danger';
    hint?: string;
    onClick?: () => void;
}) {
    const body = (
        <>
            <div className="flex items-center justify-between">
                <p className="text-[10.5px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                    {label}
                </p>
                <Icon
                    className={`h-3.5 w-3.5 ${tone === 'danger' ? 'text-destructive' : 'text-muted-foreground/60'}`}
                />
            </div>
            <p
                className={`mt-1 text-lg font-semibold tabular-nums ${tone === 'danger' ? 'text-destructive' : 'text-foreground'}`}
            >
                {value}
            </p>
            {hint && (
                <p className="text-[10px] text-muted-foreground/80">{hint}</p>
            )}
        </>
    );

    const className =
        'rounded-xl border border-border bg-card px-3.5 py-3 text-left shadow-xs';

    return onClick ? (
        <button
            type="button"
            onClick={onClick}
            className={`${className} transition-colors hover:border-primary/40`}
        >
            {body}
        </button>
    ) : (
        <div className={className}>{body}</div>
    );
}

function MetaTile({
    label,
    value,
    tone,
}: {
    label: string;
    value: string;
    tone?: 'warning' | 'danger';
}) {
    return (
        <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {label}
            </p>
            <p
                className={`mt-0.5 text-[13px] font-semibold tabular-nums ${
                    tone === 'danger'
                        ? 'text-destructive'
                        : tone === 'warning'
                          ? 'text-warning'
                          : 'text-foreground'
                }`}
            >
                {value}
            </p>
        </div>
    );
}

function TimelineRow({ label, value }: { label: string; value: string }) {
    const date = value.includes(' ')
        ? new Date(value.replace(' ', 'T')).toLocaleString()
        : formatDate(value);

    return (
        <li className="flex items-center justify-between gap-3 border-b border-border/50 py-1 last:border-0">
            <span>{label}</span>
            <span className="font-medium text-foreground">{date}</span>
        </li>
    );
}

function PagerLink({
    link,
    label,
}: {
    link: { url: string | null } | undefined;
    label: string;
}) {
    if (!link?.url) {
        return (
            <span className="cursor-not-allowed text-[11.5px] text-muted-foreground/50">
                {label}
            </span>
        );
    }

    return (
        <button
            type="button"
            onClick={() =>
                router.get(link.url as string, {}, { preserveScroll: true })
            }
            className="text-[11.5px] font-medium text-primary hover:underline"
        >
            {label}
        </button>
    );
}
