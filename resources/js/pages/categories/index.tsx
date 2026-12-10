/* eslint-disable @typescript-eslint/no-explicit-any */
import { CategoryModalFormConfig } from '@/components/config/forms/category-modal-form';
import { CategoryTableConfig } from '@/components/config/tables/category-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import CustomTable from '@/components/custom-table';
import { toast } from '@/components/custom-toast';
import { ImportIssuesDialog } from '@/components/import-issues-dialog';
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
import { deletionBlockers, deletionMessage } from '@/lib/delete-error';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Layers, Package, PackageX, Tag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// --- CONFIGURATION & TYPES ---

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
    flash?: {
        success?: string;
        error?: string;
        warning?: string;
        import_errors?: string[];
    };
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Categories', href: '/categories' },
    { title: 'Manage Categories', href: '/categories' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Category {
    id: number;
    name: string;
    slug?: string;
    description?: string | null;
    logo?: string | null;
    created_at: string;
    products_count?: number; // 🟢 Added for Smart Delete
}

interface CategoryPagination {
    data: Category[];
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
    usage?: string | null;
}

interface IndexProps {
    categories: CategoryPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        in_use: number;
        unused: number;
        top_category: string | null;
        top_category_products: number;
    };
}

// --- END CONFIGURATION & TYPES ---

export default function Index({
    categories,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<AuthPageProps>().props;
    const flashMessage = flash?.success || flash?.error || flash?.warning;

    const [importErrors, setImportErrors] = useState<string[]>([]);
    const [importDialogOpen, setImportDialogOpen] = useState(false);

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedCategory, setSelectedCategory] = useState<Category | null>(
        null,
    );
    const [mainImagePreview, setMainImagePreview] = useState<string | null>(
        null,
    );

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(
        null,
    );
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [categoriesToBulkDeleteIds, setCategoriesToBulkDeleteIds] = useState<
        number[]
    >([]);

    // Form for creating/editing
    const { data, setData, reset, errors, processing, post } = useForm({
        name: '',
        description: '',
        logo: null as File | null,
        _method: 'POST',
    });

    // Filter form
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        usage: filters.usage || '',
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filtersForm, ...overrides };
        const query: Record<string, string> = {};
        (['search', 'perPage', 'dateFrom', 'dateTo', 'usage'] as const).forEach(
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
        setFilterData({
            search: query.search ?? '',
            perPage: query.perPage ?? filtersForm.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            usage: query.usage ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'usage',
            label: 'Product usage',
            placeholder: 'Any usage',
            options: [
                { label: 'Any usage', value: '' },
                { label: 'Assigned to products', value: 'in_use' },
                { label: 'Not assigned', value: 'unused' },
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
        (filtersForm.usage ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        usage: filtersForm.usage || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const categoryPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'In use', query: { usage: 'in_use' } },
        { name: 'Not in use', query: { usage: 'unused' } },
    ];

    // Handle File Input Correctly
    const handleSetData = (key: string, value: any) => {
        setData(key as Parameters<typeof setData>[0], value);
        if (key === 'logo' && value instanceof File) {
            const url = URL.createObjectURL(value);
            setMainImagePreview(url);
        } else if (key === 'logo' && value === null) {
            setMainImagePreview(null);
        }
    };

    // Handle flash messages (Global Listener)
    useEffect(() => {
        if (flashMessage) {
            const type = flash.success
                ? 'success'
                : flash.error
                  ? 'error'
                  : 'warning';
            toast[type](flashMessage);
        }

        if (flash?.import_errors?.length) {
            setImportErrors(flash.import_errors);
            setImportDialogOpen(true);
        }
    }, [flashMessage, flash]);

    // Search
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('categories.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    // Reset
    const handleReset = () => {
        syncFilters({});
        router.get(
            route('categories.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    // Per page change
    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('categories.index'), buildQuery({ perPage: value }), {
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
            usage: next.usage || '',
        });
        router.get(route('categories.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('categories.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // Open modal logic
    const openModal = (m: 'create' | 'view' | 'edit', category?: Category) => {
        setMode(m);
        if (category) {
            setData((prev) => ({
                ...prev,
                id: category.id as any,
                name: category.name,
                description: category.description || '',
                logo: null,
                _method: 'PUT',
            }));
            setSelectedCategory(category);
            setMainImagePreview(category.logo || null);
        } else {
            reset();
            setSelectedCategory(null);
            setMainImagePreview(null);
            setData('_method', 'POST' as any);
        }
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedCategory(null);
        setMainImagePreview(null);
        reset();
        setModalOpen(false);
    };

    // Submit handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const actionRoute = selectedCategory
            ? route('categories.update', selectedCategory.id)
            : route('categories.store');

        post(actionRoute, {
            forceFormData: true,
            onSuccess: () => {
                // 🟢 FIX: Removed manual toast to prevent double notification
                closeModal();
            },
            onError: (err: any) => {
                const first = Object.values(err ?? {})[0];
                toast.error(
                    typeof first === 'string'
                        ? first
                        : selectedCategory
                          ? 'Failed to update category.'
                          : 'Failed to create category.',
                );
            },
        });
    };

    // Delete handlers
    const handleDelete = (category: Category) => {
        setCategoryToDelete(category);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!categoryToDelete) return;
        router.delete(route('categories.destroy', categoryToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setCategoryToDelete(null);
            },
            onError: (err: unknown) => {
                const blockers = deletionBlockers(err);
                toast.error(
                    deletionMessage(
                        `"${categoryToDelete.name}"`,
                        blockers,
                        'Failed to delete category',
                    ),
                    blockers.length ? { duration: 8000 } : undefined,
                );
            },
            preserveScroll: true,
            preserveState: true,
        });
    };

    // Export handlers
    const handleExportPDF = (category: Category) => {
        window.open(
            route('categories.export.pdf.single', category.id),
            '_blank',
        );
    };

    const handleExportExcel = (category: Category) => {
        window.open(
            route('categories.export.excel.single', category.id),
            '_blank',
        );
    };

    // BULK ACTIONS
    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No categories selected');
        setCategoriesToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    // 🟢 Helper to calculate total products affected by bulk selection
    const getBulkAffectedCount = () => {
        return categories.data
            .filter((c) => categoriesToBulkDeleteIds.includes(c.id))
            .reduce((sum, c) => sum + (c.products_count || 0), 0);
    };

    const confirmBulkDelete = () => {
        const ids = categoriesToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route('categories.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: () => {
                    // 🟢 FIX: Removed manual toast
                    setShowBulkDeleteModal(false);
                    setCategoriesToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected categories');
                    setShowBulkDeleteModal(false);
                    setCategoriesToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No categories selected');
        const url =
            route('categories.bulk-export-pdf') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No categories selected');
        const url =
            route('categories.bulk-export-excel') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleDownloadTemplate = () => {
        window.open(route('categories.download-template'), '_blank');
    };

    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('categories.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing...', { id: 'import' }),
            onSuccess: (page: any) => {
                toast.dismiss('import');
                const reasons: string[] =
                    page?.props?.flash?.import_errors ?? [];
                if (reasons.length) {
                    setImportErrors(reasons);
                    setImportDialogOpen(true);
                }
            },
            onError: (errors: any) => {
                const errorMessage =
                    errors?.file ||
                    'That file could not be read. Use the .xlsx template or a CSV file.';
                toast.error(errorMessage, { id: 'import' });
            },
        });
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Categories" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Categories"
                    count={totalCount}
                    description="Group products into categories so staff can find them quickly at the counter and in reports. Rename or merge categories as your catalogue grows."
                />

                <StatStrip>
                    <StatCard
                        label="Total categories"
                        value={stats.total.toLocaleString()}
                        hint="Registered in your catalogue"
                        icon={Tag}
                        tone="primary"
                    />
                    <StatCard
                        label="In use"
                        value={stats.in_use.toLocaleString()}
                        hint="Categories with products"
                        icon={Package}
                        tone="success"
                    />
                    <StatCard
                        label="Not in use"
                        value={stats.unused.toLocaleString()}
                        hint="Safe to clean up or rename"
                        icon={PackageX}
                        tone="warning"
                    />
                    <StatCard
                        label="Largest category"
                        value={stats.top_category ?? '—'}
                        hint={
                            stats.top_category
                                ? `${stats.top_category_products} products`
                                : 'No products yet'
                        }
                        icon={Layers}
                        tone="neutral"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Category directory
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search, open a category to view or edit it, or remove
                        ones you no longer use.
                    </p>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search category name, slug or description…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <SimpleModalForm
                            title={
                                mode === 'view'
                                    ? 'View Category'
                                    : mode === 'edit'
                                      ? 'Update Category'
                                      : CategoryModalFormConfig.title
                            }
                            description={CategoryModalFormConfig.description}
                            fields={CategoryModalFormConfig.fields}
                            buttons={CategoryModalFormConfig.buttons}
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
                            mainImagePreview={mainImagePreview}
                            addButton={CategoryModalFormConfig.addButton}
                            viewRecord={selectedCategory}
                            identityImage={selectedCategory?.logo ?? null}
                            identityMeta={
                                selectedCategory
                                    ? `CATEGORY-${String(selectedCategory.id).padStart(5, '0')}`
                                    : undefined
                            }
                            identityIcon={Tag}
                            entityLabel="Category"
                        />
                    }
                >
                    <SavedViews
                        moduleKey="categories"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={categoryPresets}
                    />
                </ModuleToolbar>

                {/* Table */}
                <CustomTable
                    moduleName="Category"
                    importPermission="import-category"
                    downloadTemplatePermission="download-template-category"
                    columns={CategoryTableConfig.columns}
                    actions={CategoryTableConfig.actions}
                    data={categories.data}
                    from={categories.from}
                    onView={(b: any) => openModal('view', b)}
                    onEdit={(b: any) => openModal('edit', b)}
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

                {/* Pagination */}
                {categories.data && categories.data.length > 0 && (
                    <Pagination
                        products={categories}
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
                title="Filter categories"
                description="Show categories by product usage or when they were added."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ImportIssuesDialog
                open={importDialogOpen}
                onOpenChange={setImportDialogOpen}
                errors={importErrors}
                noun="categories"
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setCategoryToDelete(null);
                }}
                title="Delete category?"
                confirmLabel="Delete category"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {categoryToDelete?.name}
                            </span>
                            ?
                        </span>
                        {(categoryToDelete?.products_count || 0) > 0 && (
                            <span className="block rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-warning">
                                This category is assigned to{' '}
                                <span className="font-semibold">
                                    {categoryToDelete?.products_count}
                                </span>
                                products.
                            </span>
                        )}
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
                    if (!open) setCategoriesToBulkDeleteIds([]);
                }}
                title={`Delete ${categoriesToBulkDeleteIds.length} category${categoriesToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected categories will be removed permanently.
                        </span>
                        {getBulkAffectedCount() > 0 && (
                            <span className="block rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-destructive">
                                These categories affect
                                <span className="font-semibold">
                                    {getBulkAffectedCount()}
                                </span>
                                products in your inventory.
                            </span>
                        )}
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
