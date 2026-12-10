import { toast } from '@/components/custom-toast';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { SupplierReturnsRegister } from '@/components/supplier-returns/register';
import type { SupplierReturnsPageProps } from '@/components/supplier-returns/types';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import type { CountDetailData } from '@/components/warehouse/count-detail';
import {
    CountsTab,
    type CountRow,
    type CountScopes,
    type CountSub,
    type CountSummary,
} from '@/components/warehouse/counts-tab';
import {
    DispatchTab,
    type DispatchCounts,
    type DispatchHistoryCounts,
    type DispatchHistoryStats,
    type DispatchOperator,
    type DispatchRow,
    type DispatchStats,
} from '@/components/warehouse/dispatch-tab';
import {
    DocksTab,
    type DockAttachOptions,
    type DockBookingRow,
    type DockHistory,
    type DockRow,
    type DockSummary,
    type DockVehicleOption,
} from '@/components/warehouse/docks-tab';
import {
    HistoryTab,
    type StockMovementOption,
    type StockMovementRow,
} from '@/components/warehouse/history-tab';
import {
    InboundTab,
    type InboundCounts,
    type InboundLogCounts,
    type InboundLogRow,
    type InboundOperator,
    type InboundPoStats,
    type InboundRow,
    type InboundTransferCounts,
    type InboundTransferRow,
    type InboundTransferStats,
    type ScheduleRow,
} from '@/components/warehouse/inbound-tab';
import {
    LocationsTab,
    type LocationsPayload,
    type WarehouseCan,
} from '@/components/warehouse/locations-tab';
import {
    OverviewTab,
    type OverviewData,
} from '@/components/warehouse/overview-tab';
import {
    StockTab,
    type StockRow,
    type StockSummary,
} from '@/components/warehouse/stock-tab';
import {
    TasksTab,
    type TaskAssignee,
    type TaskDone,
    type TaskOptions,
    type TaskRow,
    type TaskStats,
    type TaskSub,
    type TaskTeamLoadRow,
} from '@/components/warehouse/tasks-tab';
import type { Paginated } from '@/components/warehouse/types';
import AppLayout from '@/layouts/app-layout';
import { QUANTITY_STEP } from '@/lib/format';
import { formatAmount, formatCurrency, formatDate } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ArrowDownToLine,
    ArrowLeftRight,
    CalendarClock,
    ClipboardCheck,
    History,
    LayoutGrid,
    ListChecks,
    MapPin,
    Package,
    Printer,
    Receipt,
    RotateCcw,
    ScrollText,
    Truck,
    Wallet,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Warehouse', href: '/warehousing' },
    { title: 'Warehousing', href: '/warehousing' },
];

interface BranchOption {
    id: number;
    name: string;
    code: string | null;
    pack_label: string;
}

interface TabOption {
    id: string;
    label: string;
    icon: string;
    enabled: boolean;
}

interface Stats {
    due: number;
    overdue: number;
    dispatch: number;
    dispatch_overdue: number;
    stock_value: number;
    stock_lines: number;
    spend_30d: number;
    spend_unpaid: number;
}

interface AttentionItem {
    type: 'delivery' | 'dispatch' | 'unplaced';
    title: string;
    subtitle: string;
    date: string | null;
    days: number;
    href: string;
}

type LabelType = 'products' | 'locations' | 'docks';
type LabelSize = 'small' | 'medium' | 'large';

interface AgingRow {
    product_id: number;
    name: string;
    sku: string | null;
    quantity: number;
    value: number;
    age_days: number;
    bucket: string;
    received: string;
    lots: number;
}

interface PutawayPrompt {
    branch_id: number;
    branch_name: string;
    source_type?: 'purchase_order' | 'stock_transfer' | null;
    source_id?: number | null;
    items: { product_id: number; name: string; quantity: number }[];
    bins: { id: number; path: string; free: number | null }[];
}

interface BucketSummary {
    bucket: string;
    lines: number;
    quantity: number;
    value: number;
}

interface IndexProps {
    branches: BranchOption[];
    selectedBranch: BranchOption & { features: string[] };
    tabs: TabOption[];
    tab: string;
    stats: Stats;
    attention: AttentionItem[];
    overview: OverviewData | null;
    inbound: Paginated<InboundRow> | null;
    transfers: Paginated<InboundTransferRow> | null;
    logEvents: Paginated<InboundLogRow> | null;
    inboundLogCounts: InboundLogCounts | null;
    inboundCounts: InboundCounts | InboundTransferCounts | null;
    inboundStats: InboundPoStats | InboundTransferStats | null;
    schedules: ScheduleRow[] | null;
    inboundOperator: InboundOperator | null;
    dispatch: Paginated<DispatchRow> | null;
    supplierReturns: SupplierReturnsPageProps | null;
    dispatchCounts: DispatchCounts | null;
    dispatchStats: DispatchStats | null;
    dispatchHistory: Paginated<DispatchRow> | null;
    dispatchHistoryCounts: DispatchHistoryCounts | null;
    dispatchHistoryStats: DispatchHistoryStats | null;
    operator: DispatchOperator | null;
    stocks: Paginated<StockRow> | null;
    stockSummary: StockSummary | null;
    stockHistory: Paginated<StockMovementRow> | null;
    counts: CountRow[] | null;
    countSub: CountSub;
    countScopes: CountScopes | null;
    countSummary: CountSummary | null;
    countDetail: CountDetailData | null;
    docks: DockRow[] | null;
    dockBookings: DockBookingRow[] | null;
    dockSummary: DockSummary | null;
    dockSub: 'board' | 'history';
    dockDate: string;
    dockHistory: DockHistory | null;
    dockAttachOptions: DockAttachOptions | null;
    dockVehicles: DockVehicleOption[] | null;
    tasks: TaskRow[] | null;
    taskDone: TaskDone | null;
    taskStats: TaskStats | null;
    taskSub: TaskSub;
    taskAssignees: TaskAssignee[] | null;
    taskOptions: TaskOptions | null;
    taskTeamLoad: TaskTeamLoadRow[] | null;
    stockMovements: StockMovementOption[];
    aging: Paginated<AgingRow> | null;
    agingBuckets: Record<string, BucketSummary> | null;
    locations: LocationsPayload | null;
    can: WarehouseCan;
    labelTypes: {
        products: boolean;
        locations: boolean;
        docks: boolean;
    };
    printPurchaseOrder: number | null;
    filters: {
        branch: number;
        tab: string;
        sub: string | null;
        status: string | null;
        date_from: string | null;
        date_to: string | null;
        dock_date: string | null;
    };
}

const tabIcons: Record<string, typeof Truck> = {
    overview: LayoutGrid,
    inbound: ArrowDownToLine,
    dispatch: ArrowLeftRight,
    returns: RotateCcw,
    docks: Truck,
    tasks: ListChecks,
    stock: Package,
    counts: ClipboardCheck,
    history: ScrollText,
    aging: History,
    locations: MapPin,
};

const tabDescriptions: Record<string, string> = {
    overview:
        'A live read on stock flow, inbound and dispatch — plus the shortcuts to act on what needs attention.',
    inbound:
        'Everything coming into this branch — recurring supplier schedules, the purchase orders waiting on them, and a receiving flow that records damaged and missing units.',
    dispatch:
        'Loads leaving this branch — a live dispatch centre for work still to go out, and a history of every finished load.',
    returns:
        'Goods going back out to suppliers — what left this branch, why, and the credit still owed on each return until the supplier settles it.',
    stock: 'What this branch holds right now — on hand, how much sits in bins, and what is still unassigned.',
    counts: 'Cycle counts by bin, zone or the whole branch — print a blind sheet, then record and post what was physically found.',
    docks: 'Loading bays and their day — reserve a dock for an arriving delivery or a leaving load, then check the vehicle in and close the visit.',
    tasks: "Who was asked to do what — your queue, the branch's live tasks, and the closed list. Completing a task acknowledges the work; the putaway, count or load it points at still runs its own flow.",
    history:
        'Every movement this branch’s stock ledger has recorded, newest first — filter by movement type or product.',
    aging: 'Stock on hand bucketed by how long each line has sat since stock last came in — a sale or transfer out no longer resets the clock.',
    locations:
        'The physical storage map — zones, racks and bins with capacity, plus putaway and release for unassigned stock.',
};

const bucketTone: Record<string, string> = {
    '0-30': 'text-success',
    '31-60': 'text-chart-2',
    '61-90': 'text-warning',
    '90+': 'text-destructive',
};

export default function WarehousingIndex({
    branches,
    selectedBranch,
    tabs,
    tab,
    stats,
    attention,
    overview,
    inbound,
    transfers,
    logEvents,
    inboundLogCounts,
    inboundCounts,
    inboundStats,
    schedules,
    inboundOperator,
    dispatch,
    supplierReturns,
    dispatchCounts,
    dispatchStats,
    dispatchHistory,
    dispatchHistoryCounts,
    dispatchHistoryStats,
    operator,
    stocks,
    stockSummary,
    stockHistory,
    counts,
    countSub,
    countScopes,
    countSummary,
    countDetail,
    docks,
    dockBookings,
    dockSummary,
    dockSub,
    dockDate,
    dockHistory,
    dockAttachOptions,
    dockVehicles,
    tasks,
    taskDone,
    taskStats,
    taskSub,
    taskAssignees,
    taskOptions,
    taskTeamLoad,
    stockMovements,
    aging,
    agingBuckets,
    locations,
    can,
    labelTypes,
    printPurchaseOrder,
    filters,
}: IndexProps) {
    const go = (query: Record<string, string | number>) =>
        router.get(
            '/warehousing',
            { branch: filters.branch, tab: filters.tab, ...query },
            { preserveState: true, preserveScroll: true },
        );

    const [labelsOpen, setLabelsOpen] = useState(false);
    const [labelSizes, setLabelSizes] = useState<Record<LabelType, LabelSize>>({
        products: 'small',
        locations: 'small',
        docks: 'small',
    });

    const openLabelSheet = (type: LabelType, size: LabelSize) =>
        window.open(
            route('warehousing.labels', {
                branch: filters.branch,
                type,
                size,
            }),
            '_blank',
        );

    const labelRows: {
        key: LabelType;
        title: string;
        hint: string;
        needs: string;
        icon: typeof Package;
    }[] = [
        {
            key: 'products',
            title: 'Product labels',
            hint: 'Name, price, SKU and barcode for every stocked product.',
            needs: 'stock labels',
            icon: Package,
        },
        {
            key: 'locations',
            title: 'Location labels',
            hint: 'Zone, rack and bin strips with the same path as the Locations tab.',
            needs: 'bins & putaway',
            icon: MapPin,
        },
        {
            key: 'docks',
            title: 'Dock signage',
            hint: 'Wall signs for each active loading bay.',
            needs: 'dock slots',
            icon: Truck,
        },
    ];

    const { flash } = usePage<{
        flash?: {
            success?: string;
            error?: string;
            warning?: string;
            putaway?: PutawayPrompt | null;
        };
    }>().props;

    const { auth } = usePage<{
        auth: { user: { id: number } };
    }>().props;

    const [putaway, setPutaway] = useState<PutawayPrompt | null>(null);
    const [putawayRows, setPutawayRows] = useState<
        { warehouse_location_id: string; quantity: string }[]
    >([]);
    const [putawaySaving, setPutawaySaving] = useState(false);

    useEffect(() => {
        if (flash?.error) toast.error(flash.error);
        else if (flash?.warning) toast.warning(flash.warning);
        else if (flash?.success) toast.success(flash.success);
    }, [flash?.success, flash?.error, flash?.warning]);

    useEffect(() => {
        if (!flash?.putaway) return;

        setPutaway(flash.putaway);
        setPutawayRows(
            flash.putaway.items.map((item) => ({
                warehouse_location_id: '',
                quantity: String(item.quantity),
            })),
        );
    }, [flash?.putaway]);

    const dismissPutaway = (leaveAsTask = false) => {
        const prompt = putaway;

        setPutaway(null);
        setPutawayRows([]);

        if (leaveAsTask && prompt?.source_type && prompt.source_id) {
            router.post(
                route('warehousing.tasks.from-putaway'),
                {
                    branch_id: prompt.branch_id,
                    source_type: prompt.source_type,
                    source_id: prompt.source_id,
                    items: prompt.items,
                },
                {
                    preserveScroll: true,
                    onError: () =>
                        toast.error(
                            'Could not leave a putaway task — place the goods instead.',
                        ),
                },
            );

            return;
        }

        router.reload({ only: ['flash'] });
    };

    const submitPutaway = () => {
        if (!putaway) return;

        const lines: {
            warehouse_location_id: number;
            product_id: number;
            quantity: number;
        }[] = [];
        const missing: number[] = [];

        putaway.items.forEach((item, index) => {
            const row = putawayRows[index];
            if (!row) return;

            const quantity = Number(row.quantity);

            if (quantity > 0 && !row.warehouse_location_id) {
                missing.push(index);
                return;
            }

            if (quantity > 0) {
                lines.push({
                    warehouse_location_id: Number(row.warehouse_location_id),
                    product_id: item.product_id,
                    quantity,
                });
            }
        });

        if (missing.length > 0) {
            return toast.error(
                'Choose a bin for every item you want to place.',
            );
        }

        if (lines.length === 0) {
            return toast.error('Pick at least one bin to place goods into.');
        }

        setPutawaySaving(true);
        router.post(
            route('warehousing.putaway.batch'),
            { branch_id: putaway.branch_id, items: lines },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setPutaway(null);
                    setPutawayRows([]);
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not put the goods away.',
                    ),
                onFinish: () => setPutawaySaving(false),
            },
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Warehousing" />

            <div className="flex h-full min-w-0 flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Warehousing"
                    eyebrow={selectedBranch.pack_label}
                    description={`${selectedBranch.name} — inbound, dispatch, live stock and its ledger in one board.`}
                    actions={
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                            {branches.length > 1 && (
                                <Select
                                    value={String(filters.branch)}
                                    onValueChange={(value) =>
                                        go({ branch: value, page: 1 })
                                    }
                                >
                                    <SelectTrigger className="h-9 w-full sm:w-[230px]">
                                        <SelectValue placeholder="Branch" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {branches.map((branch) => (
                                            <SelectItem
                                                key={branch.id}
                                                value={String(branch.id)}
                                            >
                                                {branch.name} ·{' '}
                                                {branch.pack_label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                            {(labelTypes.products ||
                                labelTypes.locations ||
                                labelTypes.docks) && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9 w-full gap-1.5 sm:w-auto"
                                    onClick={() => setLabelsOpen(true)}
                                >
                                    <Printer className="h-4 w-4" />
                                    Labels
                                </Button>
                            )}
                        </div>
                    }
                />

                <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {tabs.map((item) => {
                        const Icon = tabIcons[item.id] ?? LayoutGrid;
                        const active = item.id === tab;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                disabled={!item.enabled}
                                title={
                                    item.enabled
                                        ? undefined
                                        : `${item.label} is not part of this branch machinery pack`
                                }
                                onClick={() =>
                                    item.enabled &&
                                    !active &&
                                    go({ tab: item.id, page: 1 })
                                }
                                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all ${
                                    active
                                        ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                        : item.enabled
                                          ? 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                                          : 'cursor-not-allowed text-muted-foreground/40'
                                }`}
                            >
                                <Icon
                                    size={15}
                                    className={active ? 'text-primary' : ''}
                                />
                                {item.label}
                            </button>
                        );
                    })}
                </div>

                <p className="-mt-2 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {tabDescriptions[tab]}
                </p>

                {tab !== 'overview' &&
                    tab !== 'stock' &&
                    tab !== 'history' &&
                    tab !== 'inbound' &&
                    tab !== 'counts' &&
                    tab !== 'docks' &&
                    tab !== 'returns' && (
                        <StatStrip columns={5}>
                            <StatCard
                                label="Inbound due"
                                value={stats.due}
                                hint={
                                    stats.overdue > 0
                                        ? `${stats.overdue} overdue`
                                        : 'All on schedule'
                                }
                                icon={Truck}
                                tone={stats.overdue > 0 ? 'danger' : 'primary'}
                            />
                            <StatCard
                                label="Dispatch queue"
                                value={stats.dispatch}
                                hint={
                                    stats.dispatch_overdue > 0
                                        ? `${stats.dispatch_overdue} overdue`
                                        : 'Nothing late'
                                }
                                icon={CalendarClock}
                                tone={
                                    stats.dispatch_overdue > 0
                                        ? 'warning'
                                        : 'info'
                                }
                            />
                            <StatCard
                                label="Stock lines"
                                value={stats.stock_lines}
                                hint="Products holding stock"
                                icon={Package}
                                tone="neutral"
                            />
                            <StatCard
                                label="Stock value"
                                value={formatAmount(stats.stock_value)}
                                hint="Ksh · at retail price"
                                icon={Wallet}
                                tone="success"
                            />
                            <StatCard
                                label="Delivery spend"
                                value={formatAmount(stats.spend_30d)}
                                hint={
                                    stats.spend_unpaid > 0
                                        ? `Ksh · ${formatAmount(stats.spend_unpaid)} unpaid · 30 days`
                                        : 'Ksh · settled · 30 days'
                                }
                                icon={Receipt}
                                tone={
                                    stats.spend_unpaid > 0
                                        ? 'warning'
                                        : 'neutral'
                                }
                            />
                        </StatStrip>
                    )}

                {tab === 'overview' && overview && (
                    <OverviewTab
                        branchName={selectedBranch.name}
                        features={selectedBranch.features}
                        stats={stats}
                        attention={attention}
                        overview={overview}
                        can={{
                            viewPurchaseOrders: can.viewPurchaseOrders,
                            viewTransfers: can.viewTransfers,
                        }}
                        canPrintLabels={
                            labelTypes.products ||
                            labelTypes.locations ||
                            labelTypes.docks
                        }
                        onOpenLabels={() => setLabelsOpen(true)}
                        go={go}
                    />
                )}

                {tab === 'inbound' &&
                    inbound &&
                    schedules &&
                    inboundOperator &&
                    inboundCounts &&
                    inboundStats && (
                        <InboundTab
                            branchId={filters.branch}
                            branchName={selectedBranch.name}
                            sub={
                                (filters.sub as
                                    | 'po'
                                    | 'transfers'
                                    | 'log'
                                    | null) ?? 'po'
                            }
                            status={filters.status}
                            inbound={inbound}
                            transfers={transfers}
                            logEvents={logEvents}
                            logCounts={inboundLogCounts}
                            counts={inboundCounts}
                            stats={inboundStats}
                            schedules={schedules}
                            operator={inboundOperator}
                            dateFrom={filters.date_from}
                            dateTo={filters.date_to}
                            printPurchaseOrder={printPurchaseOrder}
                        />
                    )}

                {tab === 'dispatch' && (
                    <DispatchTab
                        sub={
                            (filters.sub as 'center' | 'history' | null) ??
                            'center'
                        }
                        branchId={filters.branch}
                        branchName={selectedBranch.name}
                        dispatch={dispatch}
                        counts={dispatchCounts}
                        stats={dispatchStats}
                        history={dispatchHistory}
                        historyCounts={dispatchHistoryCounts}
                        historyStats={dispatchHistoryStats}
                        status={filters.status}
                        operator={operator}
                        can={{
                            sendTransfers: can.sendTransfers,
                            updateDispatchCost: can.updateDispatchCost,
                            printTransfers: can.printTransfers,
                            pickPack: can.pickPack,
                        }}
                        dateFrom={filters.date_from}
                        dateTo={filters.date_to}
                    />
                )}

                {tab === 'returns' && supplierReturns && (
                    <SupplierReturnsRegister
                        {...supplierReturns}
                        board={{ branch: filters.branch }}
                    />
                )}

                {tab === 'stock' && stocks && stockSummary && (
                    <StockTab
                        branchId={filters.branch}
                        branchName={selectedBranch.name}
                        stocks={stocks}
                        summary={stockSummary}
                    />
                )}

                {tab === 'counts' && counts && countScopes && countSummary && (
                    <CountsTab
                        branchId={filters.branch}
                        branchName={selectedBranch.name}
                        sub={countSub}
                        counts={counts}
                        scopes={countScopes}
                        summary={countSummary}
                        detail={countDetail ?? null}
                        can={{
                            viewCounts: can.viewCounts,
                            performCounts: can.performCounts,
                            postCounts: can.postCounts,
                        }}
                    />
                )}

                {tab === 'docks' &&
                    dockVehicles &&
                    (dockSub === 'history' ||
                        (docks && dockBookings && dockSummary)) && (
                        <DocksTab
                            branchId={filters.branch}
                            branchName={selectedBranch.name}
                            sub={dockSub}
                            date={dockDate}
                            docks={docks ?? []}
                            bookings={dockBookings ?? []}
                            summary={
                                dockSummary ?? {
                                    docks: 0,
                                    bookings: 0,
                                    on_site: 0,
                                    completed: 0,
                                }
                            }
                            vehicles={dockVehicles}
                            history={dockHistory}
                            attachOptions={dockAttachOptions}
                            can={{
                                manageDocks: can.manageDocks,
                                bookDocks: can.bookDocks,
                            }}
                        />
                    )}

                {tab === 'tasks' &&
                    taskStats &&
                    taskAssignees &&
                    (taskSub === 'done' || tasks) && (
                        <TasksTab
                            branchId={filters.branch}
                            branchName={selectedBranch.name}
                            sub={taskSub}
                            currentUserId={auth.user.id}
                            tasks={tasks ?? []}
                            stats={taskStats}
                            done={taskDone}
                            teamLoad={taskTeamLoad}
                            assignees={taskAssignees}
                            options={taskOptions}
                            can={{
                                manageTasks: can.manageTasks,
                                performTasks: can.performTasks,
                                viewEveryoneTasks: can.viewEveryoneTasks,
                            }}
                        />
                    )}

                {tab === 'history' && stockHistory && (
                    <HistoryTab
                        branchId={filters.branch}
                        branchName={selectedBranch.name}
                        stockHistory={stockHistory}
                        stockMovements={stockMovements}
                    />
                )}

                {tab === 'aging' && aging && agingBuckets && (
                    <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            {Object.values(agingBuckets).map((bucket) => (
                                <div
                                    key={bucket.bucket}
                                    className="card-surface p-3"
                                >
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        {bucket.bucket} days
                                    </p>
                                    <p
                                        className={`mt-1 text-lg font-semibold tabular-nums ${
                                            bucketTone[bucket.bucket] ??
                                            'text-foreground'
                                        }`}
                                    >
                                        {formatCurrency(bucket.value)}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        {bucket.lines} lines · {bucket.quantity}{' '}
                                        units
                                    </p>
                                </div>
                            ))}
                        </div>

                        <section className="overflow-hidden card-surface">
                            <TableShell
                                title="Stock ageing"
                                subtitle="Age is counted from the original receipt of each lot. Sales and transfers consume the oldest lots first, so a product can appear in more than one bucket."
                                paginated={aging}
                            >
                                <table className="hidden w-full text-[12.5px] md:table">
                                    <thead>
                                        <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                            <th className="px-3 py-2 font-semibold">
                                                Product
                                            </th>
                                            <th className="px-3 py-2 font-semibold">
                                                SKU
                                            </th>
                                            <th className="px-3 py-2 text-right font-semibold">
                                                Qty
                                            </th>
                                            <th className="px-3 py-2 text-right font-semibold">
                                                Value
                                            </th>
                                            <th className="px-3 py-2 font-semibold">
                                                Received
                                            </th>
                                            <th className="px-3 py-2 text-right font-semibold">
                                                Age
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {aging.data.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={6}
                                                    className="px-3 py-10 text-center text-muted-foreground"
                                                >
                                                    No stock lines in this view.
                                                </td>
                                            </tr>
                                        ) : (
                                            aging.data.map((row) => (
                                                <tr
                                                    key={`${row.product_id}-${row.bucket}`}
                                                    className="border-b border-border/60 last:border-0"
                                                >
                                                    <td className="px-3 py-2.5 font-medium text-foreground">
                                                        {row.name}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                                                        {row.sku ?? '—'}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                                        {row.quantity}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                                        {formatCurrency(
                                                            row.value,
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                                                        {formatDate(
                                                            row.received,
                                                        )}
                                                        <span className="ms-1.5 text-[10.5px] text-muted-foreground/70">
                                                            {row.lots}{' '}
                                                            {row.lots === 1
                                                                ? 'lot'
                                                                : 'lots'}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right">
                                                        <span
                                                            className={`font-medium tabular-nums ${
                                                                bucketTone[
                                                                    row.bucket
                                                                ] ??
                                                                'text-foreground'
                                                            }`}
                                                        >
                                                            {row.age_days}d
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>

                                <ul className="divide-y divide-border md:hidden">
                                    {aging.data.length === 0 ? (
                                        <li className="px-3 py-8 text-center text-[12px] text-muted-foreground">
                                            No stock lines in this view.
                                        </li>
                                    ) : (
                                        aging.data.map((row) => (
                                            <li
                                                key={`${row.product_id}-${row.bucket}`}
                                                className="px-3 py-2.5"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                                            {row.name}
                                                        </p>
                                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                                            {row.sku ?? '—'}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={`shrink-0 text-[12px] font-semibold tabular-nums ${
                                                            bucketTone[
                                                                row.bucket
                                                            ] ??
                                                            'text-foreground'
                                                        }`}
                                                    >
                                                        {row.age_days}d
                                                    </span>
                                                </div>
                                                <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                                                    <span>
                                                        {row.quantity} units
                                                    </span>
                                                    <span className="tabular-nums">
                                                        {formatCurrency(
                                                            row.value,
                                                        )}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                                                    Received{' '}
                                                    {formatDate(row.received)} ·{' '}
                                                    {row.lots}{' '}
                                                    {row.lots === 1
                                                        ? 'lot'
                                                        : 'lots'}
                                                </p>
                                            </li>
                                        ))
                                    )}
                                </ul>
                            </TableShell>
                        </section>
                    </div>
                )}

                {tab === 'locations' && locations && (
                    <LocationsTab
                        branchId={filters.branch}
                        locations={locations}
                        can={can}
                    />
                )}
            </div>

            <Dialog
                open={putaway !== null}
                onOpenChange={(open) => {
                    if (!open) dismissPutaway();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Put the goods away · {putaway?.branch_name}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Stock has landed in the branch. Pick a bin for each
                            item now, or leave the placement as a task for the
                            warehouse team.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid max-h-[55vh] gap-3 overflow-y-auto px-5 py-4">
                        {putaway?.items.map((item, index) => {
                            const row = putawayRows[index];

                            return (
                                <div
                                    key={`${item.product_id}-${index}`}
                                    className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_150px_90px]"
                                >
                                    <div>
                                        <p className="truncate text-[13px] font-medium text-foreground">
                                            {item.name}
                                        </p>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            {item.quantity} unit(s) received
                                        </p>
                                    </div>
                                    <Select
                                        value={row?.warehouse_location_id ?? ''}
                                        onValueChange={(value) =>
                                            setPutawayRows((rows) =>
                                                rows.map((entry, i) =>
                                                    i === index
                                                        ? {
                                                              ...entry,
                                                              warehouse_location_id:
                                                                  value,
                                                          }
                                                        : entry,
                                                ),
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Choose bin…" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {putaway.bins.map((bin) => (
                                                <SelectItem
                                                    key={bin.id}
                                                    value={String(bin.id)}
                                                >
                                                    {bin.path}
                                                    {bin.free !== null
                                                        ? ` (${bin.free} free)`
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Input
                                        type="number"
                                        min="0"
                                        max={item.quantity}
                                        step={QUANTITY_STEP}
                                        inputMode="decimal"
                                        value={row?.quantity ?? ''}
                                        onChange={(e) =>
                                            setPutawayRows((rows) =>
                                                rows.map((entry, i) =>
                                                    i === index
                                                        ? {
                                                              ...entry,
                                                              quantity:
                                                                  e.target
                                                                      .value,
                                                          }
                                                        : entry,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                            );
                        })}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => dismissPutaway()}
                            disabled={putawaySaving}
                        >
                            Skip for now
                        </Button>
                        {putaway?.source_type &&
                            putaway.source_id &&
                            selectedBranch.features.includes('Team tasks') && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => dismissPutaway(true)}
                                    disabled={putawaySaving}
                                >
                                    Leave as a task
                                </Button>
                            )}
                        <Button
                            type="button"
                            onClick={submitPutaway}
                            disabled={putawaySaving}
                        >
                            {putawaySaving ? 'Placing…' : 'Put away'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={labelsOpen} onOpenChange={setLabelsOpen}>
                <DialogContent className="sm:max-w-[520px]">
                    <DialogHeader>
                        <DialogTitle>Print labels</DialogTitle>
                        <DialogDescription className="text-[12px]">
                            A4 sheets with cut guides — product shelf labels,
                            location strips and dock signage for{' '}
                            {selectedBranch.name}.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2">
                        {labelRows.map((row) => {
                            const Icon = row.icon;
                            const available = labelTypes[row.key];
                            const size = labelSizes[row.key];

                            return (
                                <div
                                    key={row.key}
                                    className={`rounded-xl border border-border p-3 ${
                                        available ? '' : 'opacity-60'
                                    }`}
                                >
                                    <div className="flex items-start gap-3">
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                            <Icon size={16} />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[13px] font-semibold text-foreground">
                                                {row.title}
                                            </p>
                                            <p className="text-[11px] leading-snug text-muted-foreground">
                                                {available
                                                    ? row.hint
                                                    : `Not on this branch — enable ${row.needs} to print.`}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="mt-3 flex items-center gap-2">
                                        <div className="flex flex-1 overflow-hidden rounded-lg border border-border">
                                            {(
                                                [
                                                    'small',
                                                    'medium',
                                                    'large',
                                                ] as LabelSize[]
                                            ).map((option) => (
                                                <button
                                                    key={option}
                                                    type="button"
                                                    disabled={!available}
                                                    onClick={() =>
                                                        setLabelSizes(
                                                            (sizes) => ({
                                                                ...sizes,
                                                                [row.key]:
                                                                    option,
                                                            }),
                                                        )
                                                    }
                                                    className={`flex-1 px-2 py-1.5 text-[11px] font-medium capitalize transition-colors ${
                                                        size === option
                                                            ? 'bg-primary text-primary-foreground'
                                                            : 'text-muted-foreground hover:bg-secondary'
                                                    }`}
                                                >
                                                    {option}
                                                </button>
                                            ))}
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={!available}
                                            onClick={() =>
                                                openLabelSheet(row.key, size)
                                            }
                                            className="gap-1.5"
                                        >
                                            <Printer size={13} />
                                            Print
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <p className="text-[10.5px] text-muted-foreground">
                        Opens a print-ready sheet in a new tab. Products without
                        a barcode print with their SKU only.
                    </p>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}

function TableShell({
    title,
    subtitle,
    paginated,
    children,
}: {
    title: string;
    subtitle: string;
    paginated: Paginated<unknown>;
    children: ReactNode;
}) {
    return (
        <>
            <div className="flex flex-col gap-1 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        {title}
                    </h2>
                    <p className="text-[11.5px] text-muted-foreground">
                        {subtitle}
                    </p>
                </div>
                <p className="text-[11.5px] text-muted-foreground">
                    {paginated.total === 0
                        ? 'No rows'
                        : `Showing ${paginated.from}–${paginated.to} of ${paginated.total}`}
                </p>
            </div>
            <div className="overflow-x-auto">{children}</div>
            {paginated.last_page > 1 && (
                <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                    <PagerLink link={paginated.links[0]} label="Previous" />
                    <p className="text-[11.5px] text-muted-foreground">
                        Page {paginated.current_page} of {paginated.last_page}
                    </p>
                    <PagerLink
                        link={paginated.links[paginated.links.length - 1]}
                        label="Next"
                    />
                </div>
            )}
        </>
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
        <Link
            href={link.url}
            preserveScroll
            className="text-[11.5px] font-medium text-primary hover:underline"
        >
            {label}
        </Link>
    );
}
