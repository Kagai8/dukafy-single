import { toast } from '@/components/custom-toast';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    Check,
    ImagePlus,
    Plus,
    Trash2,
    Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface ServiceComponentLine {
    product_id: number;
    quantity: number | string;
    name?: string;
    unit?: string | null;
    cost?: number;
}

export interface ServiceForm {
    name: string;
    category_id: string;
    description: string;
    retail_price: number | string;
    service_cost: number | string;
    is_active: boolean;
    new_main_image: File | null;
    main_image_cleared: boolean;
    item_type: string;
    has_bom: boolean;
    supplier_ids: number[];
    components: ServiceComponentLine[];
    _method: string;
}

export interface ServiceStockItem {
    id: number;
    name: string;
    unit: string | null;
    cost: number;
}

interface Lookup {
    id: number;
    name: string;
}

const STEPS = [
    { title: 'Details', hint: 'What you sell' },
    { title: 'Photo', hint: 'Optional visual' },
    { title: 'Stock', hint: 'Goods or outside' },
    { title: 'Pricing', hint: 'Charge and cost' },
    { title: 'Review', hint: 'Confirm and save' },
] as const;

function Field({
    label,
    required,
    hint,
    error,
    children,
    className,
}: {
    label: string;
    required?: boolean;
    hint?: string;
    error?: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={`grid gap-1.5 ${className ?? ''}`}>
            <Label className="text-[12.5px] font-medium text-foreground">
                {label}
                {required && <span className="ml-0.5 text-destructive">*</span>}
            </Label>
            {children}
            {hint && !error && (
                <p className="text-[11px] leading-snug text-muted-foreground">
                    {hint}
                </p>
            )}
            <InputError message={error} />
        </div>
    );
}

const money = (value: number) =>
    new Intl.NumberFormat('en-KE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0);

export function ServiceWizard({
    open,
    onOpenChange,
    mode,
    data,
    setData,
    errors = {},
    processing = false,
    onSubmit,
    lookupData,
    stockItems = [],
    addButton,
    mainImagePreview,
    existingMainImage,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: 'create' | 'view' | 'edit';
    data: ServiceForm;
    setData: (key: string, value: unknown) => void;
    errors?: Record<string, string>;
    processing?: boolean;
    onSubmit: (event: React.FormEvent) => void;
    lookupData: { categories: Lookup[] };
    stockItems?: ServiceStockItem[];
    addButton?: {
        label: string;
        permission?: string;
        icon?: React.ComponentType<{ className?: string }>;
        variant?: string;
        className?: string;
    };
    mainImagePreview: string | null;
    existingMainImage: string | null;
}) {
    const { auth } = usePage<{ auth: { permissions: string[] } }>().props;
    const permissions = auth.permissions ?? [];
    const [step, setStep] = useState(0);
    const [touched, setTouched] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [stockPick, setStockPick] = useState('');
    const [stockQty, setStockQty] = useState('');
    const [stockError, setStockError] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const reviewEnteredAt = useRef(0);

    useEffect(() => {
        if (open) {
            setStep(mode === 'view' ? STEPS.length - 1 : 0);
            setTouched(false);
            setPreview(null);
            setStockPick('');
            setStockQty('');
            setStockError(null);
            reviewEnteredAt.current = 0;
        }
    }, [open, mode]);

    const lastStep = STEPS.length - 1;

    useEffect(() => {
        if (step === lastStep) reviewEnteredAt.current = Date.now();
    }, [step, lastStep]);

    const readOnly = mode === 'view';
    const disabled = processing || readOnly;
    const retail = Number(data.retail_price) || 0;
    const cost = Number(data.service_cost) || 0;
    const materialLines = Array.isArray(data.components) ? data.components : [];
    const materialCost = materialLines.reduce((sum, line) => {
        const item = stockItems.find(
            (row) => Number(row.id) === Number(line.product_id),
        );
        const unitCost = Number(line.cost ?? item?.cost ?? 0);

        return sum + unitCost * (Number(line.quantity) || 0);
    }, 0);
    const stockCost = data.has_bom ? materialCost : 0;
    const totalCost = cost + stockCost;
    const margin =
        retail > 0
            ? Math.round(((retail - totalCost) / retail) * 1000) / 10
            : null;
    const pickedStock = stockItems.find(
        (row) => String(row.id) === String(stockPick),
    );

    const detailsComplete = Boolean(
        String(data.name ?? '').trim() && data.category_id,
    );
    const stockComplete = !data.has_bom || materialLines.length > 0;
    const pricingComplete = retail > 0;

    const localErrors = useMemo(() => {
        if (!touched) return {} as Record<string, string>;
        const next: Record<string, string> = {};
        if (step === 0) {
            if (!String(data.name ?? '').trim())
                next.name = 'Service name is required.';
            if (!data.category_id) next.category_id = 'Choose a category.';
        }
        if (step === 2 && data.has_bom && materialLines.length === 0)
            next.components =
                'Add at least one stocked product, or switch stock use off.';
        if (step === 3 && retail <= 0)
            next.retail_price = 'Selling price must be greater than 0.';
        return next;
    }, [
        touched,
        step,
        data.name,
        data.category_id,
        retail,
        data.has_bom,
        materialLines.length,
    ]);

    const fieldError = (key: string) => localErrors[key] ?? errors[key];

    const pickImage = (file: File | null) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            toast.error('Choose an image file.');
            return;
        }
        setData('new_main_image', file);
        setData('main_image_cleared', false);
        setPreview(URL.createObjectURL(file));
    };

    const removeImage = () => {
        setData('new_main_image', null);
        setData('main_image_cleared', true);
        setPreview(null);
        if (fileRef.current) fileRef.current.value = '';
    };

    const goNext = () => {
        setTouched(true);
        if (step === 0 && !detailsComplete) return;
        if (step === 2 && !stockComplete) return;
        if (step === 3 && !pricingComplete) return;
        setTouched(false);
        setStep((current) => Math.min(current + 1, STEPS.length - 1));
    };

    // Save only from Review; Enter on an earlier step advances instead of
    // posting the service half-filled.
    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (readOnly) return;

        if (step !== lastStep) {
            goNext();
            return;
        }

        setTouched(true);
        if (!detailsComplete) {
            setStep(0);
            return;
        }
        if (!stockComplete) {
            setStep(2);
            return;
        }
        if (!pricingComplete) {
            setStep(3);
            return;
        }
        if (Date.now() - reviewEnteredAt.current < 500) return;
        onSubmit(event);
    };

    const toggleStockUse = (checked: boolean) => {
        setData('has_bom', checked);
        if (!checked) {
            setData('components', []);
            setStockPick('');
            setStockQty('');
            setStockError(null);
        }
    };

    const addStockLine = () => {
        if (!pickedStock) {
            setStockError('Choose a product from stock.');
            return;
        }

        const quantity = Number(stockQty);
        if (!Number.isFinite(quantity) || quantity <= 0) {
            setStockError('Enter how much one job uses.');
            return;
        }

        const others = materialLines.filter(
            (line) => Number(line.product_id) !== Number(pickedStock.id),
        );

        setData('components', [
            ...others,
            {
                product_id: pickedStock.id,
                quantity,
                name: pickedStock.name,
                unit: pickedStock.unit,
                cost: pickedStock.cost,
            },
        ]);
        setStockPick('');
        setStockQty('');
        setStockError(null);
    };

    const removeStockLine = (productId: number) => {
        setData(
            'components',
            materialLines.filter(
                (line) => Number(line.product_id) !== Number(productId),
            ),
        );
    };

    const title =
        mode === 'edit'
            ? 'Edit service'
            : readOnly
              ? 'Service details'
              : 'New service';
    const shownImage = preview ?? mainImagePreview ?? existingMainImage;

    return (
        <Dialog open={open} onOpenChange={onOpenChange} modal>
            {addButton &&
                (addButton.permission
                    ? hasPermission(permissions, [addButton.permission])
                    : true) && (
                    <DialogTrigger asChild>
                        <Button
                            type="button"
                            variant={(addButton.variant as never) ?? 'default'}
                            className={addButton.className}
                        >
                            {addButton.icon ? (
                                <addButton.icon className="me-2" />
                            ) : (
                                <Wand2 className="me-2" size={16} />
                            )}
                            {addButton.label}
                        </Button>
                    </DialogTrigger>
                )}

            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[820px]">
                <div className="border-b border-border px-5 pt-5 pr-12 pb-4 sm:px-7 sm:pt-6">
                    <DialogTitle className="text-[22px] leading-tight font-semibold tracking-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[13px]">
                        {mode === 'edit'
                            ? 'Update the work you sell and save your changes.'
                            : readOnly
                              ? 'Read-only view of this service.'
                              : 'Labour, repairs, treatments and other work. Choose whether the job uses goods you stock.'}
                    </DialogDescription>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-5 py-3.5 sm:px-7">
                    {STEPS.map((item, index) => {
                        const active = index === step;
                        const done = index < step;
                        return (
                            <div
                                key={item.title}
                                className="flex min-w-0 flex-1 items-center gap-2"
                            >
                                <button
                                    type="button"
                                    onClick={() => {
                                        setTouched(false);
                                        setStep(index);
                                    }}
                                    className="flex min-w-0 items-center gap-2 text-left"
                                >
                                    <span
                                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                                            active
                                                ? 'bg-primary text-primary-foreground'
                                                : done
                                                  ? 'bg-success/15 text-success'
                                                  : 'border border-border text-muted-foreground'
                                        }`}
                                    >
                                        {done ? <Check size={13} /> : index + 1}
                                    </span>
                                    <span className="hidden min-w-0 flex-col sm:flex">
                                        <span
                                            className={`truncate text-[12.5px] font-semibold ${active ? 'text-foreground' : 'text-muted-foreground'}`}
                                        >
                                            {item.title}
                                        </span>
                                        <span className="truncate text-[10.5px] text-muted-foreground">
                                            {index === STEPS.length - 1
                                                ? readOnly
                                                    ? 'Full record'
                                                    : 'Confirm and save'
                                                : item.hint}
                                        </span>
                                    </span>
                                </button>
                                {index < STEPS.length - 1 && (
                                    <span className="hidden h-px flex-1 bg-border sm:block" />
                                )}
                            </div>
                        );
                    })}
                </div>

                <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 flex-1 flex-col"
                >
                    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
                        {step === 0 && (
                            <section className="grid gap-4 sm:grid-cols-2">
                                <Field
                                    label="Service name"
                                    required
                                    error={fieldError('name')}
                                    className="sm:col-span-2"
                                >
                                    <Input
                                        value={data.name ?? ''}
                                        onChange={(event) =>
                                            setData('name', event.target.value)
                                        }
                                        placeholder="e.g. Brake pad replacement"
                                        autoFocus
                                        disabled={disabled}
                                        aria-invalid={!!fieldError('name')}
                                        className="h-11"
                                    />
                                </Field>
                                <Field
                                    label="Category"
                                    required
                                    hint="Group related services, e.g. Repairs, Consulting, Salon."
                                    error={fieldError('category_id')}
                                >
                                    <Select
                                        value={String(data.category_id ?? '')}
                                        onValueChange={(value) =>
                                            setData('category_id', value)
                                        }
                                        disabled={disabled}
                                    >
                                        <SelectTrigger className="h-11">
                                            <SelectValue placeholder="Choose a category" />
                                        </SelectTrigger>
                                        <SelectContent>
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
                                </Field>
                                <Field
                                    label="On the menu"
                                    hint="Inactive services stay in the catalogue but cannot be sold."
                                    className="sm:col-span-2"
                                >
                                    <div className="flex h-11 items-center justify-between rounded-lg border border-border bg-card px-3">
                                        <span className="text-[12.5px] text-muted-foreground">
                                            Sell this service at the POS and on
                                            invoices
                                        </span>
                                        <Switch
                                            checked={data.is_active}
                                            onCheckedChange={(checked) =>
                                                setData('is_active', checked)
                                            }
                                            disabled={disabled}
                                            aria-label="Service active"
                                        />
                                    </div>
                                </Field>
                                <Field
                                    label="Description"
                                    className="sm:col-span-2"
                                >
                                    <Textarea
                                        rows={4}
                                        value={data.description ?? ''}
                                        onChange={(event) =>
                                            setData(
                                                'description',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="What the work includes, turnaround time, anything the counter should know."
                                        disabled={disabled}
                                    />
                                </Field>
                            </section>
                        )}

                        {step === 1 && (
                            <section className="space-y-4">
                                <div>
                                    <h3 className="text-[15px] font-semibold text-foreground">
                                        Photo
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        Optional. A clear photo helps staff pick
                                        the right service.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-4">
                                    <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/30">
                                        {shownImage ? (
                                            <img
                                                src={shownImage}
                                                alt="Service"
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <ImagePlus
                                                size={26}
                                                className="text-muted-foreground"
                                            />
                                        )}
                                    </div>
                                    <div className="flex flex-col gap-2">
                                        <input
                                            ref={fileRef}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(event) =>
                                                pickImage(
                                                    event.target.files?.[0] ??
                                                        null,
                                                )
                                            }
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() =>
                                                fileRef.current?.click()
                                            }
                                            disabled={disabled}
                                        >
                                            <ImagePlus size={15} />
                                            {shownImage
                                                ? 'Replace photo'
                                                : 'Add photo'}
                                        </Button>
                                        {shownImage && !readOnly && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                className="text-destructive"
                                                onClick={removeImage}
                                                disabled={disabled}
                                            >
                                                <Trash2 size={15} />
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                <InputError message={errors.new_main_image} />
                            </section>
                        )}

                        {step === 2 && (
                            <section className="space-y-4">
                                <div>
                                    <h3 className="text-[15px] font-semibold text-foreground">
                                        Does this job use products from stock?
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        Hair dye, spare parts, cleaning
                                        chemicals — anything you already hold in
                                        inventory. Turn this on and the goods
                                        are deducted from the branch that rings
                                        up the job.
                                    </p>
                                </div>

                                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
                                    <div className="min-w-0">
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            Use products from our stock
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            {data.has_bom
                                                ? 'Stocked goods are deducted when the service is sold.'
                                                : 'Outside use — no stock is deducted for this service.'}
                                        </p>
                                    </div>
                                    <Switch
                                        checked={data.has_bom}
                                        onCheckedChange={toggleStockUse}
                                        disabled={disabled}
                                        aria-label="Use products from stock"
                                    />
                                </div>

                                {data.has_bom && (
                                    <>
                                        <div className="grid gap-2 sm:grid-cols-[1fr_150px_auto]">
                                            <Select
                                                value={stockPick}
                                                onValueChange={(value) => {
                                                    setStockPick(value);
                                                    setStockError(null);
                                                }}
                                                disabled={disabled}
                                            >
                                                <SelectTrigger className="h-10">
                                                    <SelectValue placeholder="Choose a stocked product" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {stockItems.map((item) => (
                                                        <SelectItem
                                                            key={item.id}
                                                            value={String(
                                                                item.id,
                                                            )}
                                                        >
                                                            {item.name}
                                                            {item.unit
                                                                ? ` · ${item.unit}`
                                                                : ''}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <div className="relative">
                                                <Input
                                                    type="number"
                                                    min={0.001}
                                                    step="any"
                                                    value={stockQty}
                                                    onChange={(event) => {
                                                        setStockQty(
                                                            event.target.value,
                                                        );
                                                        setStockError(null);
                                                    }}
                                                    placeholder="How much"
                                                    disabled={disabled}
                                                    className="h-10 pr-14"
                                                />
                                                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                                                    {pickedStock?.unit ??
                                                        'units'}
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="h-10"
                                                onClick={addStockLine}
                                                disabled={disabled}
                                            >
                                                <Plus size={14} />
                                                Add
                                            </Button>
                                        </div>

                                        {stockError && (
                                            <p className="text-[11px] text-destructive">
                                                {stockError}
                                            </p>
                                        )}

                                        <div className="overflow-hidden rounded-xl border border-border">
                                            {materialLines.length === 0 ? (
                                                <p className="px-4 py-6 text-center text-[12px] text-muted-foreground">
                                                    No products added yet. Add
                                                    everything one job uses.
                                                </p>
                                            ) : (
                                                <ul className="divide-y divide-border">
                                                    {materialLines.map(
                                                        (line, index) => {
                                                            const item =
                                                                stockItems.find(
                                                                    (row) =>
                                                                        Number(
                                                                            row.id,
                                                                        ) ===
                                                                        Number(
                                                                            line.product_id,
                                                                        ),
                                                                );
                                                            const unitCost =
                                                                Number(
                                                                    line.cost ??
                                                                        item?.cost ??
                                                                        0,
                                                                );
                                                            const lineCost =
                                                                unitCost *
                                                                (Number(
                                                                    line.quantity,
                                                                ) || 0);

                                                            return (
                                                                <li
                                                                    key={`${line.product_id}-${index}`}
                                                                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                                                            {line.name ??
                                                                                item?.name ??
                                                                                'Product'}
                                                                        </p>
                                                                        <p className="text-[11px] text-muted-foreground">
                                                                            {Number(
                                                                                line.quantity,
                                                                            )}{' '}
                                                                            {line.unit ??
                                                                                item?.unit ??
                                                                                ''}{' '}
                                                                            ×
                                                                            KSh{' '}
                                                                            {money(
                                                                                unitCost,
                                                                            )}
                                                                        </p>
                                                                    </div>
                                                                    <div className="flex items-center gap-3">
                                                                        <span className="text-[12.5px] font-semibold tabular">
                                                                            KSh{' '}
                                                                            {money(
                                                                                lineCost,
                                                                            )}
                                                                        </span>
                                                                        {!readOnly && (
                                                                            <Button
                                                                                type="button"
                                                                                variant="ghost"
                                                                                size="icon"
                                                                                className="h-7 w-7 text-destructive"
                                                                                onClick={() =>
                                                                                    removeStockLine(
                                                                                        line.product_id,
                                                                                    )
                                                                                }
                                                                                disabled={
                                                                                    disabled
                                                                                }
                                                                                aria-label={`Remove ${line.name ?? 'product'}`}
                                                                            >
                                                                                <Trash2
                                                                                    size={
                                                                                        14
                                                                                    }
                                                                                />
                                                                            </Button>
                                                                        )}
                                                                    </div>
                                                                </li>
                                                            );
                                                        },
                                                    )}
                                                </ul>
                                            )}
                                            <div className="flex items-center justify-between border-t border-border bg-muted/30 px-4 py-2.5 text-[12px]">
                                                <span className="text-muted-foreground">
                                                    Goods cost per job
                                                </span>
                                                <span className="font-semibold tabular">
                                                    KSh {money(materialCost)}
                                                </span>
                                            </div>
                                        </div>

                                        <InputError
                                            message={
                                                fieldError('components') ??
                                                Object.entries(errors).find(
                                                    ([key]) =>
                                                        key.startsWith(
                                                            'components.',
                                                        ),
                                                )?.[1]
                                            }
                                        />

                                        <p className="text-[11px] text-muted-foreground">
                                            Goods move from the selling branch
                                            and are restored if the job is
                                            returned. Quantities are in each
                                            product&apos;s stock unit.
                                        </p>
                                    </>
                                )}
                            </section>
                        )}

                        {step === 3 && (
                            <section className="grid gap-4 sm:grid-cols-2">
                                <Field
                                    label="Selling price"
                                    required
                                    hint="What the customer pays."
                                    error={fieldError('retail_price')}
                                >
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        value={data.retail_price}
                                        onChange={(event) =>
                                            setData(
                                                'retail_price',
                                                event.target.value,
                                            )
                                        }
                                        disabled={disabled}
                                        className="h-11"
                                    />
                                </Field>
                                <Field
                                    label="Service cost"
                                    hint="Your internal cost: labour, subcontractors and other overhead. Stocked goods are counted from the Stock step."
                                    error={fieldError('service_cost')}
                                >
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        value={data.service_cost}
                                        onChange={(event) =>
                                            setData(
                                                'service_cost',
                                                event.target.value,
                                            )
                                        }
                                        disabled={disabled}
                                        className="h-11"
                                    />
                                </Field>
                                <div className="rounded-xl border border-border bg-muted/30 p-4 sm:col-span-2">
                                    {data.has_bom && (
                                        <div className="mb-2 flex items-center justify-between text-[12px]">
                                            <span className="text-muted-foreground">
                                                Stocked goods at cost
                                            </span>
                                            <span className="font-semibold tabular">
                                                KSh {money(materialCost)}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between text-[12.5px]">
                                        <span className="text-muted-foreground">
                                            Margin at this price
                                        </span>
                                        <span
                                            className={`text-[15px] font-semibold ${
                                                margin === null
                                                    ? 'text-muted-foreground'
                                                    : margin < 30
                                                      ? 'text-destructive'
                                                      : 'text-success'
                                            }`}
                                        >
                                            {margin === null
                                                ? '—'
                                                : `${margin}%`}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                        Profit KSh{' '}
                                        {money(Math.max(retail - totalCost, 0))}{' '}
                                        per job after KSh {money(totalCost)} of
                                        cost. Below 30% is flagged as squeezed.
                                    </p>
                                </div>
                            </section>
                        )}

                        {step === 4 && (
                            <section className="space-y-3">
                                <h3 className="text-[15px] font-semibold text-foreground">
                                    Review
                                </h3>
                                <dl className="divide-y divide-border rounded-xl border border-border">
                                    {[
                                        ['Service', data.name || '—'],
                                        [
                                            'Category',
                                            lookupData.categories.find(
                                                (category) =>
                                                    String(category.id) ===
                                                    String(data.category_id),
                                            )?.name ?? '—',
                                        ],
                                        [
                                            'Stock',
                                            data.has_bom
                                                ? materialLines.length > 0
                                                    ? `${materialLines.length} product${materialLines.length === 1 ? '' : 's'} deducted per job`
                                                    : 'Stock use on — no products added yet'
                                                : 'Outside use — no stock deducted',
                                        ],
                                        [
                                            'Selling price',
                                            `KSh ${money(retail)}`,
                                        ],
                                        ['Service cost', `KSh ${money(cost)}`],
                                        ...(data.has_bom
                                            ? ([
                                                  [
                                                      'Goods at cost',
                                                      `KSh ${money(materialCost)}`,
                                                  ],
                                                  [
                                                      'Total cost',
                                                      `KSh ${money(totalCost)}`,
                                                  ],
                                              ] as [string, string][])
                                            : []),
                                        [
                                            'Margin',
                                            margin === null
                                                ? '—'
                                                : `${margin}%`,
                                        ],
                                        [
                                            'Status',
                                            data.is_active
                                                ? 'Active'
                                                : 'Inactive',
                                        ],
                                    ].map(([label, value]) => (
                                        <div
                                            key={label}
                                            className="flex items-center justify-between gap-4 px-4 py-2.5"
                                        >
                                            <dt className="text-[12px] text-muted-foreground">
                                                {label}
                                            </dt>
                                            <dd className="text-right text-[12.5px] font-medium text-foreground">
                                                {value}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                                {!readOnly && (
                                    <p className="text-[11.5px] text-muted-foreground">
                                        No barcode, supplier or shipping details
                                        are needed. Stocked goods are deducted
                                        only when the job is sold.
                                    </p>
                                )}
                            </section>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-4 sm:px-7">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            disabled={processing}
                        >
                            Cancel
                        </Button>
                        <div className="flex items-center gap-2">
                            {step > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        setStep((current) =>
                                            Math.max(current - 1, 0),
                                        )
                                    }
                                    disabled={processing}
                                >
                                    <ArrowLeft size={15} />
                                    Back
                                </Button>
                            )}
                            {step < STEPS.length - 1 && !readOnly ? (
                                <Button type="button" onClick={goNext}>
                                    Continue
                                    <ArrowRight size={15} />
                                </Button>
                            ) : (
                                !readOnly && (
                                    <Button type="submit" disabled={processing}>
                                        {processing
                                            ? 'Saving…'
                                            : mode === 'edit'
                                              ? 'Save service'
                                              : 'Create service'}
                                    </Button>
                                )
                            )}
                        </div>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
