import { ConfirmDialog } from '@/components/confirm-dialog';
import CustomTable, {
    type ActionConfig,
    type TableColumn,
} from '@/components/custom-table';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { CreateSupplierReturnDialog } from '@/components/supplier-returns/create-supplier-return-dialog';
import { SupplierReturnDetailDialog } from '@/components/supplier-returns/supplier-return-detail-dialog';
import {
    type SupplierReturnRow,
    type SupplierReturnsPageProps,
} from '@/components/supplier-returns/types';
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import { router, usePage } from '@inertiajs/react';
import { BadgeCheck, Clock3, Eye, RotateCcw, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const columns: TableColumn[] = [
    {
        label: 'Return #',
        key: 'return_number',
        className: 'font-mono font-medium',
    },
    { label: 'Date', key: 'return_date', type: 'date' },
    { label: 'Supplier', key: 'supplier' },
    { label: 'Branch', key: 'branch' },
    { label: 'Reference', key: 'source_reference', className: 'font-mono' },
    { label: 'Credit', key: 'credit_status', type: 'status' },
    { label: 'Credit ref', key: 'credit_reference', className: 'font-mono' },
    {
        label: 'Value',
        key: 'total_amount',
        type: 'currency',
        className: 'text-right',
    },
    { label: 'Units out', key: 'units_out', className: 'text-center' },
    { label: 'Status', key: 'status', type: 'status' },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-20 text-center',
    },
];

const actions: ActionConfig[] = [{ label: 'View', icon: Eye }];

interface SupplierReturnsRegisterProps extends SupplierReturnsPageProps {
    /** Set when embedded in the Warehousing board; keeps visits on the tab. */
    board?: { branch: number };
}

export function SupplierReturnsRegister({
    returns,
    stats,
    branches,
    suppliers,
    products,
    reasons,
    branch_stocks,
    filters,
    can,
    board,
}: SupplierReturnsRegisterProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [search, setSearch] = useState(filters.search ?? '');
    const [branchId, setBranchId] = useState(
        board || !filters.branch_id ? '' : String(filters.branch_id),
    );
    const [creditStatus, setCreditStatus] = useState(
        filters.credit_status ?? '',
    );
    const [status, setStatus] = useState(filters.status ?? '');
    const [dateFrom, setDateFrom] = useState(filters.date_from ?? '');
    const [dateTo, setDateTo] = useState(filters.date_to ?? '');

    const [createOpen, setCreateOpen] = useState(false);
    const [detail, setDetail] = useState<SupplierReturnRow | null>(null);
    const [cancelTarget, setCancelTarget] = useState<SupplierReturnRow | null>(
        null,
    );
    const [cancelling, setCancelling] = useState(false);
    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    useEffect(() => {
        // The board already toasts flash messages once for every tab.
        if (board) return;

        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash, board]);

    useEffect(() => {
        setSearch(filters.search ?? '');
        if (!board) {
            setBranchId(filters.branch_id ? String(filters.branch_id) : '');
        }
        setCreditStatus(filters.credit_status ?? '');
        setStatus(filters.status ?? '');
        setDateFrom(filters.date_from ?? '');
        setDateTo(filters.date_to ?? '');
    }, [filters, board]);

    const buildQuery = (overrides: Record<string, string> = {}) => {
        const query: Record<string, string> = {
            search,
            ...(board ? {} : { branch_id: branchId }),
            credit_status: creditStatus,
            status,
            date_from: dateFrom,
            date_to: dateTo,
            ...overrides,
        };

        return Object.fromEntries(
            Object.entries(query).filter(([, value]) => value !== ''),
        );
    };

    const visit = (overrides: Record<string, string> = {}) => {
        const query = buildQuery(overrides);
        const options = { preserveState: true, preserveScroll: true };

        if (board) {
            router.get(
                '/warehousing',
                { branch: board.branch, tab: 'returns', ...query },
                options,
            );

            return;
        }

        router.get(route('supplier-returns.index'), query, options);
    };

    const resetFilters = () => {
        setSearch('');
        setBranchId('');
        setCreditStatus('');
        setStatus('');
        setDateFrom('');
        setDateTo('');

        if (board) {
            router.get(
                '/warehousing',
                { branch: board.branch, tab: 'returns' },
                { preserveState: true, preserveScroll: true },
            );

            return;
        }

        router.get(
            route('supplier-returns.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const activeFilterCount =
        (branchId ? 1 : 0) +
        (creditStatus ? 1 : 0) +
        (status ? 1 : 0) +
        (dateFrom || dateTo ? 1 : 0);

    const filterFields: FilterField[] = [
        ...(branches.length > 1
            ? [
                  {
                      type: 'select' as const,
                      key: 'branch_id',
                      label: 'Branch',
                      placeholder: 'All branches',
                      options: [
                          { label: 'All branches', value: '' },
                          ...branches.map((branch) => ({
                              label: branch.name,
                              value: String(branch.id),
                          })),
                      ],
                  },
              ]
            : []),
        {
            type: 'select',
            key: 'credit_status',
            label: 'Supplier credit',
            placeholder: 'Any credit state',
            options: [
                { label: 'Any credit state', value: '' },
                { label: 'Credit pending', value: 'pending' },
                { label: 'Credit received', value: 'received' },
            ],
        },
        {
            type: 'select',
            key: 'status',
            label: 'Status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Cancelled', value: 'cancelled' },
            ],
        },
        {
            type: 'date-range',
            label: 'Return date',
            fromKey: 'date_from',
            toKey: 'date_to',
        },
    ];

    const drawerValues: FilterValues = {
        branch_id: branchId,
        credit_status: creditStatus,
        status,
        date_from: dateFrom,
        date_to: dateTo,
    };

    const handleApplyFilters = (values: FilterValues) => {
        setBranchId(values.branch_id ?? '');
        setCreditStatus(values.credit_status ?? '');
        setStatus(values.status ?? '');
        setDateFrom(values.date_from ?? '');
        setDateTo(values.date_to ?? '');
        visit({
            branch_id: values.branch_id ?? '',
            credit_status: values.credit_status ?? '',
            status: values.status ?? '',
            date_from: values.date_from ?? '',
            date_to: values.date_to ?? '',
        });
    };

    const confirmCancel = () => {
        if (!cancelTarget) return;

        setCancelling(true);
        router.post(
            route('supplier-returns.cancel', cancelTarget.id),
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelTarget(null);
                    setDetail(null);
                },
                onError: () =>
                    toast.error('The return could not be cancelled.'),
                onFinish: () => setCancelling(false),
            },
        );
    };

    return (
        <div className="flex min-w-0 flex-col gap-5">
            {!board && (
                <PageHeader
                    title="Supplier Returns"
                    count={returns.total}
                    description="Goods going back out to suppliers. Every return keeps the stock movement honest and tracks the credit you expect until the supplier settles it."
                />
            )}

            <StatStrip columns={4}>
                <StatCard
                    label="Returns (30 days)"
                    value={(stats.returns || 0).toLocaleString()}
                    hint="Active supplier returns"
                    icon={RotateCcw}
                    tone="neutral"
                />
                <StatCard
                    label="Units sent back"
                    value={(stats.units_out || 0).toLocaleString()}
                    hint="Out of sellable stock"
                    icon={Truck}
                    tone="info"
                />
                <StatCard
                    label="Credit pending"
                    value={`KSh ${formatMoney(stats.pending_total || 0)}`}
                    hint={`${stats.pending_count || 0} return${
                        stats.pending_count === 1 ? '' : 's'
                    } waiting on the supplier`}
                    icon={Clock3}
                    tone="warning"
                />
                <StatCard
                    label="Credit received"
                    value={`KSh ${formatMoney(stats.received_total || 0)}`}
                    hint="Settled by the supplier"
                    icon={BadgeCheck}
                    tone="success"
                />
            </StatStrip>

            <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                    Supplier return register
                </h2>
                <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                    Return against a received purchase order so quantities stay
                    matched, or write stock off without one. Open a row to mark
                    the credit received or cancel a mistake.
                </p>
            </div>

            <ModuleToolbar
                search={search}
                onSearchChange={(value) => {
                    setSearch(value);
                    visit({ search: value });
                }}
                searchPlaceholder="Search return number, PO or supplier…"
                onClear={resetFilters}
                activeFilterCount={activeFilterCount}
                onOpenFilters={() => setFilterDrawerOpen(true)}
                actions={
                    can.process ? (
                        <button
                            type="button"
                            onClick={() => setCreateOpen(true)}
                            className="flex h-9 items-center gap-1.5 rounded-[10px] bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                        >
                            <RotateCcw size={15} /> Return to supplier
                        </button>
                    ) : null
                }
            />

            <CustomTable
                moduleName="Supplier Returns"
                columns={columns}
                actions={actions}
                data={returns.data}
                from={returns.from}
                onView={(row) => setDetail(row)}
                isModal
            />

            {returns.data.length > 0 && (
                <Pagination
                    products={returns}
                    perPage="15"
                    onPerPageChange={() => undefined}
                    totalCount={returns.total}
                    filteredCount={returns.total}
                    search={search}
                />
            )}

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter supplier returns"
                description="Narrow the register by branch, credit state, status or date."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={resetFilters}
            />

            <CreateSupplierReturnDialog
                open={createOpen}
                onOpenChange={setCreateOpen}
                branches={branches}
                suppliers={suppliers}
                products={products}
                reasons={reasons}
                branchStocks={branch_stocks}
                defaultBranchId={
                    branchId ? Number(branchId) : (branches[0]?.id ?? null)
                }
            />

            <SupplierReturnDetailDialog
                record={detail}
                onClose={() => setDetail(null)}
                canProcess={can.process}
                onCancelRequest={(row) => setCancelTarget(row)}
            />

            <ConfirmDialog
                open={!!cancelTarget}
                onOpenChange={(open) => {
                    if (!open) setCancelTarget(null);
                }}
                title="Cancel this supplier return?"
                confirmLabel="Cancel return"
                processing={cancelling}
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Return{' '}
                            <span className="font-semibold text-foreground">
                                {cancelTarget?.return_number}
                            </span>{' '}
                            will be cancelled.
                        </span>
                        <span className="block">
                            The units go back into stock and the return stops
                            counting toward the supplier credit. If a credit was
                            already marked received, record its reversal with
                            the supplier yourself.
                        </span>
                    </span>
                }
                onConfirm={confirmCancel}
            />
        </div>
    );
}
