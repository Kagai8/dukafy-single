/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

// Config and Component Imports
import { StockModalFormConfig } from '@/components/config/forms/stock-modal-form';
import { StockTableConfig } from '@/components/config/tables/stock-table';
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
import RestockChooser, {
    type RestockTarget,
} from '@/components/restock-chooser';
import SimpleModalForm from '@/components/simple-custom-modal-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { StockHistoryDrawer } from '@/components/stock/stock-history-drawer';
import Pagination from '@/components/ui/pagination';
import { type BreadcrumbItem } from '@/types';
import { AlertCircle, DollarSign, TrendingDown, Warehouse } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Inventory Levels', href: '/stocks' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Stock {
    id: number;
    product_id: number;
    branch_id: number;
    current_stock: number;
    reorder_level: number;
    reorder_quantity: number;
    updated_at: string;
    product: { id: number; name: string; sku: string };
    branch: { id: number; name: string; code: string };
}

interface TableStock extends Stock {
    product_name: string;
    product_sku: string;
    branch_name: string;
    branch_code: string;
    current_stock_label: string;
    reorder_level_label: string;
    reorder_quantity_label: string;
    stock_status: 'Out of stock' | 'Low stock' | 'Healthy';
    updated_short: string;
}

interface StockForm {
    id: number;
    name: string;
    branch_name: string;
    current_stock: string;
    status: string;
    reorder_level: number;
    reorder_quantity: number;
    updated_at: string;
    _method?: 'PUT';
}

interface StockPagination {
    data: Stock[];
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
    branch_id?: string | null;
    stock_status?: string | null;
}

interface LookupItem {
    id: number;
    name: string;
}

interface StockStats {
    total_value: number;
    low_stock: number;
    out_of_stock: number;
}

interface IndexProps {
    stocks: StockPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: {
        branches: LookupItem[];
        products: LookupItem[];
        adjustmentReasons: LookupItem[];
    };
    stats: StockStats;
}

const EMPTY_FORM: StockForm = {
    id: 0,
    name: '',
    branch_name: '',
    current_stock: '',
    status: '',
    reorder_level: 0,
    reorder_quantity: 0,
    updated_at: '',
};

const formatQty = (value: unknown) =>
    new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 }).format(
        Number(value) || 0,
    );

const stockStatusOf = (stock: Stock) => {
    const current = Number(stock.current_stock) || 0;
    const reorder = Number(stock.reorder_level) || 0;

    if (current <= 0) return 'Out of stock' as const;
    if (reorder > 0 && current <= reorder) return 'Low stock' as const;
    return 'Healthy' as const;
};

// The API sends "04 Dec 2026 09:12"; the table only has room for the date.
const shortDate = (value: string) => {
    const parts = (value || '').trim().split(/\s+/);
    if (parts.length < 3) return value || '—';
    return `${parts[0]} ${parts[1]} ${parts[2].slice(2)}`;
};

export default function Index({
    stocks,
    filters,
    totalCount,
    filteredCount,
    stats,
    lookupData,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;
    const flashMessage = flash?.success || flash?.error;

    // --- STATE FOR REORDER POLICY MODAL ---
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'view' | 'edit'>('view');
    const [selectedStock, setSelectedStock] = useState<Stock | null>(null);
    const [historyStock, setHistoryStock] = useState<Stock | null>(null);

    const [restockTarget, setRestockTarget] = useState<RestockTarget | null>(
        null,
    );

    const { data, setData, reset, errors, processing, post } =
        useForm<StockForm>(EMPTY_FORM);

    const { data: filtersForm, setData: setFilterData } = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        branch_id: filters.branch_id || '',
        stock_status: filters.stock_status || '',
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const tableData: TableStock[] = useMemo(
        () =>
            stocks.data.map((stock) => ({
                ...stock,
                product_name: stock.product?.name ?? '—',
                product_sku: stock.product?.sku ?? '',
                branch_name: stock.branch?.name ?? '—',
                branch_code: stock.branch?.code ?? '',
                current_stock_label: formatQty(stock.current_stock),
                reorder_level_label: formatQty(stock.reorder_level),
                reorder_quantity_label: formatQty(stock.reorder_quantity),
                stock_status: stockStatusOf(stock),
                updated_short: shortDate(stock.updated_at),
            })),
        [stocks.data],
    );

    const viewRecord = useMemo(() => {
        if (!selectedStock) return null;

        return {
            name: selectedStock.product?.name ?? '',
            branch_name: `${selectedStock.branch?.name ?? ''} · ${selectedStock.branch?.code ?? ''}`,
            current_stock: formatQty(selectedStock.current_stock),
            status: stockStatusOf(selectedStock),
            reorder_level: formatQty(selectedStock.reorder_level),
            reorder_quantity: formatQty(selectedStock.reorder_quantity),
            updated_at: selectedStock.updated_at,
        };
    }, [selectedStock]);

    const buildQuery = (overrides: Record<string, string | null> = {}) => {
        const merged = { ...filtersForm, ...overrides };
        const query: Record<string, string> = {};
        (
            [
                'search',
                'perPage',
                'dateFrom',
                'dateTo',
                'branch_id',
                'stock_status',
            ] as const
        ).forEach((key) => {
            const value = merged[key];
            if (value !== null && value !== undefined && value !== '') {
                query[key] = String(value);
            }
        });
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        setFilterData({
            search: query.search ?? '',
            perPage: query.perPage ?? filtersForm.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            branch_id: query.branch_id ?? '',
            stock_status: query.stock_status ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'branch_id',
            label: 'Branch',
            placeholder: 'All branches',
            options: [
                { label: 'All branches', value: '' },
                ...lookupData.branches.map((branch) => ({
                    label: branch.name,
                    value: String(branch.id),
                })),
            ],
        },
        {
            type: 'select',
            key: 'stock_status',
            label: 'Stock level',
            placeholder: 'Any level',
            options: [
                { label: 'Any level', value: '' },
                { label: 'Healthy', value: 'healthy' },
                { label: 'Low stock', value: 'low' },
                { label: 'Out of stock', value: 'out' },
            ],
        },
        {
            type: 'date-range',
            label: 'Last updated between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.branch_id ? 1 : 0) +
        (filtersForm.stock_status ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        branch_id: filtersForm.branch_id || '',
        stock_status: filtersForm.stock_status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const stockPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Low stock', query: { stock_status: 'low' } },
        { name: 'Out of stock', query: { stock_status: 'out' } },
        { name: 'Healthy', query: { stock_status: 'healthy' } },
    ];

    const handleSetData = (key: string, value: any) => {
        const isNumericField = ['reorder_level', 'reorder_quantity'].includes(
            key,
        );
        if (isNumericField) {
            const numericValue =
                value === '' || value === null ? 0 : Number(value);
            setData(key as keyof StockForm, numericValue);
        } else if (key in data) {
            setData(key as keyof StockForm, value);
        }
    };

    useEffect(() => {
        if (flashMessage) {
            if (flash.success) toast.success(flash.success);
            if (flash.error) toast.error(flash.error);
        }
    }, [flashMessage, flash]);

    const openModal = (nextMode: 'view' | 'edit', stock: Stock) => {
        setMode(nextMode);
        setSelectedStock(stock);
        setData({
            id: stock.id,
            name: stock.product?.name ?? '',
            branch_name: `${stock.branch?.name ?? ''} · ${stock.branch?.code ?? ''}`,
            current_stock: formatQty(stock.current_stock),
            status: stockStatusOf(stock),
            reorder_level: Number(stock.reorder_level) || 0,
            reorder_quantity: Number(stock.reorder_quantity) || 0,
            updated_at: stock.updated_at,
            _method: 'PUT',
        });
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('view');
        setSelectedStock(null);
        reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedStock) return;

        post(route('stocks.update', selectedStock.id), {
            forceFormData: true,
            onSuccess: () => closeModal(),
            onError: () => {
                const errorMessages = errors && Object.values(errors).flat();
                const msg = errorMessages?.length
                    ? errorMessages.join(', ')
                    : 'The reorder policy could not be saved.';
                toast.error(msg);
            },
        });
    };

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('stocks.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('stocks.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('stocks.index'), buildQuery({ perPage: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleApplyFilters = (values: FilterValues) => {
        const next = { ...filtersForm, ...values };
        syncFilters({
            search: next.search,
            perPage: next.perPage,
            dateFrom: next.dateFrom || '',
            dateTo: next.dateTo || '',
            branch_id: next.branch_id || '',
            stock_status: next.stock_status || '',
        });
        router.get(route('stocks.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('stocks.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleExportPDF = (stock: Stock) => {
        window.open(route('stocks.export.pdf.single', stock.id), '_blank');
    };

    const handleExportExcel = (stock: Stock) => {
        window.open(route('stocks.export.excel.single', stock.id), '_blank');
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length)
            return toast.error('Select at least one stock line to export.');
        const url = route('stocks.bulk-export.pdf', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length)
            return toast.error('Select at least one stock line to export.');
        const url = route('stocks.bulk-export.excel', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const handleCustomAction = (label: string, row: Stock) => {
        switch (label) {
            case 'Restock':
                setRestockTarget({
                    product_id: row.product_id,
                    branch_id: row.branch_id,
                    name: row.product.name,
                    sku: row.product.sku,
                    branch_name: row.branch.name,
                    current_stock: row.current_stock,
                    reorder_level: row.reorder_level,
                    reorder_quantity: row.reorder_quantity,
                });
                break;
            case 'History':
                setHistoryStock(row);
                break;
            default:
                toast.error(`Action "${label}" is not configured.`);
                break;
        }
    };

    const formatCurrency = (value: number) =>
        new Intl.NumberFormat('en-KE', {
            style: 'currency',
            currency: 'KES',
        }).format(value);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Inventory" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Inventory levels"
                    count={totalCount}
                    description="Stock on hand per product and branch, valued at buying price. Watch low and out-of-stock lines before they cost you a sale."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Total stock value"
                        value={formatCurrency(stats?.total_value || 0)}
                        hint="Based on buying price"
                        icon={DollarSign}
                        tone="success"
                    />
                    <StatCard
                        label="Low stock items"
                        value={(stats?.low_stock || 0).toLocaleString()}
                        hint="Below reorder level"
                        icon={TrendingDown}
                        tone="warning"
                    />
                    <StatCard
                        label="Out of stock"
                        value={(stats?.out_of_stock || 0).toLocaleString()}
                        hint="Critical items at zero"
                        icon={AlertCircle}
                        tone="danger"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Stock levels
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Click a line to see its stock position. Edit the reorder
                        policy, review the movement history or export a line
                        from its menu.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search inventory by product, SKU or branch…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    segments={[
                        {
                            label: 'All',
                            active: !filtersForm.stock_status,
                            onClick: () =>
                                handleApplyFilters({
                                    ...drawerValues,
                                    stock_status: '',
                                }),
                        },
                        {
                            label: 'Low stock',
                            active: filtersForm.stock_status === 'low',
                            onClick: () =>
                                handleApplyFilters({
                                    ...drawerValues,
                                    stock_status: 'low',
                                }),
                        },
                        {
                            label: 'Out of stock',
                            active: filtersForm.stock_status === 'out',
                            onClick: () =>
                                handleApplyFilters({
                                    ...drawerValues,
                                    stock_status: 'out',
                                }),
                        },
                    ]}
                >
                    <SavedViews
                        moduleKey="inventory"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={stockPresets}
                    />
                </ModuleToolbar>

                <CustomTable
                    moduleName="Inventory Levels"
                    columns={StockTableConfig.columns}
                    actions={StockTableConfig.actions}
                    data={tableData}
                    from={stocks.from}
                    onView={(stock: TableStock) => openModal('view', stock)}
                    onEdit={(stock: TableStock) => openModal('edit', stock)}
                    onCustomAction={handleCustomAction}
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    compact
                    tableFixed
                    showRowNumber={false}
                    tableMinWidth="min-w-0"
                />

                {stocks.data && stocks.data.length > 0 && (
                    <Pagination
                        products={stocks}
                        perPage={filtersForm.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filtersForm.search}
                    />
                )}
            </div>

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter inventory"
                description="Narrow stock lines by branch, stock level or when they were last updated."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <StockHistoryDrawer
                stock={historyStock}
                open={historyStock !== null}
                onOpenChange={(open) => {
                    if (!open) setHistoryStock(null);
                }}
            />

            <SimpleModalForm
                key={
                    selectedStock ? `stock-${selectedStock.id}` : 'stock-policy'
                }
                title={
                    mode === 'view' ? 'Stock line' : StockModalFormConfig.title
                }
                description={StockModalFormConfig.description}
                fields={StockModalFormConfig.fields}
                buttons={StockModalFormConfig.buttons}
                data={data}
                setData={handleSetData}
                processing={processing}
                handleSubmit={handleSubmit}
                errors={errors}
                open={modalOpen}
                onOpenChange={(open: boolean) => {
                    if (!open) closeModal();
                    else setModalOpen(open);
                }}
                mode={mode}
                layout="split"
                identityIcon={Warehouse}
                identityMeta={
                    selectedStock
                        ? `${selectedStock.branch?.name ?? ''} · ${selectedStock.branch?.code ?? ''}`
                        : undefined
                }
                identityCaption={
                    selectedStock
                        ? `On hand ${formatQty(selectedStock.current_stock)} · ${stockStatusOf(selectedStock)}`
                        : undefined
                }
                viewRecord={viewRecord}
                onEdit={() => setMode('edit')}
                onExport={
                    selectedStock
                        ? () => handleExportPDF(selectedStock)
                        : undefined
                }
                entityLabel={StockModalFormConfig.entityLabel}
            />

            <RestockChooser
                target={restockTarget}
                onClose={() => setRestockTarget(null)}
            />
        </AppLayout>
    );
}
