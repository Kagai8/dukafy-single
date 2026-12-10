/* eslint-disable @typescript-eslint/no-explicit-any */
import { CustomerModalFormConfig } from '@/components/config/forms/customer-modal-form';
import { CustomerTableConfig } from '@/components/config/tables/customer-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
import SimpleModalForm from '@/components/simple-custom-modal-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm } from '@inertiajs/react';
import { CreditCard, Phone, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { route } from 'ziggy-js';

// --- CONFIGURATION & TYPES ---

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Manage Customers', href: '/customers' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Customer {
    id: number;
    name: string;
    number?: string | null;
    email?: string | null;
    credit_limit: number;
    loyalty_points?: number | null; // 🟢 ADDED: Fixes the red marker
    created_at: string;
}

interface CustomerPagination {
    data: Customer[];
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
    has_email?: string | null;
    min_credit?: string | null;
    max_credit?: string | null;
}

interface IndexProps {
    customers: CustomerPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        with_phone: number;
        credit_accounts: number;
        outstanding: number;
    };
}

// --- END CONFIGURATION & TYPES ---

export default function Index({
    customers,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
        null,
    );

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(
        null,
    );
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [customersToBulkDeleteIds, setCustomersToBulkDeleteIds] = useState<
        number[]
    >([]);

    // Form for creating/editing
    const { data, setData, reset, errors, processing, post, put } = useForm({
        name: '',
        number: '',
        email: '',
        credit_limit: 0.0,
        loyalty_points: 0,
        _method: 'POST',
    });

    // Filter form
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        has_email: filters.has_email || '',
        min_credit: filters.min_credit || '',
        max_credit: filters.max_credit || '',
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filtersForm, ...overrides };
        const query: Record<string, string> = {};
        (
            [
                'search',
                'perPage',
                'dateFrom',
                'dateTo',
                'has_email',
                'min_credit',
                'max_credit',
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
            has_email: query.has_email ?? '',
            min_credit: query.min_credit ?? '',
            max_credit: query.max_credit ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'has_email',
            label: 'Email on file',
            placeholder: 'Any contact',
            options: [
                { label: 'Any contact', value: '' },
                { label: 'Has email address', value: 'yes' },
                { label: 'Missing email', value: 'no' },
            ],
        },
        {
            type: 'range',
            label: 'Credit limit',
            fromKey: 'min_credit',
            toKey: 'max_credit',
            prefix: 'KSh',
        },
        {
            type: 'date-range',
            label: 'Added between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.has_email ? 1 : 0) +
        (filtersForm.min_credit || filtersForm.max_credit ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        has_email: filtersForm.has_email || '',
        min_credit: filtersForm.min_credit || '',
        max_credit: filtersForm.max_credit || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const customerPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'With email', query: { has_email: 'yes' } },
        { name: 'Missing email', query: { has_email: 'no' } },
        { name: 'Credit accounts', query: { min_credit: '1' } },
    ];

    // Simple handler for all non-file fields
    const handleSetData = (key: string, value: any) => {
        setData(key as Parameters<typeof setData>[0], value);
    };

    // Filter helper
    const handleFilterRequest = (query: Record<string, string>) => {
        router.get(route('customers.index'), query, {
            preserveState: true,
            preserveScroll: true,
        });
    };

    // Search
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        handleFilterRequest(buildQuery({ search: value }));
    };

    // Reset
    const handleReset = () => {
        syncFilters({});
        handleFilterRequest({});
    };

    // Per page change
    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        handleFilterRequest(buildQuery({ perPage: value }));
    };

    const handleApplyFilters = (values: FilterValues) => {
        const next = { ...filtersForm, ...values };
        syncFilters({
            search: next.search,
            perPage: next.perPage,
            dateFrom: next.dateFrom || '',
            dateTo: next.dateTo || '',
            has_email: next.has_email || '',
            min_credit: next.min_credit || '',
            max_credit: next.max_credit || '',
        });
        handleFilterRequest(buildQuery(values));
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        handleFilterRequest({
            ...query,
            perPage: query.perPage ?? filtersForm.perPage,
        });
    };

    // Open modal (create, view, edit)
    const openModal = (m: 'create' | 'view' | 'edit', customer?: Customer) => {
        if (customer?.name === 'Walk-In Customer' && m !== 'view') {
            toast.error(
                'The Walk-In Customer is a protected system record and cannot be edited.',
            );
            return;
        }

        setMode(m);

        if (customer) {
            // Map customer data to form data
            setData((prev) => ({
                ...prev,
                id: customer.id as any,
                name: customer.name,
                number: customer.number || '',
                email: customer.email || '',
                credit_limit: customer.credit_limit.toFixed(2) as any,
                loyalty_points: customer.loyalty_points ?? 0,
                _method: 'PUT',
            }));
            setSelectedCustomer(customer);
        } else {
            // Create mode
            reset();
            setSelectedCustomer(null);
            setData('_method', 'POST' as any);
        }
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedCustomer(null);
        reset();
        setModalOpen(false);
    };

    // Submit handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        // 🟢 FIX: Ensure PUT method is correctly handled via useForm put helper
        if (mode === 'edit' && selectedCustomer) {
            put(route('customers.update', selectedCustomer.id), {
                onSuccess: (resp: any) => {
                    if (resp?.props?.flash?.error) {
                        toast.error(resp.props.flash.error);
                        return;
                    }

                    const msg =
                        resp?.props?.flash?.success ||
                        'Customer updated successfully.';
                    toast.success(msg);
                    closeModal();
                },
                onError: (errs) => {
                    const first = Object.values(errs ?? {})[0];
                    toast.error(
                        typeof first === 'string'
                            ? first
                            : 'Failed to update customer.',
                    );
                },
            });
        } else {
            post(route('customers.store'), {
                onSuccess: (resp: any) => {
                    if (resp?.props?.flash?.error) {
                        toast.error(resp.props.flash.error);
                        return;
                    }

                    const msg =
                        resp?.props?.flash?.success ||
                        'Customer created successfully.';
                    toast.success(msg);
                    closeModal();
                },
                onError: (errs) => {
                    const first = Object.values(errs ?? {})[0];
                    toast.error(
                        typeof first === 'string'
                            ? first
                            : 'Failed to create customer.',
                    );
                },
            });
        }
    };

    // Single Delete
    const handleDelete = (customer: Customer) => {
        if (customer.name === 'Walk-In Customer') {
            toast.error(
                'The Walk-In Customer is a protected system record and cannot be deleted.',
            );
            return;
        }

        setCustomerToDelete(customer);
        setShowDeleteModal(true);
    };

    // Confirm delete
    const confirmDelete = () => {
        if (!customerToDelete) return;

        router.delete(route('customers.destroy', customerToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success ||
                    'Customer deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setCustomerToDelete(null);
            },
            onError: (err: any) => {
                // Check multiple possible locations for the error array
                const blockers = err?.delete_error || err?.errors?.delete_error;

                if (
                    blockers &&
                    Array.isArray(blockers) &&
                    blockers.length > 0
                ) {
                    const reasonList = blockers
                        .map((reason: string) => `• ${reason}`)
                        .join('\n');
                    toast.error(
                        `Cannot delete "${customerToDelete.name}":\n${reasonList}`,
                        { duration: 8000 },
                    );
                } else if (typeof blockers === 'string') {
                    toast.error(
                        `Cannot delete "${customerToDelete.name}":\n• ${blockers}`,
                        { duration: 8000 },
                    );
                } else {
                    toast.error(
                        'Failed to delete customer. (Check browser console for details)',
                    );
                }
            },
            preserveScroll: true,
            preserveState: true,
        });
    };

    const handleExportPDF = (customer: Customer) => {
        window.open(
            route('customers.export.pdf.single', customer.id),
            '_blank',
        );
    };

    const handleExportExcel = (customer: Customer) => {
        window.open(
            route('customers.export.excel.single', customer.id),
            '_blank',
        );
    };

    // BULK ACTIONS
    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No customers selected');
        setCustomersToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = customersToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route('customers.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    // 🟢 CRITICAL FIX: Check for flash errors FIRST!
                    if (resp?.props?.flash?.error) {
                        toast.error(resp.props.flash.error, { duration: 9000 });
                        setShowBulkDeleteModal(false);
                        setCustomersToBulkDeleteIds([]);
                        return;
                    }

                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} customer(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setCustomersToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected customers');
                    setShowBulkDeleteModal(false);
                    setCustomersToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No customers selected');
        const url =
            route('customers.bulk-export-pdf') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No customers selected');
        const url =
            route('customers.bulk-export-excel') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    // Download Template handler
    const handleDownloadTemplate = () => {
        try {
            window.open(route('customers.download-template'), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    // Import File handler
    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('customers.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (resp: any) => {
                const flash = resp?.props?.flash || {};
                if (flash.warning) {
                    // Long-lived so the user can read every skipped row
                    toast.warning(flash.warning, {
                        id: 'import',
                        duration: 9000,
                    });
                } else if (flash.error) {
                    toast.error(flash.error, { id: 'import' });
                } else {
                    toast.success(
                        flash.success || 'Customers imported successfully',
                        { id: 'import' },
                    );
                }
            },
            onError: (errors: any) => {
                const errorMessage =
                    errors?.file || 'Failed to import file. Check file format.';
                toast.error(errorMessage, { id: 'import' });
            },
        });
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Customers" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Customers"
                    count={totalCount}
                    description="Keep customer records complete so invoices, statements and credit balances stay accurate. Search, edit or export any customer from here."
                />

                <StatStrip>
                    <StatCard
                        label="Total customers"
                        value={stats.total.toLocaleString()}
                        hint="Everyone in your address book"
                        icon={Users}
                        tone="primary"
                    />
                    <StatCard
                        label="With phone"
                        value={stats.with_phone.toLocaleString()}
                        hint="Reachable by call or SMS"
                        icon={Phone}
                        tone="success"
                    />
                    <StatCard
                        label="Credit accounts"
                        value={stats.credit_accounts.toLocaleString()}
                        hint="Customers with a credit limit"
                        icon={CreditCard}
                        tone="neutral"
                    />
                    <StatCard
                        label="Outstanding debt"
                        value={`KSh ${Number(stats.outstanding).toLocaleString()}`}
                        hint="Active balances owed"
                        icon={Wallet}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Customer directory
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by name, phone or email, then open a customer to
                        view their details and activity.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search customer by name, phone or email…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <SimpleModalForm
                            title={
                                mode === 'view'
                                    ? 'View Customer'
                                    : mode === 'edit'
                                      ? 'Update Customer'
                                      : CustomerModalFormConfig.title
                            }
                            description={CustomerModalFormConfig.description}
                            fields={CustomerModalFormConfig.fields}
                            buttons={CustomerModalFormConfig.buttons}
                            // 🟢 This prop is crucial: it defines the button and triggers the internal security check
                            addButton={CustomerModalFormConfig.addButton}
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
                            viewRecord={selectedCustomer}
                            identityMeta={
                                selectedCustomer
                                    ? `CUST-${String(selectedCustomer.id).padStart(5, '0')}`
                                    : undefined
                            }
                        />
                    }
                >
                    <SavedViews
                        moduleKey="customers"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={customerPresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <CustomTable
                    moduleName="Customer"
                    importPermission="import-customer"
                    downloadTemplatePermission="download-template-customer"
                    columns={CustomerTableConfig.columns}
                    actions={CustomerTableConfig.actions}
                    data={customers.data}
                    from={customers.from}
                    onView={(u: Customer) => openModal('view', u)}
                    onEdit={(u: Customer) => openModal('edit', u)}
                    onDelete={handleDelete}
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    onDownloadTemplate={handleDownloadTemplate}
                    onFileSelected={handleFileSelected}
                />

                {/* Pagination — only show when data exists */}
                {customers.data && customers.data.length > 0 && (
                    <Pagination
                        products={customers}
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
                title="Filter customers"
                description="Find customers by contact completeness, credit limit or signup date."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setCustomerToDelete(null);
                }}
                title="Delete customer?"
                confirmLabel="Delete customer"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {customerToDelete?.name}
                            </span>
                            ?
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />

            <ConfirmDialog
                open={showBulkDeleteModal}
                onOpenChange={(open) => {
                    setShowBulkDeleteModal(open);
                    if (!open) setCustomersToBulkDeleteIds([]);
                }}
                title={`Delete ${customersToBulkDeleteIds.length} customer${customersToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected customers will be removed permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
