/* eslint-disable @typescript-eslint/no-explicit-any */
import { BrandModalFormConfig } from '@/components/config/forms/brand-modal-form';
import { BrandTableConfig } from '@/components/config/tables/brand-table';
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
import { Button } from '@/components/ui/button';
import Pagination from '@/components/ui/pagination';
import { SmartImage } from '@/components/ui/smart-image';
import AppLayout from '@/layouts/app-layout';
import { deletionBlockers, deletionMessage } from '@/lib/delete-error';
import { type BreadcrumbItem } from '@/types';
import { hasPermission } from '@/utilis/authorization';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    Eye,
    Layers,
    LayoutGrid,
    List,
    Package,
    PackageX,
    Pencil,
    Tag,
    Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// --- TYPES ---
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
    { title: 'Inventory', href: '/products' },
    { title: 'Brands', href: '/brands' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface Brand {
    id: number;
    name: string;
    slug?: string;
    description?: string | null;
    logo?: string | null;
    created_at: string;
    products_count?: number; // 🟢 Essential for "Smart Delete"
}

interface BrandPagination {
    data: Brand[];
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
    brands: BrandPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: {
        total: number;
        in_use: number;
        unused: number;
        top_brand: string | null;
        top_brand_products: number;
    };
}
// --- END TYPES ---

const formatDate = (value: string) =>
    new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(new Date(value));

export default function Index({
    brands,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash, auth } = usePage<AuthPageProps>().props;
    const flashMessage = flash?.success || flash?.error || flash?.warning; // 🟢 Listen for warnings
    const permissions = auth.permissions ?? [];

    const [importErrors, setImportErrors] = useState<string[]>([]);
    const [importDialogOpen, setImportDialogOpen] = useState(false);

    const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null);
    const [mainImagePreview, setMainImagePreview] = useState<string | null>(
        null,
    );

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [brandToDelete, setBrandToDelete] = useState<Brand | null>(null);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [brandsToBulkDeleteIds, setBrandsToBulkDeleteIds] = useState<
        number[]
    >([]);

    // Form for creating/editing
    const { data, setData, reset, errors, processing, post } = useForm({
        name: '',
        description: '',
        logo: null as File | null,
        _method: 'POST',
    });

    // Filter form (search, facets and perPage)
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

    const brandPresets: { name: string; query: Record<string, string> }[] = [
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

    // Auto-hide toast after 3s (Global Listener)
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

    // Search Handler
    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('brands.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    // Reset Filters
    const handleReset = () => {
        syncFilters({});
        router.get(
            route('brands.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    // Per Page Change
    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('brands.index'), buildQuery({ perPage: value }), {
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
        router.get(route('brands.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('brands.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // Open Modal Logic
    const openModal = (m: 'create' | 'view' | 'edit', brand?: Brand) => {
        setMode(m);

        if (brand) {
            setData((prev) => ({
                ...prev,
                id: brand.id as any,
                name: brand.name,
                description: brand.description || '',
                logo: null,
                _method: 'PUT',
            }));
            setSelectedBrand(brand);
            setMainImagePreview(brand.logo || null);
        } else {
            reset();
            setSelectedBrand(null);
            setMainImagePreview(null);
            setData('_method', 'POST' as any);
        }
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedBrand(null);
        setMainImagePreview(null);
        reset();
        setModalOpen(false);
    };

    // Submit Handler
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const actionRoute = selectedBrand
            ? route('brands.update', selectedBrand.id)
            : route('brands.store');

        post(actionRoute, {
            forceFormData: true,
            onSuccess: () => {
                // 🟢 FIX: Removed toast.success() to prevent double toast
                closeModal();
            },
            onError: (err: any) => {
                const first = Object.values(err ?? {})[0];
                toast.error(
                    typeof first === 'string'
                        ? first
                        : selectedBrand
                          ? 'Failed to update brand.'
                          : 'Failed to create brand.',
                );
            },
        });
    };

    // Delete Logic
    const handleDelete = (brand: Brand) => {
        setBrandToDelete(brand);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!brandToDelete) return;
        router.delete(route('brands.destroy', brandToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setBrandToDelete(null);
            },
            onError: (err: unknown) => {
                const blockers = deletionBlockers(err);
                toast.error(
                    deletionMessage(
                        `"${brandToDelete.name}"`,
                        blockers,
                        'Failed to delete brand',
                    ),
                    blockers.length ? { duration: 8000 } : undefined,
                );
            },
            preserveScroll: true,
            preserveState: true,
        });
    };

    // Single Export Logic
    const handleExportPDF = (brand: Brand) => {
        window.open(route('brands.export.pdf.single', brand.id), '_blank');
    };

    const handleExportExcel = (brand: Brand) => {
        window.open(route('brands.export.excel.single', brand.id), '_blank');
    };

    // 🟢 BULK ACTIONS HELPERS
    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No brands selected');
        setBrandsToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    // Calculate total products affected by bulk selection
    const getBulkAffectedCount = () => {
        return brands.data
            .filter((b) => brandsToBulkDeleteIds.includes(b.id))
            .reduce((sum, b) => sum + (b.products_count || 0), 0);
    };

    const confirmBulkDelete = () => {
        const ids = brandsToBulkDeleteIds;
        if (!ids.length) return;

        router.post(
            route('brands.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: () => {
                    // 🟢 FIX: Removed toast.success()
                    setShowBulkDeleteModal(false);
                    setBrandsToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected brands');
                    setShowBulkDeleteModal(false);
                    setBrandsToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No brands selected');
        const url = route('brands.bulk-export-pdf') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No brands selected');
        const url = route('brands.bulk-export-excel') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleDownloadTemplate = () => {
        window.open(route('brands.download-template'), '_blank');
    };

    // Import Handler
    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('brands.import'), formData, {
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
            <Head title="Brands" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Brands"
                    count={totalCount}
                    crumbs={breadcrumbs}
                    description="Brands group your products by maker or label. Keep them tidy so staff can find items fast at the counter and in reports."
                    actions={
                        <SimpleModalForm
                            title={
                                mode === 'view'
                                    ? 'View Brand'
                                    : mode === 'edit'
                                      ? 'Update Brand'
                                      : BrandModalFormConfig.title
                            }
                            description={BrandModalFormConfig.description}
                            fields={BrandModalFormConfig.fields}
                            buttons={BrandModalFormConfig.buttons}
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
                            addButton={BrandModalFormConfig.addButton}
                            viewRecord={selectedBrand}
                            identityImage={selectedBrand?.logo ?? null}
                            identityMeta={
                                selectedBrand
                                    ? `BRAND-${String(selectedBrand.id).padStart(5, '0')}`
                                    : undefined
                            }
                            identityIcon={Tag}
                            entityLabel="Brand"
                        />
                    }
                />

                <StatStrip>
                    <StatCard
                        label="Total brands"
                        value={stats.total.toLocaleString()}
                        hint="Registered in your catalogue"
                        icon={Tag}
                        tone="primary"
                    />
                    <StatCard
                        label="In use"
                        value={stats.in_use.toLocaleString()}
                        hint="Brands linked to products"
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
                        label="Largest brand"
                        value={stats.top_brand ?? '—'}
                        hint={
                            stats.top_brand
                                ? `${stats.top_brand_products} products`
                                : 'No products yet'
                        }
                        icon={Layers}
                        tone="neutral"
                    />
                </StatStrip>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                            Brand directory
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                            Search and filter the list, then view, edit, export
                            or remove a brand. Deleting a brand that still has
                            products will warn you first.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <Link
                            href="/categories"
                            className="group inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
                        >
                            Manage categories
                            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                        <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
                            <button
                                type="button"
                                onClick={() => setViewMode('list')}
                                aria-label="List view"
                                className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${viewMode === 'list' ? 'bg-secondary text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                            >
                                <List className="h-3.5 w-3.5" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('grid')}
                                aria-label="Grid view"
                                className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${viewMode === 'grid' ? 'bg-secondary text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                            >
                                <LayoutGrid className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                </div>

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search brand name, slug or description…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="brands"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={brandPresets}
                    />
                </ModuleToolbar>

                {/* Table / Grid */}
                {viewMode === 'list' ? (
                    <CustomTable
                        moduleName="Brand"
                        importPermission="import-brand"
                        downloadTemplatePermission="download-template-brand"
                        columns={BrandTableConfig.columns}
                        actions={BrandTableConfig.actions}
                        data={brands.data}
                        from={brands.from}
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
                ) : (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {brands.data.map((brand) => (
                            <div
                                key={brand.id}
                                className="flex flex-col card-surface p-4"
                            >
                                <div className="flex items-start gap-3">
                                    <SmartImage
                                        src={brand.logo}
                                        alt={brand.name}
                                        fallback={brand.name}
                                        fit="contain"
                                        className="h-11 w-11 shrink-0 rounded-xl border border-border text-sm font-bold"
                                        imgClassName="p-1"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[13px] font-semibold text-foreground">
                                            {brand.name}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            <span className="font-semibold text-foreground tabular">
                                                {brand.products_count ?? 0}
                                            </span>{' '}
                                            products ·{' '}
                                            {formatDate(brand.created_at)}
                                        </p>
                                    </div>
                                </div>
                                <p className="mt-3 line-clamp-2 min-h-[2.4rem] text-[12px] leading-snug text-muted-foreground">
                                    {brand.description ||
                                        'No description yet — add one so staff can tell brands apart.'}
                                </p>
                                <div className="mt-3 flex items-center gap-1 border-t border-border/70 pt-3">
                                    {hasPermission(permissions, [
                                        'view-brand',
                                    ]) && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-8 gap-1.5 rounded-lg px-2.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-primary"
                                            onClick={() =>
                                                openModal('view', brand)
                                            }
                                        >
                                            <Eye className="h-3.5 w-3.5" />
                                            View
                                        </Button>
                                    )}
                                    {hasPermission(permissions, [
                                        'edit-brand',
                                    ]) && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-8 gap-1.5 rounded-lg px-2.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-primary"
                                            onClick={() =>
                                                openModal('edit', brand)
                                            }
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                            Edit
                                        </Button>
                                    )}
                                    {hasPermission(permissions, [
                                        'delete-brand',
                                    ]) && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="ml-auto h-8 w-8 rounded-lg p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                            onClick={() => handleDelete(brand)}
                                            aria-label={`Delete ${brand.name}`}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                        {brands.data.length === 0 && (
                            <div className="col-span-full card-surface px-4 py-12 text-center">
                                <p className="text-sm font-semibold text-foreground">
                                    No brands yet
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Add your first brand to start grouping
                                    products.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* Pagination */}
                {brands.data && brands.data.length > 0 && (
                    <Pagination
                        products={brands}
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
                title="Filter brands"
                description="Show brands by product usage or when they were added."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ImportIssuesDialog
                open={importDialogOpen}
                onOpenChange={setImportDialogOpen}
                errors={importErrors}
                noun="brands"
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setBrandToDelete(null);
                }}
                title="Delete brand?"
                confirmLabel="Delete brand"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {brandToDelete?.name}
                            </span>
                            ?
                        </span>
                        {(brandToDelete?.products_count || 0) > 0 && (
                            <span className="block rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-warning">
                                This brand is assigned to{' '}
                                <span className="font-semibold">
                                    {brandToDelete?.products_count}
                                </span>{' '}
                                products. Deleting it may detach them.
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
                    if (!open) setBrandsToBulkDeleteIds([]);
                }}
                title={`Delete ${brandsToBulkDeleteIds.length} brand${brandsToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            The selected brands will be removed permanently.
                        </span>
                        {getBulkAffectedCount() > 0 && (
                            <span className="block rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-destructive">
                                These brands affect{' '}
                                <span className="font-semibold">
                                    {getBulkAffectedCount()}
                                </span>{' '}
                                products, which could impact your inventory.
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
