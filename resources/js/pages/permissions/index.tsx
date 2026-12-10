/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// 🟢 Module-Specific Imports
import { PermissionModalFormConfig } from '@/components/config/forms/permissions-modal-form';
import { PermissionsTableConfig } from '@/components/config/tables/permission-table';
// 🟢 FIX 1: Import SimpleModalForm
import ComplexTable from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import SimpleModalForm from '@/components/simple-custom-modal-form'; // Using Simple Modal
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import { type BreadcrumbItem } from '@/types';
import { Blocks, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react'; // Ensure CirclePlus is available for the modal config

// --- CONFIGURATION & TYPES ---

// 🟢 FIX 2: Define the expected structure for the usePage() props
interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
    flash?: { success?: string; error?: string; warning?: string };
}

// 🟢 Breadcrumbs
const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Settings', href: '/permissions' },
    { title: 'Permissions', href: '/permissions' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

// ✅ Permission Interface - Data structure returned from Laravel
interface Permission {
    id: number;
    module: string;
    label: string;
    name: string; // The slug/name (e.g., create-user)
    description: string | null;
    is_active: boolean;
    created_at: string;
    // Extra data for conditional deletion:
    role_count: number;
}

// 🟢 PermissionForm interface - The data structure sent to Inertia/Laravel
interface PermissionForm {
    module: string;
    label: string;
    description: string;
    is_active: boolean;
    // Inertia HTTP method spoofing
    _method?: 'POST' | 'PUT';
}

interface PermissionPagination {
    data: Permission[];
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
    module?: string | null; // Added module filter
    status?: string | null;
}

interface IndexProps {
    permissions: PermissionPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        modules: number;
        active: number;
        assigned: number;
    };
}
// --- END CONFIGURATION & TYPES ---

export default function Index({
    permissions,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    // 🟢 FIX 3: Use AuthPageProps generic to safely access auth and flash
    const { flash } = usePage<AuthPageProps>().props;
    const flashMessage = flash?.success || flash?.error || flash?.warning;
    // const permissionsList = auth?.permissions || []; // Available for checks if needed

    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedPermission, setSelectedPermission] =
        useState<Permission | null>(null);

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [permissionToDelete, setPermissionToDelete] =
        useState<Permission | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [permissionsToBulkDeleteIds, setPermissionsToBulkDeleteIds] =
        useState<number[]>([]);

    // 🟢 useForm Initialization
    const { data, setData, reset, errors, processing, post } =
        useForm<PermissionForm>({
            module: '',
            label: '',
            description: '',
            is_active: true,
            _method: 'POST',
        });

    // Filter form (search, facets and perPage)
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        module: filters.module || '',
        status: filters.status || '',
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
                'module',
                'status',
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
            module: query.module ?? '',
            status: query.status ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'text',
            key: 'module',
            label: 'Module',
            placeholder: 'e.g. products, invoices',
        },
        {
            type: 'select',
            key: 'status',
            label: 'Permission status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Inactive', value: 'inactive' },
            ],
        },
        {
            type: 'date-range',
            label: 'Created between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.module ? 1 : 0) +
        (filtersForm.status ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        module: filtersForm.module || '',
        status: filtersForm.status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const permissionPresets: {
        name: string;
        query: Record<string, string>;
    }[] = [
        { name: 'Active permissions', query: { status: 'active' } },
        { name: 'Inactive permissions', query: { status: 'inactive' } },
    ];

    // Centralized Data Handler
    const handleSetData = (key: string, value: any) => {
        if (key === 'is_active') {
            setData(key, Boolean(value));
        } else {
            setData(key as keyof PermissionForm, value);
        }
    };

    useEffect(() => {
        if (flashMessage) {
            const type = flash.success
                ? 'success'
                : flash.error
                  ? 'error'
                  : 'warning';
            toast[type](flashMessage);
        }
    }, [flashMessage, flash]);

    // ✅ openModal function with explicit, type-safe data mapping
    const openModal = (
        m: 'create' | 'view' | 'edit',
        permission?: Permission,
    ) => {
        setMode(m);

        if (permission) {
            setSelectedPermission(permission);

            setData(
                (prev) =>
                    ({
                        ...prev,
                        module: permission.module,
                        label: permission.label,
                        description: permission.description || '',
                        is_active: permission.is_active,
                        _method: 'PUT', // Explicitly set for PUT request
                    }) as PermissionForm,
            );
        } else {
            reset();
            setData('_method', 'POST' as any);
        }

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedPermission(null);
        reset();
        setModalOpen(false);
    };

    // 🛑 Submission Handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedPermission) {
            // Use Inertia's post method with _method spoofing for update
            post(route('permissions.update', selectedPermission.id), {
                onSuccess: () => {
                    //toast.success("Permission updated");
                    closeModal();
                },
                onError: () => {
                    toast.error('Failed to update permission');
                },
            });
        } else {
            // Use Inertia's post method for create
            post(route('permissions.store'), {
                onSuccess: () => {
                    //toast.success("Permission created");
                    closeModal();
                },
                onError: () => {
                    toast.error('Failed to create permission');
                },
            });
        }
    };

    // --- Filtering and Actions ---

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('permissions.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('permissions.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('permissions.index'), buildQuery({ perPage: value }), {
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
            module: next.module || '',
            status: next.status || '',
        });
        router.get(route('permissions.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('permissions.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleDelete = (permission: Permission) => {
        // Conditional check before opening modal (matches table conditional logic)
        if (permission.role_count > 0) {
            return toast.error(
                'Cannot delete: This permission is assigned to one or more roles.',
            );
        }
        setPermissionToDelete(permission);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!permissionToDelete) return;
        router.delete(route('permissions.destroy', permissionToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setPermissionToDelete(null);
            },
            onError: () => toast.error('Failed to delete permission'),
            preserveScroll: true,
            preserveState: true,
        });
    };

    const handleExportPDF = (permission: Permission) => {
        window.open(
            route('permissions.export.pdf.single', permission.id),
            '_blank',
        );
    };

    const handleExportExcel = (permission: Permission) => {
        window.open(
            route('permissions.export.excel.single', permission.id),
            '_blank',
        );
    };

    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No permissions selected');
        setPermissionsToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = permissionsToBulkDeleteIds;
        if (!ids.length) return;
        router.post(
            route('permissions.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} permission(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setPermissionsToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected permissions');
                    setShowBulkDeleteModal(false);
                    setPermissionsToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No permissions selected');
        const url =
            route('permissions.bulk-export-pdf') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No permissions selected');
        const url =
            route('permissions.bulk-export-excel') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleDownloadTemplate = () => {
        try {
            window.open(route('permissions.download-template'), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('permissions.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (resp: any) => {
                toast.success(
                    resp?.props?.flash?.success ||
                        'Permissions imported successfully',
                    { id: 'import' },
                );
            },
            onError: () =>
                toast.error('Failed to import file', { id: 'import' }),
        });
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Permissions" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Permissions"
                    count={totalCount}
                    crumbs={breadcrumbs}
                    description="Permissions gate what each role can see and do. Group them by module and grant them through roles rather than one user at a time."
                    actions={
                        <SimpleModalForm
                            // CRITICAL: Key to force component reset on open/edit
                            key={
                                selectedPermission
                                    ? `permission-edit-${selectedPermission.id}`
                                    : 'permission-create'
                            }
                            title={
                                mode === 'view'
                                    ? (selectedPermission?.label ??
                                      'Permission')
                                    : mode === 'edit'
                                      ? 'Update Permission'
                                      : PermissionModalFormConfig.title
                            }
                            description={PermissionModalFormConfig.description}
                            fields={PermissionModalFormConfig.fields}
                            buttons={PermissionModalFormConfig.buttons}
                            // 🟢 THIS PROP RENDERS THE SECURED BUTTON
                            addButton={PermissionModalFormConfig.addButton}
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
                        />
                    }
                />

                <StatStrip>
                    <StatCard
                        label="Total permissions"
                        value={stats.total.toLocaleString()}
                        hint="Every capability in Duka-Fy"
                        icon={KeyRound}
                        tone="primary"
                    />
                    <StatCard
                        label="Modules"
                        value={stats.modules.toLocaleString()}
                        hint="Groups of related actions"
                        icon={Blocks}
                        tone="info"
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Available to grant now"
                        icon={CheckCircle2}
                        tone="success"
                    />
                    <StatCard
                        label="Assigned"
                        value={stats.assigned.toLocaleString()}
                        hint="Granted to at least one role"
                        icon={ShieldCheck}
                        tone="neutral"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Permission directory
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Search by name or module, then open a permission to view
                        or edit it.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search permission by name or module…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="permissions"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={permissionPresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <ComplexTable
                    moduleName="Permissions"
                    columns={PermissionsTableConfig.columns}
                    actions={PermissionsTableConfig.actions}
                    data={permissions.data}
                    from={permissions.from}
                    onView={(p: any) => openModal('view', p)}
                    onRowClick={(p: any) => openModal('view', p)}
                    onEdit={(p: any) => openModal('edit', p)}
                    onDelete={handleDelete}
                    onExportPDF={(p: any) => handleExportPDF(p)}
                    onExportExcel={(p: any) => handleExportExcel(p)}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    onDownloadTemplate={handleDownloadTemplate}
                    onFileSelected={handleFileSelected}
                />

                {/* Pagination — only show when data exists */}
                {permissions.data && permissions.data.length > 0 && (
                    <Pagination
                        products={permissions} // Note: Passed as 'products' but handles generic pagination
                        perPage={filtersForm.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filtersForm.search}
                    />
                )}
            </div>

            {/* ❌ REMOVED: The SimpleModalForm call was here. It's now in the header. */}

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter permissions"
                description="Show permissions by module, status or when they were created."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setPermissionToDelete(null);
                }}
                title="Delete permission?"
                confirmLabel="Delete permission"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {permissionToDelete?.name}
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
                    if (!open) setPermissionsToBulkDeleteIds([]);
                }}
                title={`Delete ${permissionsToBulkDeleteIds.length} permission${permissionsToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected permissions will be removed
                            permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
