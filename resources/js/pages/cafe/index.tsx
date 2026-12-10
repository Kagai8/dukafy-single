import { CafeWizard, type CafeForm } from '@/components/cafe-wizard';
import ComplexTable, {
    type ActionConfig,
    type TableColumn,
} from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import Pagination from '@/components/ui/pagination';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import AppLayout from '@/layouts/app-layout';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Boxes,
    ChefHat,
    Eye,
    PackagePlus,
    Pencil,
    Scale,
    Search,
    Trash,
    TrendingDown,
    UtensilsCrossed,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface DishRow {
    id: number;
    name: string;
    category: string;
    category_id: number;
    retail_price: number;
    food_cost: number | null;
    margin_percent: number | null;
    squeezed: boolean;
    components: Array<{
        product_id: number;
        name: string | null;
        quantity: number;
        unit: string | null;
        has_bom: boolean;
        is_addon: boolean;
        addon_price: number | null;
    }>;
    components_count: number;
    addons_count: number;
    is_active: boolean;
    description: string | null;
    main_image: string | null;
    updated_at: string;
}

interface PaginationShape {
    data: DishRow[];
    total: number;
    from: number;
    to: number;
    links: Array<{ url: string | null; label: string; active: boolean }>;
    [key: string]: unknown;
}

interface VarianceRow {
    product_id: number;
    name: string;
    unit: string | null;
    theoretical_usage: number;
    count_shortage: number;
    unexplained: number;
    signal: 'loss' | 'count_gain' | 'ok' | 'no_counts';
}

interface VariancePayload {
    from: string;
    to: string;
    summary: {
        theoretical_usage: number;
        count_shortage: number;
        unexplained: number;
        flagged: number;
    };
    rows: VarianceRow[];
    dishes: Array<{
        id: number;
        name: string;
        sold: number;
        food_cost: number;
        margin_percent: number | null;
    }>;
}

interface PrepPayload {
    dish: { id: number; name: string };
    portions: number;
    branch_name: string | null;
    food_cost_per_portion: number;
    lines: Array<{
        product_id: number;
        name: string;
        unit: string | null;
        per_portion: number;
        need: number;
        on_hand: number;
        shortfall: number;
        unit_cost: number;
        line_cost: number;
    }>;
    totals: {
        need_cost: number;
        shortfall_cost: number;
        short_lines: number;
    };
}

interface IngredientRow {
    id: number;
    name: string;
    sku: string;
    category: string;
    unit: string | null;
    buying_price: number;
    stock: number;
    reorder: number;
    value: number;
    status: 'ok' | 'low' | 'out';
}

interface IngredientStockPayload {
    branch_id: number | null;
    branches: Array<{ id: number; name: string }>;
    summary: {
        items: number;
        value: number;
        low: number;
        out: number;
    };
    rows: IngredientRow[];
}

type CafeTab = 'menu' | 'ingredients' | 'stock' | 'variance';

const openingTab = (): CafeTab => {
    if (typeof window === 'undefined') return 'menu';
    const value = new URLSearchParams(window.location.search).get('tab');

    return value === 'ingredients' || value === 'stock' || value === 'variance'
        ? value
        : 'menu';
};

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/products' },
    { title: 'Cafe / Restaurant', href: '/cafe' },
];

const qty = (value: number) =>
    new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 }).format(value);

const marginTone = (value: number | null) => {
    if (value === null) return 'text-muted-foreground';
    if (value < 30) return 'text-destructive';
    if (value < 45) return 'text-warning';
    return 'text-success';
};

function MarginCell({ data }: { data: DishRow }) {
    return (
        <div className="flex flex-col items-center leading-tight">
            <span
                className={`text-[12.5px] font-semibold ${marginTone(data.margin_percent)}`}
            >
                {data.margin_percent === null ? '—' : `${data.margin_percent}%`}
            </span>
            {data.squeezed && (
                <span className="text-[10px] font-medium text-destructive">
                    squeezed
                </span>
            )}
        </div>
    );
}

function ComponentsCell({ data }: { data: DishRow }) {
    return (
        <div className="flex items-center justify-center gap-1">
            <span className="text-[12.5px] font-medium text-foreground">
                {data.components_count}
            </span>
            {data.addons_count > 0 && (
                <Badge variant="secondary" className="border-0 text-[10px]">
                    +{data.addons_count} extras
                </Badge>
            )}
        </div>
    );
}

const columns: TableColumn<DishRow>[] = [
    {
        label: 'Dish',
        key: 'name',
        type: 'identity',
        subKey: 'category',
        imageKey: 'main_image',
        className: 'min-w-[220px]',
    },
    {
        label: 'Menu price',
        key: 'retail_price',
        type: 'currency',
        className: 'w-28 text-right font-semibold text-success',
    },
    {
        label: 'Food cost',
        key: 'food_cost',
        type: 'currency',
        className: 'hidden w-28 text-right md:table-cell',
    },
    {
        label: 'Margin',
        key: 'margin_percent',
        component: MarginCell,
        className: 'w-24 text-center',
    },
    {
        label: 'Components',
        key: 'components_count',
        component: ComponentsCell,
        className: 'hidden w-28 text-center lg:table-cell',
    },
    {
        label: 'Status',
        key: 'is_active',
        type: 'boolean',
        className: 'w-20 text-center',
    },
    {
        label: 'Updated',
        key: 'updated_at',
        type: 'date-time',
        className: 'hidden w-28 text-center xl:table-cell',
    },
    { label: 'Actions', key: 'actions', isAction: true, className: 'w-14' },
];

const dishActions: ActionConfig[] = [
    { label: 'View', icon: Eye, permission: 'view-product' },
    { label: 'Edit', icon: Pencil, permission: 'edit-product' },
    { label: 'Prep planner', icon: ChefHat, permission: 'view-product' },
    { label: 'Delete', icon: Trash, permission: 'delete-product' },
];

const signalMeta: Record<
    VarianceRow['signal'],
    { label: string; className: string }
> = {
    loss: {
        label: 'Loss beyond recipes',
        className: 'bg-destructive/10 text-destructive',
    },
    count_gain: {
        label: 'Count found more',
        className: 'bg-secondary text-secondary-foreground',
    },
    ok: {
        label: 'Explained',
        className: 'bg-success/15 text-success',
    },
    no_counts: {
        label: 'No count posted',
        className: 'bg-muted text-muted-foreground',
    },
};

const ingredientStatusMeta: Record<
    IngredientRow['status'],
    { label: string; className: string }
> = {
    ok: { label: 'In stock', className: 'bg-success/15 text-success' },
    low: { label: 'Low', className: 'bg-warning/15 text-warning' },
    out: { label: 'Out', className: 'bg-destructive/10 text-destructive' },
};

export default function CafeIndex({
    products,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    recipeOptions,
    addonOptions,
    stats,
}: {
    products: PaginationShape;
    filters: { search?: string; status?: string };
    totalCount: number;
    filteredCount: number;
    lookupData: {
        categories: Array<{ id: number; name: string }>;
        units: Array<{ id: number; name: string; code?: string }>;
        branches: Array<{ id: number; name: string }>;
    };
    recipeOptions: Array<{
        id: number;
        name: string;
        unit: string | null;
        type: 'goods' | 'recipe';
        cost: number;
    }>;
    addonOptions: Array<{
        id: number;
        name: string;
        unit: string | null;
        cost: number;
    }>;
    stats: {
        total: number;
        active: number;
        avg_margin: number | null;
        squeezed: number;
        dishes_with_bom: number;
        average_components: number;
    };
}) {
    const [tab, setTab] = useState<CafeTab>(openingTab);
    const [search, setSearch] = useState(filters.search ?? '');
    const [status, setStatus] = useState(filters.status ?? '');
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selected, setSelected] = useState<DishRow | null>(null);
    const [mainImagePreview, setMainImagePreview] = useState<string | null>(
        null,
    );
    const [deleteTarget, setDeleteTarget] = useState<DishRow | null>(null);

    const [prepDish, setPrepDish] = useState<DishRow | null>(null);
    const [portions, setPortions] = useState('1');
    const [prepBranch, setPrepBranch] = useState('');
    const [prep, setPrep] = useState<PrepPayload | null>(null);
    const [prepLoading, setPrepLoading] = useState(false);

    const [varianceFrom, setVarianceFrom] = useState(
        new Date(new Date().getFullYear(), new Date().getMonth(), 1)
            .toISOString()
            .slice(0, 10),
    );
    const [varianceTo, setVarianceTo] = useState(
        new Date().toISOString().slice(0, 10),
    );
    const [varianceBranch, setVarianceBranch] = useState('');
    const [variance, setVariance] = useState<VariancePayload | null>(null);
    const [varianceLoading, setVarianceLoading] = useState(false);

    const [ingredient, setIngredient] = useState<IngredientStockPayload | null>(
        null,
    );
    const [ingredientLoading, setIngredientLoading] = useState(false);
    const [ingredientBranch, setIngredientBranch] = useState('');
    const [ingredientSearch, setIngredientSearch] = useState('');
    const [ingredientQuery, setIngredientQuery] = useState('');

    const ingredientForm = useForm({
        name: '',
        category_id: '',
        unit_id: '',
        buying_price: 0,
        reorder_level: 0,
        opening_branch_id: lookupData.branches[0]
            ? String(lookupData.branches[0].id)
            : '',
        opening_quantity: 0,
        opening_ack: false,
    });

    const form = useForm<CafeForm>({
        name: '',
        category_id: '',
        description: '',
        retail_price: 0,
        is_active: true,
        components: [],
        new_main_image: null,
        main_image_cleared: false,
        item_type: 'recipe',
        has_bom: true,
        supplier_ids: [],
        _method: 'POST',
    });

    const go = (overrides: Record<string, string>) => {
        const query: Record<string, string> = {
            ...(search ? { search } : {}),
            ...(status ? { status } : {}),
            ...overrides,
        };
        Object.keys(query).forEach((key) => {
            if (!query[key]) delete query[key];
        });
        router.get(route('cafe.index'), query, {
            preserveState: true,
            replace: true,
        });
    };

    const openRecord = (nextMode: 'view' | 'edit', row: DishRow) => {
        setMode(nextMode);
        setSelected(row);
        setMainImagePreview(row.main_image);
        form.setData({
            name: row.name,
            category_id: String(row.category_id ?? ''),
            description: row.description ?? '',
            retail_price: row.retail_price,
            is_active: row.is_active,
            components: row.components.map((line) => ({
                product_id: String(line.product_id),
                quantity: line.quantity,
                is_addon: line.is_addon,
                addon_price: line.addon_price ?? 0,
            })),
            new_main_image: null,
            main_image_cleared: false,
            item_type: 'recipe',
            has_bom: true,
            supplier_ids: [],
            _method: 'PUT',
        });
        setModalOpen(true);
    };

    const close = () => {
        setModalOpen(false);
        setSelected(null);
        setMainImagePreview(null);
        form.reset();
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        const options = {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => close(),
        };

        if (mode === 'edit' && selected) {
            form.post(route('products.update', selected.id), options);
        } else {
            form.post(route('products.store'), options);
        }
    };

    const handleDelete = () => {
        if (!deleteTarget) return;
        router.delete(route('products.destroy', deleteTarget.id), {
            preserveScroll: true,
            onSuccess: () => setDeleteTarget(null),
        });
    };

    const loadPrep = useCallback(
        async (dishId: number, count: string, branch: string) => {
            setPrepLoading(true);
            try {
                const params: Record<string, string> = {
                    product_id: String(dishId),
                    portions: count || '1',
                };
                if (branch) params.branch_id = branch;
                const response = await fetch(route('cafe.prep', params), {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!response.ok) throw new Error('Request failed');
                setPrep((await response.json()) as PrepPayload);
            } catch {
                setPrep(null);
            } finally {
                setPrepLoading(false);
            }
        },
        [],
    );

    const loadVariance = useCallback(async () => {
        setVarianceLoading(true);
        try {
            const params: Record<string, string> = {
                from: varianceFrom,
                to: varianceTo,
            };
            if (varianceBranch) params.branch_id = varianceBranch;
            const response = await fetch(route('cafe.variance', params), {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Request failed');
            setVariance((await response.json()) as VariancePayload);
        } catch {
            setVariance(null);
        } finally {
            setVarianceLoading(false);
        }
    }, [varianceFrom, varianceTo, varianceBranch]);

    useEffect(() => {
        if (tab === 'variance') void loadVariance();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab]);

    useEffect(() => {
        if (prepDish) void loadPrep(prepDish.id, portions, prepBranch);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prepDish, portions, prepBranch]);

    const loadIngredientStock = useCallback(async () => {
        setIngredientLoading(true);
        try {
            const params: Record<string, string> = {};
            if (ingredientBranch) params.branch_id = ingredientBranch;
            if (ingredientQuery) params.search = ingredientQuery;
            const response = await fetch(route('cafe.ingredients', params), {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Request failed');
            setIngredient((await response.json()) as IngredientStockPayload);
        } catch {
            setIngredient(null);
        } finally {
            setIngredientLoading(false);
        }
    }, [ingredientBranch, ingredientQuery]);

    useEffect(() => {
        if (tab === 'stock') void loadIngredientStock();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, loadIngredientStock]);

    const submitIngredient = (event: React.FormEvent) => {
        event.preventDefault();
        ingredientForm.post(route('cafe.ingredients.store'), {
            preserveScroll: true,
            onSuccess: () => {
                ingredientForm.reset(
                    'name',
                    'buying_price',
                    'opening_quantity',
                    'opening_ack',
                );
                setIngredientSearch('');
                setIngredientQuery('');
                setTab('stock');
            },
        });
    };

    const activeFilters = Boolean(search || status);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Cafe / Restaurant" />
            <div className="flex flex-col gap-4 p-4 sm:p-6">
                <PageHeader
                    title="Cafe / Restaurant"
                    count={totalCount}
                    countLabel="dishes"
                    crumbs={breadcrumbs}
                    description="Your menu, built as dishes from ingredients and sub-dishes. Every sale depletes the bill of materials, every price is checked against its plate cost, and physical counts expose waste."
                    actions={
                        <CafeWizard
                            key={selected ? `dish-${selected.id}` : 'dish-new'}
                            open={modalOpen}
                            onOpenChange={(open) => {
                                if (!open) {
                                    close();
                                } else {
                                    if (!selected) {
                                        setMode('create');
                                        form.reset();
                                    }
                                    setModalOpen(true);
                                }
                            }}
                            mode={mode}
                            data={form.data}
                            setData={(key, value) =>
                                (
                                    form.setData as (
                                        key: string,
                                        value: never,
                                    ) => void
                                )(key, value as never)
                            }
                            errors={form.errors as Record<string, string>}
                            processing={form.processing}
                            onSubmit={submit}
                            lookupData={{ categories: lookupData.categories }}
                            componentOptions={recipeOptions.filter(
                                (option) => option.id !== selected?.id,
                            )}
                            addonOptions={addonOptions}
                            addButton={{
                                label: 'Add dish',
                                permission: 'create-product',
                                icon: UtensilsCrossed,
                            }}
                            mainImagePreview={mainImagePreview}
                            existingMainImage={selected?.main_image ?? null}
                        />
                    }
                />

                <div className="flex w-full items-center gap-1 rounded-xl border border-border bg-card p-1 sm:w-fit">
                    {(
                        [
                            {
                                key: 'menu',
                                label: 'Menu',
                                icon: UtensilsCrossed,
                            },
                            {
                                key: 'ingredients',
                                label: 'Ingredients & resources',
                                icon: PackagePlus,
                            },
                            {
                                key: 'stock',
                                label: 'Ingredient stock',
                                icon: Boxes,
                            },
                            {
                                key: 'variance',
                                label: 'Variance & waste',
                                icon: Scale,
                            },
                        ] as const
                    ).map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors sm:flex-none ${
                                tab === item.key
                                    ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground'
                            }`}
                        >
                            <item.icon size={13} />
                            {item.label}
                        </button>
                    ))}
                </div>

                {tab === 'menu' && (
                    <>
                        <StatStrip columns={4}>
                            <StatCard
                                label="Dishes"
                                value={stats.total.toLocaleString()}
                                hint={`${stats.dishes_with_bom} with a BOM`}
                                icon={UtensilsCrossed}
                            />
                            <StatCard
                                label="Average margin"
                                value={
                                    stats.avg_margin === null
                                        ? '—'
                                        : `${stats.avg_margin}%`
                                }
                                hint="Menu-wide"
                                icon={ChefHat}
                            />
                            <StatCard
                                label="Squeezed"
                                value={stats.squeezed.toLocaleString()}
                                hint="Below 30% margin"
                                icon={TrendingDown}
                            />
                            <StatCard
                                label="Components"
                                value={String(stats.average_components)}
                                hint="Average per dish"
                                icon={Scale}
                            />
                        </StatStrip>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative flex-1">
                                <Search
                                    size={15}
                                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                                />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') go({});
                                    }}
                                    placeholder="Search dishes or menu categories"
                                    className="h-10 pl-9"
                                />
                            </div>
                            <Select
                                value={status || 'all'}
                                onValueChange={(value) => {
                                    const next = value === 'all' ? '' : value;
                                    setStatus(next);
                                    go({ status: next });
                                }}
                            >
                                <SelectTrigger className="h-10 w-full sm:w-40">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        Any status
                                    </SelectItem>
                                    <SelectItem value="active">
                                        On the menu
                                    </SelectItem>
                                    <SelectItem value="inactive">
                                        Off the menu
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            {activeFilters && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                        setSearch('');
                                        setStatus('');
                                        router.get(route('cafe.index'));
                                    }}
                                >
                                    Clear
                                </Button>
                            )}
                        </div>

                        <ComplexTable<DishRow>
                            moduleName="Dish"
                            columns={columns}
                            actions={dishActions}
                            data={products.data}
                            from={products.from}
                            onView={(row: DishRow) => openRecord('view', row)}
                            onRowClick={(row: DishRow) =>
                                openRecord('view', row)
                            }
                            onEdit={(row: DishRow) => openRecord('edit', row)}
                            onDelete={(row: DishRow) => setDeleteTarget(row)}
                            onCustomAction={(label: string, row: DishRow) => {
                                if (label === 'Prep planner') {
                                    setPrep(null);
                                    setPortions('1');
                                    setPrepDish(row);
                                }
                            }}
                            isModal
                            compact
                            tableMinWidth="min-w-0"
                            showIndex={false}
                            filtered={activeFilters}
                            onClearFilters={() => {
                                setSearch('');
                                setStatus('');
                                router.get(route('cafe.index'));
                            }}
                        />

                        {products.data.length > 0 && (
                            <Pagination
                                products={products}
                                perPage="10"
                                onPerPageChange={() => undefined}
                                totalCount={totalCount}
                                filteredCount={filteredCount}
                                search={search}
                            />
                        )}
                    </>
                )}

                {tab === 'ingredients' && (
                    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                        <form
                            onSubmit={submitIngredient}
                            className="rounded-xl border border-border bg-card p-4"
                        >
                            <div>
                                <h3 className="text-[13px] font-semibold text-foreground">
                                    Add an ingredient or resource
                                </h3>
                                <p className="text-[11px] text-muted-foreground">
                                    Stored as a normal product and stock item,
                                    so purchases, counts and usage keep working
                                    everywhere. It is only grouped here for the
                                    kitchen.
                                </p>
                            </div>

                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1 sm:col-span-2">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Name
                                    </label>
                                    <Input
                                        value={ingredientForm.data.name}
                                        onChange={(event) =>
                                            ingredientForm.setData(
                                                'name',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="Tomatoes, cooking oil, gas cylinder…"
                                        className="h-9"
                                    />
                                    {ingredientForm.errors.name && (
                                        <p className="text-[11px] text-destructive">
                                            {ingredientForm.errors.name}
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Category
                                    </label>
                                    <Select
                                        value={
                                            ingredientForm.data.category_id ||
                                            'none'
                                        }
                                        onValueChange={(value) =>
                                            ingredientForm.setData(
                                                'category_id',
                                                value === 'none' ? '' : value,
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Choose" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                Choose a category
                                            </SelectItem>
                                            {lookupData.categories.map(
                                                (category) => (
                                                    <SelectItem
                                                        key={category.id}
                                                        value={String(
                                                            category.id,
                                                        )}
                                                    >
                                                        {category.name}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                    {ingredientForm.errors.category_id && (
                                        <p className="text-[11px] text-destructive">
                                            {ingredientForm.errors.category_id}
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Unit
                                    </label>
                                    <Select
                                        value={
                                            ingredientForm.data.unit_id ||
                                            'none'
                                        }
                                        onValueChange={(value) =>
                                            ingredientForm.setData(
                                                'unit_id',
                                                value === 'none' ? '' : value,
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Choose" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                Choose a unit
                                            </SelectItem>
                                            {(lookupData.units ?? []).map(
                                                (unit) => (
                                                    <SelectItem
                                                        key={unit.id}
                                                        value={String(unit.id)}
                                                    >
                                                        {unit.name}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                    {ingredientForm.errors.unit_id && (
                                        <p className="text-[11px] text-destructive">
                                            {ingredientForm.errors.unit_id}
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Buying price
                                    </label>
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        value={ingredientForm.data.buying_price}
                                        onChange={(event) =>
                                            ingredientForm.setData(
                                                'buying_price',
                                                Number(event.target.value),
                                            )
                                        }
                                        className="h-9"
                                    />
                                    {ingredientForm.errors.buying_price && (
                                        <p className="text-[11px] text-destructive">
                                            {ingredientForm.errors.buying_price}
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Low-stock alert at
                                    </label>
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.001"
                                        value={
                                            ingredientForm.data.reorder_level
                                        }
                                        onChange={(event) =>
                                            ingredientForm.setData(
                                                'reorder_level',
                                                Number(event.target.value),
                                            )
                                        }
                                        className="h-9"
                                    />
                                    {ingredientForm.errors.reorder_level && (
                                        <p className="text-[11px] text-destructive">
                                            {
                                                ingredientForm.errors
                                                    .reorder_level
                                            }
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Branch
                                    </label>
                                    <Select
                                        value={
                                            ingredientForm.data
                                                .opening_branch_id || 'none'
                                        }
                                        onValueChange={(value) =>
                                            ingredientForm.setData(
                                                'opening_branch_id',
                                                value === 'none' ? '' : value,
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Choose" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                Choose a branch
                                            </SelectItem>
                                            {lookupData.branches.map(
                                                (branch) => (
                                                    <SelectItem
                                                        key={branch.id}
                                                        value={String(
                                                            branch.id,
                                                        )}
                                                    >
                                                        {branch.name}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                    {ingredientForm.errors
                                        .opening_branch_id && (
                                        <p className="text-[11px] text-destructive">
                                            {
                                                ingredientForm.errors
                                                    .opening_branch_id
                                            }
                                        </p>
                                    )}
                                </div>

                                <div className="grid gap-1">
                                    <label className="text-[11px] font-medium text-muted-foreground">
                                        Opening quantity
                                    </label>
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.001"
                                        value={
                                            ingredientForm.data.opening_quantity
                                        }
                                        onChange={(event) =>
                                            ingredientForm.setData(
                                                'opening_quantity',
                                                Number(event.target.value),
                                            )
                                        }
                                        className="h-9"
                                    />
                                    {ingredientForm.errors.opening_quantity && (
                                        <p className="text-[11px] text-destructive">
                                            {
                                                ingredientForm.errors
                                                    .opening_quantity
                                            }
                                        </p>
                                    )}
                                </div>
                            </div>

                            {Number(ingredientForm.data.opening_quantity) >
                                0 && (
                                <label className="mt-3 flex items-start gap-2.5 rounded-lg border border-border bg-muted/20 p-3">
                                    <Checkbox
                                        checked={Boolean(
                                            ingredientForm.data.opening_ack,
                                        )}
                                        onCheckedChange={(value) =>
                                            ingredientForm.setData(
                                                'opening_ack',
                                                Boolean(value),
                                            )
                                        }
                                        className="mt-0.5"
                                    />
                                    <span className="text-[12px] leading-snug text-foreground">
                                        Opening stock is written once. I
                                        understand corrections must go through a
                                        stock adjustment request.
                                    </span>
                                </label>
                            )}
                            {ingredientForm.errors.opening_ack && (
                                <p className="mt-1 text-[11px] text-destructive">
                                    {ingredientForm.errors.opening_ack}
                                </p>
                            )}

                            <div className="mt-4 flex items-center justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setTab('stock')}
                                >
                                    View stock
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={ingredientForm.processing}
                                >
                                    <PackagePlus size={14} />
                                    {ingredientForm.processing
                                        ? 'Adding…'
                                        : 'Add ingredient'}
                                </Button>
                            </div>
                        </form>

                        <div className="rounded-xl border border-border bg-card p-4">
                            <h3 className="text-[13px] font-semibold text-foreground">
                                How this fits inventory
                            </h3>
                            <ul className="mt-3 space-y-2 text-[12px] leading-relaxed text-muted-foreground">
                                <li>
                                    The ingredient is created as a stock product
                                    with no menu price, so it never appears as a
                                    dish.
                                </li>
                                <li>
                                    Opening stock is posted through the stock
                                    ledger exactly like the product wizard.
                                </li>
                                <li>
                                    Later deliveries, counts and transfers use
                                    the normal inventory screens.
                                </li>
                                <li>
                                    Dishes pick it up automatically in the BOM
                                    ingredient list.
                                </li>
                            </ul>
                            <Button
                                variant="secondary"
                                size="sm"
                                className="mt-4"
                                onClick={() => setTab('stock')}
                            >
                                <Boxes size={14} />
                                Open ingredient stock
                            </Button>
                        </div>
                    </section>
                )}

                {tab === 'stock' && (
                    <section className="space-y-4">
                        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-end">
                            <div className="grid flex-1 gap-1">
                                <label className="text-[11px] font-medium text-muted-foreground">
                                    Search
                                </label>
                                <div className="relative">
                                    <Search
                                        size={15}
                                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        value={ingredientSearch}
                                        onChange={(event) =>
                                            setIngredientSearch(
                                                event.target.value,
                                            )
                                        }
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter') {
                                                event.preventDefault();
                                                setIngredientQuery(
                                                    ingredientSearch.trim(),
                                                );
                                            }
                                        }}
                                        placeholder="Search ingredients or SKU"
                                        className="h-9 pl-9"
                                    />
                                </div>
                            </div>
                            <div className="grid gap-1">
                                <label className="text-[11px] font-medium text-muted-foreground">
                                    Branch
                                </label>
                                <Select
                                    value={ingredientBranch || 'all'}
                                    onValueChange={(value) =>
                                        setIngredientBranch(
                                            value === 'all' ? '' : value,
                                        )
                                    }
                                >
                                    <SelectTrigger className="h-9 w-full sm:w-52">
                                        <SelectValue placeholder="All branches" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All branches
                                        </SelectItem>
                                        {(
                                            ingredient?.branches ??
                                            lookupData.branches
                                        ).map((branch) => (
                                            <SelectItem
                                                key={branch.id}
                                                value={String(branch.id)}
                                            >
                                                {branch.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="h-9"
                                    onClick={() =>
                                        setIngredientQuery(
                                            ingredientSearch.trim(),
                                        )
                                    }
                                >
                                    <Search size={14} />
                                    Apply
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-9"
                                    onClick={() => setTab('ingredients')}
                                >
                                    <PackagePlus size={14} />
                                    Add ingredient
                                </Button>
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            {[
                                {
                                    label: 'Ingredient lines',
                                    value: ingredient?.summary.items ?? 0,
                                    hint: 'Kitchen stock items',
                                    money: false,
                                },
                                {
                                    label: 'Stock value',
                                    value: ingredient?.summary.value ?? 0,
                                    hint: 'At buying price',
                                    money: true,
                                },
                                {
                                    label: 'Low stock',
                                    value: ingredient?.summary.low ?? 0,
                                    hint: 'At or below alert level',
                                    money: false,
                                },
                                {
                                    label: 'Out of stock',
                                    value: ingredient?.summary.out ?? 0,
                                    hint: 'Nothing on hand',
                                    money: false,
                                },
                            ].map((card) => (
                                <div
                                    key={card.label}
                                    className="rounded-xl border border-border bg-card p-4"
                                >
                                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                        {card.label}
                                    </p>
                                    <p className="mt-1 text-[20px] font-semibold text-foreground">
                                        {card.money
                                            ? formatMoney(Number(card.value))
                                            : qty(Number(card.value))}
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        {card.hint}
                                    </p>
                                </div>
                            ))}
                        </div>

                        <div className="overflow-hidden rounded-xl border border-border bg-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                                <div>
                                    <h3 className="text-[13px] font-semibold text-foreground">
                                        Ingredient stock
                                    </h3>
                                    <p className="text-[11px] text-muted-foreground">
                                        On-hand figures come from the same stock
                                        ledger used by purchases, transfers and
                                        counts.
                                    </p>
                                </div>
                                {ingredientLoading ? (
                                    <span className="text-[11px] text-muted-foreground">
                                        Loading…
                                    </span>
                                ) : null}
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left text-[12px]">
                                    <thead className="bg-muted/40 text-[11px] tracking-wide text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-4 py-2.5 font-medium">
                                                Ingredient
                                            </th>
                                            <th className="px-4 py-2.5 font-medium">
                                                Category
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                On hand
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Alert at
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Value
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Status
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {!ingredientLoading &&
                                            (!ingredient ||
                                                ingredient.rows.length ===
                                                    0) && (
                                                <tr>
                                                    <td
                                                        colSpan={6}
                                                        className="px-4 py-8 text-center text-muted-foreground"
                                                    >
                                                        No ingredients yet. Add
                                                        one to start tracking
                                                        kitchen stock.
                                                    </td>
                                                </tr>
                                            )}
                                        {ingredient?.rows.map((row) => (
                                            <tr key={row.id}>
                                                <td className="px-4 py-2.5">
                                                    <div className="font-medium text-foreground">
                                                        {row.name}
                                                    </div>
                                                    <div className="text-[10.5px] text-muted-foreground">
                                                        {row.sku}
                                                        {row.unit
                                                            ? ` · ${row.unit}`
                                                            : ''}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2.5 text-muted-foreground">
                                                    {row.category}
                                                </td>
                                                <td className="px-4 py-2.5 text-right tabular">
                                                    {qty(row.stock)}
                                                </td>
                                                <td className="px-4 py-2.5 text-right text-muted-foreground tabular">
                                                    {row.reorder > 0
                                                        ? qty(row.reorder)
                                                        : '—'}
                                                </td>
                                                <td className="px-4 py-2.5 text-right tabular">
                                                    {formatMoney(row.value)}
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    <span
                                                        className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-medium ${ingredientStatusMeta[row.status].className}`}
                                                    >
                                                        {
                                                            ingredientStatusMeta[
                                                                row.status
                                                            ].label
                                                        }
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                )}

                {tab === 'variance' && (
                    <section className="space-y-4">
                        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-end">
                            <div className="grid gap-1">
                                <label className="text-[11px] font-medium text-muted-foreground">
                                    From
                                </label>
                                <Input
                                    type="date"
                                    value={varianceFrom}
                                    onChange={(event) =>
                                        setVarianceFrom(event.target.value)
                                    }
                                    className="h-9 w-full sm:w-40"
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-[11px] font-medium text-muted-foreground">
                                    To
                                </label>
                                <Input
                                    type="date"
                                    value={varianceTo}
                                    onChange={(event) =>
                                        setVarianceTo(event.target.value)
                                    }
                                    className="h-9 w-full sm:w-40"
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-[11px] font-medium text-muted-foreground">
                                    Branch
                                </label>
                                <Select
                                    value={varianceBranch || 'all'}
                                    onValueChange={(value) =>
                                        setVarianceBranch(
                                            value === 'all' ? '' : value,
                                        )
                                    }
                                >
                                    <SelectTrigger className="h-9 w-full sm:w-48">
                                        <SelectValue placeholder="All branches" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All branches
                                        </SelectItem>
                                        {lookupData.branches.map((branch) => (
                                            <SelectItem
                                                key={branch.id}
                                                value={String(branch.id)}
                                            >
                                                {branch.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button
                                className="h-9"
                                onClick={() => void loadVariance()}
                                disabled={varianceLoading}
                            >
                                {varianceLoading
                                    ? 'Checking…'
                                    : 'Run comparison'}
                            </Button>
                        </div>

                        {variance && (
                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                {[
                                    {
                                        label: 'Theoretical usage',
                                        value: variance.summary
                                            .theoretical_usage,
                                        hint: 'From POS sales × BOM',
                                    },
                                    {
                                        label: 'Count shortage',
                                        value: variance.summary.count_shortage,
                                        hint: 'Posted count sessions',
                                    },
                                    {
                                        label: 'Unexplained',
                                        value: variance.summary.unexplained,
                                        hint: 'Shortage beyond recipes',
                                    },
                                    {
                                        label: 'Flagged lines',
                                        value: variance.summary.flagged,
                                        hint: 'Need a closer look',
                                    },
                                ].map((card) => (
                                    <div
                                        key={card.label}
                                        className="rounded-xl border border-border bg-card p-4"
                                    >
                                        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                            {card.label}
                                        </p>
                                        <p className="mt-1 text-[20px] font-semibold text-foreground">
                                            {qty(Number(card.value))}
                                        </p>
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {card.hint}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="overflow-hidden rounded-xl border border-border bg-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                                <div>
                                    <h3 className="text-[13px] font-semibold text-foreground">
                                        Ingredient variance
                                    </h3>
                                    <p className="text-[11px] text-muted-foreground">
                                        Theoretical usage is what sold dishes
                                        should have consumed. A positive
                                        unexplained figure means more vanished
                                        than the menu explains.
                                    </p>
                                </div>
                                {variance?.summary.flagged ? (
                                    <Badge className="border-0 bg-destructive/10 text-destructive">
                                        <AlertTriangle size={12} />
                                        {variance.summary.flagged} flagged
                                    </Badge>
                                ) : null}
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-left text-[12px]">
                                    <thead className="bg-muted/40 text-[11px] tracking-wide text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-4 py-2.5 font-medium">
                                                Ingredient
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Theoretical
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Count shortage
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Unexplained
                                            </th>
                                            <th className="px-4 py-2.5 text-right font-medium">
                                                Signal
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {varianceLoading && (
                                            <tr>
                                                <td
                                                    colSpan={5}
                                                    className="px-4 py-8 text-center text-muted-foreground"
                                                >
                                                    Comparing sales and counts…
                                                </td>
                                            </tr>
                                        )}
                                        {!varianceLoading &&
                                            (!variance ||
                                                variance.rows.length === 0) && (
                                                <tr>
                                                    <td
                                                        colSpan={5}
                                                        className="px-4 py-8 text-center text-muted-foreground"
                                                    >
                                                        No ingredient usage or
                                                        posted counts in this
                                                        window.
                                                    </td>
                                                </tr>
                                            )}
                                        {!varianceLoading &&
                                            variance?.rows.map((row) => (
                                                <tr key={row.product_id}>
                                                    <td className="px-4 py-2.5">
                                                        <div className="font-medium text-foreground">
                                                            {row.name}
                                                        </div>
                                                        <div className="text-[10.5px] text-muted-foreground">
                                                            {row.unit ?? 'unit'}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right tabular">
                                                        {qty(
                                                            row.theoretical_usage,
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right tabular">
                                                        {qty(
                                                            row.count_shortage,
                                                        )}
                                                    </td>
                                                    <td
                                                        className={`px-4 py-2.5 text-right font-semibold tabular ${
                                                            row.unexplained >
                                                            0.01
                                                                ? 'text-destructive'
                                                                : 'text-foreground'
                                                        }`}
                                                    >
                                                        {qty(row.unexplained)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right">
                                                        <span
                                                            className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-medium ${signalMeta[row.signal].className}`}
                                                        >
                                                            {
                                                                signalMeta[
                                                                    row.signal
                                                                ].label
                                                            }
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                )}
            </div>

            <Dialog
                open={Boolean(prepDish)}
                onOpenChange={(open) => {
                    if (!open) {
                        setPrepDish(null);
                        setPrep(null);
                    }
                }}
            >
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[760px]">
                    <DialogTitle className="pr-8">
                        Prep planner{prepDish ? ` · ${prepDish.name}` : ''}
                    </DialogTitle>
                    <DialogDescription>
                        Scale the bill of materials by expected portions and
                        compare it with what the branch has on hand.
                    </DialogDescription>

                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                        <div className="grid gap-1">
                            <label className="text-[11px] font-medium text-muted-foreground">
                                Portions
                            </label>
                            <Input
                                type="number"
                                min={0.001}
                                step="1"
                                value={portions}
                                onChange={(event) =>
                                    setPortions(event.target.value)
                                }
                                className="h-9"
                            />
                        </div>
                        <div className="grid gap-1 sm:col-span-2">
                            <label className="text-[11px] font-medium text-muted-foreground">
                                Branch
                            </label>
                            <Select
                                value={prepBranch || 'auto'}
                                onValueChange={(value) =>
                                    setPrepBranch(value === 'auto' ? '' : value)
                                }
                            >
                                <SelectTrigger className="h-9">
                                    <SelectValue placeholder="Stock-holding branch" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="auto">
                                        Default stock branch
                                    </SelectItem>
                                    {lookupData.branches.map((branch) => (
                                        <SelectItem
                                            key={branch.id}
                                            value={String(branch.id)}
                                        >
                                            {branch.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {prepLoading && (
                        <p className="mt-6 text-center text-[12px] text-muted-foreground">
                            Scaling the recipe…
                        </p>
                    )}

                    {!prepLoading && prep && (
                        <div className="mt-4 space-y-3">
                            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                                <Badge variant="secondary" className="border-0">
                                    {qty(prep.portions)} portions
                                </Badge>
                                <Badge variant="secondary" className="border-0">
                                    Plate cost KSh{' '}
                                    {formatMoney(prep.food_cost_per_portion)}
                                </Badge>
                                {prep.branch_name && (
                                    <Badge
                                        variant="secondary"
                                        className="border-0"
                                    >
                                        {prep.branch_name}
                                    </Badge>
                                )}
                            </div>

                            <div className="overflow-x-auto rounded-xl border border-border">
                                <table className="w-full min-w-[640px] text-left text-[12px]">
                                    <thead className="bg-muted/40 text-[11px] tracking-wide text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-3 py-2 font-medium">
                                                Ingredient
                                            </th>
                                            <th className="px-3 py-2 text-right font-medium">
                                                Per portion
                                            </th>
                                            <th className="px-3 py-2 text-right font-medium">
                                                Need
                                            </th>
                                            <th className="px-3 py-2 text-right font-medium">
                                                On hand
                                            </th>
                                            <th className="px-3 py-2 text-right font-medium">
                                                Shortfall
                                            </th>
                                            <th className="px-3 py-2 text-right font-medium">
                                                Cost
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {prep.lines.map((line) => (
                                            <tr key={line.product_id}>
                                                <td className="px-3 py-2">
                                                    <span className="font-medium text-foreground">
                                                        {line.name}
                                                    </span>
                                                    {line.unit && (
                                                        <span className="text-muted-foreground">
                                                            {' '}
                                                            · {line.unit}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular">
                                                    {qty(line.per_portion)}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular">
                                                    {qty(line.need)}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular">
                                                    {qty(line.on_hand)}
                                                </td>
                                                <td
                                                    className={`px-3 py-2 text-right font-semibold tabular ${
                                                        line.shortfall > 0
                                                            ? 'text-destructive'
                                                            : 'text-muted-foreground'
                                                    }`}
                                                >
                                                    {line.shortfall > 0
                                                        ? qty(line.shortfall)
                                                        : '—'}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular">
                                                    {formatMoney(
                                                        line.line_cost,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                <span className="text-muted-foreground">
                                    {prep.totals.short_lines} line
                                    {prep.totals.short_lines === 1
                                        ? ''
                                        : 's'}{' '}
                                    short · buy KSh{' '}
                                    {formatMoney(prep.totals.shortfall_cost)}
                                </span>
                                <span className="font-semibold text-foreground">
                                    Prep cost KSh{' '}
                                    {formatMoney(prep.totals.need_cost)}
                                </span>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onOpenChange={(open) => {
                    if (!open) setDeleteTarget(null);
                }}
                title="Delete dish?"
                confirmLabel="Delete dish"
                description={
                    <span>
                        Delete{' '}
                        <span className="font-semibold text-foreground">
                            {deleteTarget?.name}
                        </span>
                        ? Dishes already sold keep their history and cannot be
                        deleted.
                    </span>
                }
                onConfirm={handleDelete}
            />
        </AppLayout>
    );
}
