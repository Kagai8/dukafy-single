/* eslint-disable @typescript-eslint/no-explicit-any */
import { Barcode } from '@/components/barcode';
import { toast } from '@/components/custom-toast';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { InlineAlert } from '@/components/ui/inline-alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { SmartImage } from '@/components/ui/smart-image';
import TagInput from '@/components/ui/tag-input';
import { Textarea } from '@/components/ui/textarea';
import { quantityStep } from '@/lib/format';
import {
    computeTax,
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    Check,
    Circle,
    ImagePlus,
    Loader2,
    Package,
    PackageCheck,
    ScanLine,
    Search,
    Users,
    Wand2,
    X,
} from 'lucide-react';
import {
    type FormEvent,
    lazy,
    Suspense,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { route } from 'ziggy-js';

// The camera decoder is a few hundred KB; it loads on first Scan, not with the catalogue.
const BarcodeScanDialog = lazy(() =>
    import('@/components/barcode-scan-dialog').then((mod) => ({
        default: mod.BarcodeScanDialog,
    })),
);

type Mode = 'create' | 'view' | 'edit';

interface Lookup {
    id: number;
    name: string;
    code?: string;
    sold_by?: string;
}

export interface ProductWizardLookupData {
    categories: Lookup[];
    brands: Lookup[];
    units: Lookup[];
    suppliers: Lookup[];
    branches: Lookup[];
}

interface AddButton {
    id: string;
    label: string;
    className?: string;
    icon?: any;
    type?: string;
    variant?: string;
    permission?: string;
}

interface ProductWizardProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: Mode;
    data: Record<string, any>;
    setData: (key: string, value: any) => void;
    errors?: Record<string, any>;
    processing?: boolean;
    onSubmit: (e: FormEvent) => void;
    lookupData: ProductWizardLookupData;
    recipeOptions?: Array<{ id: number; name: string; unit: string | null }>;
    kind?: 'products' | 'services' | 'recipes' | null;
    addButton?: AddButton | null;
    mainImagePreview?: string | null;
    multiImagePreviews?: string[];
    setMultiImagePreviews?: (updater: (prev: string[]) => string[]) => void;
    existingMainImage?: string | null;
    branchLocked?: boolean;
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
}

const STEPS = [
    { key: 'details', title: 'Details', subtitle: 'Basic information' },
    {
        key: 'stock',
        title: 'Stock',
        subtitle: 'Opening stock and status',
    },
    { key: 'pricing', title: 'Pricing', subtitle: 'Prices and margin' },
    { key: 'media', title: 'Media', subtitle: 'Product images' },
    { key: 'review', title: 'Review', subtitle: 'Confirm and create' },
] as const;

// Which wizard step owns a server validation key, so a failed save can send
// the cashier straight to the field instead of stranding them on Review.
const STEP_FIELDS: Record<number, string[]> = {
    1: [
        'opening_branch_id',
        'opening_quantity',
        'opening_serials',
        'opening_ack',
        'components',
        'tracks_serial',
        'tracks_batch',
        'has_bom',
    ],
    2: [
        'retail_price',
        'special_price',
        'wholesale_price',
        'buying_price',
        'tax_class',
        'weight',
        'warranty_type',
        'warranty_months',
        'service_cost',
    ],
    3: [
        'new_main_image',
        'new_multi_images',
        'existing_multi_images',
        'main_image_cleared',
    ],
};

const stepForField = (field: string): number => {
    const root = field.split('.')[0];

    for (const [index, fields] of Object.entries(STEP_FIELDS)) {
        if (fields.includes(root)) return Number(index);
    }

    return 0;
};

const stepSubtitle = (
    step: (typeof STEPS)[number],
    mode: Mode,
    readOnly: boolean,
    isService = false,
    isRecipe = false,
) => {
    if (step.key === 'review') {
        return readOnly
            ? 'Full record'
            : mode === 'edit'
              ? 'Confirm and save'
              : 'Confirm and create';
    }
    if (step.key === 'stock') {
        if (isRecipe) return 'Recipe components';
        if (isService) return 'Service status';
        if (mode !== 'create') return 'Product status';
    }

    return step.subtitle;
};

const toStorageUrl = (src?: string | null) => {
    if (!src) return '';
    if (
        src.startsWith('blob:') ||
        src.startsWith('http') ||
        src.startsWith('/storage/')
    )
        return src;
    return `/storage/${src.replace(/^storage\//, '').replace(/^\/+/, '')}`;
};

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

export function ProductWizard({
    open,
    onOpenChange,
    mode,
    data,
    setData,
    errors = {},
    processing = false,
    onSubmit,
    lookupData,
    recipeOptions = [],
    kind = 'products',
    addButton,
    mainImagePreview,
    multiImagePreviews = [],
    setMultiImagePreviews,
    existingMainImage,
    branchLocked = false,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
}: ProductWizardProps) {
    const { auth } = usePage<{ auth: { permissions: string[] } }>().props;
    const permissions = auth.permissions ?? [];

    const [step, setStep] = useState(0);
    const [touched, setTouched] = useState(false);
    const [supplierWindowOpen, setSupplierWindowOpen] = useState(false);
    const [supplierQuery, setSupplierQuery] = useState('');
    const [generatingBarcode, setGeneratingBarcode] = useState(false);
    const [scanOpen, setScanOpen] = useState(false);
    const [scanMounted, setScanMounted] = useState(false);
    const [serialScan, setSerialScan] = useState('');
    const [serialError, setSerialError] = useState<string | null>(null);
    const supplierListRef = useRef<HTMLDivElement | null>(null);
    const reviewEnteredAt = useRef(0);
    const errorSignature = useRef('');

    useEffect(() => {
        if (open) {
            setStep(mode === 'view' ? STEPS.length - 1 : 0);
            setTouched(false);
            setSupplierQuery('');
            reviewEnteredAt.current = 0;
            errorSignature.current = '';
        }
    }, [open, mode]);

    // A failed save must be visible from any step: toast the server's message
    // verbatim and jump to the step that owns the first invalid field.
    useEffect(() => {
        const entries = Object.entries(errors ?? {}).filter(
            ([, message]) => typeof message === 'string' && message,
        ) as Array<[string, string]>;

        if (entries.length === 0) {
            errorSignature.current = '';
            return;
        }

        const signature = entries
            .map(([field, message]) => `${field}:${message}`)
            .join('|');

        if (signature === errorSignature.current) return;

        errorSignature.current = signature;
        setTouched(true);
        setStep(stepForField(entries[0][0]));

        entries.slice(0, 3).forEach(([, message]) => toast.error(message));

        if (entries.length > 3) {
            toast.error(
                `…and ${entries.length - 3} more field(s) need attention.`,
            );
        }
    }, [errors]);

    useEffect(() => {
        if (step === STEPS.length - 1) reviewEnteredAt.current = Date.now();
    }, [step]);

    const readOnly = mode === 'view';
    const isDisabled = processing || readOnly;

    const handleGenerateBarcode = async () => {
        if (generatingBarcode || isDisabled) return;
        setGeneratingBarcode(true);
        try {
            const token =
                document
                    .querySelector('meta[name="csrf-token"]')
                    ?.getAttribute('content') ?? '';
            const res = await fetch(route('products.barcode.generate'), {
                method: 'POST',
                headers: {
                    'X-CSRF-TOKEN': token,
                    Accept: 'application/json',
                },
                credentials: 'same-origin',
            });
            if (!res.ok) throw new Error('Request failed');
            const json = (await res.json()) as { barcode: string };
            setData('barcode', json.barcode);
            toast.success(`Barcode ${json.barcode} generated.`, {
                description: 'It is saved when you submit this product.',
            });
        } catch {
            toast.error('Could not generate a barcode. Try again.');
        } finally {
            setGeneratingBarcode(false);
        }
    };

    const handleScannedBarcode = useCallback(
        (value: string) => {
            setData('barcode', value);
            toast.success(`Scanned ${value}.`, {
                description:
                    'Keep it or replace it with your own details — the code stays.',
            });
        },
        [setData],
    );

    const handleScanOpenChange = useCallback((next: boolean) => {
        setScanOpen(next);
    }, []);

    const selectedSupplierIds = useMemo(() => {
        const ids = Array.isArray(data.supplier_ids)
            ? (data.supplier_ids as Array<string | number>).map(String)
            : [];
        if (ids.length) return ids;
        return data.supplier_id ? [String(data.supplier_id)] : [];
    }, [data.supplier_ids, data.supplier_id]);

    const selectedSuppliers = selectedSupplierIds
        .map((id) => lookupData.suppliers.find((s) => String(s.id) === id))
        .filter(Boolean) as Lookup[];

    const setSuppliers = (ids: string[]) => {
        setData('supplier_ids', ids);
        setData('supplier_id', ids[0] ?? '');
    };

    const toggleSupplier = (id: string) => {
        const next = selectedSupplierIds.includes(id)
            ? selectedSupplierIds.filter((existing) => existing !== id)
            : [...selectedSupplierIds, id];
        setSuppliers(next);
    };

    const makePrimarySupplier = (id: string) => {
        setSuppliers([id, ...selectedSupplierIds.filter((s) => s !== id)]);
    };

    const supplierRows = () =>
        Array.from(
            supplierListRef.current?.querySelectorAll<HTMLButtonElement>(
                '[data-supplier-row]',
            ) ?? [],
        );

    const moveSupplierFocus = (from: HTMLElement, delta: number) => {
        const rows = supplierRows();
        const next = rows[rows.indexOf(from as HTMLButtonElement) + delta];
        next?.focus();
    };

    const openingBranch = lookupData.branches.find(
        (b) => String(b.id) === String(data.opening_branch_id ?? ''),
    );
    const openingQuantity = Number(data.opening_quantity) || 0;
    const openingSerials: string[] = Array.isArray(data.opening_serials)
        ? data.opening_serials
        : [];
    const isServiceItem = data.item_type === 'service';
    const isRecipeItem = data.item_type === 'recipe' || Boolean(data.has_bom);
    const serialOpeningRequired =
        !isServiceItem &&
        !isRecipeItem &&
        Boolean(data.tracks_serial) &&
        openingQuantity > 0;
    const serialOpeningComplete =
        !serialOpeningRequired ||
        openingSerials.length === Math.floor(openingQuantity);
    const openingComplete =
        isServiceItem ||
        isRecipeItem ||
        openingQuantity <= 0 ||
        (Boolean(data.opening_branch_id) &&
            Boolean(data.opening_ack) &&
            serialOpeningComplete);

    // A serial/IMEI unit is only useful if the buyer can come back for cover,
    // so the warranty is part of the item's completeness, not a nice-to-have.
    const serialNeedsWarranty =
        !isServiceItem && !isRecipeItem && Boolean(data.tracks_serial);
    const warrantyType = String(data.warranty_type || 'none');
    const warrantyMonths = Number(data.warranty_months) || 0;
    const warrantyComplete =
        !serialNeedsWarranty ||
        ((warrantyType === 'store' || warrantyType === 'manufacturer') &&
            warrantyMonths > 0);

    const costBasis = isServiceItem
        ? Number(data.service_cost) || 0
        : Number(data.buying_price) || 0;

    const componentRows: Array<{
        product_id: number | string;
        quantity: number | string;
    }> = Array.isArray(data.components) ? data.components : [];

    const addComponentRow = () =>
        setData('components', [
            ...componentRows,
            { product_id: '', quantity: 1 },
        ]);

    const updateComponentRow = (
        index: number,
        patch: Record<string, number | string>,
    ) =>
        setData(
            'components',
            componentRows.map((row, i) =>
                i === index ? { ...row, ...patch } : row,
            ),
        );

    const removeComponentRow = (index: number) =>
        setData(
            'components',
            componentRows.filter((_, i) => i !== index),
        );

    const addOpeningSerials = (raw: string) => {
        const tokens = raw
            .split(/[\s,;]+/)
            .map((token) => token.trim().toUpperCase())
            .filter(Boolean);

        if (tokens.length === 0) return;

        setSerialError(null);
        const limit = Math.max(0, Math.floor(openingQuantity));
        const next = [...openingSerials];
        let duplicate = false;
        let overflow = false;

        for (const token of tokens) {
            if (next.includes(token)) {
                duplicate = true;
                continue;
            }
            if (next.length >= limit) {
                overflow = true;
                break;
            }
            next.push(token);
        }

        setData('opening_serials', next);
        setSerialScan('');

        if (duplicate) {
            setSerialError('That serial is already in the list.');
        } else if (overflow) {
            setSerialError(
                `Only ${limit} unit(s) are on hand — remove a serial or raise the quantity.`,
            );
        }
    };

    const removeOpeningSerial = (serial: string) => {
        setSerialError(null);
        setData(
            'opening_serials',
            openingSerials.filter((value) => value !== serial),
        );
    };

    const recipeComplete =
        !isRecipeItem ||
        (componentRows.length > 0 &&
            componentRows.every(
                (row) => Boolean(row.product_id) && Number(row.quantity) > 0,
            ));

    const localErrors = useMemo(() => {
        if (!touched) return {} as Record<string, string>;
        const next: Record<string, string> = {};
        if (step === 0) {
            if (!String(data.name ?? '').trim())
                next.name = `${isServiceItem ? 'Service' : isRecipeItem ? 'Recipe' : 'Product'} name is required.`;
            if (!data.category_id) next.category_id = 'Choose a category.';
            if (!data.brand_id) next.brand_id = 'Choose a brand.';
            if (!data.unit_id) next.unit_id = 'Choose a unit.';
            if (!isServiceItem && !selectedSupplierIds.length)
                next.supplier_ids = 'Choose at least one supplier.';
        }
        if (step === 2) {
            if (!(Number(data.retail_price) > 0))
                next.retail_price = 'Selling price must be greater than 0.';
            if (serialNeedsWarranty && warrantyType === 'none') {
                next.warranty_type =
                    'Serial/IMEI-tracked products need warranty cover — choose Store or Manufacturer.';
            } else if (serialNeedsWarranty && warrantyMonths <= 0) {
                next.warranty_months = 'Enter the warranty length in months.';
            }
        }
        if (step === 1 && mode === 'create' && openingQuantity > 0) {
            if (!data.opening_branch_id)
                next.opening_branch_id =
                    'Choose the branch that receives the opening stock.';
            if (!data.opening_ack)
                next.opening_ack =
                    'Confirm that corrections must go through a stock adjustment request.';
        }
        if (step === 1 && isRecipeItem) {
            const rows = Array.isArray(data.components)
                ? (data.components as Array<Record<string, any>>)
                : [];
            if (
                rows.length === 0 ||
                rows.some(
                    (row) => !row.product_id || !(Number(row.quantity) > 0),
                )
            ) {
                next.components =
                    'Add at least one component with a quantity greater than 0.';
            }
        }
        return next;
    }, [
        touched,
        step,
        data,
        mode,
        openingQuantity,
        selectedSupplierIds,
        isServiceItem,
        isRecipeItem,
        serialNeedsWarranty,
        warrantyType,
        warrantyMonths,
    ]);

    const fieldError = (key: string) => localErrors[key] ?? errors[key];

    const margin = useMemo(() => {
        const buying = costBasis;
        const retail = Number(data.retail_price) || 0;
        if (retail <= 0) return null;
        return Math.round(((retail - buying) / retail) * 1000) / 10;
    }, [costBasis, data.retail_price]);

    const taxPreview = useMemo(
        () =>
            computeTax(Number(data.retail_price) || 0, {
                class: data.tax_class,
                defaultClass: tax.default_class,
                inclusive: tax.prices_include_tax,
                classes: taxClasses,
            }),
        [
            data.retail_price,
            data.tax_class,
            tax.default_class,
            tax.prices_include_tax,
            taxClasses,
        ],
    );

    const categoryName = lookupData.categories.find(
        (c) => String(c.id) === String(data.category_id),
    )?.name;
    const brandName = lookupData.brands.find(
        (b) => String(b.id) === String(data.brand_id),
    )?.name;
    const selectedUnit = lookupData.units.find(
        (u) => String(u.id) === String(data.unit_id),
    );
    const unitName = selectedUnit?.name;
    const sellsByMeasure = selectedUnit?.sold_by === 'measure';
    const soldByHint = selectedUnit
        ? sellsByMeasure
            ? ['l(s)', 'ml(s)'].includes(
                  (selectedUnit.code ?? '').toLowerCase(),
              )
                ? 'Sold by volume — weights like 0.75 L are allowed.'
                : 'Sold by weight — weights like 0.75 kg are allowed.'
            : 'Sold by count — whole pieces only.'
        : undefined;

    const detailsComplete = Boolean(
        String(data.name ?? '').trim() &&
            data.category_id &&
            data.brand_id &&
            data.unit_id &&
            (isServiceItem || selectedSupplierIds.length),
    );
    const pricingComplete = Number(data.retail_price) > 0 && warrantyComplete;
    const mediaComplete = Boolean(mainImagePreview || data.new_main_image);
    const reviewComplete = step === STEPS.length - 1 || mode === 'view';

    const completion = [
        {
            label: 'Basic details',
            description: 'Name, category and suppliers',
            state: detailsComplete
                ? 'done'
                : touched && step >= 0
                  ? 'warn'
                  : 'todo',
        },
        {
            label: 'Pricing',
            description: 'Buying and selling price',
            state: pricingComplete ? 'done' : 'todo',
        },
        {
            label: 'Media',
            description: 'Main product image',
            state: mediaComplete ? 'done' : 'warn',
            hint: mediaComplete ? null : 'Products sell better with a photo',
        },
        {
            label: 'Review',
            description: 'Confirm and create',
            state: reviewComplete ? 'done' : 'todo',
        },
    ] as const;

    const canSubmit =
        detailsComplete &&
        pricingComplete &&
        recipeComplete &&
        (mode !== 'create' || openingComplete);

    // Every reason a step cannot advance, in the user's words, so the toast
    // names the missing field instead of the Continue button doing nothing.
    const stepProblems = (target: number): string[] => {
        const problems: string[] = [];
        const itemNoun = isServiceItem
            ? 'service'
            : isRecipeItem
              ? 'recipe'
              : 'product';

        if (target === 0) {
            if (!String(data.name ?? '').trim())
                problems.push(`a ${itemNoun} name`);
            if (!data.category_id) problems.push('a category');
            if (!data.brand_id) problems.push('a brand');
            if (!data.unit_id) problems.push('a unit');
            if (!isServiceItem && !selectedSupplierIds.length)
                problems.push('at least one supplier');
        }

        if (target === 1) {
            if (mode === 'create' && openingQuantity > 0) {
                if (!data.opening_branch_id)
                    problems.push('the branch receiving opening stock');
                if (!serialOpeningComplete)
                    problems.push(
                        `one serial per opening unit (${openingSerials.length} of ${Math.floor(openingQuantity)})`,
                    );
                if (!data.opening_ack)
                    problems.push('the opening stock confirmation');
            }
            if (isRecipeItem && !recipeComplete)
                problems.push('at least one valid recipe component');
        }

        if (target === 2) {
            if (!(Number(data.retail_price) > 0))
                problems.push('a selling price above 0');
            if (serialNeedsWarranty && warrantyType === 'none')
                problems.push('a warranty cover (Store or Manufacturer)');
            else if (serialNeedsWarranty && warrantyMonths <= 0)
                problems.push('a warranty length in months');
        }

        return problems;
    };

    const goNext = () => {
        setTouched(true);
        const problems = stepProblems(step);

        if (problems.length > 0) {
            toast.error(
                `${STEPS[step].title} still needs ${problems.join('; ')} before you can continue.`,
            );
            return;
        }

        setTouched(false);
        setStep((s) => Math.min(STEPS.length - 1, s + 1));
    };

    const goBack = () => {
        setTouched(false);
        setStep((s) => Math.max(0, s - 1));
    };

    const handleFormSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (readOnly) return;

        if (step !== STEPS.length - 1) {
            goNext();
            return;
        }

        setTouched(true);
        if (!canSubmit) {
            const order = STEPS.map((_, index) => index).filter(
                (index) => index !== STEPS.length - 1,
            );
            const firstBad =
                order.find((index) => stepProblems(index).length > 0) ?? 0;
            const messages = order.flatMap((index) =>
                stepProblems(index).map(
                    (problem) =>
                        `${STEPS[index].title} needs ${problem}`,
                ),
            );

            messages
                .slice(0, 3)
                .forEach((message) => toast.error(`${message}.`));

            if (messages.length > 3) {
                toast.error(
                    `…and ${messages.length - 3} more item(s) need attention.`,
                );
            }

            setStep(firstBad);
            return;
        }
        // Ignore clicks that land on Confirm right as Review opens (double-click
        // or touch tap on the button that was "Continue" a moment ago).
        if (Date.now() - reviewEnteredAt.current < 500) return;
        onSubmit(e);
    };

    const handleColors = (_name: string, json: string) => {
        try {
            const parsed = json ? (JSON.parse(json) as string[]) : [];
            setData('colors', parsed);
        } catch {
            setData('colors', []);
        }
    };

    const handleMainImage = (file: File | null) => {
        if (file) {
            setData('new_main_image', file);
        }
    };

    const removeMainImage = () => {
        setData('main_image_cleared', true);
        setData('new_main_image', null);
    };

    const handleAdditionalImages = (files: FileList | null) => {
        if (!files?.length) return;
        const incoming = Array.from(files).filter((f) =>
            f.type.startsWith('image/'),
        );
        const current: File[] = Array.isArray(data.new_multi_images)
            ? data.new_multi_images
            : [];
        setData('new_multi_images', [...current, ...incoming]);
    };

    const removeExistingImage = (path: string) => {
        setData(
            'existing_multi_images',
            ((data.existing_multi_images ?? []) as string[]).filter(
                (p) => p !== path,
            ),
        );
        setMultiImagePreviews?.((prev) => prev.filter((p) => p !== path));
    };

    const newFiles: File[] = Array.isArray(data.new_multi_images)
        ? data.new_multi_images.filter((f: unknown) => f instanceof File)
        : [];

    const kindLabel =
        kind === 'services'
            ? 'service'
            : kind === 'recipes'
              ? 'recipe'
              : 'product';

    const title =
        mode === 'edit'
            ? `Edit ${kindLabel}`
            : readOnly
              ? 'Product details'
              : `New ${kindLabel}`;
    const subtitle =
        mode === 'edit'
            ? 'Update the catalogue entry and save your changes.'
            : readOnly
              ? 'Read-only view of this catalogue entry.'
              : `Add a new ${kindLabel} to your catalogue.`;

    const canAdd =
        addButton &&
        (!addButton.permission ||
            hasPermission(permissions, [addButton.permission]));

    return (
        <Dialog open={open} onOpenChange={onOpenChange} modal>
            {canAdd && addButton && (
                <DialogTrigger asChild>
                    <Button
                        type={(addButton.type as any) ?? 'button'}
                        variant={(addButton.variant as any) ?? 'default'}
                        className={addButton.className}
                    >
                        {addButton.icon && <addButton.icon className="me-2" />}
                        {addButton.label}
                    </Button>
                </DialogTrigger>
            )}

            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1180px]">
                <div className="border-b border-border px-5 pt-5 pr-12 pb-4 sm:px-7 sm:pt-6">
                    <DialogTitle className="text-[22px] leading-tight font-semibold tracking-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[13px]">
                        {subtitle}
                    </DialogDescription>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-5 py-4 sm:gap-4 sm:px-7">
                    {STEPS.map((s, index) => {
                        const isActive = index === step;
                        const isDone =
                            index < step ||
                            (index === 0 && detailsComplete && step > 0);
                        return (
                            <div
                                key={s.key}
                                className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"
                            >
                                <button
                                    type="button"
                                    onClick={() => {
                                        setTouched(false);
                                        setStep(index);
                                    }}
                                    className="flex min-w-0 items-center gap-2.5 text-left"
                                >
                                    <span
                                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold transition-colors ${
                                            isActive
                                                ? 'bg-primary text-primary-foreground shadow-sm'
                                                : isDone
                                                  ? 'bg-success/15 text-success'
                                                  : 'border border-border bg-card text-muted-foreground'
                                        }`}
                                    >
                                        {isDone && !isActive ? (
                                            <Check size={14} />
                                        ) : (
                                            index + 1
                                        )}
                                    </span>
                                    <span className="hidden min-w-0 flex-col leading-tight sm:flex">
                                        <span
                                            className={`truncate text-[12.5px] font-semibold ${
                                                isActive
                                                    ? 'text-foreground'
                                                    : 'text-muted-foreground'
                                            }`}
                                        >
                                            {s.title}
                                        </span>
                                        <span className="truncate text-[10.5px] text-muted-foreground">
                                            {stepSubtitle(
                                                s,
                                                mode,
                                                readOnly,
                                                isServiceItem,
                                                isRecipeItem,
                                            )}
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
                    onSubmit={handleFormSubmit}
                    className="flex min-h-0 flex-1 flex-col"
                >
                    <div className="grid min-h-0 flex-1 lg:grid-cols-[200px_1fr] xl:grid-cols-[200px_1fr_290px]">
                        <aside className="hidden border-r border-border p-5 lg:block">
                            <ol className="space-y-1">
                                {STEPS.map((s, index) => {
                                    const isActive = index === step;
                                    const isDone = index < step;
                                    return (
                                        <li key={s.key}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setTouched(false);
                                                    setStep(index);
                                                }}
                                                className={`flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${
                                                    isActive
                                                        ? 'bg-secondary/70'
                                                        : 'hover:bg-muted/50'
                                                }`}
                                            >
                                                <span
                                                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                                        isDone
                                                            ? 'bg-success text-white'
                                                            : isActive
                                                              ? 'bg-primary text-primary-foreground'
                                                              : 'border border-border text-[10px] font-semibold text-muted-foreground'
                                                    }`}
                                                >
                                                    {isDone ? (
                                                        <Check size={12} />
                                                    ) : (
                                                        index + 1
                                                    )}
                                                </span>
                                                <span className="grid gap-0.5">
                                                    <span
                                                        className={`text-[12.5px] font-semibold ${
                                                            isActive
                                                                ? 'text-primary'
                                                                : 'text-foreground'
                                                        }`}
                                                    >
                                                        {s.title}
                                                    </span>
                                                    <span className="text-[10.5px] leading-snug text-muted-foreground">
                                                        {stepSubtitle(
                                                            s,
                                                            mode,
                                                            readOnly,
                                                            isServiceItem,
                                                            isRecipeItem,
                                                        )}
                                                    </span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ol>
                        </aside>

                        <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
                            {step === 0 && (
                                <section className="space-y-5">
                                    <header>
                                        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                                            {isServiceItem
                                                ? 'Service details'
                                                : isRecipeItem
                                                  ? 'Recipe details'
                                                  : 'Product details'}
                                        </h3>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            {isServiceItem
                                                ? 'Describe the work you sell and attach it to its catalogue relationships.'
                                                : isRecipeItem
                                                  ? 'Name the dish or mix, then add its ingredients in the stock step.'
                                                  : 'Identify the product and attach it to its catalogue relationships.'}
                                        </p>
                                    </header>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <Field
                                            label={
                                                isServiceItem
                                                    ? 'Service name'
                                                    : isRecipeItem
                                                      ? 'Recipe name'
                                                      : 'Product name'
                                            }
                                            required
                                            error={fieldError('name')}
                                            className="sm:col-span-2"
                                        >
                                            <Input
                                                value={data.name ?? ''}
                                                onChange={(e) =>
                                                    setData(
                                                        'name',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="e.g. Ceramic mug 350ml"
                                                autoFocus
                                                disabled={isDisabled}
                                                aria-invalid={
                                                    !!fieldError('name')
                                                }
                                                className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none focus-visible:ring-primary/30"
                                            />
                                        </Field>

                                        <Field
                                            label="Category"
                                            required
                                            error={fieldError('category_id')}
                                        >
                                            <Select
                                                value={String(
                                                    data.category_id ?? '',
                                                )}
                                                onValueChange={(v) =>
                                                    setData('category_id', v)
                                                }
                                                disabled={isDisabled}
                                            >
                                                <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                    <SelectValue placeholder="Select category" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {lookupData.categories.map(
                                                        (c) => (
                                                            <SelectItem
                                                                key={c.id}
                                                                value={String(
                                                                    c.id,
                                                                )}
                                                            >
                                                                {c.name}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </Field>

                                        <Field
                                            label="Brand"
                                            required
                                            error={fieldError('brand_id')}
                                        >
                                            <Select
                                                value={String(
                                                    data.brand_id ?? '',
                                                )}
                                                onValueChange={(v) =>
                                                    setData('brand_id', v)
                                                }
                                                disabled={isDisabled}
                                            >
                                                <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                    <SelectValue placeholder="Select brand" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {lookupData.brands.map(
                                                        (b) => (
                                                            <SelectItem
                                                                key={b.id}
                                                                value={String(
                                                                    b.id,
                                                                )}
                                                            >
                                                                {b.name}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </Field>

                                        <Field
                                            label="Unit"
                                            required
                                            hint={soldByHint}
                                            error={fieldError('unit_id')}
                                        >
                                            <Select
                                                value={String(
                                                    data.unit_id ?? '',
                                                )}
                                                onValueChange={(v) => {
                                                    setData('unit_id', v);
                                                    // A scale code belongs to a
                                                    // weighed unit; clear it when
                                                    // the item becomes counted.
                                                    const nextUnit =
                                                        lookupData.units.find(
                                                            (u) =>
                                                                String(u.id) ===
                                                                String(v),
                                                        );
                                                    if (
                                                        nextUnit?.sold_by !==
                                                        'measure'
                                                    ) {
                                                        setData('plu', '');
                                                    }
                                                }}
                                                disabled={isDisabled}
                                            >
                                                <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                    <SelectValue placeholder="Select unit" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {lookupData.units.map(
                                                        (u) => (
                                                            <SelectItem
                                                                key={u.id}
                                                                value={String(
                                                                    u.id,
                                                                )}
                                                            >
                                                                {u.name}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </Field>

                                        {sellsByMeasure ? (
                                            <Field
                                                label="Scale code (PLU)"
                                                hint="The 4–5 digit code your weighing scale prints on the label for this item."
                                                error={fieldError('plu')}
                                            >
                                                <Input
                                                    value={data.plu ?? ''}
                                                    onChange={(e) =>
                                                        setData(
                                                            'plu',
                                                            e.target.value.replace(
                                                                /\D/g,
                                                                '',
                                                            ),
                                                        )
                                                    }
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                        }
                                                    }}
                                                    inputMode="numeric"
                                                    maxLength={5}
                                                    placeholder="e.g. 4011"
                                                    disabled={isDisabled}
                                                    className="h-11 rounded-lg border-border bg-card font-mono text-[13px] tracking-wide shadow-none"
                                                />
                                            </Field>
                                        ) : null}

                                        <Field
                                            label="Suppliers"
                                            required={!isServiceItem}
                                            error={
                                                fieldError('supplier_ids') ??
                                                fieldError('supplier_id')
                                            }
                                            hint={
                                                isServiceItem
                                                    ? 'Optional for services. The first supplier is primary if you add any.'
                                                    : 'The first supplier is primary and appears on purchase orders.'
                                            }
                                            className="sm:col-span-2"
                                        >
                                            <div className="rounded-lg border border-border bg-card p-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {selectedSuppliers.length ? (
                                                        selectedSuppliers.map(
                                                            (s, index) => (
                                                                <span
                                                                    key={s.id}
                                                                    className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-secondary-foreground"
                                                                >
                                                                    {s.name}
                                                                    {index ===
                                                                        0 && (
                                                                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-primary uppercase">
                                                                            Primary
                                                                        </span>
                                                                    )}
                                                                    {!isDisabled && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                toggleSupplier(
                                                                                    String(
                                                                                        s.id,
                                                                                    ),
                                                                                )
                                                                            }
                                                                            className="ml-0.5 text-muted-foreground transition-colors hover:text-destructive"
                                                                            aria-label={`Remove ${s.name}`}
                                                                        >
                                                                            <X
                                                                                size={
                                                                                    11
                                                                                }
                                                                            />
                                                                        </button>
                                                                    )}
                                                                </span>
                                                            ),
                                                        )
                                                    ) : (
                                                        <span className="px-1 py-1 text-[12px] text-muted-foreground">
                                                            No suppliers
                                                            selected
                                                        </span>
                                                    )}
                                                </div>
                                                {!readOnly && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setSupplierWindowOpen(
                                                                true,
                                                            )
                                                        }
                                                        disabled={isDisabled}
                                                        className="mt-2 h-8 rounded-lg border-border text-[12px]"
                                                    >
                                                        <Users
                                                            size={13}
                                                            className="me-1.5"
                                                        />
                                                        {selectedSuppliers.length
                                                            ? 'Manage suppliers'
                                                            : 'Choose suppliers'}
                                                    </Button>
                                                )}
                                            </div>
                                        </Field>

                                        <Dialog
                                            open={supplierWindowOpen}
                                            onOpenChange={setSupplierWindowOpen}
                                        >
                                            <DialogContent className="flex max-h-[80vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[460px]">
                                                <div className="border-b border-border px-5 pt-5 pr-10 pb-4">
                                                    <DialogTitle className="text-[16px] leading-snug font-semibold tracking-tight">
                                                        Suppliers for this
                                                        product
                                                    </DialogTitle>
                                                    <DialogDescription className="mt-1 text-[12px]">
                                                        Select every supplier
                                                        that can quote or
                                                        deliver it. The first
                                                        one is primary.
                                                    </DialogDescription>
                                                </div>

                                                <div className="border-b border-border px-4 py-3">
                                                    <div className="relative">
                                                        <Search
                                                            size={14}
                                                            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                                                        />
                                                        <Input
                                                            value={
                                                                supplierQuery
                                                            }
                                                            onChange={(e) =>
                                                                setSupplierQuery(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            onKeyDown={(e) => {
                                                                if (
                                                                    e.key ===
                                                                    'Enter'
                                                                )
                                                                    e.preventDefault();
                                                                if (
                                                                    e.key ===
                                                                    'ArrowDown'
                                                                ) {
                                                                    e.preventDefault();
                                                                    supplierRows()[0]?.focus();
                                                                }
                                                            }}
                                                            placeholder="Search suppliers"
                                                            className="h-9 rounded-lg border-border bg-card pl-8 text-[13px] shadow-none"
                                                        />
                                                    </div>
                                                </div>

                                                <div
                                                    ref={supplierListRef}
                                                    className="min-h-0 flex-1 overflow-y-auto p-2"
                                                >
                                                    {lookupData.suppliers
                                                        .filter((s) =>
                                                            s.name
                                                                .toLowerCase()
                                                                .includes(
                                                                    supplierQuery
                                                                        .trim()
                                                                        .toLowerCase(),
                                                                ),
                                                        )
                                                        .map((s) => {
                                                            const index =
                                                                selectedSupplierIds.indexOf(
                                                                    String(
                                                                        s.id,
                                                                    ),
                                                                );
                                                            const selected =
                                                                index >= 0;
                                                            return (
                                                                <div
                                                                    key={s.id}
                                                                    className="flex items-center gap-1 rounded-lg px-1 hover:bg-muted/40"
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        role="checkbox"
                                                                        data-supplier-row
                                                                        aria-checked={
                                                                            selected
                                                                        }
                                                                        onClick={() =>
                                                                            toggleSupplier(
                                                                                String(
                                                                                    s.id,
                                                                                ),
                                                                            )
                                                                        }
                                                                        onKeyDown={(
                                                                            e,
                                                                        ) => {
                                                                            if (
                                                                                e.key ===
                                                                                    'ArrowDown' ||
                                                                                e.key ===
                                                                                    'ArrowUp'
                                                                            ) {
                                                                                e.preventDefault();
                                                                                moveSupplierFocus(
                                                                                    e.currentTarget,
                                                                                    e.key ===
                                                                                        'ArrowDown'
                                                                                        ? 1
                                                                                        : -1,
                                                                                );
                                                                            }
                                                                        }}
                                                                        className="flex flex-1 items-center gap-2.5 px-1.5 py-2 text-left"
                                                                    >
                                                                        <span
                                                                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                                                                selected
                                                                                    ? 'border-primary bg-primary text-primary-foreground'
                                                                                    : 'border-border bg-card'
                                                                            }`}
                                                                        >
                                                                            {selected && (
                                                                                <Check
                                                                                    size={
                                                                                        11
                                                                                    }
                                                                                />
                                                                            )}
                                                                        </span>
                                                                        <span className="flex-1 truncate text-[13px] font-medium text-foreground">
                                                                            {
                                                                                s.name
                                                                            }
                                                                        </span>
                                                                        {selected &&
                                                                            index ===
                                                                                0 && (
                                                                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[9.5px] font-semibold tracking-wide text-primary uppercase">
                                                                                    Primary
                                                                                </span>
                                                                            )}
                                                                    </button>
                                                                    {selected &&
                                                                        index >
                                                                            0 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    makePrimarySupplier(
                                                                                        String(
                                                                                            s.id,
                                                                                        ),
                                                                                    )
                                                                                }
                                                                                className="shrink-0 px-1 text-[10.5px] font-semibold text-primary hover:underline"
                                                                            >
                                                                                Make
                                                                                primary
                                                                            </button>
                                                                        )}
                                                                </div>
                                                            );
                                                        })}
                                                    {lookupData.suppliers.filter(
                                                        (s) =>
                                                            s.name
                                                                .toLowerCase()
                                                                .includes(
                                                                    supplierQuery
                                                                        .trim()
                                                                        .toLowerCase(),
                                                                ),
                                                    ).length === 0 && (
                                                        <p className="px-3 py-6 text-center text-[12px] text-muted-foreground">
                                                            No suppliers match “
                                                            {supplierQuery}”.
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex items-center justify-between border-t border-border px-4 py-3">
                                                    <span className="text-[11.5px] text-muted-foreground">
                                                        {
                                                            selectedSupplierIds.length
                                                        }{' '}
                                                        selected
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        onClick={() =>
                                                            setSupplierWindowOpen(
                                                                false,
                                                            )
                                                        }
                                                        className="h-9 rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary/90"
                                                    >
                                                        Done
                                                    </Button>
                                                </div>
                                            </DialogContent>
                                        </Dialog>

                                        <Field
                                            label="Barcode"
                                            hint="Scan with the camera, use a Bluetooth or USB scanner, type the digits, or Generate one."
                                            error={fieldError('barcode')}
                                        >
                                            <div className="flex items-center gap-2">
                                                <Input
                                                    value={data.barcode ?? ''}
                                                    onChange={(e) =>
                                                        setData(
                                                            'barcode',
                                                            e.target.value,
                                                        )
                                                    }
                                                    onKeyDown={(e) => {
                                                        // Keyboard-wedge scanners append Enter;
                                                        // it must not submit the wizard step.
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                        }
                                                    }}
                                                    placeholder="Scan or type barcode"
                                                    disabled={isDisabled}
                                                    className="h-11 min-w-0 flex-1 rounded-lg border-border bg-card font-mono text-[13px] tracking-wide shadow-none"
                                                />
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setScanMounted(true);
                                                        setScanOpen(true);
                                                    }}
                                                    disabled={isDisabled}
                                                    className="h-11 shrink-0 rounded-lg border-border px-3 text-[12.5px] font-semibold"
                                                >
                                                    <ScanLine
                                                        size={14}
                                                        className="mr-1.5"
                                                    />
                                                    Scan
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={
                                                        handleGenerateBarcode
                                                    }
                                                    disabled={
                                                        isDisabled ||
                                                        generatingBarcode
                                                    }
                                                    className="h-11 shrink-0 rounded-lg border-border px-3 text-[12.5px] font-semibold"
                                                >
                                                    <Wand2
                                                        size={14}
                                                        className="mr-1.5"
                                                    />
                                                    {generatingBarcode
                                                        ? 'Generating…'
                                                        : data.barcode
                                                          ? 'Replace'
                                                          : 'Generate'}
                                                </Button>
                                            </div>
                                            {data.barcode ? (
                                                <div className="mt-2 inline-flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                                                    <Barcode
                                                        value={data.barcode}
                                                        height={36}
                                                        width={1.4}
                                                        fontSize={10}
                                                    />
                                                    <span className="text-[11px] text-muted-foreground">
                                                        Code128 · prints on
                                                        labels
                                                    </span>
                                                </div>
                                            ) : null}
                                            {scanMounted ? (
                                                <Suspense fallback={null}>
                                                    <BarcodeScanDialog
                                                        open={scanOpen}
                                                        onOpenChange={
                                                            handleScanOpenChange
                                                        }
                                                        onDetected={
                                                            handleScannedBarcode
                                                        }
                                                    />
                                                </Suspense>
                                            ) : null}
                                        </Field>

                                        <Field
                                            label="Product weight (kg)"
                                            hint="Parcel weight for courier labels — not the amount we sell."
                                            error={fieldError('weight')}
                                        >
                                            <Input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                value={
                                                    data.weight === 0
                                                        ? ''
                                                        : (data.weight ?? '')
                                                }
                                                onChange={(e) =>
                                                    setData(
                                                        'weight',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="e.g. 0.5"
                                                disabled={isDisabled}
                                                className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none"
                                            />
                                        </Field>

                                        <Field
                                            label="Colours"
                                            hint="Press Enter after each colour."
                                            className="sm:col-span-2"
                                        >
                                            <TagInput
                                                id="product-colors"
                                                name="colors"
                                                placeholder="e.g. Red, Blue"
                                                value={JSON.stringify(
                                                    data.colors ?? [],
                                                )}
                                                onChange={handleColors}
                                                isDisabled={isDisabled}
                                            />
                                        </Field>

                                        <Field
                                            label="Description"
                                            hint="Shown on quotations, invoices and the POS."
                                            className="sm:col-span-2"
                                        >
                                            <Textarea
                                                rows={4}
                                                value={data.description ?? ''}
                                                onChange={(e) =>
                                                    setData(
                                                        'description',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Optional product description"
                                                disabled={isDisabled}
                                                className="rounded-lg border-border bg-card text-[13px] shadow-none"
                                            />
                                        </Field>
                                    </div>
                                </section>
                            )}

                            {step === 3 && (
                                <section className="space-y-5">
                                    <header>
                                        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                                            Media
                                        </h3>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            The main image appears in the
                                            catalogue, quotations and at the
                                            POS. Additional images are optional.
                                        </p>
                                    </header>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="grid gap-1.5">
                                            <Label className="text-[12.5px] font-medium text-foreground">
                                                Main image
                                            </Label>
                                            {mainImagePreview ? (
                                                <div className="group relative overflow-hidden rounded-xl border border-border bg-muted/40">
                                                    {readOnly ? (
                                                        <SmartImage
                                                            src={toStorageUrl(
                                                                mainImagePreview,
                                                            )}
                                                            alt="Main product"
                                                            fit="contain"
                                                            className="h-36 w-full"
                                                            imgClassName="p-3"
                                                        />
                                                    ) : (
                                                        <label
                                                            className="block cursor-pointer"
                                                            aria-label="Replace main image"
                                                        >
                                                            <SmartImage
                                                                src={toStorageUrl(
                                                                    mainImagePreview,
                                                                )}
                                                                alt="Main product"
                                                                fit="contain"
                                                                className="h-36 w-full"
                                                                imgClassName="p-3"
                                                            />
                                                            <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-foreground/60 py-1.5 text-[10.5px] font-semibold text-background opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
                                                                <ImagePlus
                                                                    size={12}
                                                                />
                                                                Replace image
                                                            </span>
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                className="hidden"
                                                                disabled={
                                                                    isDisabled
                                                                }
                                                                onChange={(e) =>
                                                                    handleMainImage(
                                                                        e.target
                                                                            .files?.[0] ??
                                                                            null,
                                                                    )
                                                                }
                                                            />
                                                        </label>
                                                    )}
                                                    {!readOnly && (
                                                        <button
                                                            type="button"
                                                            onClick={
                                                                removeMainImage
                                                            }
                                                            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-card/90 text-muted-foreground shadow-sm transition-colors hover:text-destructive"
                                                            aria-label="Remove main image"
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <label className="flex h-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/30 text-center transition-colors hover:border-primary/40 hover:bg-secondary/30">
                                                    <ImagePlus
                                                        size={20}
                                                        className="text-muted-foreground"
                                                    />
                                                    <span className="text-[12px] font-medium text-foreground">
                                                        Upload main image
                                                    </span>
                                                    <span className="text-[10.5px] text-muted-foreground">
                                                        JPG, PNG or WebP · up to
                                                        2 MB
                                                    </span>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="hidden"
                                                        disabled={isDisabled}
                                                        onChange={(e) =>
                                                            handleMainImage(
                                                                e.target
                                                                    .files?.[0] ??
                                                                    null,
                                                            )
                                                        }
                                                    />
                                                </label>
                                            )}
                                            <InputError
                                                message={
                                                    errors['new_main_image']
                                                }
                                            />
                                            {existingMainImage &&
                                                !mainImagePreview && (
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        Current image will be
                                                        removed on save.
                                                    </p>
                                                )}
                                        </div>

                                        <div className="grid gap-1.5">
                                            <Label className="text-[12.5px] font-medium text-foreground">
                                                Additional images
                                            </Label>
                                            <div className="flex min-h-36 flex-wrap content-start gap-2 rounded-xl border border-dashed border-border bg-muted/20 p-2">
                                                {multiImagePreviews.map(
                                                    (src) => (
                                                        <div
                                                            key={src}
                                                            className="relative h-16 w-16"
                                                        >
                                                            <SmartImage
                                                                src={toStorageUrl(
                                                                    src,
                                                                )}
                                                                alt="Product"
                                                                fit="cover"
                                                                className="h-full w-full rounded-md border border-border"
                                                            />
                                                            {!readOnly && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        removeExistingImage(
                                                                            src,
                                                                        )
                                                                    }
                                                                    className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm hover:text-destructive"
                                                                    aria-label="Remove image"
                                                                >
                                                                    <X
                                                                        size={
                                                                            11
                                                                        }
                                                                    />
                                                                </button>
                                                            )}
                                                        </div>
                                                    ),
                                                )}
                                                {newFiles.map((file, i) => (
                                                    <SmartImage
                                                        key={`${file.name}-${i}`}
                                                        src={URL.createObjectURL(
                                                            file,
                                                        )}
                                                        alt={file.name}
                                                        fit="cover"
                                                        className="h-16 w-16 rounded-md border border-primary/30"
                                                    />
                                                ))}
                                                {!readOnly && (
                                                    <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary">
                                                        <ImagePlus size={15} />
                                                        <span className="text-[9.5px] font-medium">
                                                            Add
                                                        </span>
                                                        <input
                                                            type="file"
                                                            accept="image/*"
                                                            multiple
                                                            className="hidden"
                                                            disabled={
                                                                isDisabled
                                                            }
                                                            onChange={(e) =>
                                                                handleAdditionalImages(
                                                                    e.target
                                                                        .files,
                                                                )
                                                            }
                                                        />
                                                    </label>
                                                )}
                                            </div>
                                            <InputError
                                                message={
                                                    errors['new_multi_images']
                                                }
                                            />
                                        </div>
                                    </div>
                                </section>
                            )}

                            {step === 2 && (
                                <section className="space-y-5">
                                    <header>
                                        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                                            {isServiceItem
                                                ? 'Service pricing'
                                                : isRecipeItem
                                                  ? 'Recipe pricing'
                                                  : 'Pricing'}
                                        </h3>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            {isServiceItem
                                                ? 'Set what you charge and what delivering the service costs you.'
                                                : isRecipeItem
                                                  ? 'Set what you charge for one serving. Cost is the sum of its components.'
                                                  : 'Set buying and selling prices. Margin is calculated automatically.'}
                                        </p>
                                    </header>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <Field
                                            label="Selling price"
                                            required
                                            hint="The regular price charged at the POS."
                                            error={fieldError('retail_price')}
                                        >
                                            <div className="relative">
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    value={
                                                        data.retail_price === 0
                                                            ? ''
                                                            : (data.retail_price ??
                                                              '')
                                                    }
                                                    onChange={(e) =>
                                                        setData(
                                                            'retail_price',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="e.g. 100.00"
                                                    disabled={isDisabled}
                                                    aria-invalid={
                                                        !!fieldError(
                                                            'retail_price',
                                                        )
                                                    }
                                                    className="h-11 rounded-lg border-border bg-card pr-14 text-[13px] shadow-none"
                                                />
                                                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
                                                    KES
                                                </span>
                                            </div>
                                        </Field>

                                        {isServiceItem ? (
                                            <Field
                                                label="Service cost"
                                                hint="Your internal cost for delivering this service — used for profit reports."
                                                error={fieldError(
                                                    'service_cost',
                                                )}
                                            >
                                                <div className="relative">
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step="0.01"
                                                        value={
                                                            data.service_cost ===
                                                            0
                                                                ? ''
                                                                : (data.service_cost ??
                                                                  '')
                                                        }
                                                        onChange={(e) =>
                                                            setData(
                                                                'service_cost',
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder="e.g. 200.00"
                                                        disabled={isDisabled}
                                                        className="h-11 rounded-lg border-border bg-card pr-14 text-[13px] shadow-none"
                                                    />
                                                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
                                                        KES
                                                    </span>
                                                </div>
                                            </Field>
                                        ) : (
                                            <Field
                                                label="Buying price"
                                                hint="What you pay the supplier."
                                                error={fieldError(
                                                    'buying_price',
                                                )}
                                            >
                                                <div className="relative">
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step="0.01"
                                                        value={
                                                            data.buying_price ===
                                                            0
                                                                ? ''
                                                                : (data.buying_price ??
                                                                  '')
                                                        }
                                                        onChange={(e) =>
                                                            setData(
                                                                'buying_price',
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder="e.g. 60.00"
                                                        disabled={isDisabled}
                                                        className="h-11 rounded-lg border-border bg-card pr-14 text-[13px] shadow-none"
                                                    />
                                                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
                                                        KES
                                                    </span>
                                                </div>
                                            </Field>
                                        )}

                                        <Field
                                            label="Special price"
                                            hint="Limited-time offer price."
                                            error={fieldError('special_price')}
                                        >
                                            <Input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                value={
                                                    data.special_price === 0
                                                        ? ''
                                                        : (data.special_price ??
                                                          '')
                                                }
                                                onChange={(e) =>
                                                    setData(
                                                        'special_price',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="e.g. 90.00"
                                                disabled={isDisabled}
                                                className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none"
                                            />
                                        </Field>

                                        <Field
                                            label="Wholesale price"
                                            hint="Price for bulk buyers."
                                            error={fieldError(
                                                'wholesale_price',
                                            )}
                                        >
                                            <Input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                value={
                                                    data.wholesale_price === 0
                                                        ? ''
                                                        : (data.wholesale_price ??
                                                          '')
                                                }
                                                onChange={(e) =>
                                                    setData(
                                                        'wholesale_price',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="e.g. 80.00"
                                                disabled={isDisabled}
                                                className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none"
                                            />
                                        </Field>

                                        <Field label="Margin">
                                            <div className="flex h-11 items-center justify-between rounded-lg border border-border bg-muted/50 px-3">
                                                <span className="text-[13px] font-medium text-foreground tabular">
                                                    {margin === null
                                                        ? '—'
                                                        : `KES ${(
                                                              (Number(
                                                                  data.retail_price,
                                                              ) || 0) -
                                                              costBasis
                                                          ).toFixed(2)}`}
                                                </span>
                                                {margin !== null && (
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular ${
                                                            margin >= 0
                                                                ? 'bg-success/10 text-success'
                                                                : 'bg-destructive/10 text-destructive'
                                                        }`}
                                                    >
                                                        {margin}% margin
                                                    </span>
                                                )}
                                            </div>
                                        </Field>

                                        {!isServiceItem && (
                                            <>
                                                <Field
                                                    label="Warranty cover"
                                                    required={
                                                        serialNeedsWarranty
                                                    }
                                                    hint="Snapshotted onto each sold unit. Later edits never rewrite past sales."
                                                    error={fieldError(
                                                        'warranty_type',
                                                    )}
                                                >
                                                    <Select
                                                        value={
                                                            data.warranty_type ||
                                                            'none'
                                                        }
                                                        onValueChange={(
                                                            value,
                                                        ) => {
                                                            setData(
                                                                'warranty_type',
                                                                value,
                                                            );
                                                            if (
                                                                value === 'none'
                                                            ) {
                                                                setData(
                                                                    'warranty_months',
                                                                    0,
                                                                );
                                                            }
                                                        }}
                                                        disabled={isDisabled}
                                                    >
                                                        <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="none">
                                                                No cover
                                                            </SelectItem>
                                                            <SelectItem value="store">
                                                                Store warranty
                                                            </SelectItem>
                                                            <SelectItem value="manufacturer">
                                                                Manufacturer
                                                                warranty
                                                            </SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </Field>
                                                <Field
                                                    label="Warranty (months)"
                                                    required={
                                                        serialNeedsWarranty
                                                    }
                                                    hint={
                                                        serialNeedsWarranty
                                                            ? 'Required for serial/IMEI units. 12 = one year.'
                                                            : 'Optional. 12 = one year; leave empty for no cover.'
                                                    }
                                                    error={fieldError(
                                                        'warranty_months',
                                                    )}
                                                >
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        max={600}
                                                        step={1}
                                                        value={
                                                            data.warranty_months
                                                                ? data.warranty_months
                                                                : ''
                                                        }
                                                        onChange={(e) => {
                                                            const value =
                                                                e.target.value;
                                                            setData(
                                                                'warranty_months',
                                                                value,
                                                            );
                                                            // Typing a length
                                                            // with "No cover"
                                                            // chosen would be
                                                            // discarded on save;
                                                            // pick Store cover so
                                                            // the number sticks.
                                                            if (
                                                                Number(value) >
                                                                    0 &&
                                                                (data.warranty_type ||
                                                                    'none') ===
                                                                    'none'
                                                            ) {
                                                                setData(
                                                                    'warranty_type',
                                                                    'store',
                                                                );
                                                            }
                                                        }}
                                                        placeholder="e.g. 12"
                                                        disabled={isDisabled}
                                                        className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none"
                                                    />
                                                </Field>
                                            </>
                                        )}

                                        {tax.enabled && (
                                            <>
                                                <Field
                                                    label="Tax class"
                                                    hint={`Leave on the company default to use ${tax.default_class_label}. This only labels the line for your records.`}
                                                    error={fieldError(
                                                        'tax_class',
                                                    )}
                                                    className="sm:col-span-2"
                                                >
                                                    <Select
                                                        value={
                                                            data.tax_class ||
                                                            '__default'
                                                        }
                                                        onValueChange={(v) =>
                                                            setData(
                                                                'tax_class',
                                                                v ===
                                                                    '__default'
                                                                    ? ''
                                                                    : v,
                                                            )
                                                        }
                                                        disabled={isDisabled}
                                                    >
                                                        <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="__default">
                                                                Company default
                                                                (
                                                                {
                                                                    tax.default_class_label
                                                                }
                                                                )
                                                            </SelectItem>
                                                            {taxClasses.map(
                                                                (option) => (
                                                                    <SelectItem
                                                                        key={
                                                                            option.value
                                                                        }
                                                                        value={
                                                                            option.value
                                                                        }
                                                                    >
                                                                        {
                                                                            option.label
                                                                        }
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </Field>

                                                <div className="rounded-xl border border-border bg-muted/30 p-4 sm:col-span-2">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                            At the till
                                                        </h4>
                                                        <span className="rounded-full bg-card px-2 py-0.5 text-[10.5px] font-semibold text-foreground">
                                                            {taxPreview.label}
                                                        </span>
                                                    </div>
                                                    <dl className="mt-2.5 space-y-1.5 text-[12.5px]">
                                                        <div className="flex justify-between gap-3">
                                                            <dt className="text-muted-foreground">
                                                                Customer pays
                                                            </dt>
                                                            <dd className="font-medium text-foreground tabular">
                                                                KES{' '}
                                                                {taxPreview.gross.toFixed(
                                                                    2,
                                                                )}
                                                            </dd>
                                                        </div>
                                                        <div className="flex justify-between gap-3">
                                                            <dt className="text-muted-foreground">
                                                                Net before tax
                                                            </dt>
                                                            <dd className="font-medium text-foreground tabular">
                                                                KES{' '}
                                                                {taxPreview.net.toFixed(
                                                                    2,
                                                                )}
                                                            </dd>
                                                        </div>
                                                        <div className="flex justify-between gap-3">
                                                            <dt className="text-muted-foreground">
                                                                VAT
                                                            </dt>
                                                            <dd className="font-medium text-foreground tabular">
                                                                KES{' '}
                                                                {taxPreview.tax.toFixed(
                                                                    2,
                                                                )}
                                                            </dd>
                                                        </div>
                                                    </dl>
                                                    <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                                                        {taxPreview.rate > 0
                                                            ? tax.prices_include_tax
                                                                ? 'The selling price already includes VAT; the figures above show the split.'
                                                                : 'VAT is added on top of the selling price at checkout.'
                                                            : 'This class carries no VAT; the selling price is all there is.'}
                                                    </p>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </section>
                            )}

                            {step === 1 && (
                                <section className="space-y-6">
                                    <header>
                                        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                                            {isRecipeItem
                                                ? 'Recipe components'
                                                : isServiceItem
                                                  ? 'Service status'
                                                  : 'Opening stock and status'}
                                        </h3>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            {isRecipeItem
                                                ? 'List what goes into one serving. Selling it consumes these amounts from stock.'
                                                : isServiceItem
                                                  ? 'Services never hold stock or need tracking.'
                                                  : 'Record what is already on hand and control how the product behaves.'}
                                        </p>
                                    </header>

                                    {isServiceItem ? (
                                        <InlineAlert
                                            tone="info"
                                            title="Services do not hold stock"
                                            description="No opening stock or stock tracking applies. Sell a service straight from the POS, on the same receipt as goods."
                                        />
                                    ) : isRecipeItem ? (
                                        <InlineAlert
                                            tone="info"
                                            title="Recipes are sold, not stocked"
                                            description="Each sale consumes the recipe components instead of the parent. Opening stock is not recorded for a recipe item."
                                        />
                                    ) : mode === 'create' ? (
                                        <div className="rounded-xl border border-border p-4">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    Opening stock
                                                </h4>
                                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                    Optional
                                                </span>
                                            </div>

                                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                                <Field
                                                    label="Branch"
                                                    error={fieldError(
                                                        'opening_branch_id',
                                                    )}
                                                    hint={
                                                        branchLocked
                                                            ? 'Locked to your assigned branch.'
                                                            : 'Only stock-holding branches can receive it.'
                                                    }
                                                >
                                                    <Select
                                                        value={String(
                                                            data.opening_branch_id ??
                                                                '',
                                                        )}
                                                        onValueChange={(v) =>
                                                            setData(
                                                                'opening_branch_id',
                                                                v,
                                                            )
                                                        }
                                                        disabled={
                                                            isDisabled ||
                                                            branchLocked
                                                        }
                                                    >
                                                        <SelectTrigger className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none">
                                                            <SelectValue placeholder="Select branch" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {lookupData.branches.map(
                                                                (b) => (
                                                                    <SelectItem
                                                                        key={
                                                                            b.id
                                                                        }
                                                                        value={String(
                                                                            b.id,
                                                                        )}
                                                                    >
                                                                        {b.name}
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </Field>

                                                <Field
                                                    label="Units on hand"
                                                    error={fieldError(
                                                        'opening_quantity',
                                                    )}
                                                    hint="Leave at 0 if stock will be received later."
                                                >
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step={quantityStep(
                                                            selectedUnit?.sold_by,
                                                        )}
                                                        inputMode={
                                                            sellsByMeasure
                                                                ? 'decimal'
                                                                : 'numeric'
                                                        }
                                                        value={
                                                            data.opening_quantity
                                                                ? data.opening_quantity
                                                                : ''
                                                        }
                                                        onChange={(e) => {
                                                            const next =
                                                                e.target
                                                                    .value ===
                                                                ''
                                                                    ? 0
                                                                    : Number(
                                                                          e
                                                                              .target
                                                                              .value,
                                                                      );
                                                            setData(
                                                                'opening_quantity',
                                                                next,
                                                            );
                                                            setData(
                                                                'opening_serials',
                                                                openingSerials.slice(
                                                                    0,
                                                                    Math.max(
                                                                        0,
                                                                        Math.floor(
                                                                            next,
                                                                        ),
                                                                    ),
                                                                ),
                                                            );
                                                        }}
                                                        placeholder="e.g. 24"
                                                        disabled={isDisabled}
                                                        className="h-11 rounded-lg border-border bg-card text-[13px] shadow-none"
                                                    />
                                                </Field>
                                            </div>

                                            <p className="mt-3 text-[12px] text-muted-foreground">
                                                {openingQuantity > 0 &&
                                                openingBranch
                                                    ? `${openingBranch.name} will start with ${openingQuantity} unit${openingQuantity === 1 ? '' : 's'} on hand.`
                                                    : 'This product will start with no stock in any branch.'}
                                            </p>

                                            {serialOpeningRequired && (
                                                <div className="mt-3 rounded-lg border border-primary/25 bg-secondary/30 p-3">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                            Serial units
                                                        </span>
                                                        <span
                                                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular ${
                                                                serialOpeningComplete
                                                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                                            }`}
                                                        >
                                                            {
                                                                openingSerials.length
                                                            }
                                                            /
                                                            {Math.floor(
                                                                openingQuantity,
                                                            )}{' '}
                                                            scanned
                                                        </span>
                                                    </div>
                                                    <div className="mt-2 flex gap-2">
                                                        <Input
                                                            value={serialScan}
                                                            onChange={(e) =>
                                                                setSerialScan(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            onKeyDown={(e) => {
                                                                if (
                                                                    e.key ===
                                                                    'Enter'
                                                                ) {
                                                                    e.preventDefault();
                                                                    addOpeningSerials(
                                                                        serialScan,
                                                                    );
                                                                }
                                                            }}
                                                            placeholder="Scan or type an IMEI, then press Enter"
                                                            disabled={
                                                                isDisabled
                                                            }
                                                            className="h-10 font-mono text-[12px]"
                                                        />
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            className="h-10 px-3 text-[12px]"
                                                            onClick={() =>
                                                                addOpeningSerials(
                                                                    serialScan,
                                                                )
                                                            }
                                                            disabled={
                                                                isDisabled
                                                            }
                                                        >
                                                            Add
                                                        </Button>
                                                    </div>
                                                    {openingSerials.length >
                                                        0 && (
                                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                                            {openingSerials.map(
                                                                (serial) => (
                                                                    <button
                                                                        key={
                                                                            serial
                                                                        }
                                                                        type="button"
                                                                        onClick={() =>
                                                                            removeOpeningSerial(
                                                                                serial,
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            isDisabled
                                                                        }
                                                                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-foreground hover:border-destructive/40 hover:text-destructive"
                                                                    >
                                                                        {serial}
                                                                        <X
                                                                            size={
                                                                                10
                                                                            }
                                                                        />
                                                                    </button>
                                                                ),
                                                            )}
                                                        </div>
                                                    )}
                                                    <p
                                                        className={`mt-2 text-[11px] ${serialError ? 'text-rose-600' : 'text-muted-foreground'}`}
                                                    >
                                                        {serialError ??
                                                            'One serial per unit. Every unit must be registered before the product can be saved.'}
                                                    </p>
                                                    <InputError
                                                        message={fieldError(
                                                            'opening_serials',
                                                        )}
                                                    />
                                                </div>
                                            )}

                                            {openingQuantity > 0 && (
                                                <div className="mt-3">
                                                    <label className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/20 p-3">
                                                        <Checkbox
                                                            checked={
                                                                !!data.opening_ack
                                                            }
                                                            onCheckedChange={(
                                                                v,
                                                            ) =>
                                                                setData(
                                                                    'opening_ack',
                                                                    Boolean(v),
                                                                )
                                                            }
                                                            disabled={
                                                                isDisabled
                                                            }
                                                            className="mt-0.5"
                                                        />
                                                        <span className="text-[12px] leading-snug text-foreground">
                                                            Opening stock is
                                                            written once. I
                                                            understand
                                                            corrections must go
                                                            through a stock
                                                            adjustment request.
                                                        </span>
                                                    </label>
                                                    <InputError
                                                        message={fieldError(
                                                            'opening_ack',
                                                        )}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <InlineAlert
                                            tone="info"
                                            title="Opening stock was recorded at creation"
                                            description="It is not editable here. To correct it, raise a manual stock adjustment request."
                                        />
                                    )}

                                    {!isServiceItem && (
                                        <div className="space-y-4">
                                            {!isRecipeItem && (
                                                <div className="rounded-xl border border-border p-4">
                                                    <header>
                                                        <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                            Stock behaviour
                                                        </h4>
                                                        <p className="mt-1 text-[12px] text-muted-foreground">
                                                            Choose how this
                                                            product is tracked
                                                            when it is bought
                                                            and sold.
                                                        </p>
                                                    </header>

                                                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                                        <label
                                                            className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                                                                data.tracks_serial
                                                                    ? 'border-primary/30 bg-secondary/40'
                                                                    : 'border-border'
                                                            } ${isRecipeItem ? 'opacity-60' : ''}`}
                                                        >
                                                            <Checkbox
                                                                checked={
                                                                    !!data.tracks_serial
                                                                }
                                                                onCheckedChange={(
                                                                    v,
                                                                ) =>
                                                                    setData(
                                                                        'tracks_serial',
                                                                        Boolean(
                                                                            v,
                                                                        ),
                                                                    )
                                                                }
                                                                disabled={
                                                                    isDisabled ||
                                                                    isRecipeItem
                                                                }
                                                                className="mt-0.5"
                                                            />
                                                            <span className="grid gap-0.5">
                                                                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                                    <ScanLine
                                                                        size={
                                                                            14
                                                                        }
                                                                        className="text-primary"
                                                                    />
                                                                    Serial /
                                                                    IMEI
                                                                </span>
                                                                <span className="text-[11.5px] leading-snug text-muted-foreground">
                                                                    One serial
                                                                    number per
                                                                    unit at the
                                                                    POS — scan
                                                                    it with a
                                                                    USB/Bluetooth
                                                                    scanner or
                                                                    type it in.
                                                                </span>
                                                            </span>
                                                        </label>

                                                        <label
                                                            className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                                                                data.tracks_batch
                                                                    ? 'border-primary/30 bg-secondary/40'
                                                                    : 'border-border'
                                                            } ${isRecipeItem ? 'opacity-60' : ''}`}
                                                        >
                                                            <Checkbox
                                                                checked={
                                                                    !!data.tracks_batch
                                                                }
                                                                onCheckedChange={(
                                                                    v,
                                                                ) =>
                                                                    setData(
                                                                        'tracks_batch',
                                                                        Boolean(
                                                                            v,
                                                                        ),
                                                                    )
                                                                }
                                                                disabled={
                                                                    isDisabled ||
                                                                    isRecipeItem
                                                                }
                                                                className="mt-0.5"
                                                            />
                                                            <span className="grid gap-0.5">
                                                                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                                    <Circle
                                                                        size={
                                                                            14
                                                                        }
                                                                        className="text-primary"
                                                                    />
                                                                    Batch &amp;
                                                                    expiry
                                                                </span>
                                                                <span className="text-[11.5px] leading-snug text-muted-foreground">
                                                                    Track
                                                                    batches with
                                                                    expiry dates
                                                                    and sell
                                                                    earliest-expiry
                                                                    first.
                                                                </span>
                                                            </span>
                                                        </label>
                                                    </div>

                                                    {serialNeedsWarranty &&
                                                        !warrantyComplete && (
                                                            <InlineAlert
                                                                tone="warning"
                                                                className="mt-3"
                                                                title="Warranty is required for serial/IMEI units"
                                                                description="Choose Store or Manufacturer cover and enter the months on the Pricing step. A serial item without a warranty cannot be saved."
                                                            />
                                                        )}
                                                </div>
                                            )}

                                            {isRecipeItem && (
                                                <div className="rounded-xl border border-border p-4">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div>
                                                            <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                                Recipe
                                                                components
                                                            </h4>
                                                            <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                                                                Quantities are
                                                                in each
                                                                component's base
                                                                unit. Selling
                                                                one unit of this
                                                                item consumes
                                                                these amounts
                                                                from stock.
                                                            </p>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={
                                                                addComponentRow
                                                            }
                                                            disabled={
                                                                isDisabled
                                                            }
                                                        >
                                                            Add component
                                                        </Button>
                                                    </div>

                                                    <div className="mt-3 space-y-2">
                                                        {componentRows.length ===
                                                            0 && (
                                                            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[12px] text-muted-foreground">
                                                                No components
                                                                yet. Add at
                                                                least one.
                                                            </p>
                                                        )}

                                                        {componentRows.map(
                                                            (row, index) => {
                                                                const picked =
                                                                    recipeOptions.find(
                                                                        (
                                                                            option,
                                                                        ) =>
                                                                            String(
                                                                                option.id,
                                                                            ) ===
                                                                            String(
                                                                                row.product_id,
                                                                            ),
                                                                    );
                                                                return (
                                                                    <div
                                                                        key={
                                                                            index
                                                                        }
                                                                        className="flex items-center gap-2"
                                                                    >
                                                                        <div className="min-w-0 flex-1">
                                                                            <Select
                                                                                value={String(
                                                                                    row.product_id ??
                                                                                        '',
                                                                                )}
                                                                                onValueChange={(
                                                                                    v,
                                                                                ) =>
                                                                                    updateComponentRow(
                                                                                        index,
                                                                                        {
                                                                                            product_id:
                                                                                                v,
                                                                                        },
                                                                                    )
                                                                                }
                                                                                disabled={
                                                                                    isDisabled
                                                                                }
                                                                            >
                                                                                <SelectTrigger className="h-10 rounded-lg border-border bg-card text-[12.5px] shadow-none">
                                                                                    <SelectValue placeholder="Choose a product" />
                                                                                </SelectTrigger>
                                                                                <SelectContent>
                                                                                    {recipeOptions.map(
                                                                                        (
                                                                                            option,
                                                                                        ) => {
                                                                                            const taken =
                                                                                                componentRows.some(
                                                                                                    (
                                                                                                        other,
                                                                                                        otherIndex,
                                                                                                    ) =>
                                                                                                        otherIndex !==
                                                                                                            index &&
                                                                                                        String(
                                                                                                            other.product_id,
                                                                                                        ) ===
                                                                                                            String(
                                                                                                                option.id,
                                                                                                            ),
                                                                                                );
                                                                                            return (
                                                                                                <SelectItem
                                                                                                    key={
                                                                                                        option.id
                                                                                                    }
                                                                                                    value={String(
                                                                                                        option.id,
                                                                                                    )}
                                                                                                    disabled={
                                                                                                        taken
                                                                                                    }
                                                                                                >
                                                                                                    {
                                                                                                        option.name
                                                                                                    }
                                                                                                    {option.unit
                                                                                                        ? ` · ${option.unit}`
                                                                                                        : ''}
                                                                                                </SelectItem>
                                                                                            );
                                                                                        },
                                                                                    )}
                                                                                </SelectContent>
                                                                            </Select>
                                                                        </div>
                                                                        <Input
                                                                            type="number"
                                                                            min={
                                                                                0.001
                                                                            }
                                                                            step={
                                                                                0.001
                                                                            }
                                                                            inputMode="decimal"
                                                                            value={
                                                                                row.quantity
                                                                            }
                                                                            onChange={(
                                                                                e,
                                                                            ) =>
                                                                                updateComponentRow(
                                                                                    index,
                                                                                    {
                                                                                        quantity:
                                                                                            e
                                                                                                .target
                                                                                                .value,
                                                                                    },
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                isDisabled
                                                                            }
                                                                            className="h-10 w-24 rounded-lg border-border bg-card text-[12.5px] shadow-none"
                                                                        />
                                                                        <span className="w-16 shrink-0 truncate text-[11.5px] text-muted-foreground">
                                                                            {picked?.unit ??
                                                                                ''}
                                                                        </span>
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            onClick={() =>
                                                                                removeComponentRow(
                                                                                    index,
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                isDisabled
                                                                            }
                                                                            aria-label="Remove component"
                                                                        >
                                                                            <X
                                                                                size={
                                                                                    14
                                                                                }
                                                                            />
                                                                        </Button>
                                                                    </div>
                                                                );
                                                            },
                                                        )}

                                                        <InputError
                                                            message={fieldError(
                                                                'components',
                                                            )}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <label
                                            className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                                                data.is_active
                                                    ? 'border-primary/30 bg-secondary/40'
                                                    : 'border-border'
                                            }`}
                                        >
                                            <Checkbox
                                                checked={!!data.is_active}
                                                onCheckedChange={(v) =>
                                                    setData(
                                                        'is_active',
                                                        Boolean(v),
                                                    )
                                                }
                                                disabled={isDisabled}
                                                className="mt-0.5"
                                            />
                                            <span className="grid gap-0.5">
                                                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                    <PackageCheck
                                                        size={14}
                                                        className="text-primary"
                                                    />
                                                    Active product
                                                </span>
                                                <span className="text-[11.5px] leading-snug text-muted-foreground">
                                                    Visible in the catalogue and
                                                    sellable at the POS.
                                                </span>
                                            </span>
                                        </label>

                                        <label
                                            className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                                                data.is_purchasable
                                                    ? 'border-primary/30 bg-secondary/40'
                                                    : 'border-border'
                                            }`}
                                        >
                                            <Checkbox
                                                checked={!!data.is_purchasable}
                                                onCheckedChange={(v) =>
                                                    setData(
                                                        'is_purchasable',
                                                        Boolean(v),
                                                    )
                                                }
                                                disabled={isDisabled}
                                                className="mt-0.5"
                                            />
                                            <span className="grid gap-0.5">
                                                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                    <Package
                                                        size={14}
                                                        className="text-primary"
                                                    />
                                                    Purchasable
                                                </span>
                                                <span className="text-[11.5px] leading-snug text-muted-foreground">
                                                    Can be added to purchase
                                                    orders and stock entries.
                                                </span>
                                            </span>
                                        </label>
                                    </div>
                                </section>
                            )}

                            {step === 4 && (
                                <section className="space-y-5">
                                    <header>
                                        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                                            {readOnly
                                                ? 'Product overview'
                                                : 'Review and confirm'}
                                        </h3>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            {readOnly
                                                ? 'Every recorded detail for this catalogue entry.'
                                                : 'Check the details before the product goes live.'}
                                        </p>
                                    </header>

                                    {!canSubmit && (
                                        <InlineAlert
                                            tone="warning"
                                            title="Some required details are missing"
                                            description="Go back to the highlighted fields in Details, Pricing or Stock to complete them."
                                        />
                                    )}

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="rounded-xl border border-border p-4">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    Details
                                                </h4>
                                                {!readOnly && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setStep(0)
                                                        }
                                                        className="text-[11px] font-semibold text-primary hover:underline"
                                                    >
                                                        Edit
                                                    </button>
                                                )}
                                            </div>
                                            <dl className="mt-2 space-y-1.5 text-[12.5px]">
                                                {[
                                                    ['Name', data.name],
                                                    ['Category', categoryName],
                                                    ['Brand', brandName],
                                                    [
                                                        'Suppliers',
                                                        selectedSuppliers
                                                            .map((s) => s.name)
                                                            .join(', '),
                                                    ],
                                                    ['Barcode', data.barcode],
                                                    ...(data.plu
                                                        ? [
                                                              [
                                                                  'Scale code',
                                                                  data.plu,
                                                              ],
                                                          ]
                                                        : []),
                                                    [
                                                        'Colours',
                                                        (
                                                            data.colors ?? []
                                                        ).join(', '),
                                                    ],
                                                ].map(([label, value]) => (
                                                    <div
                                                        key={label as string}
                                                        className="flex justify-between gap-3"
                                                    >
                                                        <dt className="text-muted-foreground">
                                                            {label}
                                                        </dt>
                                                        <dd className="max-w-[60%] truncate text-right font-medium text-foreground">
                                                            {value || '—'}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        </div>

                                        <div className="rounded-xl border border-border p-4">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    Pricing
                                                </h4>
                                                {!readOnly && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setStep(2)
                                                        }
                                                        className="text-[11px] font-semibold text-primary hover:underline"
                                                    >
                                                        Edit
                                                    </button>
                                                )}
                                            </div>
                                            <dl className="mt-2 space-y-1.5 text-[12.5px]">
                                                {[
                                                    [
                                                        'Type',
                                                        isServiceItem
                                                            ? 'Service'
                                                            : isRecipeItem
                                                              ? 'Recipe item'
                                                              : 'Goods',
                                                    ],
                                                    [
                                                        'Selling',
                                                        `KES ${Number(data.retail_price || 0).toFixed(2)}`,
                                                    ],
                                                    isServiceItem
                                                        ? [
                                                              'Service cost',
                                                              `KES ${Number(data.service_cost || 0).toFixed(2)}`,
                                                          ]
                                                        : [
                                                              'Buying',
                                                              `KES ${Number(data.buying_price || 0).toFixed(2)}`,
                                                          ],
                                                    [
                                                        'Special',
                                                        data.special_price
                                                            ? `KES ${Number(data.special_price).toFixed(2)}`
                                                            : '—',
                                                    ],
                                                    [
                                                        'Wholesale',
                                                        data.wholesale_price
                                                            ? `KES ${Number(data.wholesale_price).toFixed(2)}`
                                                            : '—',
                                                    ],
                                                    [
                                                        'Margin',
                                                        margin === null
                                                            ? '—'
                                                            : `${margin}%`,
                                                    ],
                                                    ...(Number(
                                                        data.warranty_months,
                                                    ) > 0
                                                        ? [
                                                              [
                                                                  'Warranty',
                                                                  `${
                                                                      warrantyType ===
                                                                      'manufacturer'
                                                                          ? 'Manufacturer'
                                                                          : 'Store'
                                                                  } · ${data.warranty_months} months`,
                                                              ],
                                                          ]
                                                        : serialNeedsWarranty
                                                          ? [
                                                                [
                                                                    'Warranty',
                                                                    'Missing — required for serial units',
                                                                ],
                                                            ]
                                                          : []),
                                                    ...(isRecipeItem
                                                        ? [
                                                              [
                                                                  'Components',
                                                                  `${componentRows.length} line${componentRows.length === 1 ? '' : 's'}`,
                                                              ],
                                                          ]
                                                        : []),
                                                    ...(tax.enabled
                                                        ? [
                                                              [
                                                                  'Tax class',
                                                                  taxPreview.label,
                                                              ],
                                                              [
                                                                  'VAT',
                                                                  `KES ${taxPreview.tax.toFixed(2)}`,
                                                              ],
                                                          ]
                                                        : []),
                                                ].map(([label, value]) => (
                                                    <div
                                                        key={label as string}
                                                        className="flex justify-between gap-3"
                                                    >
                                                        <dt className="text-muted-foreground">
                                                            {label}
                                                        </dt>
                                                        <dd className="text-right font-medium text-foreground tabular">
                                                            {value}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        </div>

                                        <div className="rounded-xl border border-border p-4 sm:col-span-2">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    Status
                                                </h4>
                                                {!readOnly && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setStep(1)
                                                        }
                                                        className="text-[11px] font-semibold text-primary hover:underline"
                                                    >
                                                        Edit
                                                    </button>
                                                )}
                                            </div>
                                            <div className="mt-2 flex flex-wrap gap-2">
                                                <span
                                                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                                        data.is_active
                                                            ? 'bg-success/10 text-success'
                                                            : 'bg-muted text-muted-foreground'
                                                    }`}
                                                >
                                                    {data.is_active
                                                        ? 'Active'
                                                        : 'Inactive'}
                                                </span>
                                                <span
                                                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                                        data.is_purchasable
                                                            ? 'bg-secondary text-secondary-foreground'
                                                            : 'bg-muted text-muted-foreground'
                                                    }`}
                                                >
                                                    {data.is_purchasable
                                                        ? 'Purchasable'
                                                        : 'Not purchasable'}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="rounded-xl border border-border p-4 sm:col-span-2">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    Media
                                                </h4>
                                                {!readOnly && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setStep(3)
                                                        }
                                                        className="text-[11px] font-semibold text-primary hover:underline"
                                                    >
                                                        Edit
                                                    </button>
                                                )}
                                            </div>
                                            <div className="mt-2 flex items-center gap-3">
                                                {mainImagePreview ? (
                                                    <SmartImage
                                                        src={toStorageUrl(
                                                            mainImagePreview,
                                                        )}
                                                        alt="Main product image"
                                                        fit="contain"
                                                        className="h-10 w-10 shrink-0 rounded-md border border-border"
                                                    />
                                                ) : (
                                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
                                                        <ImagePlus size={14} />
                                                    </span>
                                                )}
                                                <div className="min-w-0">
                                                    <p className="text-[12.5px] font-medium text-foreground">
                                                        {mediaComplete
                                                            ? 'Main image set'
                                                            : 'No main image'}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {multiImagePreviews.length +
                                                            newFiles.length}{' '}
                                                        additional{' '}
                                                        {multiImagePreviews.length +
                                                            newFiles.length ===
                                                        1
                                                            ? 'image'
                                                            : 'images'}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {mode === 'create' &&
                                            !isServiceItem &&
                                            !isRecipeItem && (
                                                <div className="rounded-xl border border-border p-4 sm:col-span-2">
                                                    <div className="flex items-center justify-between">
                                                        <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                            Opening stock
                                                        </h4>
                                                        {!readOnly && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setStep(1)
                                                                }
                                                                className="text-[11px] font-semibold text-primary hover:underline"
                                                            >
                                                                Edit
                                                            </button>
                                                        )}
                                                    </div>
                                                    <dl className="mt-2 space-y-1.5 text-[12.5px]">
                                                        {[
                                                            [
                                                                'Branch',
                                                                openingQuantity >
                                                                0
                                                                    ? (openingBranch?.name ??
                                                                      'Not chosen')
                                                                    : 'All branches',
                                                            ],
                                                            [
                                                                'Units on hand',
                                                                openingQuantity >
                                                                0
                                                                    ? String(
                                                                          openingQuantity,
                                                                      )
                                                                    : 'Starts at 0',
                                                            ],
                                                        ].map(
                                                            ([
                                                                label,
                                                                value,
                                                            ]) => (
                                                                <div
                                                                    key={
                                                                        label as string
                                                                    }
                                                                    className="flex justify-between gap-3"
                                                                >
                                                                    <dt className="text-muted-foreground">
                                                                        {label}
                                                                    </dt>
                                                                    <dd className="text-right font-medium text-foreground tabular">
                                                                        {value}
                                                                    </dd>
                                                                </div>
                                                            ),
                                                        )}
                                                    </dl>
                                                    {openingQuantity > 0 ? (
                                                        <p className="mt-2 rounded-lg bg-warning/8 px-2.5 py-1.5 text-[11px] leading-snug text-warning">
                                                            Written once on
                                                            save. Corrections
                                                            must go through a
                                                            stock adjustment
                                                            request.
                                                        </p>
                                                    ) : (
                                                        <p className="mt-2 text-[11px] text-muted-foreground">
                                                            Receive stock later
                                                            through goods-in or
                                                            a transfer.
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                    </div>
                                </section>
                            )}
                        </div>

                        <aside className="hidden border-l border-border bg-muted/20 p-5 xl:block">
                            <h4 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                Product summary
                            </h4>
                            <div className="mt-3 rounded-xl border border-border bg-card p-3">
                                <div className="flex items-center gap-3">
                                    {mainImagePreview ? (
                                        <img
                                            src={toStorageUrl(mainImagePreview)}
                                            alt="Product"
                                            className="h-14 w-14 rounded-lg border border-border bg-muted object-cover"
                                        />
                                    ) : (
                                        <span className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground">
                                            <Package size={18} />
                                        </span>
                                    )}
                                    <div className="min-w-0">
                                        <p className="truncate text-[13px] font-semibold text-foreground">
                                            {String(data.name ?? '').trim() ||
                                                'Untitled product'}
                                        </p>
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            {data.sku
                                                ? `SKU: ${data.sku}`
                                                : 'SKU auto-generated'}
                                        </p>
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            {[categoryName, brandName, unitName]
                                                .filter(Boolean)
                                                .join(' · ') ||
                                                'No category yet'}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <h4 className="mt-6 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                Completion
                            </h4>
                            <ul className="mt-3 space-y-3">
                                {completion.map((item) => (
                                    <li
                                        key={item.label}
                                        className="flex items-start gap-2.5"
                                    >
                                        <span
                                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                                item.state === 'done'
                                                    ? 'bg-success/15 text-success'
                                                    : item.state === 'warn'
                                                      ? 'bg-warning/15 text-warning'
                                                      : 'text-muted-foreground'
                                            }`}
                                        >
                                            {item.state === 'done' ? (
                                                <Check size={12} />
                                            ) : item.state === 'warn' ? (
                                                <span className="text-[11px] font-bold">
                                                    !
                                                </span>
                                            ) : (
                                                <Circle size={12} />
                                            )}
                                        </span>
                                        <span className="grid gap-0.5">
                                            <span className="text-[12px] font-medium text-foreground">
                                                {item.label}
                                            </span>
                                            <span className="text-[10.5px] leading-snug text-muted-foreground">
                                                {'hint' in item && item.hint
                                                    ? item.hint
                                                    : item.description}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </aside>
                    </div>

                    <footer className="flex flex-col gap-2 border-t border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={goBack}
                                disabled={step === 0 || processing}
                                className="h-10 rounded-lg border-border"
                            >
                                <ArrowLeft size={15} />
                                Back
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => onOpenChange(false)}
                                disabled={processing}
                                className="h-10 rounded-lg text-muted-foreground"
                            >
                                Cancel
                            </Button>
                        </div>

                        <div className="flex items-center gap-2">
                            {readOnly ? (
                                <Button
                                    type="button"
                                    onClick={() => onOpenChange(false)}
                                    className="h-10 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90"
                                >
                                    Close
                                </Button>
                            ) : step < STEPS.length - 1 ? (
                                <Button
                                    type="button"
                                    onClick={goNext}
                                    className="h-10 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90"
                                >
                                    Continue to{' '}
                                    {STEPS[step + 1].title.toLowerCase()}
                                    <ArrowRight size={15} />
                                </Button>
                            ) : (
                                <Button
                                    type="submit"
                                    disabled={processing}
                                    className="h-10 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90"
                                >
                                    {processing && (
                                        <Loader2
                                            size={15}
                                            className="animate-spin"
                                        />
                                    )}
                                    {mode === 'edit'
                                        ? 'Save changes'
                                        : 'Create product'}
                                </Button>
                            )}
                        </div>
                    </footer>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default ProductWizard;
