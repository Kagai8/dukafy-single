import ComplexTable from '@/components/complex-table';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// --- CONFIGURATION ---

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Stock Movement Report', href: '/stock-transfer-items' },
];

const ReportTableConfig = {
    moduleName: 'Stock Movements',
    columns: [
        { key: 'transfer_date', label: 'Date', sortable: true },
        { key: 'transfer_reference', label: 'Reference', sortable: true },
        {
            key: 'transfer_status',
            label: 'Status',
            sortable: true,
            type: 'badge',
        },
        { key: 'source_branch', label: 'From Branch', sortable: true },
        { key: 'destination_branch', label: 'To Branch', sortable: true },
        { key: 'product_name', label: 'Product', sortable: true },
        { key: 'product_sku', label: 'SKU', sortable: true },
        {
            key: 'quantity',
            label: 'Qty',
            sortable: true,
            className: 'text-right font-medium',
        },
    ],
    actions: [], // No individual row actions (Read-only)
};

// --- TYPES ---

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface TransferItem {
    id: number;
    transfer_reference: string;
    transfer_status: string;
    transfer_date: string;
    source_branch: string;
    destination_branch: string;
    product_name: string;
    product_sku: string;
    quantity: number;
}

interface PaginationData {
    data: TransferItem[];
    links: LinkProps[];
    from: number;
    to: number;
    total: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom: string | null;
    dateTo: string | null;
}

interface IndexProps {
    items: PaginationData;
    filters: FilterProps;
}

export default function Index({ items, filters }: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;
    const flashMessage = flash?.success || flash?.error;

    // Filter Form
    const { data: filterData, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    useEffect(() => {
        if (flashMessage) {
            const type = flash?.success ? 'success' : 'error';
            toast[type](flashMessage);
        }
    }, [flashMessage, flash]);

    // --- HANDLERS ---

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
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
            label: 'Transferred between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount = filterData.dateFrom || filterData.dateTo ? 1 : 0;

    const drawerValues: FilterValues = {
        dateFrom: filterData.dateFrom || '',
        dateTo: filterData.dateTo || '',
    };

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = new Date();
    monthStart.setDate(1);
    const movementPresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(
            route('stock-transfer-items.index'),
            buildQuery({ search: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('stock-transfer-items.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(
            route('stock-transfer-items.index'),
            buildQuery({ perPage: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterData.search,
            perPage: filterData.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('stock-transfer-items.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('stock-transfer-items.index'),
            { ...query, perPage: query.perPage ?? filterData.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // 🟢 BULK EXPORT HANDLERS (Connected to ComplexTable)
    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        // IDs are passed as a comma-separated string
        window.open(
            route('stock-transfer-items.bulk-export-pdf') +
                `?ids=${ids.join(',')}`,
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('stock-transfer-items.bulk-export-excel') +
                `?ids=${ids.join(',')}`,
            '_blank',
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Stock Movement Report" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Stock movement items"
                    count={items.total}
                    description="A detailed breakdown of every individual item moved between branches. Select rows with the checkboxes to export."
                />

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Movement lines
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by product, SKU or transfer reference to audit
                        what moved and where it went.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterData.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search by product, SKU or reference…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="stock-transfer-items"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={movementPresets}
                    />
                </ModuleToolbar>

                {/* 🟢 COMPLEX TABLE with Bulk Actions Enabled */}
                <ComplexTable
                    moduleName={ReportTableConfig.moduleName}
                    columns={ReportTableConfig.columns}
                    actions={ReportTableConfig.actions}
                    data={items.data}
                    from={items.from}
                    onRowClick={(item: TransferItem) =>
                        router.get(route('stock-transfers.index'), {
                            search: item.transfer_reference,
                        })
                    }
                    // Passing bulk handlers enables the selection checkboxes automatically
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterData.search ||
                        !!filterData.dateFrom ||
                        !!filterData.dateTo
                    }
                    onClearFilters={handleReset}
                    isModal={false}
                />

                {/* Pagination */}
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
            </div>

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter stock movements"
                description="Narrow the movement lines by the date they were transferred."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />
        </AppLayout>
    );
}
