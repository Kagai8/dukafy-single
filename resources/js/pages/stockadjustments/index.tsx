/* eslint-disable @typescript-eslint/no-explicit-any */
import { StockAdjustmentHistoryConfig } from '@/components/config/forms/stock-adjustment-history-modal-form';
import { StockAdjustmentTableConfig } from '@/components/config/tables/stockadjustment-table';
import CustomTable from '@/components/custom-table';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { SimpleModalForm } from '@/components/simple-custom-modal-form';
import { Button } from '@/components/ui/button';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { FileSpreadsheet, FileText, History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory Management', href: '/stocks' },
    { title: 'Adjustment History', href: '/stock-adjustments' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface StockAdjustment {
    id: number;
    type: 'in' | 'out';
    quantity: number;
    reason: string;
    notes: string | null;
    old_stock: number;
    new_stock: number;
    product_name: string;
    product_sku?: string | null;
    branch_name: string;
    adjusted_by: string;
    created_at: string;
}

interface StockAdjustmentPagination {
    data: StockAdjustment[];
    links: LinkProps[];
    from: number;
    to: number;
    total: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom?: string | null;
    dateTo?: string | null;
    type?: 'in' | 'out' | null;
}

interface IndexProps {
    adjustments: StockAdjustmentPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
}

const movementOf = (type: 'in' | 'out') =>
    type === 'in' ? 'Stock in' : 'Stock out';

const signedQty = (row: StockAdjustment) =>
    `${row.type === 'in' ? '+' : '−'}${row.quantity}`;

const shortDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
    }).format(date);
};

export default function StockAdjustmentIndex({
    adjustments,
    filters,
    totalCount,
    filteredCount,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const { data: filtersForm, setData: setFilterData } = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        type: filters.type || null,
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
    const [selected, setSelected] = useState<StockAdjustment | null>(null);
    const [viewOpen, setViewOpen] = useState(false);

    const applyFilters = (newFilters: Partial<FilterProps>) => {
        const updatedFilters = { ...filtersForm, ...newFilters };
        const query: Record<string, string> = {};
        (['search', 'perPage', 'dateFrom', 'dateTo', 'type'] as const).forEach(
            (key) => {
                const value = updatedFilters[key];
                if (value !== null && value !== undefined && value !== '') {
                    query[key] = String(value);
                }
            },
        );
        if (query.perPage === '10') delete query.perPage;

        router.get(route('stock-adjustments.index'), query, {
            preserveState: true,
            replace: true,
        });
    };

    const syncFilters = (query: Record<string, string>) => {
        setFilterData({
            search: query.search ?? '',
            perPage: query.perPage ?? filtersForm.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            type: (query.type as 'in' | 'out' | undefined) || null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'type',
            label: 'Movement type',
            placeholder: 'Any movement',
            options: [
                { label: 'Any movement', value: '' },
                { label: 'Stock in', value: 'in' },
                { label: 'Stock out', value: 'out' },
            ],
        },
        {
            type: 'date-range',
            label: 'Adjusted between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.type ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        type: filtersForm.type || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const monthStart = new Date();
    monthStart.setDate(1);
    const today = new Date().toISOString().slice(0, 10);
    const presets: { name: string; query: Record<string, string> }[] = [
        { name: 'Stock in', query: { type: 'in' } },
        { name: 'Stock out', query: { type: 'out' } },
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
        applyFilters({ search: value });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('stock-adjustments.index'),
            {},
            { preserveState: true, replace: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        applyFilters({ perPage: value });
    };

    const handleApplyFilters = (values: FilterValues) => {
        const nextType =
            values.type === 'in' || values.type === 'out' ? values.type : null;
        syncFilters({
            search: filtersForm.search,
            perPage: filtersForm.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
            type: nextType || '',
        });
        applyFilters({
            dateFrom: values.dateFrom || null,
            dateTo: values.dateTo || null,
            type: nextType,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        const nextType =
            query.type === 'in' || query.type === 'out' ? query.type : null;
        applyFilters({
            search: query.search ?? '',
            perPage: query.perPage ?? filtersForm.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            type: nextType,
        });
    };

    const tableData = adjustments.data.map((row) => ({
        ...row,
        movement_label: movementOf(row.type),
        quantity_label: signedQty(row),
        created_label: shortDate(row.created_at),
    }));

    const openView = (row: StockAdjustment) => {
        setSelected(row);
        setViewOpen(true);
    };

    const exportPDF = (row: StockAdjustment) =>
        window.open(
            route('stock-adjustments.exportSinglePdf', row.id),
            '_blank',
        );

    const exportExcel = (row: StockAdjustment) =>
        window.open(
            route('stock-adjustments.exportSingleExcel', row.id),
            '_blank',
        );

    const bulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No adjustments selected');
        window.open(
            route('stock-adjustments.bulkExportPDF', { ids: ids.join(',') }),
            '_blank',
        );
    };

    const bulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No adjustments selected');
        window.open(
            route('stock-adjustments.bulkExportExcel', { ids: ids.join(',') }),
            '_blank',
        );
    };

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        else if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const viewRecord = selected
        ? {
              ...selected,
              name: selected.product_name,
              movement_label: movementOf(selected.type),
              quantity_label: signedQty(selected),
              created_label: shortDate(selected.created_at),
              notes: selected.notes || '—',
          }
        : null;

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Stock History" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Stock history"
                    count={totalCount}
                    description="Every manual stock correction, with who made it, why, and the stock level before and after."
                />

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search product, branch, reason or staff…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="stock-adjustments"
                        currentQuery={Object.fromEntries(
                            Object.entries(filtersForm)
                                .filter(([, v]) => v !== null && v !== '')
                                .map(([k, v]) => [k, String(v)]),
                        )}
                        onApply={handleSavedView}
                        presets={presets}
                    />
                </ModuleToolbar>

                <CustomTable
                    moduleName="Stock adjustment history"
                    columns={StockAdjustmentTableConfig.columns}
                    actions={StockAdjustmentTableConfig.actions}
                    data={tableData}
                    from={adjustments.from}
                    onView={(row: any) => openView(row)}
                    onExportPDF={exportPDF}
                    onExportExcel={exportExcel}
                    onBulkExportPDF={bulkExportPDF}
                    onBulkExportExcel={bulkExportExcel}
                    compact
                    tableFixed
                    showRowNumber={false}
                    tableMinWidth="min-w-0"
                />

                {adjustments.data && adjustments.data.length > 0 && (
                    <Pagination
                        products={adjustments}
                        perPage={filtersForm.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filtersForm.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter stock history"
                    description="Narrow the history by movement type or when stock was adjusted."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>

            <SimpleModalForm
                title={StockAdjustmentHistoryConfig.title}
                description={StockAdjustmentHistoryConfig.description}
                fields={StockAdjustmentHistoryConfig.fields}
                buttons={[]}
                data={{}}
                setData={() => {}}
                handleSubmit={() => {}}
                open={viewOpen}
                onOpenChange={setViewOpen}
                mode="view"
                layout="split"
                identityIcon={History}
                entityLabel={StockAdjustmentHistoryConfig.entityLabel}
                identityCaption={
                    viewRecord
                        ? `${viewRecord.movement_label} · ${viewRecord.quantity_label} units`
                        : ''
                }
                identityMeta={viewRecord ? `#${viewRecord.id}` : undefined}
                viewRecord={viewRecord}
                viewActions={
                    viewRecord ? (
                        <>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 px-3 text-[12.5px]"
                                onClick={() => exportPDF(viewRecord)}
                            >
                                <FileText className="h-3.5 w-3.5" />
                                PDF
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 px-3 text-[12.5px]"
                                onClick={() => exportExcel(viewRecord)}
                            >
                                <FileSpreadsheet className="h-3.5 w-3.5" />
                                Excel
                            </Button>
                        </>
                    ) : null
                }
            />
        </AppLayout>
    );
}
