import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import { route } from 'ziggy-js';

import { toast } from '@/components/custom-toast';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/inline-alert';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Textarea } from '@/components/ui/textarea';
import { QUANTITY_STEP } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import {
    ArrowLeft,
    Building2,
    CheckCircle2,
    Circle,
    Mail,
    MapPin,
    Phone,
    Plus,
    Save,
    Trash2,
    Truck,
    User,
} from 'lucide-react';

interface SupplierLookup {
    id: number;
    name: string;
    contact_person: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
}

interface BranchLookup {
    id: number;
    name: string;
    type: string;
}

interface ProductLookup {
    id: number;
    name: string;
    sku: string | null;
    buying_price: number;
}

interface Props {
    lookupData: {
        suppliers: SupplierLookup[];
        branches: BranchLookup[];
        products: ProductLookup[];
    };
    defaults: {
        branch_id: number | null;
        order_date: string;
    };
}

interface BuilderLine {
    key: number;
    product_id: string | number;
    quantity: string | number;
    cost: string | number;
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Procurement', href: '/purchase-orders' },
    { title: 'New order', href: '/purchase-orders/create' },
];

const inputClass =
    'h-11 w-full rounded-lg border border-border bg-card px-3 text-[13px] text-foreground shadow-none outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-primary/30';

const labelClass =
    'text-[11px] font-semibold tracking-wide text-muted-foreground uppercase';

const formatMoney = (value: number) =>
    `KSh ${Number(value ?? 0).toLocaleString('en-KE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

export default function Create({ lookupData, defaults }: Props) {
    const { suppliers, branches, products } = lookupData;

    const form = useForm<{
        supplier_id: string | number;
        branch_id: string | number;
        order_date: string;
        expected_delivery_date: string;
        notes: string;
        items: BuilderLine[];
    }>({
        supplier_id: '',
        branch_id: defaults.branch_id ?? '',
        order_date: defaults.order_date,
        expected_delivery_date: '',
        notes: '',
        items: [{ key: 1, product_id: '', quantity: 1, cost: '' }],
    });

    const [attempted, setAttempted] = useState(false);

    const supplierOptions = useMemo(
        () => suppliers.map((s) => ({ label: s.name, value: s.id })),
        [suppliers],
    );
    const branchOptions = useMemo(
        () => branches.map((s) => ({ label: s.name, value: s.id })),
        [branches],
    );
    const productOptions = useMemo(
        () =>
            products.map((p) => ({
                label: p.sku ? `${p.name} · ${p.sku}` : p.name,
                value: p.id,
            })),
        [products],
    );

    const selectedSupplier = suppliers.find(
        (s) => String(s.id) === String(form.data.supplier_id),
    );

    const lineTotal = (line: BuilderLine) =>
        Number(line.quantity || 0) * Number(line.cost || 0);

    const subtotal = form.data.items.reduce(
        (sum, line) => sum + lineTotal(line),
        0,
    );
    const totalUnits = form.data.items.reduce(
        (sum, line) => sum + Number(line.quantity || 0),
        0,
    );
    const completeLines = form.data.items.filter(
        (line) =>
            line.product_id !== '' &&
            Number(line.quantity) > 0 &&
            line.cost !== '',
    );

    const updateLine = (key: number, patch: Partial<BuilderLine>) => {
        form.setData(
            'items',
            form.data.items.map((line) =>
                line.key === key ? { ...line, ...patch } : line,
            ),
        );
    };

    const addLine = () => {
        form.setData('items', [
            ...form.data.items,
            { key: Date.now(), product_id: '', quantity: 1, cost: '' },
        ]);
    };

    const removeLine = (key: number) => {
        form.setData(
            'items',
            form.data.items.filter((line) => line.key !== key),
        );
    };

    const pickProduct = (key: number, productId: string | number) => {
        const product = products.find(
            (p) => String(p.id) === String(productId),
        );
        updateLine(key, {
            product_id: productId,
            cost: product ? Number(product.buying_price) : '',
        });
    };

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        setAttempted(true);

        if (!form.data.supplier_id) {
            toast.error('Choose a supplier for this order.');
            return;
        }
        if (!form.data.branch_id) {
            toast.error('Choose the branch that will receive the stock.');
            return;
        }
        if (form.data.items.length === 0) {
            toast.error('Add at least one line item.');
            return;
        }
        if (completeLines.length !== form.data.items.length) {
            toast.error('Every line needs a product, quantity and unit cost.');
            return;
        }

        form.post(route('purchase-orders.store'), {
            onError: (errors) => {
                toast.error(
                    (Object.values(errors)[0] as string) ||
                        'Could not save the purchase order.',
                );
            },
        });
    };

    const checklist = [
        {
            label: 'Supplier selected',
            done: Boolean(form.data.supplier_id),
        },
        {
            label: 'Destination branch selected',
            done: Boolean(form.data.branch_id),
        },
        {
            label: 'At least one complete line item',
            done: completeLines.length > 0,
        },
        {
            label:
                form.data.expected_delivery_date === ''
                    ? 'Expected delivery (optional)'
                    : 'Expected delivery set',
            done: Boolean(form.data.expected_delivery_date),
        },
    ];

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="New purchase order" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="New purchase order"
                    description="Build the order, check the totals and save it as a draft before sending it to the supplier."
                    crumbs={breadcrumbs}
                    actions={
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 rounded-lg"
                                onClick={() =>
                                    router.get(route('purchase-orders.index'))
                                }
                            >
                                <ArrowLeft size={15} className="mr-1.5" />
                                Discard
                            </Button>
                            <Button
                                type="submit"
                                form="po-builder-form"
                                disabled={form.processing}
                                className="h-10 rounded-lg bg-primary px-4 font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-70"
                            >
                                <Save size={15} className="mr-1.5" />
                                {form.processing ? 'Saving…' : 'Save draft'}
                            </Button>
                        </>
                    }
                />

                <form
                    id="po-builder-form"
                    onSubmit={handleSubmit}
                    className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
                >
                    <div className="min-w-0 space-y-5">
                        {/* Supplier */}
                        <section className="rounded-xl border border-border bg-card p-5">
                            <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Truck size={15} />
                                </span>
                                <div>
                                    <h2 className="text-[14px] font-semibold tracking-tight text-foreground">
                                        Supplier
                                    </h2>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Who is fulfilling this order?
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4">
                                <label className={labelClass}>Supplier</label>
                                <div className="mt-2">
                                    <SearchableSelect
                                        options={supplierOptions}
                                        value={form.data.supplier_id}
                                        onChange={(value) =>
                                            form.setData('supplier_id', value)
                                        }
                                        placeholder="Search and choose a supplier"
                                        className="h-11 justify-between rounded-lg border-border bg-card text-[13px] font-normal shadow-none"
                                    />
                                </div>
                                {attempted && !form.data.supplier_id && (
                                    <p className="mt-1.5 text-[11.5px] text-destructive">
                                        Choose a supplier to continue.
                                    </p>
                                )}
                                {form.errors.supplier_id && (
                                    <p className="mt-1.5 text-[11.5px] text-destructive">
                                        {form.errors.supplier_id}
                                    </p>
                                )}
                            </div>

                            {selectedSupplier && (
                                <div className="mt-4 grid gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-[12px] sm:grid-cols-2">
                                    {selectedSupplier.contact_person && (
                                        <div className="flex items-center gap-2 text-muted-foreground">
                                            <User size={13} />
                                            <span className="text-foreground">
                                                {
                                                    selectedSupplier.contact_person
                                                }
                                            </span>
                                        </div>
                                    )}
                                    {selectedSupplier.phone && (
                                        <div className="flex items-center gap-2 text-muted-foreground">
                                            <Phone size={13} />
                                            <span className="text-foreground">
                                                {selectedSupplier.phone}
                                            </span>
                                        </div>
                                    )}
                                    {selectedSupplier.email && (
                                        <div className="flex items-center gap-2 text-muted-foreground">
                                            <Mail size={13} />
                                            <span className="truncate text-foreground">
                                                {selectedSupplier.email}
                                            </span>
                                        </div>
                                    )}
                                    {selectedSupplier.address && (
                                        <div className="flex items-start gap-2 text-muted-foreground sm:col-span-2">
                                            <MapPin
                                                size={13}
                                                className="mt-0.5 shrink-0"
                                            />
                                            <span className="text-foreground">
                                                {selectedSupplier.address}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}
                        </section>

                        {/* Delivery */}
                        <section className="rounded-xl border border-border bg-card p-5">
                            <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Building2 size={15} />
                                </span>
                                <div>
                                    <h2 className="text-[14px] font-semibold tracking-tight text-foreground">
                                        Delivery
                                    </h2>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Where and when the stock should land.
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4 grid gap-4 sm:grid-cols-3">
                                <div className="sm:col-span-1">
                                    <label className={labelClass}>
                                        Destination branch
                                    </label>
                                    <div className="mt-2">
                                        <SearchableSelect
                                            options={branchOptions}
                                            value={form.data.branch_id}
                                            onChange={(value) =>
                                                form.setData('branch_id', value)
                                            }
                                            placeholder="Choose a branch"
                                            className="h-11 justify-between rounded-lg border-border bg-card text-[13px] font-normal shadow-none"
                                        />
                                    </div>
                                    {attempted && !form.data.branch_id && (
                                        <p className="mt-1.5 text-[11.5px] text-destructive">
                                            Choose the receiving branch.
                                        </p>
                                    )}
                                    {form.errors.branch_id && (
                                        <p className="mt-1.5 text-[11.5px] text-destructive">
                                            {form.errors.branch_id}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <label className={labelClass}>
                                        Order date
                                    </label>
                                    <input
                                        type="date"
                                        value={form.data.order_date}
                                        onChange={(e) =>
                                            form.setData(
                                                'order_date',
                                                e.target.value,
                                            )
                                        }
                                        className={`${inputClass} mt-2`}
                                    />
                                    {form.errors.order_date && (
                                        <p className="mt-1.5 text-[11.5px] text-destructive">
                                            {form.errors.order_date}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <label className={labelClass}>
                                        Expected delivery
                                    </label>
                                    <input
                                        type="date"
                                        min={form.data.order_date || undefined}
                                        value={form.data.expected_delivery_date}
                                        onChange={(e) =>
                                            form.setData(
                                                'expected_delivery_date',
                                                e.target.value,
                                            )
                                        }
                                        className={`${inputClass} mt-2`}
                                    />
                                    {form.errors.expected_delivery_date && (
                                        <p className="mt-1.5 text-[11.5px] text-destructive">
                                            {form.errors.expected_delivery_date}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </section>

                        {/* Line items */}
                        <section className="rounded-xl border border-border bg-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
                                <div>
                                    <h2 className="text-[14px] font-semibold tracking-tight text-foreground">
                                        Line items
                                    </h2>
                                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                        {form.data.items.length} line
                                        {form.data.items.length === 1
                                            ? ''
                                            : 's'}{' '}
                                        · {totalUnits} unit
                                        {totalUnits === 1 ? '' : 's'}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={addLine}
                                    className="h-9 rounded-lg border-border px-3 text-[12px] font-medium shadow-none"
                                >
                                    <Plus size={14} className="mr-1.5" />
                                    Add line
                                </Button>
                            </div>

                            {form.data.items.length === 0 ? (
                                <div className="m-4 rounded-lg border border-dashed border-border bg-secondary/30 px-4 py-8 text-center">
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        No line items yet
                                    </p>
                                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                                        Add at least one product to continue.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={addLine}
                                        className="mt-3 h-9 rounded-lg text-[12px]"
                                    >
                                        <Plus size={14} className="mr-1.5" />
                                        Add line
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    <div className="hidden gap-3 border-b border-border bg-secondary/60 px-4 py-2 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase sm:grid sm:grid-cols-[minmax(0,1fr)_88px_120px_104px_32px]">
                                        <span>Product</span>
                                        <span className="text-right">Qty</span>
                                        <span className="text-right">
                                            Unit cost
                                        </span>
                                        <span className="text-right">
                                            Line total
                                        </span>
                                        <span />
                                    </div>
                                    <div className="divide-y divide-border">
                                        {form.data.items.map((line) => (
                                            <div
                                                key={line.key}
                                                className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_88px_120px_104px_32px] sm:items-center sm:gap-3"
                                            >
                                                <div className="min-w-0">
                                                    <SearchableSelect
                                                        options={productOptions}
                                                        value={line.product_id}
                                                        onChange={(value) =>
                                                            pickProduct(
                                                                line.key,
                                                                value,
                                                            )
                                                        }
                                                        placeholder="Search product"
                                                        className="h-10 justify-between rounded-lg border-border bg-card text-[12.5px] font-normal shadow-none"
                                                    />
                                                </div>
                                                <div className="flex items-center gap-2 sm:contents">
                                                    <input
                                                        type="number"
                                                        min={QUANTITY_STEP}
                                                        step={QUANTITY_STEP}
                                                        aria-label="Quantity"
                                                        placeholder="Qty"
                                                        value={line.quantity}
                                                        onChange={(e) =>
                                                            updateLine(
                                                                line.key,
                                                                {
                                                                    quantity:
                                                                        e.target
                                                                            .value,
                                                                },
                                                            )
                                                        }
                                                        className={`${inputClass} h-10 flex-1 text-right tabular sm:flex-none`}
                                                    />
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        step="0.01"
                                                        aria-label="Unit cost"
                                                        placeholder="Unit cost"
                                                        value={line.cost}
                                                        onChange={(e) =>
                                                            updateLine(
                                                                line.key,
                                                                {
                                                                    cost: e
                                                                        .target
                                                                        .value,
                                                                },
                                                            )
                                                        }
                                                        className={`${inputClass} h-10 flex-1 text-right tabular sm:flex-none`}
                                                    />
                                                    <span className="min-w-[92px] text-right text-[12.5px] font-medium text-foreground tabular">
                                                        {formatMoney(
                                                            lineTotal(line),
                                                        )}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            removeLine(line.key)
                                                        }
                                                        aria-label="Remove line"
                                                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}

                            {attempted &&
                                form.data.items.length > 0 &&
                                completeLines.length !==
                                    form.data.items.length && (
                                    <div className="px-4 pb-4">
                                        <InlineAlert
                                            tone="warning"
                                            title="Some lines are incomplete"
                                            description="Every line needs a product, a quantity above zero and a unit cost before the order can be saved."
                                        />
                                    </div>
                                )}
                        </section>

                        {/* Notes */}
                        <section className="rounded-xl border border-border bg-card p-5">
                            <label className={labelClass}>
                                Notes for the supplier
                            </label>
                            <Textarea
                                value={form.data.notes}
                                onChange={(e) =>
                                    form.setData('notes', e.target.value)
                                }
                                rows={3}
                                placeholder="Delivery instructions, reference numbers, or anything the supplier should know."
                                className="mt-2 rounded-lg border-border bg-card text-[13px] shadow-none focus-visible:ring-primary/30"
                            />
                            {form.errors.notes && (
                                <p className="mt-1.5 text-[11.5px] text-destructive">
                                    {form.errors.notes}
                                </p>
                            )}
                        </section>
                    </div>

                    {/* Right rail */}
                    <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
                        <section className="rounded-xl border border-border bg-card p-5">
                            <h2 className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Order summary
                            </h2>
                            <div className="mt-3 space-y-2 border-y border-border py-3 text-[12.5px]">
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Line items
                                    </span>
                                    <span className="font-medium text-foreground tabular">
                                        {form.data.items.length}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Total units
                                    </span>
                                    <span className="font-medium text-foreground tabular">
                                        {totalUnits}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Subtotal
                                    </span>
                                    <span className="font-medium text-foreground tabular">
                                        {formatMoney(subtotal)}
                                    </span>
                                </div>
                            </div>
                            <div className="mt-3 flex items-baseline justify-between">
                                <span className="text-[12.5px] text-muted-foreground">
                                    Order total
                                </span>
                                <span className="text-[19px] font-semibold tracking-tight text-foreground tabular">
                                    {formatMoney(subtotal)}
                                </span>
                            </div>
                        </section>

                        <section className="rounded-xl border border-border bg-card p-5">
                            <h2 className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Before you save
                            </h2>
                            <ul className="mt-3 space-y-2.5">
                                {checklist.map((item) => (
                                    <li
                                        key={item.label}
                                        className="flex items-center gap-2 text-[12px]"
                                    >
                                        {item.done ? (
                                            <CheckCircle2
                                                size={15}
                                                className="shrink-0 text-primary"
                                            />
                                        ) : (
                                            <Circle
                                                size={15}
                                                className="shrink-0 text-muted-foreground/50"
                                            />
                                        )}
                                        <span
                                            className={
                                                item.done
                                                    ? 'text-foreground'
                                                    : 'text-muted-foreground'
                                            }
                                        >
                                            {item.label}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        <section className="rounded-xl border border-dashed border-border bg-secondary/30 p-4 text-[11.5px] leading-relaxed text-muted-foreground">
                            Orders are saved as drafts. Once the supplier
                            confirms, mark the order as ordered from the
                            procurement register so receiving can start.
                        </section>

                        <div className="space-y-2">
                            <Button
                                type="submit"
                                disabled={form.processing}
                                className="h-10 w-full rounded-lg bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-70"
                            >
                                <Save size={15} className="mr-1.5" />
                                {form.processing ? 'Saving…' : 'Save draft'}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                    router.get(route('purchase-orders.index'))
                                }
                                className="h-10 w-full rounded-lg"
                            >
                                Discard
                            </Button>
                        </div>
                    </aside>
                </form>
            </div>
        </AppLayout>
    );
}
