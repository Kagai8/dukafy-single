/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { SalesFormConfig } from '@/components/config/forms/sale-modal-form';
import { SalesTableConfig } from '@/components/config/tables/sales-table';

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
import { Banknote, CreditCard, ShoppingCart } from 'lucide-react';
import { SaleRecord } from './SaleRecord';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Sales Ledger', href: '/sales' },
];

interface Sale {
    id: number;
    reference_no: string;
    created_at: string;
    created_at_formatted: string;
    customer_name: string;
    branch_name: string;
    user_name: string;
    source_type_label: string;
    total_amount: number;
    paid_amount: number; // Now derived correctly in backend
    payment_status: string;
    status: string;
    items: any[];
}

interface SalesPagination {
    data: Sale[];
    links: any[];
    from: number;
    to: number;
    total: number;
}

interface SalesStats {
    total_revenue: number;
    total_collected: number;
    total_transactions: number;
}

interface IndexProps {
    sales: SalesPagination;
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: SalesStats;
}

export default function Index({
    sales,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

    // Explicit shape so `any`-typed filters don't make FormDataKeys recurse infinitely.
    const filterForm = useForm<{
        search: string;
        perPage: string;
        dateFrom: string | null;
        dateTo: string | null;
    }>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const today = new Date().toISOString().split('T')[0];

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (
        overrides: Partial<{
            search: string;
            perPage: string;
            dateFrom: string | null;
            dateTo: string | null;
        }> = {},
    ) => {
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
            label: 'Sale date',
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

    const monthStart = new Date();
    monthStart.setDate(1);
    const salePresets: { name: string; query: Record<string, string> }[] = [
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
        router.get(route('sales.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('sales.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('sales.index'), buildQuery({ perPage: value }), {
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
        router.get(route('sales.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('sales.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleView = (sale: Sale) => {
        setSelectedSale(sale);
        setModalOpen(true);
    };

    const handleExportPDF = (sale: Sale) =>
        window.open(route('sales.export.pdf', sale.id), '_blank');
    const handleThermalReceipt = (sale: Sale) =>
        window.open(route('sales.thermal-receipt', sale.id), '_blank');
    const handleExportExcel = (sale: Sale) =>
        window.open(route('sales.export.excel', sale.id), '_blank');
    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('sales.bulk-export.pdf', { ids: ids.join(',') }),
            '_blank',
        );
    };
    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('sales.bulk-export.excel', { ids: ids.join(',') }),
            '_blank',
        );
    };

    // Prepare data for view modal (ReadOnly)
    const viewData = selectedSale
        ? {
              ...selectedSale,
              total_amount: `KSh ${formatMoney(selectedSale.total_amount)}`,
              paid_amount: `KSh ${formatMoney(selectedSale.paid_amount)}`,
          }
        : {};

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Sales Ledger" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Sales ledger"
                    count={totalCount}
                    description="Read-only record of every completed transaction, with what was billed, paid and left outstanding."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Total transactions"
                        value={(
                            stats?.total_transactions || 0
                        ).toLocaleString()}
                        hint="Count of sales records"
                        icon={ShoppingCart}
                        tone="primary"
                    />
                    <StatCard
                        label="Total revenue"
                        value={`KSh ${formatMoney(stats?.total_revenue || 0)}`}
                        hint="Gross sales value"
                        icon={CreditCard}
                        tone="success"
                    />
                    <StatCard
                        label="Cash collected"
                        value={`KSh ${formatMoney(stats?.total_collected || 0)}`}
                        hint="Estimated from fully paid sales"
                        icon={Banknote}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Transactions
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by reference or customer, then open a sale to see
                        its full breakdown.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search reference or customer…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="sales"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={salePresets}
                    />
                </ModuleToolbar>

                <div>
                    <FinanceModalForm
                        key={
                            selectedSale
                                ? `sale-view-${selectedSale.id}`
                                : 'sale-view'
                        }
                        title={
                            selectedSale
                                ? `Sale ${selectedSale.reference_no}`
                                : 'Sale record'
                        }
                        description="Customer, items and payment position for this record."
                        fields={[]}
                        buttons={SalesFormConfig.buttons}
                        data={viewData}
                        setData={() => {}}
                        processing={false}
                        handleSubmit={(e) => {
                            e.preventDefault();
                            setModalOpen(false);
                        }}
                        errors={{}}
                        open={modalOpen}
                        onOpenChange={setModalOpen}
                        mode="view"
                        extraData={{}}
                        currentUserContext={null}
                        addButton={null}
                    >
                        {selectedSale && (
                            <div className="mt-5 border-t border-border/70 pt-5">
                                <SaleRecord sale={selectedSale} />
                            </div>
                        )}
                    </FinanceModalForm>
                </div>

                <ComplexTable
                    moduleName={SalesTableConfig.moduleName}
                    columns={SalesTableConfig.columns}
                    actions={SalesTableConfig.actions}
                    data={sales.data}
                    from={sales.from}
                    onView={handleView}
                    onRowClick={handleView}
                    onCustomAction={(label: string, sale: Sale) => {
                        if (label === 'Export PDF') handleExportPDF(sale);
                        if (label === 'Thermal Receipt')
                            handleThermalReceipt(sale);
                        if (label === 'Export Excel') handleExportExcel(sale);
                    }}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal={false}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {sales.data && sales.data.length > 0 && (
                    <Pagination
                        products={sales}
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
                    title="Filter sales"
                    description="Narrow the ledger by transaction date."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>
        </AppLayout>
    );
}
