import ComplexTable, {
    type ActionConfig,
    type TableColumn,
} from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { PageHeader } from '@/components/page-header';
import {
    ServiceWizard,
    type ServiceForm,
    type ServiceStockItem,
} from '@/components/service-wizard';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Button } from '@/components/ui/button';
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
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    CircleDollarSign,
    Eye,
    FolderTree,
    Pencil,
    Search,
    Trash,
    Wand2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface ServiceRow {
    id: number;
    name: string;
    sku: string | null;
    category: string;
    category_id: number;
    retail_price: number;
    service_cost: number | null;
    is_active: boolean;
    main_image: string | null;
    multi_images: string[];
    description: string | null;
    has_bom: boolean;
    components: Array<{
        product_id: number;
        name: string | null;
        quantity: number;
        unit: string | null;
        is_addon: boolean;
    }>;
    updated_at: string;
}

interface PaginationShape {
    data: ServiceRow[];
    total: number;
    from: number;
    to: number;
    links: Array<{ url: string | null; label: string; active: boolean }>;
    [key: string]: unknown;
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/products' },
    { title: 'Services', href: '/services' },
];

const columns: TableColumn<ServiceRow>[] = [
    {
        label: 'Service',
        key: 'name',
        type: 'identity',
        subKey: 'sku',
        imageKey: 'main_image',
        className: 'min-w-[220px]',
    },
    {
        label: 'Category',
        key: 'category',
        className: 'hidden w-36 truncate text-muted-foreground md:table-cell',
    },
    {
        label: 'Price',
        key: 'retail_price',
        type: 'currency',
        className: 'w-28 text-right font-semibold text-success',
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
        className: 'hidden w-32 text-center xl:table-cell',
    },
    { label: 'Actions', key: 'actions', isAction: true, className: 'w-14' },
];

const actions: ActionConfig[] = [
    { label: 'View', icon: Eye, permission: 'view-product' },
    { label: 'Edit', icon: Pencil, permission: 'edit-product' },
    { label: 'Delete', icon: Trash, permission: 'delete-product' },
];

export default function ServicesIndex({
    products,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    recipeOptions,
    stats,
}: {
    products: PaginationShape;
    filters: { search?: string; status?: string };
    totalCount: number;
    filteredCount: number;
    lookupData: {
        categories: Array<{ id: number; name: string }>;
        branches: Array<{ id: number; name: string }>;
    };
    recipeOptions: Array<ServiceStockItem & { type?: string }>;
    stats: {
        total: number;
        active: number;
        categories: number;
        avg_price: number;
    };
}) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [search, setSearch] = useState(filters.search ?? '');
    const [status, setStatus] = useState(filters.status ?? '');
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selected, setSelected] = useState<ServiceRow | null>(null);
    const [mainImagePreview, setMainImagePreview] = useState<string | null>(
        null,
    );
    const [deleteTarget, setDeleteTarget] = useState<ServiceRow | null>(null);

    const stockItems = recipeOptions
        .filter((item) => !item.type || item.type === 'goods')
        .map(({ id, name, unit, cost }) => ({ id, name, unit, cost }));

    const form = useForm<ServiceForm>({
        name: '',
        category_id: '',
        description: '',
        retail_price: 0,
        service_cost: 0,
        is_active: true,
        new_main_image: null,
        main_image_cleared: false,
        item_type: 'service',
        has_bom: false,
        supplier_ids: [],
        components: [],
        _method: 'POST',
    });

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const go = (overrides: Record<string, string>) => {
        const query: Record<string, string> = {
            ...(search ? { search } : {}),
            ...(status ? { status } : {}),
            ...overrides,
        };
        Object.keys(query).forEach((key) => {
            if (!query[key]) delete query[key];
        });
        router.get(route('services.index'), query, {
            preserveState: true,
            replace: true,
        });
    };

    const openRecord = (nextMode: 'view' | 'edit', row: ServiceRow) => {
        setMode(nextMode);
        setSelected(row);
        setMainImagePreview(row.main_image);
        form.setData({
            name: row.name,
            category_id: String(row.category_id ?? ''),
            description: row.description ?? '',
            retail_price: row.retail_price,
            service_cost: row.service_cost ?? 0,
            is_active: row.is_active,
            new_main_image: null,
            main_image_cleared: false,
            item_type: 'service',
            has_bom: row.has_bom,
            supplier_ids: [],
            components: (row.components ?? [])
                .filter((component) => !component.is_addon)
                .map((component) => ({
                    product_id: component.product_id,
                    quantity: component.quantity,
                    name: component.name ?? undefined,
                    unit: component.unit,
                    cost:
                        stockItems.find(
                            (item) =>
                                Number(item.id) ===
                                Number(component.product_id),
                        )?.cost ?? 0,
                })),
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

    const activeFilters = Boolean(search || status);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Services" />
            <div className="flex flex-col gap-4 p-4 sm:p-6">
                <PageHeader
                    title="Services"
                    count={totalCount}
                    countLabel="services"
                    crumbs={breadcrumbs}
                    description="Work you sell without holding the item for sale — labour, repairs, treatments and consulting. Services need no brand, supplier or barcode, and can optionally deduct goods you stock when the job uses them."
                    actions={
                        <ServiceWizard
                            key={
                                selected
                                    ? `service-${selected.id}`
                                    : 'service-new'
                            }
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
                            stockItems={stockItems}
                            addButton={{
                                label: 'Add service',
                                permission: 'create-product',
                                icon: Wand2,
                            }}
                            mainImagePreview={mainImagePreview}
                            existingMainImage={selected?.main_image ?? null}
                        />
                    }
                />

                <StatStrip columns={4}>
                    <StatCard
                        label="Services"
                        value={stats.total.toLocaleString()}
                        hint="On the catalogue"
                        icon={Wand2}
                    />
                    <StatCard
                        label="Active"
                        value={stats.active.toLocaleString()}
                        hint="Sellable now"
                        icon={Eye}
                    />
                    <StatCard
                        label="Categories"
                        value={stats.categories.toLocaleString()}
                        hint="Grouping services"
                        icon={FolderTree}
                    />
                    <StatCard
                        label="Average price"
                        value={`KSh ${formatMoney(stats.avg_price ?? 0)}`}
                        hint="Across services"
                        icon={CircleDollarSign}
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
                            onChange={(event) => setSearch(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') go({});
                            }}
                            placeholder="Search services by name or category"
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
                            <SelectItem value="all">Any status</SelectItem>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="inactive">Inactive</SelectItem>
                        </SelectContent>
                    </Select>
                    {activeFilters && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setSearch('');
                                setStatus('');
                                router.get(route('services.index'));
                            }}
                        >
                            Clear
                        </Button>
                    )}
                </div>

                <ComplexTable<ServiceRow>
                    moduleName="Service"
                    columns={columns}
                    actions={actions}
                    data={products.data}
                    from={products.from}
                    onView={(row: ServiceRow) => openRecord('view', row)}
                    onRowClick={(row: ServiceRow) => openRecord('view', row)}
                    onEdit={(row: ServiceRow) => openRecord('edit', row)}
                    onDelete={(row: ServiceRow) => setDeleteTarget(row)}
                    isModal
                    compact
                    tableMinWidth="min-w-0"
                    showIndex={false}
                    filtered={activeFilters}
                    onClearFilters={() => {
                        setSearch('');
                        setStatus('');
                        router.get(route('services.index'));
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
            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onOpenChange={(open) => {
                    if (!open) setDeleteTarget(null);
                }}
                title="Delete service?"
                confirmLabel="Delete service"
                description={
                    <span>
                        Delete{' '}
                        <span className="font-semibold text-foreground">
                            {deleteTarget?.name}
                        </span>
                        ? Services already used on sales keep their history and
                        cannot be deleted.
                    </span>
                }
                onConfirm={handleDelete}
            />
        </AppLayout>
    );
}
