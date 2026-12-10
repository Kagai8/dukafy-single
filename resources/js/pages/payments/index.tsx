/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { PaymentFormConfig } from '@/components/config/forms/payment-modal-form';
import { PaymentTableConfig } from '@/components/config/tables/payment-table';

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
import { Banknote, Smartphone, Wallet } from 'lucide-react';
import { PaymentRecord } from './PaymentRecord';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Payments', href: '/payments' },
];

interface Payment {
    id: number;
    transaction_ref: string;
    payment_date: string;
    amount: number;
    method: string;
    status: string;
    customer_name: string;
    branch_name: string;
    user_name: string;
    payable_type_label: string;
}

interface PaymentStats {
    total_collected: number;
    mpesa_total: number;
    cash_total: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom: string | null;
    dateTo: string | null;
}

interface IndexProps {
    payments: {
        data: Payment[];
        links: any[];
        from: number;
        to: number;
        total: number;
    };
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: PaymentStats;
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
    const [selectedPayment, setSelectedPayment] = useState<Payment | null>(
        null,
    );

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

    // Mock form
    const handleSetData = () => {};
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setModalOpen(false);
    };

    // --- SINGLE EXPORT HANDLERS (Added these) ---
    const handleExportPDF = (payment: Payment) => {
        window.open(route('payments.export.pdf', payment.id), '_blank');
    };

    const handleExportExcel = (payment: Payment) => {
        window.open(route('payments.export.excel', payment.id), '_blank');
    };

    // --- OTHER ACTIONS ---
    const handleView = (payment: Payment) => {
        setSelectedPayment(payment);
        setModalOpen(true);
    };

    const handleCustomAction = (label: string, payment: Payment) => {
        if (label === 'Export PDF') handleExportPDF(payment);
        if (label === 'Export Excel') handleExportExcel(payment);
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('payments.bulk-export.pdf', { ids: ids.join(',') }),
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('payments.bulk-export.excel', { ids: ids.join(',') }),
            '_blank',
        );
    };

    // Filter Handlers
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
            label: 'Received between',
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
    const paymentPresets: { name: string; query: Record<string, string> }[] = [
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
        router.get(route('payments.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('payments.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('payments.index'), buildQuery({ perPage: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterForm.data.search,
            perPage: filterForm.data.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('payments.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('payments.index'),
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
            <Head title="Payments" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Payments received"
                    count={totalCount}
                    description="Audit log of all incoming funds by method, with the reference, customer and branch for every transaction."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Total collected"
                        value={`KSh ${formatMoney(stats?.total_collected || 0)}`}
                        hint="All payment methods"
                        icon={Wallet}
                        tone="primary"
                    />
                    <StatCard
                        label="M-Pesa received"
                        value={`KSh ${formatMoney(stats?.mpesa_total || 0)}`}
                        hint="Mobile money transactions"
                        icon={Smartphone}
                        tone="success"
                    />
                    <StatCard
                        label="Cash received"
                        value={`KSh ${formatMoney(stats?.cash_total || 0)}`}
                        hint="Physical cash on hand"
                        icon={Banknote}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Payment log
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by reference, customer, branch or method, then
                        open a payment for its details.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search ref, customer, branch or method…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <FinanceModalForm
                            key={
                                selectedPayment
                                    ? `pay-view-${selectedPayment.id}`
                                    : 'pay-view'
                            }
                            title={
                                selectedPayment
                                    ? `Payment ${selectedPayment.transaction_ref}`
                                    : 'Payment'
                            }
                            description="Where this money came from and what it settled."
                            fields={[]}
                            buttons={PaymentFormConfig.buttons}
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
                                    <PaymentRecord payment={selectedPayment} />
                                </div>
                            )}
                        </FinanceModalForm>
                    }
                >
                    <SavedViews
                        moduleKey="payments"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={paymentPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={PaymentTableConfig.moduleName}
                    columns={PaymentTableConfig.columns}
                    actions={PaymentTableConfig.actions}
                    data={payments.data}
                    from={payments.from}
                    onView={handleView}
                    onRowClick={handleView}
                    onCustomAction={handleCustomAction}
                    // 🟢 FIXED: Handlers passed explicitly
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
                    title="Filter payments"
                    description="Narrow the payment log by the date it was received."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>
        </AppLayout>
    );
}
