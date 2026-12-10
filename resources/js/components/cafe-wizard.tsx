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
    ChefHat,
    ImagePlus,
    Plus,
    Trash2,
    UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface CafeComponentRow {
    product_id: number | string;
    quantity: number | string;
    is_addon: boolean;
    addon_price: number | string;
}

export interface CafeForm {
    name: string;
    category_id: string;
    description: string;
    retail_price: number | string;
    is_active: boolean;
    components: CafeComponentRow[];
    new_main_image: File | null;
    main_image_cleared: boolean;
    item_type: string;
    has_bom: boolean;
    supplier_ids: number[];
    _method: string;
}

interface Lookup {
    id: number;
    name: string;
}

interface ComponentOption extends Lookup {
    unit: string | null;
    type: 'goods' | 'recipe';
    cost: number;
}

interface AddonOption extends Lookup {
    unit: string | null;
    cost: number;
}

const STEPS = [
    { title: 'Details', hint: 'Dish and menu group' },
    { title: 'Bill of materials', hint: 'Ingredients and add-ons' },
    { title: 'Photo', hint: 'Optional visual' },
    { title: 'Pricing', hint: 'Menu price and margin' },
    { title: 'Review', hint: 'Confirm and save' },
] as const;

const money = (value: number) =>
    new Intl.NumberFormat('en-KE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0);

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

export function CafeWizard({
    open,
    onOpenChange,
    mode,
    data,
    setData,
    errors = {},
    processing = false,
    onSubmit,
    lookupData,
    componentOptions,
    addonOptions,
    addButton,
    mainImagePreview,
    existingMainImage,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: 'create' | 'view' | 'edit';
    data: CafeForm;
    setData: (key: string, value: unknown) => void;
    errors?: Record<string, string>;
    processing?: boolean;
    onSubmit: (event: React.FormEvent) => void;
    lookupData: { categories: Lookup[] };
    componentOptions: ComponentOption[];
    addonOptions: AddonOption[];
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
    const fileRef = useRef<HTMLInputElement | null>(null);
    const reviewEnteredAt = useRef(0);

    useEffect(() => {
        if (open) {
            setStep(mode === 'view' ? STEPS.length - 1 : 0);
            setTouched(false);
            setPreview(null);
            reviewEnteredAt.current = 0;
        }
    }, [open, mode]);

    const lastStep = STEPS.length - 1;

    useEffect(() => {
        if (step === lastStep) reviewEnteredAt.current = Date.now();
    }, [step, lastStep]);

    const readOnly = mode === 'view';
    const disabled = processing || readOnly;
    const rows = Array.isArray(data.components) ? data.components : [];
    const ingredientRows = rows.filter((row) => !row.is_addon);
    const addonRows = rows.filter((row) => row.is_addon);

    const optionById = useMemo(() => {
        const map = new Map<string, ComponentOption | AddonOption>();
        [...componentOptions, ...addonOptions].forEach((option) =>
            map.set(String(option.id), option),
        );
        return map;
    }, [componentOptions, addonOptions]);

    const foodCost = useMemo(
        () =>
            Math.round(
                ingredientRows.reduce((total, row) => {
                    const option = optionById.get(String(row.product_id));
                    if (!option) return total;
                    return (
                        total + (Number(row.quantity) || 0) * (option.cost || 0)
                    );
                }, 0) * 100,
            ) / 100,
        [ingredientRows, optionById],
    );

    const retail = Number(data.retail_price) || 0;
    const margin =
        retail > 0
            ? Math.round(((retail - foodCost) / retail) * 1000) / 10
            : null;

    const detailsComplete = Boolean(
        String(data.name ?? '').trim() && data.category_id,
    );
    const bomComplete =
        ingredientRows.length > 0 &&
        ingredientRows.every(
            (row) => Boolean(row.product_id) && Number(row.quantity) > 0,
        ) &&
        addonRows.every(
            (row) =>
                !row.product_id ||
                (Number(row.quantity) > 0 && Number(row.addon_price) >= 0),
        );
    const pricingComplete = retail > 0;

    const localErrors = useMemo(() => {
        if (!touched) return {} as Record<string, string>;
        const next: Record<string, string> = {};
        if (step === 0) {
            if (!String(data.name ?? '').trim())
                next.name = 'Dish name is required.';
            if (!data.category_id) next.category_id = 'Choose a menu category.';
        }
        if (step === 1) {
            if (ingredientRows.length === 0)
                next.components = 'Add at least one ingredient or dish.';
            else if (!bomComplete)
                next.components =
                    'Every line needs a product and a quantity greater than 0.';
        }
        if (step === 3 && retail <= 0)
            next.retail_price = 'Menu price must be greater than 0.';
        return next;
    }, [
        touched,
        step,
        data.name,
        data.category_id,
        ingredientRows.length,
        bomComplete,
        retail,
    ]);

    const fieldError = (key: string) => localErrors[key] ?? errors[key];

    const setRows = (next: CafeComponentRow[]) => setData('components', next);

    const addIngredient = () => {
        setRows([
            ...rows,
            {
                product_id: '',
                quantity: 1,
                is_addon: false,
                addon_price: 0,
            },
        ]);
    };

    const addAddon = () => {
        setRows([
            ...rows,
            {
                product_id: '',
                quantity: 1,
                is_addon: true,
                addon_price: 0,
            },
        ]);
    };

    const updateRow = (index: number, patch: Partial<CafeComponentRow>) => {
        setRows(
            rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
        );
    };

    const removeRow = (index: number) => {
        setRows(rows.filter((_, i) => i !== index));
    };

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
        if (step === 1 && !bomComplete) return;
        if (step === 3 && !pricingComplete) return;
        setTouched(false);
        setStep((current) => Math.min(current + 1, STEPS.length - 1));
    };

    // The form only saves from Review. Enter on an earlier step moves forward
    // instead of posting a half-filled dish.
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
        if (!bomComplete) {
            setStep(1);
            return;
        }
        if (!pricingComplete) {
            setStep(3);
            return;
        }
        // Ignore the click/Enter that landed here while the Continue button
        // was turning into Save.
        if (Date.now() - reviewEnteredAt.current < 500) return;
        onSubmit(event);
    };

    const title =
        mode === 'edit' ? 'Edit dish' : readOnly ? 'Dish details' : 'New dish';
    const shownImage = preview ?? mainImagePreview ?? existingMainImage;

    const ingredientIndex = (row: CafeComponentRow) => rows.indexOf(row);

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
                                <ChefHat className="me-2" size={16} />
                            )}
                            {addButton.label}
                        </Button>
                    </DialogTrigger>
                )}

            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1000px]">
                <div className="border-b border-border px-5 pt-5 pr-12 pb-4 sm:px-7 sm:pt-6">
                    <DialogTitle className="text-[22px] leading-tight font-semibold tracking-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[13px]">
                        {mode === 'edit'
                            ? 'Update the dish, its bill of materials and its price.'
                            : readOnly
                              ? 'Read-only view of this dish and its costing.'
                              : 'A menu item built from ingredients and sub-dishes. Selling it depletes those components.'}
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
                                    label="Dish name"
                                    required
                                    error={fieldError('name')}
                                    className="sm:col-span-2"
                                >
                                    <Input
                                        value={data.name ?? ''}
                                        onChange={(event) =>
                                            setData('name', event.target.value)
                                        }
                                        placeholder="e.g. Grilled chicken burger"
                                        autoFocus
                                        disabled={disabled}
                                        aria-invalid={!!fieldError('name')}
                                        className="h-11"
                                    />
                                </Field>
                                <Field
                                    label="Menu category"
                                    required
                                    hint="Mains, drinks, desserts, sides."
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
                                            <SelectValue placeholder="Choose a menu category" />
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
                                    hint="Inactive dishes stay in the cafe menu but cannot be sold."
                                >
                                    <div className="flex h-11 items-center justify-between rounded-lg border border-border bg-card px-3">
                                        <span className="text-[12.5px] text-muted-foreground">
                                            Sell at the POS
                                        </span>
                                        <Switch
                                            checked={data.is_active}
                                            onCheckedChange={(checked) =>
                                                setData('is_active', checked)
                                            }
                                            disabled={disabled}
                                            aria-label="Dish active"
                                        />
                                    </div>
                                </Field>
                                <Field
                                    label="Description"
                                    className="sm:col-span-2"
                                >
                                    <Textarea
                                        rows={3}
                                        value={data.description ?? ''}
                                        onChange={(event) =>
                                            setData(
                                                'description',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="What the guest gets, allergens, how it is served."
                                        disabled={disabled}
                                    />
                                </Field>
                            </section>
                        )}

                        {step === 1 && (
                            <section className="space-y-6">
                                <div>
                                    <h3 className="text-[15px] font-semibold text-foreground">
                                        Ingredients and sub-dishes
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        Quantities are in each product's stock
                                        unit. Selling one dish depletes these
                                        amounts. A dish may contain another
                                        dish, such as a house sauce.
                                    </p>
                                </div>

                                <div className="space-y-2">
                                    {ingredientRows.length === 0 && (
                                        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-[12px] text-muted-foreground">
                                            No ingredients yet. Add the first
                                            line below.
                                        </div>
                                    )}
                                    {ingredientRows.map((row) => {
                                        const index = ingredientIndex(row);
                                        const option = optionById.get(
                                            String(row.product_id),
                                        );
                                        return (
                                            <div
                                                key={`ing-${index}`}
                                                className="grid grid-cols-12 items-start gap-2"
                                            >
                                                <div className="col-span-7">
                                                    <Select
                                                        value={String(
                                                            row.product_id ??
                                                                '',
                                                        )}
                                                        onValueChange={(
                                                            value,
                                                        ) =>
                                                            updateRow(index, {
                                                                product_id:
                                                                    value,
                                                            })
                                                        }
                                                        disabled={disabled}
                                                    >
                                                        <SelectTrigger className="h-10">
                                                            <SelectValue placeholder="Choose an ingredient or dish" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {componentOptions.map(
                                                                (item) => (
                                                                    <SelectItem
                                                                        key={
                                                                            item.id
                                                                        }
                                                                        value={String(
                                                                            item.id,
                                                                        )}
                                                                    >
                                                                        {
                                                                            item.name
                                                                        }
                                                                        {item.type ===
                                                                        'recipe'
                                                                            ? ' · dish'
                                                                            : ''}
                                                                        {item.unit
                                                                            ? ` · ${item.unit}`
                                                                            : ''}
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="col-span-4">
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step="0.001"
                                                        value={row.quantity}
                                                        onChange={(event) =>
                                                            updateRow(index, {
                                                                quantity:
                                                                    event.target
                                                                        .value,
                                                            })
                                                        }
                                                        disabled={disabled}
                                                        className="h-10"
                                                        aria-label="Quantity"
                                                    />
                                                </div>
                                                <div className="col-span-1 flex justify-end">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() =>
                                                            removeRow(index)
                                                        }
                                                        disabled={disabled}
                                                        aria-label="Remove line"
                                                    >
                                                        <Trash2 size={15} />
                                                    </Button>
                                                </div>
                                                {option?.unit && (
                                                    <p className="col-span-12 text-[10.5px] text-muted-foreground">
                                                        Base unit: {option.unit}
                                                        {'type' in option &&
                                                            option.type ===
                                                                'recipe' &&
                                                            ' · sub-dish cost is exploded through its own BOM'}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                    {!readOnly && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={addIngredient}
                                        >
                                            <Plus size={14} />
                                            Add ingredient or dish
                                        </Button>
                                    )}
                                </div>

                                <div className="border-t border-border pt-5">
                                    <h3 className="text-[15px] font-semibold text-foreground">
                                        Add-ons
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        Extras the guest can order, such as an
                                        extra slice of cheese or an extra shot.
                                        The extra price is charged on top of the
                                        menu price and the ingredient is only
                                        consumed when the add-on is selected.
                                    </p>

                                    <div className="mt-3 space-y-2">
                                        {addonRows.map((row) => {
                                            const index = ingredientIndex(row);
                                            return (
                                                <div
                                                    key={`addon-${index}`}
                                                    className="grid grid-cols-12 items-start gap-2"
                                                >
                                                    <div className="col-span-6">
                                                        <Select
                                                            value={String(
                                                                row.product_id ??
                                                                    '',
                                                            )}
                                                            onValueChange={(
                                                                value,
                                                            ) =>
                                                                updateRow(
                                                                    index,
                                                                    {
                                                                        product_id:
                                                                            value,
                                                                    },
                                                                )
                                                            }
                                                            disabled={disabled}
                                                        >
                                                            <SelectTrigger className="h-10">
                                                                <SelectValue placeholder="Choose the extra" />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                {addonOptions.map(
                                                                    (item) => (
                                                                        <SelectItem
                                                                            key={
                                                                                item.id
                                                                            }
                                                                            value={String(
                                                                                item.id,
                                                                            )}
                                                                        >
                                                                            {
                                                                                item.name
                                                                            }
                                                                            {item.unit
                                                                                ? ` · ${item.unit}`
                                                                                : ''}
                                                                        </SelectItem>
                                                                    ),
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                    <div className="col-span-2">
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            step="0.001"
                                                            value={row.quantity}
                                                            onChange={(event) =>
                                                                updateRow(
                                                                    index,
                                                                    {
                                                                        quantity:
                                                                            event
                                                                                .target
                                                                                .value,
                                                                    },
                                                                )
                                                            }
                                                            disabled={disabled}
                                                            className="h-10"
                                                            aria-label="Add-on quantity"
                                                        />
                                                    </div>
                                                    <div className="col-span-3">
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            step="0.01"
                                                            value={
                                                                row.addon_price
                                                            }
                                                            onChange={(event) =>
                                                                updateRow(
                                                                    index,
                                                                    {
                                                                        addon_price:
                                                                            event
                                                                                .target
                                                                                .value,
                                                                    },
                                                                )
                                                            }
                                                            disabled={disabled}
                                                            className="h-10"
                                                            aria-label="Extra price"
                                                            placeholder="Extra price"
                                                        />
                                                    </div>
                                                    <div className="col-span-1 flex justify-end">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() =>
                                                                removeRow(index)
                                                            }
                                                            disabled={disabled}
                                                            aria-label="Remove add-on"
                                                        >
                                                            <Trash2 size={15} />
                                                        </Button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {!readOnly && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={addAddon}
                                            >
                                                <Plus size={14} />
                                                Add add-on
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                <InputError
                                    message={fieldError('components')}
                                />
                                <InputError message={errors.components} />

                                <div className="rounded-xl border border-border bg-muted/30 p-4">
                                    <div className="flex items-center justify-between text-[12.5px]">
                                        <span className="flex items-center gap-1.5 text-muted-foreground">
                                            <UtensilsCrossed size={14} />
                                            Plate cost (base ingredients)
                                        </span>
                                        <span className="text-[15px] font-semibold text-foreground">
                                            KSh {money(foodCost)}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                        Add-ons are priced separately and do not
                                        inflate the plate cost.
                                    </p>
                                </div>
                            </section>
                        )}

                        {step === 2 && (
                            <section className="space-y-4">
                                <div>
                                    <h3 className="text-[15px] font-semibold text-foreground">
                                        Photo
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        Optional. A plated photo helps the till
                                        and the menu screen.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-4">
                                    <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/30">
                                        {shownImage ? (
                                            <img
                                                src={shownImage}
                                                alt="Dish"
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

                        {step === 3 && (
                            <section className="grid gap-4 sm:grid-cols-2">
                                <Field
                                    label="Menu price"
                                    required
                                    hint="What the guest pays before add-ons."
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
                                <div className="rounded-xl border border-border bg-muted/30 p-4">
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
                                        Plate KSh {money(foodCost)} · profit KSh{' '}
                                        {money(Math.max(retail - foodCost, 0))}{' '}
                                        per dish. Below 30% is flagged so
                                        supplier price rises do not silently
                                        squeeze the menu.
                                    </p>
                                </div>
                            </section>
                        )}

                        {step === 4 && (
                            <section className="space-y-4">
                                <h3 className="text-[15px] font-semibold text-foreground">
                                    Review
                                </h3>
                                <dl className="divide-y divide-border rounded-xl border border-border">
                                    {[
                                        ['Dish', data.name || '—'],
                                        [
                                            'Menu category',
                                            lookupData.categories.find(
                                                (category) =>
                                                    String(category.id) ===
                                                    String(data.category_id),
                                            )?.name ?? '—',
                                        ],
                                        [
                                            'Ingredients and sub-dishes',
                                            ingredientRows.length
                                                ? ingredientRows
                                                      .map((row) => {
                                                          const option =
                                                              optionById.get(
                                                                  String(
                                                                      row.product_id,
                                                                  ),
                                                              );
                                                          return `${option?.name ?? '—'} × ${row.quantity}`;
                                                      })
                                                      .join(', ')
                                                : '—',
                                        ],
                                        [
                                            'Add-ons',
                                            addonRows.length
                                                ? addonRows
                                                      .map((row) => {
                                                          const option =
                                                              optionById.get(
                                                                  String(
                                                                      row.product_id,
                                                                  ),
                                                              );
                                                          return `${option?.name ?? '—'} (+KSh ${money(Number(row.addon_price) || 0)})`;
                                                      })
                                                      .join(', ')
                                                : 'None',
                                        ],
                                        [
                                            'Plate cost',
                                            `KSh ${money(foodCost)}`,
                                        ],
                                        ['Menu price', `KSh ${money(retail)}`],
                                        [
                                            'Margin',
                                            margin === null
                                                ? '—'
                                                : `${margin}%${margin < 30 ? ' · squeezed' : ''}`,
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
                                            className="flex items-start justify-between gap-4 px-4 py-2.5"
                                        >
                                            <dt className="shrink-0 text-[12px] text-muted-foreground">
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
                                        At the POS each sale depletes the
                                        ingredients above. Posted stock counts
                                        feed the variance report, and the prep
                                        planner scales this BOM by expected
                                        portions.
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
                                              ? 'Save dish'
                                              : 'Create dish'}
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
