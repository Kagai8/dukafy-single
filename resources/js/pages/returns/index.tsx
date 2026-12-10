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
import { CreateReturnDialog } from '@/components/returns/create-return-dialog';
import { ReturnDetailDialog } from '@/components/returns/return-detail-dialog';
import {
    type ReturnRow,
    type ReturnsPageProps,
} from '@/components/returns/types';
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { Head, router, usePage } from '@inertiajs/react';
import { Eye, PackageCheck, PackageX, RotateCcw, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Sales', href: '/invoices' },
    { title: 'Returns', href: '/returns' },
];

const columns: TableColumn[] = [
    {
        label: 'Return #',
        key: 'return_number',
        className: 'font-mono font-medium',
    },
    { label: 'Date', key: 'return_date', type: 'date' },
    {
        label: 'Customer',
        key: 'customer',
        type: 'identity',
        subKey: 'customer_number',
    },
    { label: 'Branch', key: 'branch' },
    { label: 'Source', key: 'source_type' },
    { label: 'Reference', key: 'source_reference', className: 'font-mono' },
    { label: 'Settlement', key: 'settlement', type: 'status' },
    {
        label: 'Refunded',
        key: 'refunded_amount',
        type: 'currency',
        className: 'text-right',
    },
    {
        label: 'Restocked',
        key: 'restored_units',
        className: 'text-center',
    },
    { label: 'Damaged', key: 'damaged_units', className: 'text-center' },
    { label: 'Status', key: 'status', type: 'status' },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-20 text-center',
    },
];

const actions: ActionConfig[] = [{ label: 'View', icon: Eye }];

export default function ReturnsIndex({
    returns,
    stats,
    branches,
    products,
    customers,
    refund_methods,
    reasons,
    filters,
    can,
}: ReturnsPageProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [search, setSearch] = useState(filters.search ?? '');
    const [branchId, setBranchId] = useState(
        filters.branch_id ? String(filters.branch_id) : '',
    );
    const [settlement, setSettlement] = useState(filters.settlement ?? '');
    const [status, setStatus] = useState(filters.status ?? '');
    const [dateFrom, setDateFrom] = useState(filters.date_from ?? '');
    const [dateTo, setDateTo] = useState(filters.date_to ?? '');

    const [createOpen, setCreateOpen] = useState(false);
    const [detail, setDetail] = useState<ReturnRow | null>(null);
    const [cancelTarget, setCancelTarget] = useState<ReturnRow | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    useEffect(() => {
        setSearch(filters.search ?? '');
        setBranchId(filters.branch_id ? String(filters.branch_id) : '');
        setSettlement(filters.settlement ?? '');
        setStatus(filters.status ?? '');
        setDateFrom(filters.date_from ?? '');
        setDateTo(filters.date_to ?? '');
    }, [filters]);

    const buildQuery = (overrides: Record<string, string> = {}) => {
        const query: Record<string, string> = {
            search,
            branch_id: branchId,
            settlement,
            status,
            date_from: dateFrom,
            date_to: dateTo,
            ...overrides,
        };

        return Object.fromEntries(
            Object.entries(query).filter(([, value]) => value !== ''),
        );
    };

    const visit = (overrides: Record<string, string> = {}) =>
        router.get(route('returns.index'), buildQuery(overrides), {
            preserveState: true,
            preserveScroll: true,
        });

    const resetFilters = () => {
        setSearch('');
        setBranchId('');
        setSettlement('');
        setStatus('');
        setDateFrom('');
        setDateTo('');
        router.get(
            route('returns.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const activeFilterCount =
        (branchId ? 1 : 0) +
        (settlement ? 1 : 0) +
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
            key: 'settlement',
            label: 'Settlement',
            placeholder: 'Any settlement',
            options: [
                { label: 'Any settlement', value: '' },
                { label: 'Refund paid out', value: 'refund' },
                { label: 'Credit note', value: 'credit_note' },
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
        settlement,
        status,
        date_from: dateFrom,
        date_to: dateTo,
    };

    const handleApplyFilters = (values: FilterValues) => {
        setBranchId(values.branch_id ?? '');
        setSettlement(values.settlement ?? '');
        setStatus(values.status ?? '');
        setDateFrom(values.date_from ?? '');
        setDateTo(values.date_to ?? '');
        visit({
            branch_id: values.branch_id ?? '',
            settlement: values.settlement ?? '',
            status: values.status ?? '',
            date_from: values.date_from ?? '',
            date_to: values.date_to ?? '',
        });
    };

    const confirmCancel = () => {
        if (!cancelTarget) return;

        setCancelling(true);
        router.post(
            route('returns.cancel', cancelTarget.id),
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
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Returns" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Returns"
                    count={returns.total}
                    description="Goods coming back from customers. Restock what is sellable, write off what is damaged, and either pay the refund out or record a credit note."
                />

                <StatStrip columns={4}>
                    <StatCard
                        label="Returns (30 days)"
                        value={(stats.returns || 0).toLocaleString()}
                        hint="Active return documents"
                        icon={RotateCcw}
                        tone="neutral"
                    />
                    <StatCard
                        label="Units restocked"
                        value={(stats.restored || 0).toLocaleString()}
                        hint="Back into sellable stock"
                        icon={PackageCheck}
                        tone="success"
                    />
                    <StatCard
                        label="Units damaged"
                        value={(stats.damaged || 0).toLocaleString()}
                        hint="Written off, not restocked"
                        icon={PackageX}
                        tone="danger"
                    />
                    <StatCard
                        label="Refunded"
                        value={`KSh ${formatMoney(stats.refunded || 0)}`}
                        hint={`${stats.credit_notes || 0} credit note${
                            stats.credit_notes === 1 ? '' : 's'
                        } instead`}
                        icon={Wallet}
                        tone="neutral"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Return register
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Every return keeps its source document, who processed it
                        and how the customer was settled. Open a row to review
                        the lines or cancel a mistake.
                    </p>
                </div>

                <ModuleToolbar
                    search={search}
                    onSearchChange={(value) => {
                        setSearch(value);
                        visit({ search: value });
                    }}
                    searchPlaceholder="Search return number, reference or customer…"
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
                                <RotateCcw size={15} /> Record return
                            </button>
                        ) : null
                    }
                />

                <CustomTable
                    moduleName="Returns"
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
                    title="Filter returns"
                    description="Narrow the register by branch, settlement, status or date."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={resetFilters}
                />

                <CreateReturnDialog
                    open={createOpen}
                    onOpenChange={setCreateOpen}
                    branches={branches}
                    products={products}
                    customers={customers}
                    refundMethods={refund_methods}
                    reasons={reasons}
                    defaultBranchId={
                        branchId ? Number(branchId) : (branches[0]?.id ?? null)
                    }
                />

                <ReturnDetailDialog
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
                    title="Cancel this return?"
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
                                Restocked units are pulled back out of stock,
                                any refund is reversed, and a fully returned
                                invoice reopens.
                            </span>
                        </span>
                    }
                    onConfirm={confirmCancel}
                />
            </div>
        </AppLayout>
    );
}
