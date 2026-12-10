/* eslint-disable @typescript-eslint/no-explicit-any */
import { BranchModalFormConfig } from '@/components/config/forms/branch-modal-form';
import { BranchTableConfig } from '@/components/config/tables/branch-table';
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
import { SimpleModalForm } from '@/components/simple-custom-modal-form'; // Note: Use named import if SimpleModalForm is not default export
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Button } from '@/components/ui/button';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout'; // Assuming this is your main layout
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Store as BranchIcon,
    PowerOff,
    ShoppingBag,
    Warehouse,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Manage Branches', href: '/branches' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Branch {
    id: number;
    name: string;
    type: 'warehouse' | 'retail' | 'office' | 'online';
    code: string; // System generated
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    town?: string | null;
    location?: string | null;
    users_count: number;
    stocks_count: number;
    is_active: boolean;
    receives_supplier_deliveries: boolean;
    sells_to_customers: boolean;
    holds_stock: boolean;
    warehouse_pack: 'none' | 'standard' | 'advanced' | 'custom';
    warehouse_pack_label: string;
    warehouse_features?: Record<string, boolean>;
    created_at: string;
}

interface BranchPagination {
    data: Branch[];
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
    type?: string | null;
    abilities?: string | null;
    holds?: string | null;
    pack?: string | null;
}

interface IndexProps {
    branches: BranchPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        sells: number;
        receives: number;
        inactive: number;
        unpacked: number;
    };
}

export default function Index({
    branches,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const routePrefix = 'branches';
    const modalConfig = BranchModalFormConfig;
    const pageProps = usePage<{
        warehousing?: { enabled?: boolean };
        auth?: { roles?: string[]; permissions?: string[] };
    }>().props;
    const warehousingEnabled = pageProps.warehousing?.enabled ?? true;
    const canEditBranch =
        (pageProps.auth?.roles ?? []).includes('super-administrator') ||
        (pageProps.auth?.permissions ?? []).includes('edit-branch');

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [branchToDelete, setBranchToDelete] = useState<Branch | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [branchesToBulkDeleteIds, setBranchesToBulkDeleteIds] = useState<
        number[]
    >([]);

    // Form for creating/editing
    const { data, setData, reset, errors, processing, post, put } = useForm({
        name: '',
        type: 'retail' as Branch['type'],
        phone: '',
        email: '',
        address: '',
        town: '',
        is_active: true, // 🟢 default ACTIVE on create
        receives_supplier_deliveries: false,
        sells_to_customers: true,
        holds_stock: true,
        warehouse_pack: 'none' as Branch['warehouse_pack'],
        warehouse_features: {} as Record<string, boolean>,
        // NOTE: 'code' is intentionally excluded from the form data as it is system-generated
        _method: 'POST',
    });

    // Filter form
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
        type: filters.type || '',
        abilities: filters.abilities || '',
        holds: filters.holds || '',
        pack: filters.pack || '',
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    // Simple handler for all non-file fields
    const handleSetData = (key: string, value: any) => {
        setData(key as Parameters<typeof setData>[0], value);

        // A branch that stops receiving or holding loses its warehouse pack;
        // the picker is hidden in that case, so clear it here too.
        if (
            (key === 'receives_supplier_deliveries' || key === 'holds_stock') &&
            value === false
        ) {
            setData('warehouse_pack', 'none');
        }
    };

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
                'type',
                'abilities',
                'holds',
                'pack',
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
            type: query.type ?? '',
            abilities: query.abilities ?? '',
            holds: query.holds ?? '',
            pack: query.pack ?? '',
        });
    };

    const profileLabels: Record<Branch['type'], string> = {
        retail: 'Shop / retail outlet',
        warehouse: 'Warehouse / inventory hub',
        office: 'Office / HQ',
        online: 'Online / fulfilment',
    };

    const abilityFilters: { value: string; label: string }[] = [
        { value: '', label: 'All branches' },
        { value: 'sell', label: 'Can sell' },
        { value: 'receive', label: 'Receives deliveries' },
        { value: 'both', label: 'Does both' },
        { value: 'none', label: 'Neither' },
    ];

    const abilityLabel = (value: string) =>
        abilityFilters.find((option) => option.value === value)?.label ?? '';

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'type',
            label: 'Branch profile',
            placeholder: 'Any profile',
            options: [
                { label: 'Any profile', value: '' },
                { label: 'Shop / retail outlet', value: 'retail' },
                { label: 'Warehouse / inventory hub', value: 'warehouse' },
                { label: 'Office / HQ', value: 'office' },
                { label: 'Online / fulfilment', value: 'online' },
            ],
        },
        {
            type: 'select',
            key: 'abilities',
            label: 'Abilities',
            placeholder: 'Any abilities',
            options: abilityFilters.map((option) => ({
                label:
                    option.label === 'All branches'
                        ? 'Any abilities'
                        : option.label,
                value: option.value,
            })),
        },
        {
            type: 'select',
            key: 'holds',
            label: 'Holds stock',
            placeholder: 'Any stock handling',
            options: [
                { label: 'Any stock handling', value: '' },
                { label: 'Holds stock', value: 'yes' },
                { label: 'No stock', value: 'no' },
            ],
        },
        {
            type: 'select',
            key: 'pack',
            label: 'Warehouse machinery',
            placeholder: 'Any machinery',
            options: [
                { label: 'Any machinery', value: '' },
                { label: 'None', value: 'none' },
                { label: 'Standard', value: 'standard' },
                { label: 'Advanced', value: 'advanced' },
                { label: 'Custom', value: 'custom' },
            ],
        },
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
            type: 'date-range',
            label: 'Added between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const visibleFilterFields = warehousingEnabled
        ? filterFields
        : filterFields.filter(
              (field) => !('key' in field) || field.key !== 'pack',
          );

    const activeFilterCount =
        (filtersForm.type ? 1 : 0) +
        (filtersForm.abilities ? 1 : 0) +
        (filtersForm.holds ? 1 : 0) +
        (warehousingEnabled && filtersForm.pack ? 1 : 0) +
        (filtersForm.status ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        type: filtersForm.type || '',
        abilities: filtersForm.abilities || '',
        holds: filtersForm.holds || '',
        pack: filtersForm.pack || '',
        status: filtersForm.status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const clearActiveFilter = (
        key: 'type' | 'abilities' | 'holds' | 'pack' | 'status' | 'date',
    ) => {
        const next = { ...filtersForm };
        if (key === 'date') {
            next.dateFrom = null;
            next.dateTo = null;
        } else {
            next[key] = '';
        }
        syncFilters({
            search: next.search,
            perPage: next.perPage,
            dateFrom: next.dateFrom || '',
            dateTo: next.dateTo || '',
            status: next.status || '',
            type: next.type || '',
            abilities: next.abilities || '',
            holds: next.holds || '',
            pack: next.pack || '',
        });
        handleFilterRequest(buildQuery(next));
    };

    const activeChips = [
        filtersForm.type && {
            key: 'type' as const,
            label:
                profileLabels[filtersForm.type as Branch['type']] ??
                filtersForm.type,
        },
        filtersForm.abilities && {
            key: 'abilities' as const,
            label: abilityLabel(filtersForm.abilities),
        },
        filtersForm.holds && {
            key: 'holds' as const,
            label:
                filtersForm.holds === 'yes'
                    ? 'Holds stock'
                    : 'No stock handling',
        },
        warehousingEnabled &&
            filtersForm.pack && {
                key: 'pack' as const,
                label: `${filtersForm.pack[0].toUpperCase()}${filtersForm.pack.slice(1)} machinery`,
            },
        filtersForm.status && {
            key: 'status' as const,
            label: filtersForm.status === 'active' ? 'Active' : 'Inactive',
        },
        (filtersForm.dateFrom || filtersForm.dateTo) && {
            key: 'date' as const,
            label: `${filtersForm.dateFrom || 'Any date'} → ${filtersForm.dateTo || 'Today'}`,
        },
    ].filter(Boolean) as {
        key: 'type' | 'abilities' | 'holds' | 'pack' | 'status' | 'date';
        label: string;
    }[];

    const branchPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active branches', query: { status: 'active' } },
        { name: 'Can sell', query: { abilities: 'sell' } },
        { name: 'Receives deliveries', query: { abilities: 'receive' } },
        { name: 'Holds stock', query: { holds: 'yes' } },
        ...(warehousingEnabled
            ? [{ name: 'Standard machinery', query: { pack: 'standard' } }]
            : []),
        { name: 'Does both', query: { abilities: 'both' } },
        { name: 'Warehouses only', query: { type: 'warehouse' } },
    ];

    // Filter helper
    const handleFilterRequest = (query: Record<string, string>) => {
        router.get(route(`${routePrefix}.index`), query, {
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
            status: next.status || '',
            type: next.type || '',
            abilities: next.abilities || '',
            holds: next.holds || '',
            pack: next.pack || '',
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

    // Open modal (view, edit) - Create mode is now handled by the addButton delegation
    const handleOpenEditViewModal = (m: 'view' | 'edit', branch: Branch) => {
        setMode(m);

        // Load all data fields into the form state, excluding code if not editable in form
        setData({
            name: branch.name,
            type: branch.type,
            phone: branch.phone || '',
            email: branch.email || '',
            address: branch.address || '',
            town: branch.town || '',
            is_active: branch.is_active, // 🟢 load real status on edit/view
            receives_supplier_deliveries: branch.receives_supplier_deliveries,
            sells_to_customers: branch.sells_to_customers,
            holds_stock: branch.holds_stock,
            warehouse_pack: branch.warehouse_pack ?? 'none',
            warehouse_features: branch.warehouse_features ?? {},
            _method: 'PUT' as any, // Important for PUT request
        });
        setSelectedBranch(branch);
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedBranch(null);
        reset();
        setModalOpen(false);
    };

    // Submit handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedBranch) {
            put(route(`${routePrefix}.update`, selectedBranch.id), {
                onSuccess: (resp: any) => {
                    const msg = resp?.props?.flash?.success || 'Branch updated';
                    toast.success(msg);
                    closeModal();
                },
                onError: () => toast.error('Failed to update branch'),
            });
        } else {
            post(route(`${routePrefix}.store`), {
                onSuccess: (resp: any) => {
                    const msg = resp?.props?.flash?.success || 'Branch created';
                    toast.success(msg);
                    closeModal();
                },
                onError: () => toast.error('Failed to create branch'),
            });
        }
    };

    // Single Delete
    const handleDelete = (branch: Branch) => {
        setBranchToDelete(branch);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!branchToDelete) return;

        router.delete(route(`${routePrefix}.destroy`, branchToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success ||
                    'Branch deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setBranchToDelete(null);
            },
            onError: (errors: any) => {
                const blockers = errors?.delete_error;

                if (
                    blockers &&
                    Array.isArray(blockers) &&
                    blockers.length > 0
                ) {
                    const reasonList = blockers
                        .map((reason: string) => `• ${reason}`)
                        .join('\n');
                    toast.error(
                        `Cannot delete "${branchToDelete.name}":\n${reasonList}`,
                    );
                } else if (typeof blockers === 'string') {
                    toast.error(
                        `Cannot delete "${branchToDelete.name}":\n• ${blockers}`,
                    );
                } else {
                    toast.error(
                        'Failed to delete branch. (Check browser console for details)',
                    );
                }
            },
        });
    };

    const handleExportPDF = (branch: Branch) => {
        toast.info(`Exporting ${branch.name} (PDF)...`);
        // ✅ Direct route string
        window.open(route('branches.export.pdf.single', branch.id), '_blank');
    };

    const handleExportExcel = (branch: Branch) => {
        toast.info(`Exporting ${branch.name} (Excel)...`);
        // ✅ Direct route string
        window.open(route('branches.export.excel.single', branch.id), '_blank');
    };

    // BULK ACTIONS
    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No branches selected');
        setBranchesToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = branchesToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route(`${routePrefix}.bulk-delete`),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    // 🟢 CRITICAL FIX: Check for flash errors FIRST!
                    if (resp?.props?.flash?.error) {
                        toast.error(resp.props.flash.error);
                        return; // 🛑 STOP HERE. Keep modal open, do not clear selection.
                    }

                    // Only show success if there was no error
                    const msg =
                        resp?.props?.flash?.success ||
                        `${ids.length} branch(s) deleted`;
                    toast.success(msg);
                    setShowBulkDeleteModal(false);
                    setBranchesToBulkDeleteIds([]);
                },
                onError: (errors: any) => {
                    const errorMsg =
                        errors?.error || 'Failed to delete selected branches.';
                    toast.error(errorMsg);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No branches selected');
        toast.info(`Bulk exporting ${ids.length} branches (PDF)...`);
        const url =
            route(`${routePrefix}.bulk-export-pdf`) + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No branches selected');
        toast.info(`Bulk exporting ${ids.length} branches (Excel)...`);
        const url =
            route(`${routePrefix}.bulk-export-excel`) + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleSetAllStandard = () => {
        router.post(
            route(`${routePrefix}.set-all-standard`),
            {},
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    const flash = resp?.props?.flash ?? {};
                    if (flash.error) toast.error(flash.error);
                    else
                        toast.success(
                            flash.success || 'Branches updated to Standard',
                        );
                },
                onError: () => toast.error('Could not update the branches.'),
            },
        );
    };

    // Download Template handler
    const handleDownloadTemplate = () => {
        try {
            window.open(route(`${routePrefix}.download-template`), '_blank');
        } catch {
            toast.error('Failed to download template');
        }
    };

    // Import File handler (Note: Import is disabled in controller, but handler is present for consistency)
    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route(`${routePrefix}.import`), formData, {
            forceFormData: true,
            onStart: () =>
                toast.loading('Importing branches...', { id: 'import' }),
            onSuccess: (resp: any) => {
                const flash = resp?.props?.flash ?? {};
                if (flash.warning) {
                    toast.warning(flash.warning, {
                        id: 'import',
                        duration: 10000,
                    });
                } else if (flash.error) {
                    toast.error(flash.error, { id: 'import', duration: 10000 });
                } else {
                    toast.success(flash.success || 'Branches imported', {
                        id: 'import',
                    });
                }
            },
            onError: (errors) => {
                const errorMsg =
                    errors.file?.[0] ||
                    'Failed to import the file. Check the template columns.';
                toast.error(errorMsg, { id: 'import' });
            },
        });
    };

    const branchFormModal = (
        <SimpleModalForm
            title={
                mode === 'edit' && selectedBranch
                    ? `Edit ${selectedBranch.name}`
                    : modalConfig.title
            }
            description={
                mode === 'view'
                    ? 'Branch profile, contact details and operating status.'
                    : modalConfig.description
            }
            fields={
                warehousingEnabled
                    ? modalConfig.fields
                    : modalConfig.fields.filter(
                          (field) => field.id !== 'warehouse_pack',
                      )
            }
            buttons={modalConfig.buttons}
            data={data}
            setData={handleSetData}
            processing={processing}
            handleSubmit={handleSubmit}
            errors={errors}
            open={modalOpen}
            onOpenChange={(open: boolean) => {
                if (open && mode !== 'edit' && mode !== 'view') {
                    setMode('create');
                    reset();
                }
                if (!open) closeModal();
                else setModalOpen(open);
            }}
            mode={mode}
            addButton={modalConfig.addButton}
            layout="split"
            entityLabel="Branch"
            identityIcon={BranchIcon}
            identityCaption="Retail outlets and warehouses that keep stock moving."
            identityMeta={selectedBranch?.code}
            viewRecord={selectedBranch}
            onEdit={
                mode === 'view' && selectedBranch
                    ? () => handleOpenEditViewModal('edit', selectedBranch)
                    : undefined
            }
            onExport={
                selectedBranch
                    ? () => handleExportPDF(selectedBranch)
                    : undefined
            }
        />
    );

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Branches" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    eyebrow="Branch network"
                    title="Branches"
                    count={stats.total}
                    description="Create and maintain your retail and warehouse locations. The active branch drives stock levels, pricing and receipts across the app."
                    actions={branchFormModal}
                />

                <StatStrip>
                    <StatCard
                        label="Total branches"
                        value={stats.total.toLocaleString()}
                        hint="Locations in your network"
                        icon={BranchIcon}
                        tone="primary"
                    />
                    <StatCard
                        label="Selling branches"
                        value={stats.sells.toLocaleString()}
                        hint="Have POS, invoices and customer accounts"
                        icon={ShoppingBag}
                        tone="success"
                    />
                    <StatCard
                        label="Receiving branches"
                        value={stats.receives.toLocaleString()}
                        hint="Accept supplier deliveries"
                        icon={Warehouse}
                        tone="neutral"
                    />
                    <StatCard
                        label="Inactive"
                        value={stats.inactive.toLocaleString()}
                        hint="Hidden from day-to-day work"
                        icon={PowerOff}
                        tone="warning"
                    />
                </StatStrip>

                {warehousingEnabled && canEditBranch && stats.unpacked > 0 && (
                    <section className="flex flex-col gap-3 rounded-[14px] border border-primary/20 bg-primary/5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                                <Warehouse size={16} />
                            </span>
                            <div>
                                <p className="text-[13px] font-semibold text-foreground">
                                    {stats.unpacked} stock-holding branch
                                    {stats.unpacked === 1 ? '' : 'es'}{' '}
                                    {stats.unpacked === 1 ? 'runs' : 'run'} no
                                    warehouse workflows
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                    Without a pack they stay off the warehousing
                                    board. Set them all to Standard, then
                                    fine-tune any branch that needs more.
                                </p>
                            </div>
                        </div>
                        <Button
                            onClick={handleSetAllStandard}
                            className="h-9 shrink-0 rounded-[10px] px-3 text-[12.5px] font-semibold"
                        >
                            Set all to Standard
                        </Button>
                    </section>
                )}

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Branch directory
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by name, code, email or town, filter by status,
                        then open a branch to view or edit it.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search branch by name, code, email or town…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="branches"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={branchPresets}
                    />
                </ModuleToolbar>

                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                        Abilities
                    </span>
                    {abilityFilters.map((option) => {
                        const active =
                            (filtersForm.abilities || '') === option.value;

                        return (
                            <button
                                key={option.value || 'all'}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                    setFilterData('abilities', option.value);
                                    handleFilterRequest(
                                        buildQuery({ abilities: option.value }),
                                    );
                                }}
                                className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                                    active
                                        ? 'border-primary/30 bg-primary/10 text-primary'
                                        : 'border-border bg-card text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>

                {activeChips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        {activeChips.map((chip) => (
                            <span
                                key={chip.key}
                                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pr-1 pl-2.5 text-[11px] font-medium text-foreground"
                            >
                                <span className="text-muted-foreground">
                                    {chip.key === 'date'
                                        ? 'Added'
                                        : chip.key === 'type'
                                          ? 'Profile'
                                          : chip.key === 'abilities'
                                            ? 'Abilities'
                                            : chip.key === 'holds'
                                              ? 'Stock'
                                              : chip.key === 'pack'
                                                ? 'Machinery'
                                                : 'Status'}
                                    :
                                </span>
                                {chip.label}
                                <button
                                    type="button"
                                    aria-label={`Remove ${chip.key} filter`}
                                    onClick={() => clearActiveFilter(chip.key)}
                                    className="flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                                >
                                    <X size={11} />
                                </button>
                            </span>
                        ))}
                    </div>
                )}

                <CustomTable
                    moduleName="Branches"
                    importPermission="import-branch"
                    downloadTemplatePermission="download-template-branch"
                    columns={
                        warehousingEnabled
                            ? BranchTableConfig.columns
                            : BranchTableConfig.columns.filter(
                                  (column) =>
                                      column.key !== 'warehouse_pack_label',
                              )
                    }
                    actions={BranchTableConfig.actions}
                    data={branches.data}
                    from={branches.from}
                    onView={(s: Branch) => handleOpenEditViewModal('view', s)}
                    onEdit={(s: Branch) => handleOpenEditViewModal('edit', s)}
                    onDelete={handleDelete}
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    onDownloadTemplate={handleDownloadTemplate}
                    onFileSelected={handleFileSelected}
                    showTitle={false}
                    tableMinWidth="min-w-0"
                    compact
                    footer={
                        branches.data && branches.data.length > 0 ? (
                            <Pagination
                                embedded
                                products={branches}
                                perPage={filtersForm.perPage}
                                onPerPageChange={handlePerPageChange}
                                totalCount={totalCount}
                                filteredCount={filteredCount}
                                search={filtersForm.search}
                            />
                        ) : undefined
                    }
                />
            </div>

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter branches"
                description="Show branches by type, status or when they were added."
                fields={visibleFilterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setBranchToDelete(null);
                }}
                title="Delete branch?"
                confirmLabel="Delete branch"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {branchToDelete?.name}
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
                    if (!open) setBranchesToBulkDeleteIds([]);
                }}
                title={`Delete ${branchesToBulkDeleteIds.length} branch${branchesToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected branches will be removed permanently.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
