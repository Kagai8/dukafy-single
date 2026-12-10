/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { deletionBlockers, deletionMessage } from '@/lib/delete-error';
import type { TaxClassOption, TaxSettings } from '@/lib/tax';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// 🟢 New Imports for Product Configuration
import ComplexTable from '@/components/complex-table';
import { ProductModalFormConfig } from '@/components/config/forms/product-modal-form';
import { ProductTableConfig } from '@/components/config/tables/product-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import {
    DiscountsPanel,
    type DiscountRow,
} from '@/components/discounts/discounts-panel';
import {
    OfferModal,
    type DiscountProduct,
} from '@/components/discounts/offer-modal';
import { ImportIssuesDialog } from '@/components/import-issues-dialog';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { ProductWizard } from '@/components/product-wizard';
import { SerialUnitsDialog } from '@/components/serial-units-dialog';
import { StatCard, StatStrip } from '@/components/stat-strip';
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
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { hasPermission } from '@/utilis/authorization';
import {
    ArrowRight,
    BadgePercent,
    Banknote,
    FileDown,
    Layers,
    Package,
    PackageCheck,
    Printer,
    Scale,
    Tags,
    Wand2,
} from 'lucide-react';
// 🟢 NEW: Import hasPermission utility

// --- CONFIGURATION & TYPES ---

// 🟢 NEW: Define the expected structure for the usePage() props
interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
    weighedSales?: { enabled: boolean };
    flash?: {
        success?: string;
        error?: string;
        warning?: string;
        import_errors?: string[];
    };
}

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

// ✅ Product Interface - Data structure returned from Laravel
interface Product {
    id: number;
    name: string;
    sku: string;
    barcode: string;
    plu: string | null;
    weight: number | null;
    retail_price: number;
    special_price: number | null;
    wholesale_price: number | null;
    buying_price: number;
    tax_class: string | null;
    is_purchasable: boolean;
    item_type: 'goods' | 'service' | 'recipe';
    service_cost: number | null;
    warranty_type?: string | null;
    warranty_months: number | null;
    tracks_serial: boolean;
    tracks_batch: boolean;
    has_bom: boolean;
    components: Array<{
        product_id: number;
        name: string | null;
        quantity: number;
    }>;
    category_id: number | string;
    brand_id: number | string;
    unit_id: number | string;
    supplier_id: number | string;
    supplier_ids: number[];
    category: string;
    brand: string;
    unit: string;
    unit_sold_by: 'count' | 'measure';
    supplier: string;
    suppliers: string[];
    suppliers_count: number;
    is_active: boolean;
    // File fields (URLs from controller)
    main_image: string | null;
    multi_image_urls: string[] | null;
    multi_images: string[] | null;
    colors: string[] | null;
    description: string | null;
    created_at: string;
    updated_at: string | null;
    stock_total: number;
    reorder_total: number;
}

// 🟢 ProductForm interface - The data structure sent to Inertia/Laravel
interface ProductForm {
    name: string;
    sku: string;
    barcode: string;
    plu: string;
    category_id: string;
    brand_id: string;
    unit_id: string;
    supplier_id: string;
    supplier_ids: string[];
    retail_price: number;
    special_price: number;
    wholesale_price: number;
    buying_price: number;
    tax_class: string;
    colors: string[];
    weight: number;
    description: string;
    is_active: boolean;
    is_purchasable: boolean;

    // Item capabilities
    item_type: 'goods' | 'service' | 'recipe';
    service_cost: number;
    warranty_type: 'none' | 'store' | 'manufacturer';
    warranty_months: number;
    tracks_serial: boolean;
    tracks_batch: boolean;
    has_bom: boolean;
    components: Array<{
        product_id: number | string;
        quantity: number | string;
    }>;

    // File fields
    new_main_image: File | null;
    new_multi_images: File[];

    // Existing image paths to keep
    existing_multi_images: string[];

    // Forcing main image deletion
    main_image_cleared: boolean;

    // Opening stock (create only)
    opening_branch_id: string;
    opening_quantity: number;
    opening_serials: string[];
    opening_ack: boolean;

    _method?: 'POST' | 'PUT';
}

interface ProductPagination {
    data: Product[];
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
    brand_id?: string | null;
    category_id?: string | null;
    supplier_id?: string | null;
    status?: string | null;
    stock_status?: string | null;
}

const PRODUCT_FACET_KEYS = [
    'brand_id',
    'category_id',
    'supplier_id',
    'status',
    'stock_status',
] as const;

// 🟢 Lookup data provided by the controller
type LookupData = {
    categories: Array<{ id: number; name: string }>;
    brands: Array<{ id: number; name: string }>;
    units: Array<{ id: number; name: string }>;
    suppliers: Array<{ id: number; name: string }>;
    branches: Array<{ id: number; name: string }>;
};

interface IndexProps {
    products: ProductPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    recipeOptions: Array<{ id: number; name: string; unit: string | null }>;
    tax: TaxSettings;
    taxClasses: TaxClassOption[];
    defaultBranchId: number | null;
    branchLocked: boolean;
    stats: {
        total: number;
        active: number;
        low_stock: number;
        out_of_stock: number;
        catalogue_value: number;
        categories: number;
        brands: number;
    };
    discounts: DiscountRow[];
    discountStats: {
        live: number;
        scheduled: number;
        pending: number;
        expired: number;
    } | null;
    discountProducts: DiscountProduct[];
    tab: 'catalogue' | 'discounts';
    kind?: 'products' | 'services' | 'recipes' | null;
}
// --- END CONFIGURATION & TYPES ---

// 🟢 Updated component name
export default function Index({
    products,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    recipeOptions,
    tax,
    taxClasses,
    defaultBranchId,
    branchLocked,
    stats,
    discounts,
    discountStats,
    discountProducts,
    tab,
    kind = 'products',
}: IndexProps) {
    const defaultItemType: 'goods' | 'service' | 'recipe' =
        kind === 'services'
            ? 'service'
            : kind === 'recipes'
              ? 'recipe'
              : 'goods';
    const kindLocked = kind === 'services' || kind === 'recipes';
    const pageBreadcrumbs: BreadcrumbItem[] = [
        { title: 'Inventory', href: '/products' },
        {
            title:
                kind === 'services'
                    ? 'Services'
                    : kind === 'recipes'
                      ? 'Recipes'
                      : 'Products',
            href:
                kind === 'services'
                    ? '/services'
                    : kind === 'recipes'
                      ? '/recipes'
                      : '/products',
        },
    ];
    // 🟢 Access flash and auth props securely
    const { flash, auth, weighedSales } = usePage<AuthPageProps>().props;
    const weighedSalesEnabled = weighedSales?.enabled ?? true;
    const flashMessage = flash?.success || flash?.error || flash?.warning;
    const canAccessDiscounts = hasPermission(auth?.permissions ?? [], [
        'access-discounts',
    ]);
    const canCreateDiscount = hasPermission(auth?.permissions ?? [], [
        'create-discount',
    ]);
    const canApproveDiscount = hasPermission(auth?.permissions ?? [], [
        'approve-discount',
    ]);
    const canCancelDiscount = hasPermission(auth?.permissions ?? [], [
        'delete-discount',
    ]);
    const showDiscounts = tab === 'discounts' && canAccessDiscounts;

    const [modalOpen, setModalOpen] = useState(false);
    const [serialProduct, setSerialProduct] = useState<Product | null>(null);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedProduct, setSelectedProduct] = useState<Product | null>(
        null,
    );

    // 🟢 State for image previews
    const [mainImagePreview, setMainImagePreview] = useState<string | null>(
        null,
    );
    const [multiImagePreviews, setMultiImagePreviews] = useState<string[]>([]);

    // Delete confirmation modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [productToDelete, setProductToDelete] = useState<Product | null>(
        null,
    );
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [productsToBulkDeleteIds, setProductsToBulkDeleteIds] = useState<
        number[]
    >([]);

    const [offerModalOpen, setOfferModalOpen] = useState(false);
    const [offerProductIds, setOfferProductIds] = useState<number[]>([]);
    const [selectedRowIds, setSelectedRowIds] = useState<number[]>([]);
    const [importErrors, setImportErrors] = useState<string[]>([]);
    const [importDialogOpen, setImportDialogOpen] = useState(false);

    const openOfferModal = (ids: number[]) => {
        setOfferProductIds(ids);
        setOfferModalOpen(true);
    };

    const canEditProducts = hasPermission(auth?.permissions ?? [], [
        'edit-product',
    ]);

    const handleGenerateBarcodes = () => {
        if (selectedRowIds.length === 0) {
            toast.error('Select at least one product first.');
            return;
        }
        router.post(
            route('products.barcodes.generate'),
            { ids: selectedRowIds },
            {
                preserveScroll: true,
                onSuccess: () => setSelectedRowIds([]),
            },
        );
    };

    const handlePrintLabels = () => {
        if (selectedRowIds.length === 0) {
            toast.error('Select at least one product first.');
            return;
        }
        window.open(
            route('products.labels', { ids: selectedRowIds }),
            '_blank',
            'noopener',
        );
    };

    const [scaleDialogOpen, setScaleDialogOpen] = useState(false);
    const [scaleTargets, setScaleTargets] = useState<Product[]>([]);
    const [scaleWeights, setScaleWeights] = useState<Record<number, string>>(
        {},
    );

    const handleScaleLabels = () => {
        if (selectedRowIds.length === 0) {
            toast.error('Select at least one product first.');
            return;
        }

        const selected = (products.data ?? []).filter((product) =>
            selectedRowIds.includes(product.id),
        );
        const measured = selected.filter(
            (product) => product.unit_sold_by === 'measure',
        );

        if (measured.length === 0) {
            toast.error(
                'None of the selected products are sold by weight or volume. Scale labels need a kilogram, gram, litre or millilitre unit.',
            );
            return;
        }

        const missingPlu = measured.filter((product) => !product.plu);
        const ready = measured.filter((product) => Boolean(product.plu));

        if (missingPlu.length > 0) {
            toast.error(
                `Add a scale code (PLU) to ${missingPlu
                    .map((product) => product.name)
                    .join(', ')} before printing scale labels.`,
            );
        }

        if (ready.length === 0) {
            return;
        }

        setScaleTargets(ready);
        setScaleWeights(
            Object.fromEntries(ready.map((product) => [product.id, String(1)])),
        );
        setScaleDialogOpen(true);
    };

    const printScaleLabels = () => {
        const query = new URLSearchParams();
        const weights: Record<string, string> = {};

        for (const product of scaleTargets) {
            const value = Number(scaleWeights[product.id]);

            if (!Number.isFinite(value) || value <= 0) {
                toast.error(`Enter a portion weight for ${product.name}.`);
                return;
            }

            weights[product.id] = String(value);
        }

        scaleTargets.forEach((product) =>
            query.append('ids[]', String(product.id)),
        );
        Object.entries(weights).forEach(([id, weight]) =>
            query.append(`weights[${id}]`, weight),
        );

        window.open(
            `${route('products.scale-labels')}?${query.toString()}`,
            '_blank',
            'noopener',
        );
        setScaleDialogOpen(false);
    };

    const scaleWeightFor = (product: Product) => {
        const value = Number(scaleWeights[product.id]);

        return Number.isFinite(value) && value > 0 ? value : 0;
    };

    const switchTab = (next: 'catalogue' | 'discounts') => {
        router.get(
            route('products.index'),
            next === 'discounts' ? { tab: 'discounts' } : {},
            { preserveScroll: true, preserveState: false },
        );
    };

    // 🟢 useForm Initialization
    const { data, setData, reset, errors, processing, post, put } =
        useForm<ProductForm>({
            name: '',
            sku: '',
            barcode: '',
            plu: '',
            category_id: '',
            brand_id: '',
            unit_id: '',
            supplier_id: '',
            supplier_ids: [] as string[],
            retail_price: 0,
            special_price: 0,
            wholesale_price: 0,
            buying_price: 0,
            tax_class: '',
            colors: [] as string[],
            weight: 0,
            description: '',
            is_active: true,
            is_purchasable: true,

            // Item capabilities
            item_type: defaultItemType,
            service_cost: 0,
            warranty_type: 'none',
            warranty_months: 0,
            tracks_serial: false,
            tracks_batch: false,
            has_bom: defaultItemType === 'recipe',
            components: [] as Array<{
                product_id: number | string;
                quantity: number | string;
            }>,

            // CRITICAL: File fields and metadata fields
            new_main_image: null,
            new_multi_images: [],
            existing_multi_images: [],
            main_image_cleared: false,

            opening_branch_id: defaultBranchId ? String(defaultBranchId) : '',
            opening_quantity: 0,
            opening_serials: [],
            opening_ack: false,
        });

    // Filter form (search, facets and perPage)
    const { data: filtersForm, setData: setFilterData } = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        brand_id: filters.brand_id || '',
        category_id: filters.category_id || '',
        supplier_id: filters.supplier_id || '',
        status: filters.status || '',
        stock_status: filters.stock_status || '',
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
                ...PRODUCT_FACET_KEYS,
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
            brand_id: query.brand_id ?? '',
            category_id: query.category_id ?? '',
            supplier_id: query.supplier_id ?? '',
            status: query.status ?? '',
            stock_status: query.stock_status ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'brand_id',
            label: 'Brand',
            placeholder: 'Any brand',
            options: [
                { label: 'Any brand', value: '' },
                ...lookupData.brands.map((brand) => ({
                    label: brand.name,
                    value: String(brand.id),
                })),
            ],
        },
        {
            type: 'select',
            key: 'category_id',
            label: 'Category',
            placeholder: 'Any category',
            options: [
                { label: 'Any category', value: '' },
                ...lookupData.categories.map((category) => ({
                    label: category.name,
                    value: String(category.id),
                })),
            ],
        },
        {
            type: 'select',
            key: 'supplier_id',
            label: 'Supplier',
            placeholder: 'Any supplier',
            options: [
                { label: 'Any supplier', value: '' },
                ...lookupData.suppliers.map((supplier) => ({
                    label: supplier.name,
                    value: String(supplier.id),
                })),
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
            type: 'select',
            key: 'stock_status',
            label: 'Stock status',
            placeholder: 'Any stock level',
            options: [
                { label: 'Any stock level', value: '' },
                { label: 'In stock', value: 'in' },
                { label: 'Low stock', value: 'low' },
                { label: 'Out of stock', value: 'out' },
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
        PRODUCT_FACET_KEYS.filter((key) => filtersForm[key]).length +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        brand_id: filtersForm.brand_id || '',
        category_id: filtersForm.category_id || '',
        supplier_id: filtersForm.supplier_id || '',
        status: filtersForm.status || '',
        stock_status: filtersForm.stock_status || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const productPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Active products', query: { status: 'active' } },
        { name: 'Low stock', query: { stock_status: 'low' } },
        { name: 'Out of stock', query: { stock_status: 'out' } },
    ];

    // 🟢 Centralized Data Handler - CRITICAL for file handling
    const handleSetData = (key: string, value: any) => {
        const isNumericField = [
            'retail_price',
            'special_price',
            'wholesale_price',
            'buying_price',
            'weight',
            'opening_quantity',
            'service_cost',
            'warranty_months',
        ].includes(key);

        // 1. Handle single file (must be 'new_main_image')
        if (key === 'new_main_image' && value instanceof File) {
            setMainImagePreview(URL.createObjectURL(value));
            setData(key, value);
            setData('main_image_cleared', false); // New file means it wasn't cleared
        }
        // 1b. Handle single file CLEAR button
        else if (key === 'main_image_cleared' && value === true) {
            setMainImagePreview(null);
            setData('new_main_image', null); // Ensure no old file is left hanging
            setData(key, true);
        }
        // 2. Handle multi files (must be 'new_multi_images')
        else if (
            key === 'new_multi_images' &&
            Array.isArray(value) &&
            value.every((v) => v instanceof File)
        ) {
            setData(key, value);
        }

        // 3. Handle boolean fields
        else if (
            key === 'is_active' ||
            key === 'is_purchasable' ||
            key === 'opening_ack' ||
            key === 'tracks_serial' ||
            key === 'tracks_batch' ||
            key === 'has_bom'
        ) {
            setData(key, Boolean(value));
        }
        // 4. Handle Numeric Fields (including 'weight')
        else if (isNumericField) {
            // Ensure values like '' or null become 0 for number inputs
            const numericValue =
                value === '' || value === null ? 0 : Number(value);
            setData(key as any, numericValue);
        }
        // 5. For all other fields (foreign keys, text, etc., and existing_multi_images array)
        else {
            setData(key as any, value);
        }
    };

    // Auto-hide toast after 3s
    useEffect(() => {
        if (flashMessage) {
            if (flash.success) toast.success(flash.success);
            if (flash.error) toast.error(flash.error);
            if (flash.warning) toast.warning(flash.warning);
        }

        if (flash?.import_errors?.length) {
            setImportErrors(flash.import_errors);
            setImportDialogOpen(true);
        }
    }, [flashMessage, flash]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('create') !== '1') return;

        openModal('create');
        params.delete('create');
        const query = params.toString();
        window.history.replaceState(
            {},
            '',
            window.location.pathname + (query ? `?${query}` : ''),
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ✅ openModal function with explicit, type-safe data mapping
    const openModal = (m: 'create' | 'view' | 'edit', product?: Product) => {
        setMode(m);

        // Clear the form and previews before setting new data
        setMainImagePreview(null);
        setMultiImagePreviews([]);

        if (product) {
            setSelectedProduct(product);

            setData(
                (prev) =>
                    ({
                        ...prev,
                        // Core fields
                        name: product.name,
                        sku: product.sku,
                        barcode: product.barcode,
                        plu: product.plu || '',
                        weight: product.weight || 0,
                        colors: product.colors || [],
                        description: product.description || '',

                        // Status fields
                        is_active: product.is_active,
                        is_purchasable: product.is_purchasable,

                        // Item capabilities
                        item_type: product.item_type ?? 'goods',
                        service_cost: product.service_cost ?? 0,
                        warranty_type:
                            (product.warranty_type as ProductForm['warranty_type']) ??
                            'none',
                        warranty_months: product.warranty_months ?? 0,
                        tracks_serial: !!product.tracks_serial,
                        tracks_batch: !!product.tracks_batch,
                        has_bom: !!product.has_bom,
                        components: (product.components ?? []).map((c) => ({
                            product_id: String(c.product_id),
                            quantity: c.quantity,
                        })),

                        // Foreign Key IDs (ensure they are strings for select components)
                        category_id: String(product.category_id || ''),
                        brand_id: String(product.brand_id || ''),
                        unit_id: String(product.unit_id || ''),
                        supplier_id: String(product.supplier_id || ''),
                        supplier_ids: (
                            product.supplier_ids ??
                            (product.supplier_id ? [product.supplier_id] : [])
                        ).map(String),

                        // Pricing fields
                        retail_price: product.retail_price,
                        special_price: product.special_price || 0,
                        wholesale_price: product.wholesale_price || 0,
                        buying_price: product.buying_price,
                        tax_class: product.tax_class ?? '',

                        // Opening stock is locked after creation
                        opening_branch_id: '',
                        opening_quantity: 0,
                        opening_serials: [],
                        opening_ack: false,

                        // CRITICAL: File/Method fields for EDIT mode
                        new_main_image: null,
                        new_multi_images: [],
                        existing_multi_images: product.multi_images || [],
                        main_image_cleared: false,
                        _method: 'PUT', // Explicitly set for PUT spoofing
                    }) as ProductForm,
            );

            // 🟢 Set Image Previews for display
            setMainImagePreview(product.main_image || null);
            setMultiImagePreviews(
                product.multi_image_urls || product.multi_images || [],
            );
        } else {
            // Create mode setup
            reset();
            setData({
                name: '',
                sku: '',
                barcode: '',
                plu: '',
                category_id: '',
                brand_id: '',
                unit_id: '',
                supplier_id: '',
                supplier_ids: [],
                retail_price: 0,
                special_price: 0,
                wholesale_price: 0,
                buying_price: 0,
                tax_class: '',
                colors: [],
                weight: 0,
                description: '',
                is_active: true,
                is_purchasable: true,
                item_type: defaultItemType,
                service_cost: 0,
                warranty_type: 'none',
                warranty_months: 0,
                tracks_serial: false,
                tracks_batch: false,
                has_bom: defaultItemType === 'recipe',
                components: [],
                new_main_image: null,
                new_multi_images: [],
                existing_multi_images: [],
                main_image_cleared: false,
                opening_branch_id: defaultBranchId
                    ? String(defaultBranchId)
                    : '',
                opening_quantity: 0,
                opening_serials: [],
                opening_ack: false,
                _method: 'POST',
            } as ProductForm);
        }

        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedProduct(null);
        setMainImagePreview(null);
        setMultiImagePreviews([]);
        reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (mode === 'edit' && selectedProduct) {
            // Data._method is already set to "PUT" in openModal

            post(route('products.update', selectedProduct.id), {
                forceFormData: true,

                onSuccess: () => {
                    //toast.success("Product updated");
                    closeModal();
                },
            });
        } else {
            // Data._method is "POST"
            post(route('products.store'), {
                forceFormData: true,

                onSuccess: () => {
                    //toast.success("Product created");
                    closeModal();
                },
            });
        }
    };

    // ... (Standard Table Handlers)

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(route('products.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('products.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(route('products.index'), buildQuery({ perPage: value }), {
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
            brand_id: next.brand_id || '',
            category_id: next.category_id || '',
            supplier_id: next.supplier_id || '',
            status: next.status || '',
            stock_status: next.stock_status || '',
        });
        router.get(route('products.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('products.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const stockTab = filtersForm.stock_status || 'all';

    const handleStockTab = (value: 'all' | 'low' | 'out') => {
        const next = buildQuery();
        if (value === 'all') {
            delete next.stock_status;
        } else {
            next.stock_status = value;
        }
        handleSavedView(next);
    };

    const handleDelete = (product: Product) => {
        setProductToDelete(product);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!productToDelete) return;
        router.delete(route('products.destroy', productToDelete.id), {
            onSuccess: () => {
                setShowDeleteModal(false);
                setProductToDelete(null);
            },
            onError: (err: unknown) => {
                const blockers = deletionBlockers(err);
                toast.error(
                    deletionMessage(
                        `"${productToDelete.name}"`,
                        blockers,
                        'Failed to delete product',
                    ),
                    blockers.length ? { duration: 10000 } : undefined,
                );
            },
            preserveScroll: true,
            preserveState: true,
        });
    };

    const handleExportPDF = (product: Product) => {
        window.open(route('products.export.pdf.single', product.id), '_blank');
    };

    const handleExportExcel = (product: Product) => {
        window.open(
            route('products.export.excel.single', product.id),
            '_blank',
        );
    };

    const handleBulkDelete = (ids: number[]) => {
        if (!ids.length) return toast.error('No products selected');
        setProductsToBulkDeleteIds(ids);
        setShowBulkDeleteModal(true);
    };

    const confirmBulkDelete = () => {
        const ids = productsToBulkDeleteIds;
        if (!ids.length) return;
        router.post(
            route('products.bulk-delete'),
            { ids },
            {
                preserveScroll: true,
                onSuccess: (resp: any) => {
                    if (resp?.props?.flash?.success) {
                        toast.success(resp.props.flash.success);
                    }
                    setShowBulkDeleteModal(false);
                    setProductsToBulkDeleteIds([]);
                },
                onError: () => {
                    toast.error('Failed to delete selected products');
                    setShowBulkDeleteModal(false);
                    setProductsToBulkDeleteIds([]);
                },
            },
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No products selected');
        const url = route('products.bulk-export-pdf') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No products selected');
        const url =
            route('products.bulk-export-excel') + `?ids=${ids.join(',')}`;
        window.open(url, '_blank');
    };

    const handleDownloadTemplate = () => {
        try {
            window.open(route('products.download-template'), '_blank');
        } catch (error) {
            toast.error('Failed to download template');
        }
    };

    const handleFileSelected = (file: File) => {
        const formData = new FormData();
        formData.append('file', file);

        router.post(route('products.import'), formData, {
            forceFormData: true,
            onStart: () => toast.loading('Importing…', { id: 'import' }),
            onSuccess: (resp: any) => {
                const reasons: string[] =
                    resp?.props?.flash?.import_errors ?? [];

                if (reasons.length) {
                    setImportErrors(reasons);
                    setImportDialogOpen(true);
                }
            },
            onError: (errors: any) =>
                toast.error(
                    errors?.file?.[0] ??
                        'That file could not be read. Use the .xlsx template or a CSV file.',
                    { id: 'import' },
                ),
            onFinish: () => toast.dismiss('import'),
        });
    };

    return (
        <AppLayout breadcrumbs={pageBreadcrumbs}>
            <Head
                title={
                    kind === 'services'
                        ? 'Services'
                        : kind === 'recipes'
                          ? 'Recipes'
                          : 'Products'
                }
            />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title={
                        kind === 'services'
                            ? 'Services'
                            : kind === 'recipes'
                              ? 'Recipes'
                              : 'Products'
                    }
                    count={totalCount}
                    crumbs={pageBreadcrumbs}
                    description={
                        kind === 'services'
                            ? 'Work you sell without stock — labour, repairs and treatments. Services share one catalogue with goods and appear as their own tab at the POS.'
                            : kind === 'recipes'
                              ? 'Dishes, mixes and kits sold from components. Selling one consumes its ingredients, so stock is tracked on the goods that go in.'
                              : 'Your sellable catalogue — prices, units, brands and stock signals in one directory. Add products here before they can be sold at the POS or ordered from suppliers.'
                    }
                    actions={
                        <ProductWizard
                            key={
                                selectedProduct
                                    ? `product-edit-${selectedProduct.id}`
                                    : 'product-create'
                            }
                            open={modalOpen}
                            onOpenChange={(open: boolean) => {
                                if (!open) closeModal();
                                else setModalOpen(open);
                            }}
                            mode={mode}
                            data={data}
                            setData={handleSetData}
                            errors={errors}
                            processing={processing}
                            onSubmit={handleSubmit}
                            lookupData={lookupData}
                            recipeOptions={recipeOptions}
                            kind={kind}
                            tax={tax}
                            taxClasses={taxClasses}
                            addButton={{
                                ...ProductModalFormConfig.addButton,
                                label:
                                    kind === 'services'
                                        ? 'Add Service'
                                        : kind === 'recipes'
                                          ? 'Add Recipe'
                                          : 'Add Product',
                            }}
                            mainImagePreview={mainImagePreview}
                            multiImagePreviews={multiImagePreviews}
                            setMultiImagePreviews={setMultiImagePreviews}
                            existingMainImage={
                                selectedProduct?.main_image ?? null
                            }
                            branchLocked={branchLocked}
                        />
                    }
                />

                <SerialUnitsDialog
                    open={Boolean(serialProduct)}
                    onOpenChange={(open) => {
                        if (!open) setSerialProduct(null);
                    }}
                    product={
                        serialProduct
                            ? {
                                  id: serialProduct.id,
                                  name: serialProduct.name,
                                  sku: serialProduct.sku,
                              }
                            : null
                    }
                />

                {canAccessDiscounts && (
                    <div className="flex w-full items-center gap-1 rounded-xl border border-border bg-card p-1 sm:w-auto sm:self-start">
                        {(
                            [
                                { key: 'catalogue', label: 'Catalogue' },
                                {
                                    key: 'discounts',
                                    label: 'Discounts',
                                    icon: BadgePercent,
                                },
                            ] as const
                        ).map((item) => {
                            const active =
                                (item.key === 'discounts') === showDiscounts;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => switchTab(item.key)}
                                    className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium transition-colors ${
                                        active
                                            ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                                            : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground'
                                    }`}
                                >
                                    {item.key === 'discounts' && (
                                        <BadgePercent size={13} />
                                    )}
                                    {item.label}
                                </button>
                            );
                        })}
                    </div>
                )}

                {showDiscounts ? (
                    <DiscountsPanel
                        discounts={discounts}
                        stats={discountStats}
                        canCreate={canCreateDiscount}
                        canApprove={canApproveDiscount}
                        canCancel={canCancelDiscount}
                        onNewOffer={() => openOfferModal([])}
                    />
                ) : (
                    <>
                        <StatStrip columns={5}>
                            <StatCard
                                label="Total products"
                                value={stats.total.toLocaleString()}
                                hint="Everything in the catalogue"
                                icon={Package}
                                tone="primary"
                            />
                            <StatCard
                                label="Active"
                                value={stats.active.toLocaleString()}
                                hint="Available for sale right now"
                                icon={PackageCheck}
                                tone="success"
                            />
                            <StatCard
                                label="Categories"
                                value={stats.categories.toLocaleString()}
                                hint="Distinct groups in the catalogue"
                                icon={Layers}
                                tone="info"
                            />
                            <StatCard
                                label="Brands"
                                value={stats.brands.toLocaleString()}
                                hint="Distinct brands in use"
                                icon={Tags}
                                tone="warning"
                            />
                            <StatCard
                                label="Catalogue value"
                                value={`KSh ${new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 }).format(stats.catalogue_value)}`}
                                hint="Retail value of stock on hand"
                                icon={Banknote}
                                tone="neutral"
                            />
                        </StatStrip>

                        <div className="flex flex-col gap-3">
                            <div className="flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 sm:w-auto sm:self-start">
                                {(
                                    [
                                        { key: 'all', label: 'All products' },
                                        { key: 'low', label: 'Low stock' },
                                        { key: 'out', label: 'Out of stock' },
                                    ] as const
                                ).map((tab) => {
                                    const active = stockTab === tab.key;
                                    const tabCount =
                                        tab.key === 'all'
                                            ? stats.total
                                            : tab.key === 'low'
                                              ? stats.low_stock
                                              : stats.out_of_stock;

                                    return (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            onClick={() =>
                                                handleStockTab(tab.key)
                                            }
                                            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium transition-colors ${
                                                active
                                                    ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                                                    : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground'
                                            }`}
                                        >
                                            {tab.label}
                                            <span
                                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular ${
                                                    active
                                                        ? 'bg-card/20 text-primary-foreground'
                                                        : 'bg-muted text-muted-foreground'
                                                }`}
                                            >
                                                {tabCount.toLocaleString()}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                                <div>
                                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                                        Product directory
                                    </h2>
                                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                                        Search by name, SKU, barcode, brand,
                                        category or supplier. Use the row menu
                                        to view, edit, export or delete; select
                                        several rows for bulk actions.
                                    </p>
                                </div>
                                <Link
                                    href="/brands"
                                    className="group inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
                                >
                                    Manage brands
                                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                                </Link>
                            </div>
                        </div>

                        <ModuleToolbar
                            search={filtersForm.search}
                            onSearchChange={handleSearchChange}
                            searchPlaceholder="Search by name, SKU, barcode or related entity…"
                            onClear={handleReset}
                            activeFilterCount={activeFilterCount}
                            onOpenFilters={() => setFilterDrawerOpen(true)}
                            segments={[
                                {
                                    label: 'All',
                                    active: !filtersForm.stock_status,
                                    onClick: () =>
                                        handleApplyFilters({
                                            ...drawerValues,
                                            stock_status: '',
                                        }),
                                },
                                {
                                    label: 'Low stock',
                                    active: filtersForm.stock_status === 'low',
                                    onClick: () =>
                                        handleApplyFilters({
                                            ...drawerValues,
                                            stock_status: 'low',
                                        }),
                                },
                                {
                                    label: 'Out of stock',
                                    active: filtersForm.stock_status === 'out',
                                    onClick: () =>
                                        handleApplyFilters({
                                            ...drawerValues,
                                            stock_status: 'out',
                                        }),
                                },
                            ]}
                        >
                            <SavedViews
                                moduleKey="products"
                                currentQuery={buildQuery()}
                                onApply={handleSavedView}
                                presets={productPresets}
                            />
                            {weighedSalesEnabled ? (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 border-border"
                                    onClick={() =>
                                        window.open(
                                            route('products.plu-export'),
                                            '_blank',
                                            'noopener',
                                        )
                                    }
                                >
                                    <FileDown size={14} />
                                    PLU export
                                </Button>
                            ) : null}
                        </ModuleToolbar>

                        {/* Table */}
                        <ComplexTable
                            moduleName="Product"
                            importPermission="import-product"
                            downloadTemplatePermission="download-template-product"
                            columns={ProductTableConfig.columns}
                            actions={ProductTableConfig.actions}
                            data={products.data}
                            from={products.from}
                            onView={(b: any) => openModal('view', b)}
                            onRowClick={(b: any) => openModal('view', b)}
                            onEdit={(b: any) => openModal('edit', b)}
                            onDelete={(b: any) => handleDelete(b)}
                            onExportPDF={(b: any) => handleExportPDF(b)}
                            onExportExcel={(b: any) => handleExportExcel(b)}
                            onCustomAction={(label: string, row: any) => {
                                if (label === 'Apply offer')
                                    openOfferModal([row.id]);
                                if (label === 'Serial units')
                                    setSerialProduct(row as Product);
                            }}
                            onSelectionChange={setSelectedRowIds}
                            bulkActions={
                                canCreateDiscount || canEditProducts ? (
                                    <>
                                        {canCreateDiscount ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 border-border"
                                                onClick={() =>
                                                    openOfferModal(
                                                        selectedRowIds,
                                                    )
                                                }
                                            >
                                                <BadgePercent size={14} />
                                                Apply discount / offer
                                            </Button>
                                        ) : null}
                                        {canEditProducts ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 border-border"
                                                onClick={handleGenerateBarcodes}
                                            >
                                                <Wand2 size={14} />
                                                Generate barcodes
                                            </Button>
                                        ) : null}
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-8 border-border"
                                            onClick={handlePrintLabels}
                                        >
                                            <Printer size={14} />
                                            Print labels
                                        </Button>
                                        {weighedSalesEnabled ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 border-border"
                                                onClick={handleScaleLabels}
                                            >
                                                <Scale size={14} />
                                                Scale labels
                                            </Button>
                                        ) : null}
                                    </>
                                ) : undefined
                            }
                            onBulkDelete={handleBulkDelete}
                            onBulkExportPDF={handleBulkExportPDF}
                            onBulkExportExcel={handleBulkExportExcel}
                            isModal
                            compact
                            tableMinWidth="min-w-0"
                            showIndex={false}
                            onDownloadTemplate={handleDownloadTemplate}
                            onFileSelected={handleFileSelected}
                            filtered={Boolean(
                                filtersForm.search || activeFilterCount > 0,
                            )}
                            onClearFilters={handleReset}
                        />

                        {/* Pagination — only show when data exists */}
                        {products.data && products.data.length > 0 && (
                            <Pagination
                                products={products}
                                perPage={filtersForm.perPage}
                                onPerPageChange={handlePerPageChange}
                                totalCount={totalCount}
                                filteredCount={filteredCount}
                                search={filtersForm.search}
                            />
                        )}
                    </>
                )}
            </div>

            <FilterDrawer
                open={filterDrawerOpen}
                onOpenChange={setFilterDrawerOpen}
                title="Filter products"
                description="Narrow the catalogue by brand, category, supplier, status, stock level or date added."
                fields={filterFields}
                value={drawerValues}
                onApply={handleApplyFilters}
                onClear={handleReset}
            />

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setProductToDelete(null);
                }}
                title="Delete product?"
                confirmLabel="Delete product"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-foreground">
                                {productToDelete?.name}
                            </span>
                            ?
                        </span>
                        <span className="block">
                            Products with stock or sales history cannot be
                            deleted. Deactivate them instead.
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />

            <OfferModal
                open={offerModalOpen}
                onOpenChange={setOfferModalOpen}
                products={discountProducts}
                initialProductIds={offerProductIds}
            />

            <Dialog open={scaleDialogOpen} onOpenChange={setScaleDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Scale labels</DialogTitle>
                        <DialogDescription>
                            Choose the portion weight for each measured product.
                            The printed barcode carries the PLU and weight so
                            the POS can scan it straight into the cart.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
                        {scaleTargets.map((product) => (
                            <div
                                key={product.id}
                                className="rounded-lg border border-border bg-card p-3"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="truncate text-[13px] font-semibold text-foreground">
                                            {product.name}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            PLU {product.plu} ·{' '}
                                            {formatMoney(product.retail_price)}{' '}
                                            per {product.unit.toLowerCase()}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                        <Input
                                            type="number"
                                            min="0.001"
                                            step="0.001"
                                            inputMode="decimal"
                                            value={
                                                scaleWeights[product.id] ?? ''
                                            }
                                            onChange={(event) =>
                                                setScaleWeights((weights) => ({
                                                    ...weights,
                                                    [product.id]:
                                                        event.target.value,
                                                }))
                                            }
                                            className="h-8 w-24 text-right text-[13px]"
                                        />
                                        <span className="text-[11px] text-muted-foreground">
                                            {product.unit.toLowerCase()}
                                        </span>
                                    </div>
                                </div>
                                <p className="mt-1.5 text-right text-[11px] font-medium text-primary">
                                    Portion price{' '}
                                    {formatMoney(
                                        product.retail_price *
                                            scaleWeightFor(product),
                                    )}
                                </p>
                            </div>
                        ))}
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setScaleDialogOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button onClick={printScaleLabels}>
                            <Printer size={14} />
                            Print {scaleTargets.length} label
                            {scaleTargets.length === 1 ? '' : 's'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ImportIssuesDialog
                open={importDialogOpen}
                onOpenChange={setImportDialogOpen}
                errors={importErrors}
                noun="products"
            />

            <ConfirmDialog
                open={showBulkDeleteModal}
                onOpenChange={(open) => {
                    setShowBulkDeleteModal(open);
                    if (!open) setProductsToBulkDeleteIds([]);
                }}
                title={`Delete ${productsToBulkDeleteIds.length} product${productsToBulkDeleteIds.length === 1 ? '' : 's'}?`}
                confirmLabel="Delete selected"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Only products without stock or sales history can be
                            deleted. Deactivate the rest instead.
                        </span>
                        <span className="block">Are you absolutely sure?</span>
                    </span>
                }
                onConfirm={confirmBulkDelete}
            />
        </AppLayout>
    );
}
