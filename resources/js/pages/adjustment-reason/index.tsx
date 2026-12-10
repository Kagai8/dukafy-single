/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { AdjustmentReasonModalFormConfig } from '@/components/config/forms/adjustment-reason-modal-form';
import { AdjustmentReasonTableConfig } from '@/components/config/tables/adjustment-table';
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
import { hasPermission } from '@/utilis/authorization';
import { Ban, CheckCircle2, ClipboardList, Link2 } from 'lucide-react';

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
    flash?: { success?: string; error?: string; warning?: string };
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/products' },
    { title: 'Adjustment Reasons', href: '/adjustmentreasons' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface AdjustmentReason {
    id: number;
    name: string;
    slug?: string;
    description?: string | null;
    is_active: boolean;
    created_at: string;
}

interface AdjustmentReasonPagination {
    data: AdjustmentReason[];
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
}

interface IndexProps {
    reasons: AdjustmentReasonPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        active: number;
        inactive: number;
        used: number;
    };
}

export default function Index({
    reasons,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { auth, flash } = usePage<AuthPageProps>().props;
    const flashMessage = flash?.success || flash?.error || flash?.warning;
    const permissions = auth.permissions || [];

    const CREATE_PERMISSION_SLUG =
        AdjustmentReasonModalFormConfig.addButton.permission;

    const MODULE_SLUG = 'adjustment-reason';
    const BULK_DELETE_SLUG = `bulk-delete-${MODULE_SLUG}`;
    const BULK_EXPORT_PDF_SLUG = `bulk-export-pdf-${MODULE_SLUG}`;
    const BULK_EXPORT_EXCEL_SLUG = `bulk-export-excel-${MODULE_SLUG}`;

    // --- STATE ---
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedReason, setSelectedReason] =
        useState<AdjustmentReason | null>(null);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [reasonToDelete, setReasonToDelete] =
        useState<AdjustmentReason | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [reasonsToBulkDeleteIds, setReasonsToBulkDeleteIds] = useState<
        number[]
    >([]);

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const { data, setData, reset, errors, processing, post } = useForm({
        name: '',
        description: '',
        is_active: true,
        _method: 'POST',
    });

    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
    });

    // --- FILTER PLUMBING ---
    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filtersForm, ...overrides };
        const query: Record<string, string> = {};
        (
            ['search', 'perPage', 'dateFrom', 'dateTo', 'status'] as const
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
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Reason status',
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
        (filtersForm.status ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filtersForm.status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const reasonPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active reasons', query: { status: 'active' } },
        { name: 'Inactive reasons', query: { status: 'inactive' } },
    ];

    // --- EFFECTS & FORM HANDLERS ---
    useEffect(() => {
        if (flashMessage) {
            const type = flash.success
                ? 'success'
                : flash.warning
                  ? 'warning'
                  : 'error';
            toast[type](flashMessage);
        }
    }, [flashMessage, flash]);

    const handleSetData = (key: string, value: any) => {
        setData(key as Parameters<typeof setData>[0], value);
    };

    const openModal = (
        m: 'create' | 'view' | 'edit',
        reason?: AdjustmentReason,
    ) => {
        if (
            m === 'create' &&
            !hasPermission(permissions, [CREATE_PERMISSION_SLUG])
        ) {
            return toast.error(
                'You do not have permission to create adjustment reasons.',
            );
        }
        if (
            m === 'edit' &&
            !hasPermission(permissions, [`edit-${MODULE_SLUG}`])
        ) {
            return toast.error(
                'You do not have permission to edit adjustment reasons.',
            );
        }
        if (
            m === 'view' &&
            !hasPermission(permissions, [`view-${MODULE_SLUG}`])
        ) {
            return toast.error(
                'You do not have permission to view adjustment reasons.',
            );
        }

        setMode(m);

        if (reason) {
            setData({
                ...data,
                id: reason.id as any,
                name: reason.name,
                description: reason.description || '',
                is_active: reason.is_active,
                _method: 'PUT',
            } as typeof data);
            setSelectedReason(reason);
        } else {
            reset();
            setData('is_active', true);
            setSelectedReason(null);
            setData('_method', 'POST' as any);
        }

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedReason(null);
        reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const requiredPermission = selectedReason
            ? `edit-${MODULE_SLUG}`
            : `create-${MODULE_SLUG}`;
        if (!hasPermission(permissions, [requiredPermission])) {
            return toast.error(
                `You do not have permission to ${selectedReason ? 'update' : 'create'} this resource.`,
            );
        }

        if (mode === 'edit' && selectedReason) {
            post(route('adjustmentreasons.update', selectedReason.id), {
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success ||
                        'Reason updated successfully.';
                    toast.success(msg);
                    closeModal();
                },
                onError: () => toast.error('Failed to update reason.'),
            });
        } else {
            post(route('adjustmentreasons.store'), {
                onSuccess: (resp: any) => {
                    const msg =
                        resp?.props?.flash?.success ||
                        'Reason created successfully.';
                    toast.success(msg);
                    closeModal();
                },
                onError: () => toast.error('Failed to create reason.'),
            });
        }
    };

    // --- FILTER HANDLERS ---
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(
            route('adjustmentreasons.index'),
            buildQuery({ search: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('adjustmentreasons.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(
            route('adjustmentreasons.index'),
            buildQuery({ perPage: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        const next = { ...filtersForm, ...values };
        syncFilters({
            search: next.search,
            perPage: next.perPage,
            dateFrom: next.dateFrom || '',
            dateTo: next.dateTo || '',
            status: next.status || '',
        });
        router.get(route('adjustmentreasons.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('adjustmentreasons.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // --- SINGLE ACTIONS ---
    const handleDelete = (reason: AdjustmentReason) => {
        if (!hasPermission(permissions, [`delete-${MODULE_SLUG}`])) {
            return toast.error(
                'You do not have permission to delete adjustment reasons.',
            );
        }

        setReasonToDelete(reason);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!hasPermission(permissions, [`delete-${MODULE_SLUG}`])) return;
        if (!reasonToDelete) return;

        router.delete(route('adjustmentreasons.destroy', reasonToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setReasonToDelete(null);
            },
            onError: () => toast.error('Failed to delete reason.'),
            preserveScroll: true,
            preserveState: true,
        });
    };

    const handleExportPDF = (reason: AdjustmentReason) => {
        if (!hasPermission(permissions, [`export-${MODULE_SLUG}`])) {
            return toast.error('You do not have permission to export PDF.');
        }
        window.open(
            route('adjustmentreasons.export.pdf.single', reason.id),
            '_blank',
        );
    };

    const handleExportExcel = (reason: AdjustmentReason) => {
        if (!hasPermission(permissions, [`export-${MODULE_SLUG}`])) {
            return toast.error('You do not have permission to export Excel.');
        }
        window.open(
            route('adjustmentreasons.export.excel.single', reason.id),
            '_blank',
        );
    };

    // --- BULK ACTIONS ---
    const handleBulkDelete = (ids: number[]) => {
        if (!hasPermission(permissions, [BULK_DELETE_SLUG])) {
            return toast.error('You do not have permission for bulk delete.');
        }
        if (!ids.length) return toast.error('No reasons selected');

        setReasonsToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        if (!hasPermission(permissions, [BULK_DELETE_SLUG])) return;

        const ids = reasonsToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route('adjustmentreasons.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setShowBulkDeleteModal(false);
                    setReasonsToBulkDeleteIds([]);
                },
                onError: () =>
                    toast.error('Failed to delete selected reasons.'),
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!hasPermission(permissions, [BULK_EXPORT_PDF_SLUG])) {
            return toast.error(
                'You do not have permission for bulk PDF export.',
            );
        }
        if (!ids.length) return toast.error('No reasons selected');
        const url =
            route('adjustmentreasons.bulk-export-pdf') +
            `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!hasPermission(permissions, [BULK_EXPORT_EXCEL_SLUG])) {
            return toast.error(
                'You do not have permission for bulk Excel export.',
            );
        }
        if (!ids.length) return toast.error('No reasons selected');
        const url =
            route('adjustmentreasons.bulk-export-excel') +
            `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Adjustment Reasons" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Adjustment reasons"
                    count={totalCount}
                    crumbs={breadcrumbs}
                    description="Standardise why stock is adjusted — damage, theft, expiry, recount or transfer. Consistent reasons make inventory reports trustworthy."
                    actions={
                        <SimpleModalForm
                            key={
                                selectedReason
                                    ? `reason-edit-${selectedReason.id}`
                                    : 'reason-create'
                            }
                            title={
                                mode === 'view'
                                    ? 'View Adjustment Reason'
                                    : mode === 'edit'
                                      ? 'Update Adjustment Reason'
                                      : AdjustmentReasonModalFormConfig.title
                            }
                            description={
                                AdjustmentReasonModalFormConfig.description
                            }
                            fields={AdjustmentReasonModalFormConfig.fields}
                            buttons={AdjustmentReasonModalFormConfig.buttons}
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
                            addButton={
                                AdjustmentReasonModalFormConfig.addButton
                            }
                        />
                    }
                />

                <StatStrip>
                    <StatCard
                        label="Total reasons"
                        value={stats.total.toLocaleString()}
                        hint="Reasons defined in Duka-Fy"
                        icon={ClipboardList}
                        tone="primary"
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Selectable on adjustments"
                        icon={CheckCircle2}
                        tone="success"
                    />
                    <StatCard
                        label="Inactive"
                        value={stats.inactive.toLocaleString()}
                        hint="Hidden from new adjustments"
                        icon={Ban}
                        tone="danger"
                    />
                    <StatCard
                        label="In use"
                        value={stats.used.toLocaleString()}
                        hint="Linked to stock adjustments"
                        icon={Link2}
                        tone="info"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Reason directory
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Search, open a reason to view or edit it, or remove one
                        that is no longer needed.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search reason by name or description…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="adjustment-reasons"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={reasonPresets}
                    />
                </ModuleToolbar>

                <CustomTable
                    moduleName="Adjustment reasons"
                    columns={AdjustmentReasonTableConfig.columns}
                    actions={AdjustmentReasonTableConfig.actions}
                    data={reasons.data}
                    from={reasons.from}
                    onView={(r: any) => openModal('view', r)}
                    onEdit={(r: any) => openModal('edit', r)}
                    onDelete={handleDelete}
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkDelete={handleBulkDelete}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    bulkDeletePermission={BULK_DELETE_SLUG}
                    bulkExportPdfPermission={BULK_EXPORT_PDF_SLUG}
                    bulkExportExcelPermission={BULK_EXPORT_EXCEL_SLUG}
                    isModal
                />

                {reasons.data && reasons.data.length > 0 && (
                    <Pagination
                        products={reasons}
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
                title="Filter adjustment reasons"
                description="Show reasons by status or when they were created."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setReasonToDelete(null);
                }}
                title="Delete adjustment reason?"
                confirmLabel="Delete adjustment reason"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {reasonToDelete?.name}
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
                    if (!open) setReasonsToBulkDeleteIds([]);
                }}
                title={`Delete ${reasonsToBulkDeleteIds.length} adjustment reason${reasonsToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected adjustment reasons will be removed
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
