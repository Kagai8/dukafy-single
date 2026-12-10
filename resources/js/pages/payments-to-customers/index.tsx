/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { PaymentToCustomerFormConfig } from '@/components/config/forms/payment-to-customer-modal-form';
import { PaymentToCustomerTableConfig } from '@/components/config/tables/payment-to-customer-table';

import ComplexTable from '@/components/complex-table';
import { toast } from '@/components/custom-toast';
import FinanceModalForm from '@/components/finance-modal-form';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { ArrowUpRight, Banknote, RotateCcw } from 'lucide-react';
import { CustomerPaymentRecord } from './CustomerPaymentRecord';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Outgoing Payments', href: '/payments-to-customers' },
];

interface OutgoingPayment {
    id: number;
    payment_date: string;
    amount: number;
    type: string;
    method: string;
    notes: string;
    customer_name: string;
    branch_name: string;
    user_name: string;
    source_label: string;
}

interface OutgoingStats {
    total_outgoing: number;
    refunds_total: number;
    change_total: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom: string | null;
    dateTo: string | null;
}

interface IndexProps {
    payments: {
        data: OutgoingPayment[];
        links: any[];
        from: number;
        to: number;
        total: number;
    };
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: OutgoingStats;
}

export default function Index({
    payments,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedPayment, setSelectedPayment] =
        useState<OutgoingPayment | null>(null);

    // Explicit shape so `any`-typed filters don't make FormDataKeys recurse infinitely.
    const filterForm = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const handleSetData = () => {};
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setModalOpen(false);
    };

    // --- HANDLERS ---

    // 🟢 SINGLE EXPORT HANDLERS
    const handleExportPDF = (payment: OutgoingPayment) => {
        window.open(
            route('payments-to-customers.export.pdf', payment.id),
            '_blank',
        );
    };

    const handleExportExcel = (payment: OutgoingPayment) => {
        window.open(
            route('payments-to-customers.export.excel', payment.id),
            '_blank',
        );
    };

    const handleView = (payment: OutgoingPayment) => {
        setSelectedPayment(payment);
        setModalOpen(true);
    };

    const handleCustomAction = (label: string, payment: OutgoingPayment) => {
        if (label === 'Export PDF') handleExportPDF(payment);
        if (label === 'Export Excel') handleExportExcel(payment);
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('payments-to-customers.bulk-export.pdf', {
                ids: ids.join(','),
            }),
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('payments-to-customers.bulk-export.excel', {
                ids: ids.join(','),
            }),
            '_blank',
        );
    };

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (['search', 'perPage', 'dateFrom', 'dateTo'] as const).forEach(
            (key) => {
                const value = merged[key];
                if (value !== null && value !== undefined && value !== '') {
                    query[key] = String(value);
                }
            },
        );
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'date-range',
            label: 'Paid between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0;

    const drawerValues: FilterValues = {
        dateFrom: filterForm.data.dateFrom || '',
        dateTo: filterForm.data.dateTo || '',
    };

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = new Date();
    monthStart.setDate(1);
    const outgoingPresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(
            route('payments-to-customers.index'),
            buildQuery({ search: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('payments-to-customers.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(
            route('payments-to-customers.index'),
            buildQuery({ perPage: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterForm.data.search,
            perPage: filterForm.data.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('payments-to-customers.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('payments-to-customers.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // Prepare view data
    const viewData = selectedPayment
        ? {
              ...selectedPayment,
              amount: `KSh ${formatMoney(selectedPayment.amount)}`,
          }
        : {};

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Outgoing Payments" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Outgoing payments"
                    count={totalCount}
                    description="Audit log of money returned to customers — refunds, change and other payouts — with the reason for each."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Total outgoing"
                        value={`KSh ${formatMoney(stats?.total_outgoing || 0)}`}
                        hint="Refunds and change given"
                        icon={ArrowUpRight}
                        tone="danger"
                    />
                    <StatCard
                        label="Total refunds"
                        value={`KSh ${formatMoney(stats?.refunds_total || 0)}`}
                        hint="Product returns"
                        icon={RotateCcw}
                        tone="warning"
                    />
                    <StatCard
                        label="Change given"
                        value={`KSh ${formatMoney(stats?.change_total || 0)}`}
                        hint="Balance returned at POS"
                        icon={Banknote}
                        tone="primary"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Outgoing log
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by customer or type, then open a payout to see
                        its detail.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search customer or type…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <FinanceModalForm
                            key={
                                selectedPayment
                                    ? `out-view-${selectedPayment.id}`
                                    : 'out-view'
                            }
                            title={
                                selectedPayment
                                    ? `Payout #${selectedPayment.id}`
                                    : 'Payout'
                            }
                            description="Customer, reason and source of this outgoing payment."
                            fields={[]}
                            buttons={PaymentToCustomerFormConfig.buttons}
                            data={viewData}
                            setData={handleSetData}
                            processing={false}
                            handleSubmit={handleSubmit}
                            errors={{}}
                            open={modalOpen}
                            onOpenChange={setModalOpen}
                            mode="view"
                            extraData={{}}
                            currentUserContext={null}
                            addButton={null}
                        >
                            {selectedPayment && (
                                <div className="mt-5 border-t border-border/70 pt-5">
                                    <CustomerPaymentRecord
                                        payment={selectedPayment}
                                    />
                                </div>
                            )}
                        </FinanceModalForm>
                    }
                >
                    <SavedViews
                        moduleKey="payments-to-customers"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={outgoingPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={PaymentToCustomerTableConfig.moduleName}
                    columns={PaymentToCustomerTableConfig.columns}
                    actions={PaymentToCustomerTableConfig.actions}
                    data={payments.data}
                    from={payments.from}
                    onView={handleView}
                    onRowClick={handleView}
                    onCustomAction={handleCustomAction}
                    // 🟢 WIRED UP HANDLERS
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {payments.data && payments.data.length > 0 && (
                    <Pagination
                        products={payments}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter outgoing payments"
                    description="Narrow the payout log by the date it was paid."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>
        </AppLayout>
    );
}
