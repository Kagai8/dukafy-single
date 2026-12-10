/* eslint-disable @typescript-eslint/no-explicit-any */
import ComplexTable from '@/components/complex-table';
import { SaleItemTableConfig } from '@/components/config/tables/sale-item-table';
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
import { CreditCard, Layers, Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Item Sales', href: '/sale-items' },
];

interface SaleItem {
    id: number;
    created_at: string;
    product_name: string;
    sku: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    price_category: string;
    reference_no: string;
    customer_name: string;
    branch_name: string;
    source_type: string;
}

interface ItemPagination {
    data: SaleItem[];
    links: any[];
    from: number;
    to: number;
    total: number;
}

interface ItemStats {
    total_items_sold: number;
    total_revenue: number;
    avg_ticket_item: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom: string | null;
    dateTo: string | null;
}

interface IndexProps {
    items: ItemPagination;
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: ItemStats;
}

export default function Index({
    items,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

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
            label: 'Sold between',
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
    const saleItemPresets: { name: string; query: Record<string, string> }[] = [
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
        router.get(route('sale-items.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('sale-items.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('sale-items.index'), buildQuery({ perPage: value }), {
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
        router.get(route('sale-items.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('sale-items.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleExportPDF = (item: SaleItem) =>
        window.open(route('sale-items.export.pdf.single', item.id), '_blank');
    const handleExportExcel = (item: SaleItem) =>
        window.open(route('sale-items.export.excel.single', item.id), '_blank');

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('sale-items.bulk-export.pdf', { ids: ids.join(',') }),
            '_blank',
        );
    };
    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('sale-items.bulk-export.excel', { ids: ids.join(',') }),
            '_blank',
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Sale Items" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Sale items"
                    count={totalCount}
                    description="Every product line sold, with its price type and branch context. Use this to audit what actually moved."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Items sold"
                        value={(stats?.total_items_sold || 0).toLocaleString()}
                        hint="Total quantity moved"
                        icon={Layers}
                        tone="primary"
                    />
                    <StatCard
                        label="Total revenue"
                        value={`KSh ${formatMoney(stats?.total_revenue || 0)}`}
                        hint="Sum of all item totals"
                        icon={CreditCard}
                        tone="success"
                    />
                    <StatCard
                        label="Average item price"
                        value={`KSh ${formatMoney(stats?.avg_ticket_item || 0)}`}
                        hint="Revenue per item line"
                        icon={Package}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Item lines
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by product, branch, price type or reference, then
                        select rows to export.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search product, branch, price type or ref…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="sale-items"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={saleItemPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={SaleItemTableConfig.moduleName}
                    columns={SaleItemTableConfig.columns}
                    actions={SaleItemTableConfig.actions}
                    data={items.data}
                    from={items.from}
                    onRowClick={(item: SaleItem) =>
                        router.get(route('sales.index'), {
                            search: item.reference_no,
                        })
                    }
                    onCustomAction={(label: string, item: SaleItem) => {
                        if (label === 'Export PDF') handleExportPDF(item);
                        if (label === 'Export Excel') handleExportExcel(item);
                    }}
                    onExportPDF={handleExportPDF}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                    isModal={false}
                />

                {items.data && items.data.length > 0 && (
                    <Pagination
                        products={items}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}
            </div>

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter sale items"
                description="Narrow the item lines by the date they were sold."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />
        </AppLayout>
    );
}
