/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// ✅ Use SimpleModalForm and Correct Config Path
import { RoleModalFormConfig } from '@/components/config/forms/roles-modal-form';
import { RoleTableConfig } from '@/components/config/tables/roles-table';
import SimpleModalForm from '@/components/simple-custom-modal-form';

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
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import { type BreadcrumbItem } from '@/types';
import {
    CheckCircle2,
    Globe2,
    ShieldCheck,
    Users as UsersIcon,
} from 'lucide-react';

// 🟢 Fixed/Updated Interfaces

interface Permission {
    id: number;
    name: string;
    label: string;
    module: string;
}

interface Role {
    id: number;
    label: string; // Human-readable name
    name: string; // Slug/Key (Spatie uses this)
    description: string | null;
    is_active?: boolean;
    // 🟢 NEW: Branch Access Flag
    all_branch_access: boolean; // Must be defined for the form to populate
    created_at: string;
    permissions_ids: string[]; // Array of permission names (slugs) attached
    user_count: number; // For delete safety check
}

interface RoleForm {
    label: string;
    name: string;
    description: string;
    is_active: boolean;
    // 🟢 NEW: Branch Access Flag for Form
    all_branch_access: boolean;
    permissions: string[]; // Array of selected permission slugs
    _method?: 'POST' | 'PUT';
}

interface RolePagination {
    data: Role[];
    links: any[];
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
    access?: string | null;
}

interface PermissionsGrouped {
    [module: string]: Permission[];
}

interface IndexProps {
    roles: RolePagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    permissionsGrouped: PermissionsGrouped;
    stats: {
        total: number;
        active: number;
        all_branches: number;
        assigned_users: number;
    };
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Settings', href: '/roles' },
    { title: 'Roles', href: '/roles' },
];

export default function Index({
    roles,
    filters,
    totalCount,
    filteredCount,
    permissionsGrouped,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;
    const flashMessage = flash?.success || flash?.error;

    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedRole, setSelectedRole] = useState<Role | null>(null);

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [roleToDelete, setRoleToDelete] = useState<Role | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [rolesToBulkDeleteIds, setRolesToBulkDeleteIds] = useState<number[]>(
        [],
    );

    // 🟢 useForm Initialization (Adapted fields)
    const { data, setData, reset, errors, processing, post } =
        useForm<RoleForm>({
            label: '',
            name: '',
            description: '',
            is_active: true,
            // 🟢 NEW: Initialize all_branch_access
            all_branch_access: false,
            permissions: [],
        });

    // Filter form (search, facets and perPage)
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
        access: filters.access || '',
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
                'access',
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
            access: query.access ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Role status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Inactive', value: 'inactive' },
            ],
        },
        {
            type: 'select',
            key: 'access',
            label: 'Branch access',
            placeholder: 'Any access',
            options: [
                { label: 'Any access', value: '' },
                { label: 'All branches', value: 'all_branches' },
                { label: 'Single branch', value: 'scoped' },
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
        (filtersForm.status ? 1 : 0) +
        (filtersForm.access ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filtersForm.status || '',
        access: filtersForm.access || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const rolePresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active roles', query: { status: 'active' } },
        { name: 'All-branch access', query: { access: 'all_branches' } },
        { name: 'Single-branch roles', query: { access: 'scoped' } },
    ];

    // 🟢 Centralized Data Handler (Handles permissions array and slug generation)
    const handleSetData = (key: string, value: any) => {
        // 🟢 NEW/FIXED: Handle all_branch_access boolean conversion (for checkboxes/toggles)
        if (key === 'is_active' || key === 'all_branch_access') {
            setData(key, Boolean(value));
        } else if (key === 'permissions') {
            // Handle array update from grouped-checkboxes
            setData(key, value);
        }
        // 🛑 SLUG FIX: Only auto-generate name if in CREATE mode and input key is 'label'
        else if (key === 'label' && mode === 'create') {
            setData('label', value);
            setData(
                'name',
                value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)/g, ''),
            );
        }
        // 🛑 SLUG FIX: If in EDIT mode, only update the label, do not touch the name (slug)
        else if (key === 'label' && mode === 'edit') {
            setData('label', value);
        } else {
            setData(key as Parameters<typeof setData>[0], value);
        }
    };

    useEffect(() => {
        if (flashMessage) {
            if (flash.success) toast.success(flash.success);
            if (flash.error) toast.error(flash.error);
        }
    }, [flashMessage, flash]);

    // 🛠️ REPLACEMENT/ADJUSTMENT: create a handler that sets the state and opens the modal for VIEW/EDIT
    const handleOpenEditViewModal = (m: 'view' | 'edit', role: Role) => {
        setMode(m);
        setSelectedRole(role);

        setData({
            label: role.label,
            name: role.name,
            description: role.description || '',
            is_active: Boolean(role.is_active ?? true),
            // 🟢 NEW/FIXED: Populate all_branch_access from the role object (safe default to false)
            all_branch_access: Boolean(role.all_branch_access ?? false),
            permissions: role.permissions_ids || [],
            _method: m === 'edit' ? 'PUT' : undefined,
        } as RoleForm);

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedRole(null);
        reset();
        setModalOpen(false);
        setData('_method', 'POST' as any); // Ensure POST is reset for next creation
    };

    // 🛑 Corrected handleSubmit function
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedRole) {
            // data._method is set to "PUT" in handleOpenEditViewModal
            post(route('roles.update', selectedRole.id), {
                forceFormData: true,
                onSuccess: () => {
                    //toast.success("Role updated");
                    closeModal();
                },
                onError: () => {
                    // Check if the error object contains a detailed message
                    const errorMessages =
                        errors && Object.values(errors).flat();
                    const msg = errorMessages?.length
                        ? errorMessages.join(', ')
                        : 'Failed to update role';
                    toast.error(msg);
                },
            });
        } else {
            // data._method is implicitly POST
            post(route('roles.store'), {
                forceFormData: true,
                onSuccess: () => {
                    //toast.success("Role created");
                    closeModal();
                },
                onError: () => {
                    const errorMessages =
                        errors && Object.values(errors).flat();
                    const msg = errorMessages?.length
                        ? errorMessages.join(', ')
                        : 'Failed to create role';
                    toast.error(msg);
                },
            });
        }
    };

    // 🟢 ALL FILTER METHODS ARE BACK (Retained from original)
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('roles.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('roles.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('roles.index'), buildQuery({ perPage: value }), {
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
            access: next.access || '',
        });
        router.get(route('roles.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('roles.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // 🟢 ALL DELETE METHODS ARE BACK (Retained from original)
    const handleDelete = (role: Role) => {
        setRoleToDelete(role);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!roleToDelete) return;
        if (roleToDelete.user_count > 0) {
            toast.error(
                `Cannot delete role: ${roleToDelete.label} is assigned to ${roleToDelete.user_count} user(s).`,
            );
            setShowDeleteModal(false);
            setRoleToDelete(null);
            return;
        }
        router.delete(route('roles.destroy', roleToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success || 'Role deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setRoleToDelete(null);
            },
            onError: (errs) => {
                const errorMsg =
                    errs.error || errs.name || 'Failed to delete role';
                toast.error(errorMsg);
            },
        });
    };

    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No roles selected');
        setRolesToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = rolesToBulkDeleteIds;
        if (!ids.length) return;
        router.post(
            route('roles.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} role(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setRolesToBulkDeleteIds([]);
                },
                onError: (errs) => {
                    const errorMsg =
                        errs.error ||
                        'Failed to delete selected roles. Check if roles are assigned to users.';
                    toast.error(errorMsg);
                    setShowBulkDeleteModal(false);
                    setRolesToBulkDeleteIds([]);
                },
            },
        );
    };

    // 🟢 ALL EXPORT METHODS ARE BACK (Retained from original)
    const handleExportPDF = (role: Role) => {
        window.open(route('roles.export.pdf.single', role.id), '_blank');
    };

    const handleExportExcel = (role: Role) => {
        window.open(route('roles.export.excel.single', role.id), '_blank');
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No roles selected');
        const url = route('roles.bulk-export-pdf', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No roles selected');
        const url = route('roles.bulk-export-excel', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    // 🟢 ALL IMPORT METHODS ARE BACK (Retained from original)
    const handleDownloadTemplate = () => {
        try {
            window.open(route('roles.download-template'), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('roles.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (resp: any) => {
                toast.success(
                    resp?.props?.flash?.success ||
                        'Roles imported successfully',
                    { id: 'import' },
                );
            },
            onError: () =>
                toast.error('Failed to import file', { id: 'import' }),
        });
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Roles" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Roles"
                    count={totalCount}
                    crumbs={breadcrumbs}
                    description="Roles bundle permissions for a job — cashier, branch manager, accountant. Assign a role once and every user in it gets the right access."
                    actions={
                        <SimpleModalForm
                            // CRITICAL: Key to force component reset on open/edit
                            key={
                                selectedRole
                                    ? `role-edit-${selectedRole.id}`
                                    : 'role-create'
                            }
                            title={
                                mode === 'view'
                                    ? 'View Role'
                                    : mode === 'edit'
                                      ? 'Update Role'
                                      : RoleModalFormConfig.title
                            }
                            description={RoleModalFormConfig.description}
                            fields={RoleModalFormConfig.fields}
                            buttons={RoleModalFormConfig.buttons}
                            // 2. 🛡️ DELEGATE BUTTON RENDERING AND SECURITY CHECK
                            addButton={RoleModalFormConfig.addButton}
                            data={data}
                            setData={handleSetData}
                            processing={processing}
                            handleSubmit={handleSubmit}
                            errors={errors}
                            // ⚠️ NOTE: Since the button is delegated, we control visibility here.
                            open={modalOpen}
                            // When the modal closes (via button or ESC), it calls onOpenChange
                            onOpenChange={(open: boolean) => {
                                if (!open) closeModal();
                                // When the modal opens via the delegated button, this is called.
                                else {
                                    setModalOpen(true);
                                    setMode('create'); // Ensure we start in create mode when triggered via the Add Button
                                    reset(); // Reset form data
                                    setData('_method', 'POST' as any);
                                }
                            }}
                            mode={mode}
                            extraData={permissionsGrouped as any}
                        />
                    }
                />

                <StatStrip>
                    <StatCard
                        label="Total roles"
                        value={stats.total.toLocaleString()}
                        hint="Job roles defined in Duka-Fy"
                        icon={ShieldCheck}
                        tone="primary"
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Can be assigned to users"
                        icon={CheckCircle2}
                        tone="success"
                    />
                    <StatCard
                        label="All-branch access"
                        value={stats.all_branches.toLocaleString()}
                        hint="See every branch at once"
                        icon={Globe2}
                        tone="info"
                    />
                    <StatCard
                        label="Assigned users"
                        value={stats.assigned_users.toLocaleString()}
                        hint="People using these roles"
                        icon={UsersIcon}
                        tone="neutral"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Role directory
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Search by label, key or description, then open a role to
                        view or edit its permissions.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search role by label, key or description…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="roles"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={rolePresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <ComplexTable
                    moduleName="Roles"
                    columns={RoleTableConfig.columns}
                    actions={RoleTableConfig.actions}
                    data={roles.data}
                    from={roles.from}
                    // 🛠️ Update actions to use the new handler
                    onView={(r: any) => handleOpenEditViewModal('view', r)}
                    onRowClick={(r: any) => handleOpenEditViewModal('view', r)}
                    onEdit={(r: any) => handleOpenEditViewModal('edit', r)}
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
                {roles.data && roles.data.length > 0 && (
                    <Pagination
                        products={roles}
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
                title="Filter roles"
                description="Show roles by status, branch access or when they were created."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setRoleToDelete(null);
                }}
                title="Delete role?"
                confirmLabel="Delete role"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {roleToDelete?.name}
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
                    if (!open) setRolesToBulkDeleteIds([]);
                }}
                title={`Delete ${rolesToBulkDeleteIds.length} role${rolesToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected roles will be removed permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
