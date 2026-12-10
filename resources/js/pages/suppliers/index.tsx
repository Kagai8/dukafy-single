/* eslint-disable @typescript-eslint/no-explicit-any */
import { route } from 'ziggy-js';

import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
// 🟢 Update Config Imports
import { SupplierModalFormConfig } from '@/components/config/forms/supplier-modal-form';
import { SupplierTableConfig } from '@/components/config/tables/supplier-table';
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
import { type BreadcrumbItem } from '@/types';
import { Mail, Truck, UserCheck, UserX } from 'lucide-react';

// 🟢 Update Breadcrumbs
const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Manage Suppliers', href: '/suppliers' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

// 🟢 Update Data Model
interface Supplier {
    id: number;
    name: string;
    slug?: string;
    contact_person?: string | null; // 🟢 New Field
    phone?: string | null; // 🟢 New Field
    email?: string | null; // 🟢 New Field
    address?: string | null; // 🟢 New Field
    is_active: boolean; // 🟢 New Field
    created_at: string;
}

// 🟢 Update Pagination Model
interface SupplierPagination {
    data: Supplier[];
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
    status?: string | null;
    contact?: string | null;
}

// 🟢 Update Index Props
interface IndexProps {
    suppliers: SupplierPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        active: number;
        inactive: number;
        with_contact: number;
    };
}

export default function Index({
    suppliers,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;
    const flashMessage = flash?.success || flash?.error;

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    // 🟢 Update selected entity state
    const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(
        null,
    );

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    // 🟢 Update delete entity state
    const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(
        null,
    );
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    // 🟢 Update bulk delete IDs state
    const [suppliersToBulkDeleteIds, setSuppliersToBulkDeleteIds] = useState<
        number[]
    >([]);

    // Form for creating/editing
    const { data, setData, reset, errors, processing, post } = useForm({
        name: '',
        // 🟢 Update fields
        contact_person: '',
        phone: '',
        email: '',
        address: '',
        is_active: true,
        _method: 'POST',
    });

    // Filter form (search, facets and perPage)
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
        contact: filters.contact || '',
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
                'status',
                'contact',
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
            status: query.status ?? '',
            contact: query.contact ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Inactive', value: 'inactive' },
            ],
        },
        {
            type: 'select',
            key: 'contact',
            label: 'Contact person',
            placeholder: 'Any',
            options: [
                { label: 'Any', value: '' },
                { label: 'Has a contact person', value: 'with_contact' },
                { label: 'No contact person', value: 'without_contact' },
            ],
        },
        {
            type: 'date-range',
            label: 'Added between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.status ? 1 : 0) +
        (filtersForm.contact ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filtersForm.status || '',
        contact: filtersForm.contact || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const supplierPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active suppliers', query: { status: 'active' } },
        { name: 'Inactive suppliers', query: { status: 'inactive' } },
        {
            name: 'Missing contact person',
            query: { contact: 'without_contact' },
        },
    ];

    // 🟢 Simplified handleSetData
    const handleSetData = (key: string, value: any) => {
        setData(key as Parameters<typeof setData>[0], value);
    };

    // Auto-hide toast after 3s (Logic remains the same)
    useEffect(() => {
        if (flashMessage) {
            const timer = setTimeout(() => {}, 0);
            return () => clearTimeout(timer);
        }
    }, [flashMessage]);

    // Search
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('suppliers.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    // Reset
    const handleReset = () => {
        syncFilters({});
        router.get(
            route('suppliers.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    // Per page change
    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('suppliers.index'), buildQuery({ perPage: value }), {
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
            status: next.status || '',
            contact: next.contact || '',
        });
        router.get(route('suppliers.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('suppliers.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // 🔑 CRITICAL FIX: Rename/Refactor openModal to only handle edit/view from table actions
    const handleOpenEditViewModal = (
        m: 'view' | 'edit',
        supplier: Supplier,
    ) => {
        setMode(m);

        // 🟢 Load data
        Object.entries(supplier).forEach(([key, value]) => {
            setData(key as any, value as any);
        });
        setSelectedSupplier(supplier);

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedSupplier(null);
        reset();
        setModalOpen(false);
    };

    // Submit handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedSupplier) {
            data._method = 'PUT';
            // 🟢 Update route
            post(`/suppliers/${selectedSupplier.id}`, {
                forceFormData: true,
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success || 'Supplier updated';
                    toast.success(msg);
                    closeModal();
                },
                onError: (err: any) => {
                    const msg = err?.message || 'Failed to update';
                    toast.error(msg);
                },
            });
        } else {
            // 🟢 Update route
            post('/suppliers', {
                forceFormData: true,
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success || 'Supplier created';
                    toast.success(msg);
                    closeModal();
                },
                onError: (err: any) => {
                    const msg = err?.message || 'Failed to create';
                    toast.error(msg);
                },
            });
        }
    };

    // Open delete confirmation modal
    const handleDelete = (supplier: Supplier) => {
        setSupplierToDelete(supplier); // 🟢 Update entity
        setShowDeleteModal(true);
    };

    // Confirm delete when user clicks "Delete" in modal
    const confirmDelete = () => {
        if (!supplierToDelete) return;
        router.delete(route('suppliers.destroy', supplierToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success ||
                    'Supplier deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setSupplierToDelete(null);
            },
            onError: (err: any) => {
                // Check multiple possible locations for the error array/string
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
                        `Cannot delete "${supplierToDelete.name}":\n${reasonList}`,
                        { duration: 8000 },
                    );
                } else if (typeof blockers === 'string') {
                    toast.error(
                        `Cannot delete "${supplierToDelete.name}":\n• ${blockers}`,
                        { duration: 8000 },
                    );
                } else {
                    toast.error('Failed to delete supplier.');
                }
            },
            preserveScroll: true,
            preserveState: true,
        });
    };

    const handleExportPDF = (supplier: Supplier) => {
        // 🟢 Update route
        window.open(`/suppliers/${supplier.id}/export-pdf`, '_blank');
    };

    const handleExportExcel = (supplier: Supplier) => {
        // 🟢 Update route
        window.open(`/suppliers/${supplier.id}/export-excel`, '_blank');
    };

    // ✅ BULK ACTIONS
    // 🟢 AFTER (Only opens the custom modal)
    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No suppliers selected'); // 🟢 Update message

        // 🟢 Collect the IDs and show the custom confirmation modal
        setSuppliersToBulkDeleteIds(ids); // 🟢 Update entity
        setShowBulkDeleteModal(true);
    };
    // 🟢 INSERT NEW CONFIRMATION FUNCTION HERE
    const confirmBulkDelete = () => {
        const ids = suppliersToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route('suppliers.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    // 🟢 CRITICAL FIX: Check for flash errors FIRST!
                    if (resp?.props?.flash?.error) {
                        toast.error(resp.props.flash.error, { duration: 9000 });
                        return; // 🛑 STOP HERE. Keep modal open so they can read it.
                    }
                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} supplier(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setSuppliersToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected suppliers');
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No suppliers selected'); // 🟢 Update message
        // 🟢 Update route
        const url = `/suppliers/bulk-export-pdf?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No suppliers selected'); // 🟢 Update message
        // 🟢 Update route
        const url = `/suppliers/bulk-export-excel?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    // ✅ Download Template handler
    const handleDownloadTemplate = () => {
        try {
            // 🟢 Update route
            window.open(route('suppliers.download-template'), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    // ✅ Import File handler
    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        // 🟢 Update route
        router.post(route('suppliers.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (resp: any) => {
                // 🟢 Update message
                toast.success(
                    resp?.props?.flash?.success ||
                        'Suppliers imported successfully',
                    { id: 'import' },
                );
            },
            onError: () =>
                toast.error('Failed to import file', { id: 'import' }),
        });
    };
    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Suppliers" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Suppliers"
                    count={stats.total}
                    description="Create new suppliers, update and view existing ones, and keep contact details current so purchasing and payments stay accurate. Clean your list before importing."
                />

                <StatStrip>
                    <StatCard
                        label="Total suppliers"
                        value={stats.total.toLocaleString()}
                        hint="On your vendor list"
                        icon={Truck}
                        tone="primary"
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Available for new orders"
                        icon={UserCheck}
                        tone="success"
                    />
                    <StatCard
                        label="Inactive"
                        value={stats.inactive.toLocaleString()}
                        hint="Paused or retired vendors"
                        icon={UserX}
                        tone="warning"
                    />
                    <StatCard
                        label="With contact person"
                        value={stats.with_contact.toLocaleString()}
                        hint="Have a named representative"
                        icon={Mail}
                        tone="neutral"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Supplier directory
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search, filter and export suppliers, or open a record to
                        view and edit its details.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search supplier name, contact or email…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <SimpleModalForm
                            title={
                                mode === 'view'
                                    ? 'View Supplier'
                                    : mode === 'edit'
                                      ? 'Update Supplier'
                                      : SupplierModalFormConfig.title
                            }
                            description={SupplierModalFormConfig.description}
                            fields={SupplierModalFormConfig.fields}
                            buttons={SupplierModalFormConfig.buttons}
                            data={data}
                            setData={handleSetData}
                            processing={processing}
                            handleSubmit={handleSubmit}
                            errors={errors}
                            open={modalOpen}
                            onOpenChange={(open: boolean) => {
                                if (
                                    open &&
                                    mode !== 'edit' &&
                                    mode !== 'view'
                                ) {
                                    setMode('create');
                                    reset();
                                }
                                if (!open) closeModal();
                                else setModalOpen(open);
                            }}
                            mode={mode}
                            addButton={SupplierModalFormConfig.addButton}
                        />
                    }
                >
                    <SavedViews
                        moduleKey="suppliers"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={supplierPresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <CustomTable
                    moduleName="Supplier"
                    importPermission="import-supplier"
                    downloadTemplatePermission="download-template-supplier"
                    columns={SupplierTableConfig.columns}
                    actions={SupplierTableConfig.actions}
                    data={suppliers.data}
                    from={suppliers.from}
                    // 🔑 FIX: Use the refactored handler for table actions
                    onView={(s: any) => handleOpenEditViewModal('view', s)}
                    onEdit={(s: any) => handleOpenEditViewModal('edit', s)}
                    onDelete={handleDelete}
                    onExportPDF={(s: any) => handleExportPDF(s)}
                    onExportExcel={(s: any) => handleExportExcel(s)}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    onDownloadTemplate={handleDownloadTemplate}
                    onFileSelected={handleFileSelected}
                />

                {/* Pagination — only show when data exists */}
                {suppliers.data && suppliers.data.length > 0 && (
                    <Pagination
                        products={suppliers}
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
                title="Filter suppliers"
                description="Show suppliers by status, contact details or when they were added."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setSupplierToDelete(null);
                }}
                title="Delete supplier?"
                confirmLabel="Delete supplier"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {supplierToDelete?.name}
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
                    if (!open) setSuppliersToBulkDeleteIds([]);
                }}
                title={`Delete ${suppliersToBulkDeleteIds.length} supplier${suppliersToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected suppliers will be removed permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
