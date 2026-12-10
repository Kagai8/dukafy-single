/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// 🟢 Config Imports
import { QuotationFormConfig } from '@/components/config/forms/quotation-modal-form';
import { QuotationTableConfig } from '@/components/config/tables/quotation-table';
import { InvoiceItemEditor } from '@/components/InvoiceItemEditor';

// Components
import ComplexTable from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
// 🟢 ADDED ICONS: CheckCircle (for Accepted)
import { SuccessSheet } from '@/components/success-sheet';
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import {
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { type BreadcrumbItem } from '@/types';
import { CheckCircle, FileEdit, Percent } from 'lucide-react';
import { QuotationRecord } from './QuotationRecord';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Sales', href: '/sales' },
    { title: 'Quotations', href: '/quotations' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Quotation {
    id: number;
    quotation_number: string;
    quotation_date: string;
    valid_until: string | null;
    customer_id: number;
    customer_name: string;
    branch_name: string;
    user_name: string;
    total_amount: number;
    status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';
    notes: string | null;

    items: Array<{
        product_id: number;
        product_name: string;
        quantity: number;
        unit_price: number;
        sub_total: number;
        discount_amount?: number;
        price_category: 'retail' | 'wholesale' | 'special' | 'manual' | 'offer';
    }>;
}

interface UserContext {
    branch_id: number | null;
    is_global_user: boolean;
}

interface PagePropsWithConfig extends IndexProps {
    inventoryConfig: {
        userContext: UserContext | null;
    };
}

interface QuotationForm {
    customer_id: string;
    quotation_date: string;
    valid_until: string;
    notes: string;
    items: Array<{
        product_id: number | string;
        quantity: number;
        unit_price: number;
        price_category: string;
    }>;
    total_amount: number;
}

interface QuotationPagination {
    data: Quotation[];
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
}

type LookupData = {
    customers: Array<{ id: number; name: string }>;
    products: Array<{
        id: number;
        name: string;
        sku: string;
        retail_price: number;
        wholesale_price: number;
        special_price: number;
        tax_class?: string | null;
    }>;
    productStocks: Record<string, Record<string, number>>;
};

// 🟢 Stats Interface
interface QuoteStats {
    draft_count: number;
    accepted_value: number; // Matches Controller
    conversion_rate: number;
}

interface IndexProps {
    quotations: QuotationPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    stats: QuoteStats;
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
    [key: string]: any;
}

// 🟢 StatCard Component
export default function Index({
    quotations,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    stats,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
}: IndexProps) {
    const { inventoryConfig } = usePage<PagePropsWithConfig>().props;
    const currentUserContext = inventoryConfig?.userContext || null;
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const today = new Date().toISOString().split('T')[0];

    const initialFormData: QuotationForm = {
        customer_id: '',
        quotation_date: today,
        valid_until: '',
        notes: '',
        items: [],
        total_amount: 0,
    };

    // --- STATE ---
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedQuotation, setSelectedQuotation] =
        useState<Quotation | null>(null);

    // Modals
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [successModalMessage, setSuccessModalMessage] = useState('');

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [quoteToDelete, setQuoteToDelete] = useState<Quotation | null>(null);

    const [showConvertModal, setShowConvertModal] = useState(false);
    const [quoteToConvert, setQuoteToConvert] = useState<Quotation | null>(
        null,
    );

    const form = useForm<QuotationForm>(initialFormData);

    const filterForm = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    useEffect(() => {
        if (flash?.success) {
            setSuccessModalMessage(flash.success);
            setShowSuccessModal(true);
        } else if (flash?.error) {
            toast.error(flash.error);
        }
    }, [flash]);

    // --- HANDLERS ---
    const handleSetData = (key: string, value: any) => {
        form.setData(key as keyof QuotationForm, value);
    };

    const handleItemUpdate = useCallback(
        (newItems: any[], newGrandTotal: number) => {
            form.setData((previousData) => ({
                ...previousData,
                items: newItems,
                total_amount: newGrandTotal,
            }));
        },
        [form],
    );

    const handleOpenEditViewModal = (m: 'view' | 'edit', quote: Quotation) => {
        setMode(m);
        setSelectedQuotation(quote);

        form.setData({
            customer_id: String(quote.customer_id),
            ['customer_name' as any]: quote.customer_name,
            quotation_date: quote.quotation_date,
            valid_until: quote.valid_until || '',
            notes: quote.notes || '',
            items: quote.items.map((item) => ({
                product_id: item.product_id,
                quantity: item.quantity,
                unit_price: item.unit_price,
                price_category: item.price_category,
            })),
            total_amount: quote.total_amount,
            ['user_name' as any]: quote.user_name,
            ['branch_name' as any]: quote.branch_name,
            ['status' as any]: quote.status,
            ['quotation_number' as any]: quote.quotation_number,
        });

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedQuotation(null);
        form.reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (form.data.items.length === 0)
            return toast.error('Quotation must contain at least one item.');

        if (mode === 'edit' && selectedQuotation) {
            form.put(route('quotations.update', selectedQuotation.id), {
                onSuccess: () => closeModal(),
                onError: () => toast.error('Failed to update Quotation'),
            });
        } else {
            form.post(route('quotations.store'), {
                forceFormData: true,
                onSuccess: () => closeModal(),
                onError: () => toast.error('Failed to create Quotation'),
            });
        }
    };

    const handleCustomAction = (label: string, quote: Quotation) => {
        const cleanLabel = label.trim();
        switch (cleanLabel) {
            case 'Convert to Invoice':
                setQuoteToConvert(quote);
                setShowConvertModal(true);
                break;
            case 'Mark Sent':
                router.post(
                    route('quotations.mark-sent', quote.id),
                    {},
                    {
                        onSuccess: () => router.reload(),
                        onError: (e: any) =>
                            toast.error(e.message || 'Failed.'),
                    },
                );
                break;
            case 'Reject':
                if (
                    confirm(
                        'Are you sure you want to mark this quote as rejected?',
                    )
                ) {
                    router.post(
                        route('quotations.mark-rejected', quote.id),
                        {},
                        {
                            onSuccess: () => router.reload(),
                            onError: (e: any) =>
                                toast.error(e.message || 'Failed.'),
                        },
                    );
                }
                break;
            case 'Export PDF':
                window.open(route('quotations.export.pdf', quote.id), '_blank');
                break;
            default:
                toast.error(`Action "${cleanLabel}" not configured.`);
        }
    };

    const confirmConvert = () => {
        if (!quoteToConvert) return;
        router.post(
            route('quotations.convert', quoteToConvert.id),
            {},
            {
                onSuccess: () => {
                    setShowConvertModal(false);
                    setQuoteToConvert(null);
                },
                onError: (e: any) =>
                    toast.error(e.message || 'Conversion failed.'),
            },
        );
    };

    const handleDelete = (quote: Quotation) => {
        if (quote.status === 'accepted') {
            return toast.error('Accepted quotes cannot be deleted.');
        }
        setQuoteToDelete(quote);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!quoteToDelete) return;
        router.delete(route('quotations.destroy', quoteToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setQuoteToDelete(null);
            },
            onError: () => toast.error('Failed to delete quotation'),
        });
    };

    const handleExportPDF = (quote: Quotation) =>
        window.open(route('quotations.export.pdf', quote.id), '_blank');
    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        const url = route('quotations.bulk-export.pdf', { ids: ids.join(',') });
        window.open(url, '_blank');
    };
    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        const url = route('quotations.bulk-export.excel', {
            ids: ids.join(','),
        });
        window.open(url, '_blank');
    };

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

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
            label: 'Quotation date',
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
    const quotationPresets: { name: string; query: Record<string, string> }[] =
        [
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
        router.get(route('quotations.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('quotations.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('quotations.index'), buildQuery({ perPage: value }), {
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
        router.get(route('quotations.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('quotations.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Quotations" />

            <SuccessSheet
                key={successModalMessage}
                open={showSuccessModal}
                onClose={() => setShowSuccessModal(false)}
                message={successModalMessage}
                title="Success"
            />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Quotations"
                    count={totalCount}
                    description="Create sales proposals and convert accepted ones into invoices without retyping the lines."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Draft proposals"
                        value={(stats?.draft_count || 0).toLocaleString()}
                        hint="Work in progress"
                        icon={FileEdit}
                        tone="neutral"
                    />
                    <StatCard
                        label="Revenue won"
                        value={`KSh ${formatMoney(stats?.accepted_value || 0)}`}
                        hint="Value of accepted quotes"
                        icon={CheckCircle}
                        tone="success"
                    />
                    <StatCard
                        label="Conversion rate"
                        value={`${stats?.conversion_rate || 0}%`}
                        hint="Quotes accepted vs sent"
                        icon={Percent}
                        tone="primary"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Quotation register
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by quote number or customer, then open a
                        quotation to view, edit or convert it.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search quote number or customer…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <div className="ml-auto">
                            <FinanceModalForm
                                key={
                                    selectedQuotation
                                        ? `quote-edit-${selectedQuotation.id}`
                                        : 'quote-create'
                                }
                                title={
                                    mode === 'view'
                                        ? `Quotation ${selectedQuotation?.quotation_number ?? ''}`
                                        : mode === 'edit'
                                          ? 'Edit Draft Quotation'
                                          : QuotationFormConfig.title
                                }
                                description={
                                    mode === 'view'
                                        ? 'Customer, valid dates and lines for this quote.'
                                        : QuotationFormConfig.description
                                }
                                fields={
                                    mode === 'view'
                                        ? []
                                        : QuotationFormConfig.fields
                                }
                                buttons={QuotationFormConfig.buttons}
                                data={form.data}
                                setData={handleSetData}
                                processing={form.processing}
                                handleSubmit={handleSubmit}
                                errors={form.errors}
                                open={modalOpen}
                                onOpenChange={(open: boolean) => {
                                    if (
                                        open &&
                                        mode !== 'edit' &&
                                        mode !== 'view'
                                    ) {
                                        setMode('create');
                                        form.reset();
                                    }
                                    if (!open) closeModal();
                                    else setModalOpen(open);
                                }}
                                mode={mode}
                                extraData={lookupData}
                                currentUserContext={currentUserContext}
                                addButton={QuotationFormConfig.addButton}
                                childrenPosition={
                                    mode === 'view' ? undefined : 0
                                }
                            >
                                {mode === 'view' && selectedQuotation ? (
                                    <div className="mt-5 border-t border-border/70 pt-5">
                                        <QuotationRecord
                                            quote={selectedQuotation}
                                        />
                                    </div>
                                ) : (
                                    <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/20 p-4">
                                        <h3 className="flex items-center gap-2 border-b border-border/80 pb-2 text-[13px] font-semibold text-foreground">
                                            <span className="h-3.5 w-1 rounded-full bg-primary" />
                                            Quotation Items
                                        </h3>
                                        <InvoiceItemEditor
                                            data={form.data.items}
                                            onUpdate={handleItemUpdate}
                                            products={lookupData.products}
                                            currentBranchId={
                                                currentUserContext?.branch_id ||
                                                null
                                            }
                                            mode={mode}
                                            productStocks={
                                                lookupData.productStocks
                                            }
                                            tax={tax}
                                            taxClasses={taxClasses}
                                        />
                                    </div>
                                )}
                            </FinanceModalForm>
                        </div>
                    }
                >
                    <SavedViews
                        moduleKey="quotations"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={quotationPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={QuotationTableConfig.moduleName}
                    columns={QuotationTableConfig.columns}
                    actions={QuotationTableConfig.actions}
                    data={quotations.data}
                    from={quotations.from}
                    onView={(t: any) => handleOpenEditViewModal('view', t)}
                    onRowClick={(t: any) => handleOpenEditViewModal('view', t)}
                    onEdit={(t: any) => handleOpenEditViewModal('edit', t)}
                    onDelete={handleDelete}
                    onExportPDF={(t: any) => handleExportPDF(t)}
                    onCustomAction={handleCustomAction}
                    isModal
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {quotations.data && quotations.data.length > 0 && (
                    <Pagination
                        products={quotations}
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
                    title="Filter quotations"
                    description="Narrow the register by quotation date."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setQuoteToDelete(null);
                }}
                title="Delete quotation?"
                confirmLabel="Delete quotation"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Quote{' '}
                            <span className="font-semibold text-foreground">
                                {quoteToDelete?.quotation_number}
                            </span>{' '}
                            will be removed permanently.
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />

            <ConfirmDialog
                open={showConvertModal}
                onOpenChange={(open) => {
                    setShowConvertModal(open);
                    if (!open) setQuoteToConvert(null);
                }}
                title="Convert to invoice?"
                confirmLabel="Convert to invoice"
                tone="default"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Quote{' '}
                            <span className="font-semibold text-foreground">
                                {quoteToConvert?.quotation_number}
                            </span>{' '}
                            will become a draft invoice.
                        </span>
                        <span className="block">
                            The quote is marked as Accepted, and you can then
                            review and post the invoice.
                        </span>
                    </span>
                }
                onConfirm={confirmConvert}
            />
        </AppLayout>
    );
}
