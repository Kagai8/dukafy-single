/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

// 🟢 Imports for User Configuration
import ComplexModalForm from '@/components/complex-modal-form';
import ComplexTable from '@/components/complex-table';
import { UserModalFormConfig } from '@/components/config/forms/user-modal-form';
import { UserTableConfig } from '@/components/config/tables/user-table';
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
    Store as BranchIcon,
    ShieldCheck,
    UserCheck,
    Users as UsersIcon,
    UserX,
} from 'lucide-react'; // Removed CirclePlus since it's now inside the modal config
import { UserSummary } from './UserSummary';

// 🟢 Updated Breadcrumbs
const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Settings', href: '/users' },
    { title: 'Users', href: '/users' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

// ✅ User Interface - Data structure returned from Laravel
interface User {
    id: number;
    name: string;
    email: string;
    role_id: number;
    branch_id: number;
    role_name: string;
    branch_name: string;
    warehouse_console: boolean;
    email_verified_at: string | null;
    two_factor_confirmed: boolean;
    created_at: string;
}

// 🟢 UserForm interface - The data structure sent to Inertia/Laravel
interface UserForm {
    name: string;
    email: string;
    password?: string; // Optional for edit mode
    password_confirmation?: string; // Optional for edit mode
    role_id: string;
    branch_id: string;
    warehouse_console: boolean;

    _method?: 'POST' | 'PUT';
}

interface UserPagination {
    data: User[];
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
    role_id?: string | null;
    branch_id?: string | null;
    status?: string | null;
}

// 🟢 Lookup data provided by the controller
type LookupData = {
    roles: Array<{ id: number; name: string }>;
    branches: Array<{ id: number; name: string }>;
};

interface IndexProps {
    users: UserPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    currentUserId: number; // For conditional logic (e.g., preventing self-delete)
    stats: {
        total: number;
        active: number;
        assigned: number;
        unassigned: number;
    };
    warehouseAvailable: boolean;
}

export default function Index({
    users,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    currentUserId,
    stats,
    warehouseAvailable,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string; warning?: string };
    }>().props;
    const flashMessage = flash?.success || flash?.error || flash?.warning;

    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedUser, setSelectedUser] = useState<User | null>(null);

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [userToDelete, setUserToDelete] = useState<User | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [usersToBulkDeleteIds, setUsersToBulkDeleteIds] = useState<number[]>(
        [],
    );

    // 🟢 useForm Initialization
    const { data, setData, reset, errors, processing, post, put } =
        useForm<UserForm>({
            name: '',
            email: '',
            password: '',
            password_confirmation: '',
            role_id: '',
            branch_id: '',
            warehouse_console: false,
        });

    // Filter form (search, facets and perPage)
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        role_id: filters.role_id || '',
        branch_id: filters.branch_id || '',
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
                'role_id',
                'branch_id',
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
            role_id: query.role_id ?? '',
            branch_id: query.branch_id ?? '',
            status: query.status ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'role_id',
            label: 'Role',
            placeholder: 'Any role',
            options: [
                { label: 'Any role', value: '' },
                ...lookupData.roles.map((role) => ({
                    label: role.name,
                    value: String(role.id),
                })),
            ],
        },
        {
            type: 'select',
            key: 'branch_id',
            label: 'Branch',
            placeholder: 'Any branch',
            options: [
                { label: 'Any branch', value: '' },
                { label: 'Unassigned', value: 'unassigned' },
                ...lookupData.branches.map((branch) => ({
                    label: branch.name,
                    value: String(branch.id),
                })),
            ],
        },
        {
            type: 'select',
            key: 'status',
            label: 'Account status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Inactive', value: 'inactive' },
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
        (filtersForm.role_id ? 1 : 0) +
        (filtersForm.branch_id ? 1 : 0) +
        (filtersForm.status ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        role_id: filtersForm.role_id || '',
        branch_id: filtersForm.branch_id || '',
        status: filtersForm.status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const userPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active users', query: { status: 'active' } },
        { name: 'Inactive users', query: { status: 'inactive' } },
        { name: 'Unassigned branch', query: { branch_id: 'unassigned' } },
    ];

    // The Warehousing section only exists while at least one branch runs a pack.
    const modalFields = useMemo(
        () =>
            UserModalFormConfig.fields.filter(
                (group) => warehouseAvailable || group.header !== 'Warehousing',
            ),
        [warehouseAvailable],
    );

    // 🟢 Centralized Data Handler
    const handleSetData = (key: string, value: any) => {
        setData(key as keyof UserForm, value);
    };

    // Auto-hide toast after 3s
    useEffect(() => {
        if (!flashMessage) return;

        if (flash?.success) toast.success(flashMessage);
        else if (flash?.warning) toast.warning(flashMessage);
        else toast.error(flashMessage);
    }, [flashMessage, flash]);

    // 🔑 FIX 1: Renamed function to handle Open for Edit/View only
    const handleOpenEditViewModal = (m: 'view' | 'edit', user: User) => {
        setMode(m);

        // Reset form before setting new data
        reset();

        if (user) {
            setSelectedUser(user);

            // Load data from existing user object
            setData({
                name: user.name,
                email: user.email,
                role_id: String(user.role_id),
                branch_id: String(user.branch_id),
                warehouse_console: Boolean(user.warehouse_console),
                // Password fields are intentionally left blank for security/UI
                password: '',
                password_confirmation: '',
            } as UserForm);
        } else {
            // This path should ideally not be hit
            reset();
        }

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedUser(null);
        reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedUser) {
            // Use put() for updates
            put(route('users.update', selectedUser.id), {
                onSuccess: () => {
                    toast.success('User updated');
                    closeModal();
                },

                onError: (errors) => {
                    // Controller handles Super Admin security errors and sends them back as flash
                    if (!Object.keys(errors).length) {
                        // If errors object is empty, rely on flash message from server
                        return;
                    }
                    toast.error('Failed to update user');
                },
            });
        } else {
            // Use post() for creation
            post(route('users.store'), {
                onSuccess: () => {
                    toast.success('User created');
                    closeModal();
                },

                onError: () => {
                    toast.error('Failed to create user');
                },
            });
        }
    };

    // --- Table Handlers (Filtering, Actions, Bulk) ---

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('users.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('users.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('users.index'), buildQuery({ perPage: value }), {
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
            role_id: next.role_id || '',
            branch_id: next.branch_id || '',
            status: next.status || '',
        });
        router.get(route('users.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('users.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleDelete = (user: User) => {
        if (user.id === 1 || user.id === currentUserId) {
            return toast.error('Cannot delete the Super Admin or yourself.');
        }
        setUserToDelete(user);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!userToDelete) return;
        router.delete(route('users.destroy', userToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success || 'User deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setUserToDelete(null);
            },
            onError: () => toast.error('Failed to delete user'),
        });
    };

    const handleExportPDF = (user: User) => {
        window.open(route('users.export.pdf.single', user.id), '_blank');
    };

    const handleExportExcel = (user: User) => {
        window.open(route('users.export.excel.single', user.id), '_blank');
    };

    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No users selected');
        setUsersToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = usersToBulkDeleteIds;
        // The controller will filter out protected IDs (1 and currentUserId)
        if (!ids.length) return;

        router.post(
            route('users.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} user(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setUsersToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected users');
                    setShowBulkDeleteModal(false);
                    setUsersToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No users selected');
        const url = route('users.bulk-export-pdf', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No users selected');
        const url = route('users.bulk-export-excel', { ids: ids.join(',') });
        window.open(url, '_blank');
    };

    const handleDownloadTemplate = () => {
        try {
            window.open(route('users.download-template'), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('users.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (resp: any) => {
                toast.success(
                    resp?.props?.flash?.success ||
                        'Users imported successfully',
                    { id: 'import' },
                );
            },
            onError: () =>
                toast.error('Failed to import file', { id: 'import' }),
        });
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Users" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Users"
                    count={totalCount}
                    crumbs={breadcrumbs}
                    description="Everyone who signs in to Duka-Fy, with the role and branch they work in. Suspend access here when someone leaves."
                    actions={
                        <ComplexModalForm
                            key={
                                selectedUser
                                    ? `user-edit-${selectedUser.id}`
                                    : 'user-create'
                            }
                            title={
                                mode === 'view'
                                    ? (selectedUser?.name ?? 'User')
                                    : mode === 'edit'
                                      ? 'Update User'
                                      : UserModalFormConfig.title
                            }
                            description={
                                mode === 'view'
                                    ? 'Sign-in details, role and branch access for this account.'
                                    : UserModalFormConfig.description
                            }
                            fields={mode === 'view' ? [] : modalFields}
                            buttons={
                                mode === 'view'
                                    ? [
                                          {
                                              key: 'cancel',
                                              type: 'button',
                                              label: 'Close',
                                              variant: 'ghost',
                                              className: 'cursor-pointer',
                                          },
                                      ]
                                    : UserModalFormConfig.buttons
                            }
                            data={data}
                            setData={handleSetData}
                            processing={processing}
                            handleSubmit={handleSubmit}
                            errors={errors}
                            open={modalOpen}
                            onOpenChange={(open: boolean) => {
                                // Logic to handle opening via delegated button (Create mode setup)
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
                            extraData={lookupData}
                            // 🔑 CRITICAL: Pass the addButton config to trigger the delegation pattern
                            addButton={UserModalFormConfig.addButton}
                        >
                            {mode === 'view' && selectedUser && (
                                <UserSummary user={selectedUser as any} />
                            )}
                        </ComplexModalForm>
                    }
                />

                <StatStrip>
                    <StatCard
                        label="Total users"
                        value={stats.total.toLocaleString()}
                        hint="Accounts with access to Duka-Fy"
                        icon={UsersIcon}
                        tone="primary"
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Can sign in right now"
                        icon={UserCheck}
                        tone="success"
                    />
                    <StatCard
                        label="Assigned"
                        value={stats.assigned.toLocaleString()}
                        hint="Tied to a specific branch"
                        icon={BranchIcon}
                        tone="info"
                    />
                    <StatCard
                        label="Unassigned"
                        value={stats.unassigned.toLocaleString()}
                        hint="No branch set — review access"
                        icon={UserX}
                        tone="warning"
                    />
                </StatStrip>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                            User directory
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                            Search by name, email, role or branch, then open a
                            user to view or edit their access.
                        </p>
                    </div>
                    <Link
                        href="/roles"
                        className="group inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
                    >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Manage roles
                    </Link>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search user by name, email, role or branch…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="users"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={userPresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <ComplexTable
                    moduleName="Users"
                    columns={UserTableConfig.columns}
                    actions={UserTableConfig.actions}
                    data={users.data}
                    from={users.from}
                    // 🔑 FIX 1: Use the refactored handler for table actions
                    onView={(b: any) => handleOpenEditViewModal('view', b)}
                    onRowClick={(b: any) => handleOpenEditViewModal('view', b)}
                    onEdit={(b: any) => handleOpenEditViewModal('edit', b)}
                    onDelete={handleDelete}
                    onExportPDF={(b: any) => handleExportPDF(b)}
                    onExportExcel={(b: any) => handleExportExcel(b)}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    onDownloadTemplate={handleDownloadTemplate}
                    onFileSelected={handleFileSelected}
                />

                {/* Pagination — only show when data exists */}
                {users.data && users.data.length > 0 && (
                    <Pagination
                        products={users} // Renamed prop to 'data' in a real scenario, keeping it 'products' for consistency with your existing component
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
                title="Filter users"
                description="Narrow the team by role, branch, account status or when they were added."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setUserToDelete(null);
                }}
                title="Delete user?"
                confirmLabel="Delete user"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {userToDelete?.name}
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
                    if (!open) setUsersToBulkDeleteIds([]);
                }}
                title={`Delete ${usersToBulkDeleteIds.length} user${usersToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected users will be removed permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
