/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { InvoiceFormConfig } from '@/components/config/forms/invoice-modal-form';
import { InvoiceTableConfig } from '@/components/config/tables/invoice-table';
import { InvoiceItemEditor } from '@/components/InvoiceItemEditor';

import ComplexTable from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import FinanceModalForm from '@/components/finance-modal-form';
import InputError from '@/components/input-error';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { PaymentModal } from '@/components/payment-modal';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { SuccessSheet } from '@/components/success-sheet';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Pagination from '@/components/ui/pagination';
import { Textarea } from '@/components/ui/textarea';
import { formatMoney } from '@/lib/format';
import {
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { type BreadcrumbItem } from '@/types';
import { AlertCircle, FileClock, Wallet } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Invoices', href: '/invoices' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Invoice {
    id: number;
    invoice_number: string;
    invoice_date: string;
    due_date: string | null;
    customer_id: number;
    customer_name: string;
    user_name: string;
    total_amount: number;
    paid_amount: number;
    balance_due: number;
    status: 'draft' | 'posted' | 'void' | 'refunded';
    payment_status: 'unpaid' | 'partial' | 'paid';
    payment_arrangement: 'full' | 'partial';
    notes: string | null;
    walk_in?: boolean;
    delivery?: {
        id: number;
        number: string;
        status: string;
    } | null;

    // Audit Fields
    voided_at?: string;
    void_reason?: string;
    voided_by_name?: string;
    refunded_at?: string;
    refunded_by_name?: string;

    items: Array<{
        product_id: number;
        product_name: string;
        quantity: number;
        unit_price: number;
        sub_total: number;
        price_category: 'retail' | 'wholesale' | 'special' | 'manual' | 'offer';
    }>;
    customer_credit_limit?: number;
}

interface InvoiceForm {
    is_walkin: boolean;
    customer_id: string;
    invoice_date: string;
    due_date: string;
    payment_arrangement: string;
    notes: string;
    items: Array<{
        product_id: number | string;
        quantity: number;
        unit_price: number;
        price_category: string;
    }>;
    total_amount: number;
    paid_amount: number;
    balance_due: number;
}

interface InvoicePagination {
    data: Invoice[];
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
    status?: string;
    paymentStatus?: string;
}

interface LookupData {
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
    productStocks: Record<string, number>;
}

// 🟢 Stats Interface
interface InvoiceStats {
    draft_count: number;
    outstanding: number;
    collected: number;
}

interface IndexProps {
    invoices: InvoicePagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    stats: InvoiceStats; // 🟢 Receive Stats
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
    [key: string]: any;
}

// 🟢 StatCard Component
export default function Index({
    invoices,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    stats,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const today = new Date().toISOString().split('T')[0];

    const initialInvoiceData: InvoiceForm = {
        is_walkin: false,
        customer_id: '',
        invoice_date: today,
        due_date: '',
        payment_arrangement: 'full',
        notes: '',
        items: [],
        total_amount: 0,
        paid_amount: 0,
        balance_due: 0,
    };

    // --- STATE ---
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(
        null,
    );

    // Modals
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [invoiceForPayment, setInvoiceForPayment] = useState<Invoice | null>(
        null,
    );

    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [successModalMessage, setSuccessModalMessage] = useState('');

    const [showVoidModal, setShowVoidModal] = useState(false);
    const [invoiceToVoid, setInvoiceToVoid] = useState<Invoice | null>(null);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(
        null,
    );

    const [showRefundModal, setShowRefundModal] = useState(false);
    const [showDeliveryModal, setShowDeliveryModal] = useState(false);
    const [invoiceForDelivery, setInvoiceForDelivery] =
        useState<Invoice | null>(null);
    const deliveryForm = useForm({
        address: '',
        contact_name: '',
        contact_phone: '',
        scheduled_for: '',
        notes: '',
    });
    const [invoiceToRefund, setInvoiceToRefund] = useState<Invoice | null>(
        null,
    );

    const invoiceForm = useForm<InvoiceForm>(initialInvoiceData);

    const filterForm = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
        paymentStatus: filters.paymentStatus || '',
    });

    useEffect(() => {
        if (flash?.success) {
            setSuccessModalMessage(flash.success);
            setShowSuccessModal(true);
        } else if (flash?.error) {
            toast.error(flash.error);
        }
    }, [flash]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('create') !== '1') return;

        setMode('create');
        setModalOpen(true);
        params.delete('create');
        const query = params.toString();
        window.history.replaceState(
            {},
            '',
            window.location.pathname + (query ? `?${query}` : ''),
        );
    }, []);

    // --- HANDLERS ---
    const handleSetData = (key: string, value: any) => {
        invoiceForm.setData(key as keyof InvoiceForm, value);
    };

    const handleItemUpdate = useCallback(
        (newItems: any[], newGrandTotal: number) => {
            invoiceForm.setData((previousData) => ({
                ...previousData,
                items: newItems,
                total_amount: newGrandTotal,
                balance_due: newGrandTotal,
                paid_amount: 0,
            }));
        },
        [invoiceForm],
    );

    useEffect(() => {
        if (invoiceForm.data.is_walkin) {
            if (invoiceForm.data.payment_arrangement !== 'full') {
                handleSetData('payment_arrangement', 'full');
            }
            if (invoiceForm.data.customer_id) {
                handleSetData('customer_id', '');
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [invoiceForm.data.is_walkin]);

    const handleOpenEditViewModal = (m: 'view' | 'edit', invoice: Invoice) => {
        setMode(m);
        setSelectedInvoice(invoice);

        invoiceForm.setData({
            is_walkin: false,
            customer_id: String(invoice.customer_id),
            ['customer_name' as any]: invoice.customer_name,
            invoice_date: invoice.invoice_date,
            due_date: invoice.due_date || '',
            payment_arrangement: invoice.payment_arrangement,
            notes: invoice.notes || '',
            items: invoice.items.map((item) => ({
                product_id: item.product_id,
                quantity: item.quantity,
                unit_price: item.unit_price,
                price_category: item.price_category,
            })),
            total_amount: invoice.total_amount,
            paid_amount: invoice.paid_amount,
            balance_due: invoice.balance_due,
            ['user_name' as any]: invoice.user_name,
            ['status' as any]: invoice.status,
            ['payment_status' as any]: invoice.payment_status,
            ['voided_at' as any]: (invoice as any).voided_at,
            ['voided_by_name' as any]: (invoice as any).voided_by_name,
            ['void_reason' as any]: (invoice as any).void_reason,
            ['refunded_at' as any]: (invoice as any).refunded_at,
            ['refunded_by_name' as any]: (invoice as any).refunded_by_name,
        });

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedInvoice(null);
        invoiceForm.reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (invoiceForm.data.items.length === 0)
            return toast.error('Invoice must contain at least one item.');

        if (mode === 'edit' && selectedInvoice) {
            invoiceForm.put(route('invoices.update', selectedInvoice.id), {
                onSuccess: () => closeModal(),
                onError: (errors) => toast.error('Failed to update Invoice'),
            });
        } else {
            invoiceForm.post(route('invoices.store'), {
                forceFormData: true,
                onSuccess: () => closeModal(),
                onError: (errors) => toast.error('Failed to create Invoice'),
            });
        }
    };

    const handleCustomAction = (label: string, invoice: Invoice) => {
        const cleanLabel = label.trim();
        switch (cleanLabel) {
            case 'Post Invoice':
                router.post(
                    route('invoices.post', invoice.id),
                    {},
                    {
                        onSuccess: () => router.reload(),
                        onError: (e: any) =>
                            toast.error(e.message || 'Failed to post invoice.'),
                    },
                );
                break;
            case 'Void':
                setInvoiceToVoid(invoice);
                setShowVoidModal(true);
                break;
            case 'Add Payment':
                setInvoiceForPayment(invoice);
                setShowPaymentModal(true);
                break;
            case 'Refund':
                setInvoiceToRefund(invoice);
                setShowRefundModal(true);
                break;
            case 'Deliver':
                deliveryForm.setData({
                    address: '',
                    contact_name: invoice.customer_name ?? '',
                    contact_phone: '',
                    scheduled_for: '',
                    notes: '',
                });
                setInvoiceForDelivery(invoice);
                setShowDeliveryModal(true);
                break;
            case 'Print Receipt':
                window.open(
                    route('invoices.print-receipt', invoice.id),
                    '_blank',
                );
                break;
            case 'Thermal Receipt':
                window.open(
                    route('invoices.thermal-receipt', invoice.id),
                    '_blank',
                );
                break;
            default:
                toast.error(`Action "${cleanLabel}" not configured.`);
        }
    };

    const confirmVoid = () => {
        if (!invoiceToVoid) return;
        router.post(
            route('invoices.void', invoiceToVoid.id),
            {},
            {
                onSuccess: () => {
                    setShowVoidModal(false);
                    setInvoiceToVoid(null);
                    router.reload();
                },
                onError: (e: any) =>
                    toast.error(e.message || 'Failed to void invoice.'),
            },
        );
    };

    const submitDelivery = () => {
        if (!invoiceForDelivery) return;

        deliveryForm.post(
            route('invoices.delivery.store', invoiceForDelivery.id),
            {
                preserveScroll: true,
                onSuccess: () => {
                    setShowDeliveryModal(false);
                    setInvoiceForDelivery(null);
                    deliveryForm.reset();
                },
            },
        );
    };

    const confirmRefund = () => {
        if (!invoiceToRefund) return;
        router.post(
            route('invoices.refund', invoiceToRefund.id),
            {},
            {
                onSuccess: () => {
                    setShowRefundModal(false);
                    setInvoiceToRefund(null);
                    router.reload();
                },
                onError: (e: any) =>
                    toast.error(e.message || 'Failed to refund invoice.'),
            },
        );
    };

    const handleDelete = (invoice: Invoice) => {
        if (invoice.status !== 'draft') {
            return toast.error('Only Draft invoices can be deleted.');
        }
        setInvoiceToDelete(invoice);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!invoiceToDelete) return;
        router.delete(route('invoices.destroy', invoiceToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setInvoiceToDelete(null);
            },
            onError: () => toast.error('Failed to delete invoice'),
        });
    };

    const handleExportPDF = (invoice: Invoice) =>
        window.open(route('invoices.export.pdf.single', invoice.id), '_blank');
    const handleExportExcel = (invoice: Invoice) =>
        window.open(
            route('invoices.export.excel.single', invoice.id),
            '_blank',
        );
    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No invoices selected');
        const url = route('invoices.bulk-export.pdf', { ids: ids.join(',') });
        window.open(url, '_blank');
    };
    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No invoices selected');
        const url = route('invoices.bulk-export.excel', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (
            [
                'search',
                'perPage',
                'dateFrom',
                'dateTo',
                'status',
                'paymentStatus',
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
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            status: query.status ?? '',
            paymentStatus: query.paymentStatus ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Invoice status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Draft', value: 'draft' },
                { label: 'Posted', value: 'posted' },
                { label: 'Void', value: 'void' },
                { label: 'Refunded', value: 'refunded' },
            ],
        },
        {
            type: 'select',
            key: 'paymentStatus',
            label: 'Payment status',
            placeholder: 'Any payment status',
            options: [
                { label: 'Any payment status', value: '' },
                { label: 'Unpaid', value: 'unpaid' },
                { label: 'Partial', value: 'partial' },
                { label: 'Paid', value: 'paid' },
            ],
        },
        {
            type: 'date-range',
            label: 'Invoice date',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filterForm.data.status ? 1 : 0) +
        (filterForm.data.paymentStatus ? 1 : 0) +
        (filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filterForm.data.status || '',
        paymentStatus: filterForm.data.paymentStatus || '',
        dateFrom: filterForm.data.dateFrom || '',
        dateTo: filterForm.data.dateTo || '',
    };

    const monthStart = new Date();
    monthStart.setDate(1);
    const invoicePresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
        { name: 'Drafts', query: { status: 'draft' } },
        { name: 'Outstanding', query: { paymentStatus: 'unpaid' } },
    ];

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(route('invoices.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('invoices.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('invoices.index'), buildQuery({ perPage: value }), {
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
            status: values.status || '',
            paymentStatus: values.paymentStatus || '',
        });
        router.get(route('invoices.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('invoices.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const extraDataForForm = {
        ...lookupData,
        payment_arrangements: [
            { id: 'full', name: 'Full Payment' },
            { id: 'partial', name: 'Partial Payment' },
        ],
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Invoices" />

            <SuccessSheet
                key={successModalMessage}
                open={showSuccessModal}
                onClose={() => setShowSuccessModal(false)}
                message={successModalMessage}
                title="Success"
            />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Invoices"
                    count={totalCount}
                    description="Create, finalise and track sales invoices. Drafts stay editable until posted; payments update the balance automatically."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Draft invoices"
                        value={(stats?.draft_count || 0).toLocaleString()}
                        hint="Not yet posted"
                        icon={FileClock}
                        tone="neutral"
                    />
                    <StatCard
                        label="Outstanding balance"
                        value={`KSh ${formatMoney(stats?.outstanding || 0)}`}
                        hint="Total owed to you"
                        icon={AlertCircle}
                        tone="danger"
                    />
                    <StatCard
                        label="Total collected"
                        value={`KSh ${formatMoney(stats?.collected || 0)}`}
                        hint="Cash received"
                        icon={Wallet}
                        tone="success"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Invoice register
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Search by invoice number, customer or status, then open
                        an invoice to view, edit or take payment.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search invoice number, customer or status…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <div className="ml-auto">
                            <FinanceModalForm
                                key={
                                    selectedInvoice
                                        ? `invoice-edit-${selectedInvoice.id}`
                                        : 'invoice-create'
                                }
                                title={
                                    mode === 'view'
                                        ? 'View Invoice'
                                        : mode === 'edit'
                                          ? 'Edit Draft Invoice'
                                          : InvoiceFormConfig.title
                                }
                                description={InvoiceFormConfig.description}
                                fields={InvoiceFormConfig.fields}
                                buttons={InvoiceFormConfig.buttons}
                                data={invoiceForm.data}
                                setData={handleSetData}
                                processing={invoiceForm.processing}
                                handleSubmit={handleSubmit}
                                errors={invoiceForm.errors}
                                open={modalOpen}
                                onOpenChange={(open: boolean) => {
                                    if (
                                        open &&
                                        mode !== 'edit' &&
                                        mode !== 'view'
                                    ) {
                                        setMode('create');
                                        invoiceForm.reset();
                                    }
                                    if (!open) closeModal();
                                    else setModalOpen(open);
                                }}
                                mode={mode}
                                extraData={extraDataForForm}
                                addButton={InvoiceFormConfig.addButton}
                                childrenPosition={0}
                            >
                                <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/20 p-4">
                                    <h3 className="flex items-center gap-2 border-b border-border/80 pb-2 text-[13px] font-semibold text-foreground">
                                        <span className="h-3.5 w-1 rounded-full bg-primary" />
                                        Invoice Items
                                    </h3>
                                    <InvoiceItemEditor
                                        data={invoiceForm.data.items}
                                        onUpdate={handleItemUpdate}
                                        products={lookupData.products}
                                        mode={mode}
                                        productStocks={lookupData.productStocks}
                                        tax={tax}
                                        taxClasses={taxClasses}
                                    />
                                </div>
                            </FinanceModalForm>
                        </div>
                    }
                >
                    <SavedViews
                        moduleKey="invoices"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={invoicePresets}
                    />
                </ModuleToolbar>

                <PaymentModal
                    isOpen={showPaymentModal}
                    invoice={invoiceForPayment}
                    onClose={() => {
                        setShowPaymentModal(false);
                        setInvoiceForPayment(null);
                    }}
                />

                <ComplexTable
                    moduleName={InvoiceTableConfig.moduleName}
                    columns={InvoiceTableConfig.columns}
                    actions={InvoiceTableConfig.actions}
                    data={invoices.data}
                    from={invoices.from}
                    onView={(t: any) =>
                        router.get(route('invoices.show', t.id))
                    }
                    onRowClick={(t: any) =>
                        router.get(route('invoices.show', t.id))
                    }
                    onEdit={(t: any) => handleOpenEditViewModal('edit', t)}
                    onDelete={handleDelete}
                    onExportPDF={(t: any) => handleExportPDF(t)}
                    onExportExcel={(t: any) => handleExportExcel(t)}
                    onCustomAction={handleCustomAction}
                    isModal
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo ||
                        !!filterForm.data.status ||
                        !!filterForm.data.paymentStatus
                    }
                    onClearFilters={handleReset}
                />

                {invoices.data && invoices.data.length > 0 && (
                    <Pagination
                        products={invoices}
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
                    title="Filter invoices"
                    description="Narrow the register by invoice date."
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
                    if (!open) setInvoiceToDelete(null);
                }}
                title="Delete invoice?"
                confirmLabel="Delete invoice"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Invoice{' '}
                            <span className="font-semibold text-foreground">
                                {invoiceToDelete?.invoice_number}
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
                open={showVoidModal}
                onOpenChange={(open) => {
                    setShowVoidModal(open);
                    if (!open) setInvoiceToVoid(null);
                }}
                title="Void this invoice?"
                confirmLabel="Void invoice"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Invoice{' '}
                            <span className="font-semibold text-foreground">
                                {invoiceToVoid?.invoice_number}
                            </span>{' '}
                            will be voided.
                        </span>
                        <span className="block">
                            Stock will be returned to inventory and the sales
                            ledger entry cancelled.
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmVoid}
            />

            <Dialog
                open={showDeliveryModal}
                onOpenChange={(open) => {
                    setShowDeliveryModal(open);
                    if (!open) {
                        setInvoiceForDelivery(null);
                        deliveryForm.reset();
                    }
                }}
            >
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Deliver this invoice</DialogTitle>
                        <DialogDescription>
                            Stock already left the shelves when the invoice was
                            posted. This creates a delivery load for picking,
                            packing and dispatch.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="delivery-address">
                                Delivery address
                            </Label>
                            <Textarea
                                id="delivery-address"
                                rows={2}
                                value={deliveryForm.data.address}
                                onChange={(e) =>
                                    deliveryForm.setData(
                                        'address',
                                        e.target.value,
                                    )
                                }
                                placeholder="Building, street, town"
                            />
                            <InputError message={deliveryForm.errors.address} />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="grid gap-1.5">
                                <Label htmlFor="delivery-contact">
                                    Contact name
                                </Label>
                                <Input
                                    id="delivery-contact"
                                    value={deliveryForm.data.contact_name}
                                    onChange={(e) =>
                                        deliveryForm.setData(
                                            'contact_name',
                                            e.target.value,
                                        )
                                    }
                                />
                                <InputError
                                    message={deliveryForm.errors.contact_name}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="delivery-phone">
                                    Contact phone
                                </Label>
                                <Input
                                    id="delivery-phone"
                                    value={deliveryForm.data.contact_phone}
                                    onChange={(e) =>
                                        deliveryForm.setData(
                                            'contact_phone',
                                            e.target.value,
                                        )
                                    }
                                />
                                <InputError
                                    message={deliveryForm.errors.contact_phone}
                                />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="delivery-date">
                                Deliver on (optional)
                            </Label>
                            <Input
                                id="delivery-date"
                                type="date"
                                value={deliveryForm.data.scheduled_for}
                                onChange={(e) =>
                                    deliveryForm.setData(
                                        'scheduled_for',
                                        e.target.value,
                                    )
                                }
                            />
                            <InputError
                                message={deliveryForm.errors.scheduled_for}
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="delivery-notes">
                                Loading note (optional)
                            </Label>
                            <Textarea
                                id="delivery-notes"
                                rows={2}
                                value={deliveryForm.data.notes}
                                onChange={(e) =>
                                    deliveryForm.setData(
                                        'notes',
                                        e.target.value,
                                    )
                                }
                                placeholder="Gate code, landmark, handling notes"
                            />
                            <InputError message={deliveryForm.errors.notes} />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setShowDeliveryModal(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitDelivery}
                            disabled={deliveryForm.processing}
                        >
                            {deliveryForm.processing
                                ? 'Creating load…'
                                : 'Create delivery load'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={showRefundModal}
                onOpenChange={(open) => {
                    setShowRefundModal(open);
                    if (!open) setInvoiceToRefund(null);
                }}
                title="Process full refund?"
                confirmLabel="Process refund"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Invoice{' '}
                            <span className="font-semibold text-foreground">
                                {invoiceToRefund?.invoice_number}
                            </span>{' '}
                            will be refunded in full.
                        </span>
                        <span className="block">
                            Stock returns to inventory, a refund entry is posted
                            to the ledger, and the invoice is marked Refunded.
                            Remember to hand back the cash or M-Pesa to the
                            customer.
                        </span>
                    </span>
                }
                onConfirm={confirmRefund}
            />
        </AppLayout>
    );
}
