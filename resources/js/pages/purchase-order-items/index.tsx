/* eslint-disable @typescript-eslint/no-explicit-any */
import ComplexTable from '@/components/complex-table';
import { PurchaseOrderItemTableConfig } from '@/components/config/tables/purchase-order-items-table';
import { toast } from '@/components/custom-toast';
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
import AppLayout from '@/layouts/app-layout';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { CheckCircle, FileText, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Procurement', href: '/purchase-orders' },
    { title: 'Item Report', href: '/purchase-order-items' },
];

export default function Index({ items, filters, stats }: any) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    // Explicit shape so `any`-typed props don't make FormDataKeys recurse infinitely.
    const { data: filterData, setData: setFilterData } = useForm<{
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

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (
        overrides: Partial<typeof filterData> = {},
    ): Record<string, string> => {
        const merged = { ...filterData, ...overrides };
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

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(
            route('purchase-order-items.index'),
            buildQuery({ search: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const syncFilters = (query: Record<string, string>) => {
        setFilterData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterData.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'date-range',
            label: 'Order date',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount = filterData.dateFrom || filterData.dateTo ? 1 : 0;

    const drawerValues: FilterValues = {
        dateFrom: filterData.dateFrom || '',
        dateTo: filterData.dateTo || '',
    };

    const today = new Date().toISOString().split('T')[0];
    const monthStart = new Date();
    monthStart.setDate(1);
    const itemPresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('purchase-order-items.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(
            route('purchase-order-items.index'),
            buildQuery({ perPage: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterData.search,
            perPage: filterData.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('purchase-order-items.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('purchase-order-items.index'),
            { ...query, perPage: query.perPage ?? filterData.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('purchase-order-items.bulk-export.pdf') +
                `?ids=${ids.join(',')}`,
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('purchase-order-items.bulk-export.excel') +
                `?ids=${ids.join(',')}`,
            '_blank',
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="PO Item Report" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Purchase order items"
                    count={items.total}
                    description="Every line ordered from suppliers with its cost and arrival status. Use this to chase short deliveries."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Draft items"
                        value={(stats?.draft_items || 0).toLocaleString()}
                        hint="Lines still being prepared"
                        icon={FileText}
                        tone="neutral"
                    />
                    <StatCard
                        label="Pending arrival"
                        value={`KSh ${formatMoney(stats?.pending_value || 0)}`}
                        hint="Cost of ordered items"
                        icon={Truck}
                        tone="primary"
                    />
                    <StatCard
                        label="Received items"
                        value={(stats?.received_items || 0).toLocaleString()}
                        hint="Delivered lines"
                        icon={CheckCircle}
                        tone="success"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Order lines
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by product, SKU, order number or supplier, then
                        select rows to export.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterData.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search product, SKU, order number or supplier…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="purchase-order-items"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={itemPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={PurchaseOrderItemTableConfig.moduleName}
                    columns={PurchaseOrderItemTableConfig.columns}
                    actions={PurchaseOrderItemTableConfig.actions}
                    data={items.data}
                    from={items.from}
                    onRowClick={(item: any) =>
                        router.get(route('purchase-orders.index'), {
                            search: item.po_number,
                        })
                    }
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal={false}
                    filtered={
                        !!filterData.search ||
                        !!filterData.dateFrom ||
                        !!filterData.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {items.data && items.data.length > 0 && (
                    <Pagination
                        products={items}
                        perPage={filterData.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={items.total}
                        filteredCount={items.total}
                        search={filterData.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter order lines"
                    description="Narrow lines by the date their order was placed."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>
        </AppLayout>
    );
}
