/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

// Configs
import { CompanySettingFormConfig } from '@/components/config/forms/company-setting-modal-form';
import { CompanySettingTableConfig } from '@/components/config/tables/company-setting-table';

// Components
import ComplexTable from '@/components/complex-table';
import { toast } from '@/components/custom-toast';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { SuccessSheet } from '@/components/success-sheet';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'; // 🟢 Standard Dialog
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Pagination from '@/components/ui/pagination';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { SmartImage } from '@/components/ui/smart-image';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { TaxClassOption, TaxSettings } from '@/lib/tax';
import { type BreadcrumbItem } from '@/types';
import {
    Building2,
    Calendar,
    CheckCircle,
    Package,
    Pencil,
    Percent,
    Scale,
    Search,
    UtensilsCrossed,
    Wand2,
    Warehouse,
    X,
} from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Settings', href: '/settings' },
    { title: 'Company Profiles', href: '/company-settings' },
];

interface CompanySetting {
    id: number;
    name: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    tax_pin: string;
    is_default: boolean;
    logo_url: string | null;
    receipt_footer: string;
    slogan: string;
    website: string;
    mail_from_name: string | null;
    mail_from_address: string | null;
    mail_reply_to: string | null;
}

interface IndexProps {
    settings: {
        data: CompanySetting[];
        links: any[];
        from: number;
        to: number;
        total: number;
    };
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: {
        total_profiles: number;
        has_default: boolean;
        last_updated: string;
    };
    modules: {
        products: boolean;
        services: boolean;
        recipes: boolean;
        warehousing: boolean;
        weighed_sales: boolean;
    };
    scale: {
        mode: 'weight' | 'price';
        minimum_charge: number;
    };
    tax: TaxSettings;
    taxClasses: TaxClassOption[];
}

export default function Index({
    settings,
    filters,
    totalCount,
    filteredCount,
    stats,
    modules,
    scale,
    tax,
    taxClasses,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    // State
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedSetting, setSelectedSetting] =
        useState<CompanySetting | null>(null);
    const [mode, setMode] = useState<'create' | 'edit'>('create');
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');

    const [labelMode, setLabelMode] = useState<'weight' | 'price'>(
        scale?.mode ?? 'weight',
    );
    const [minimumCharge, setMinimumCharge] = useState(
        String(scale?.minimum_charge ?? 0),
    );
    const [savingScale, setSavingScale] = useState(false);

    const [taxEnabled, setTaxEnabled] = useState(tax?.enabled ?? false);
    const [vatRegistered, setVatRegistered] = useState(
        tax?.vat_registered ?? false,
    );
    const [vatNumber, setVatNumber] = useState(tax?.vat_number ?? '');
    const [defaultTaxClass, setDefaultTaxClass] = useState(
        tax?.default_class ?? 'standard',
    );
    const [pricesIncludeTax, setPricesIncludeTax] = useState(
        tax?.prices_include_tax ?? true,
    );
    const [savingTax, setSavingTax] = useState(false);

    useEffect(() => {
        setTaxEnabled(tax.enabled);
        setVatRegistered(tax.vat_registered);
        setVatNumber(tax.vat_number ?? '');
        setDefaultTaxClass(tax.default_class);
        setPricesIncludeTax(tax.prices_include_tax);
    }, [tax]);

    const brandProfile =
        settings.data.find((setting) => setting.is_default) ??
        settings.data[0] ??
        null;

    // Explicit shape so `any`-typed filters don't make FormDataKeys recurse infinitely.
    const filterForm = useForm<{ search: string; perPage: string }>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
    });

    // Inertia's setData overloads exceed TS instantiation depth for this form shape;
    // widen to a plain call signature (same function at runtime).
    const setFilterData = filterForm.setData as (
        key: string,
        value: string,
    ) => void;

    const form = useForm<Record<string, any>>({
        name: '',
        phone: '',
        email: '',
        address: '',
        city: '',
        tax_pin: '',
        receipt_footer: '',
        slogan: '',
        website: '',
        mail_from_name: '',
        mail_from_address: '',
        mail_reply_to: '',
        logo: null,
    });

    // Inertia's per-key setData overloads recurse infinitely on this dynamic field map;
    // widen only this one member (same function at runtime).
    const setFormData: (key: string, value: any) => void = (form as any)
        .setData;

    useEffect(() => {
        if (flash?.success) {
            setSuccessMessage(flash.success);
            setShowSuccessModal(true);
        } else if (flash?.error) toast.error(flash.error);
    }, [flash]);

    // --- HANDLERS ---

    const handleCreate = () => {
        setMode('create');
        setSelectedSetting(null);
        form.reset();
        setModalOpen(true);
    };

    const handleEdit = (setting: CompanySetting) => {
        setMode('edit');
        setSelectedSetting(setting);
        form.setData({
            name: setting.name,
            phone: setting.phone,
            email: setting.email,
            address: setting.address,
            city: setting.city,
            tax_pin: setting.tax_pin,
            receipt_footer: setting.receipt_footer,
            slogan: setting.slogan,
            website: setting.website,
            mail_from_name: setting.mail_from_name ?? '',
            mail_from_address: setting.mail_from_address ?? '',
            mail_reply_to: setting.mail_reply_to ?? '',
            logo: null,
        });
        setModalOpen(true);
    };

    const handleDelete = (setting: CompanySetting) => {
        if (confirm(`Are you sure you want to delete ${setting.name}?`)) {
            router.delete(route('company-settings.destroy', setting.id));
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const options = {
            onSuccess: () => {
                setModalOpen(false);
                form.reset();
            },
            onError: () => toast.error('Check form errors.'),
            forceFormData: true,
        };

        if (mode === 'create') {
            form.post(route('company-settings.store'), options);
        } else {
            form.transform((data) => ({ ...data, _method: 'PUT' }));
            form.post(
                route('company-settings.update', selectedSetting!.id),
                options,
            );
        }
    };

    const handleCustomAction = (label: string, row: CompanySetting) => {
        if (label === 'Set Default') {
            router.post(route('company-settings.set-default', row.id));
        }
    };

    const handleToggleModule = (module: string, enabled: boolean) => {
        router.post(
            route('company-settings.modules'),
            { module, enabled },
            {
                preserveScroll: true,
                onError: () => toast.error('Could not update that module.'),
            },
        );
    };

    const handleSaveScale = () => {
        const minimum = Number(minimumCharge);

        if (!Number.isFinite(minimum) || minimum < 0) {
            toast.error('Minimum charge must be zero or more.');
            return;
        }

        router.post(
            route('company-settings.scale'),
            { value_mode: labelMode, minimum_charge: minimum },
            {
                preserveScroll: true,
                onStart: () => setSavingScale(true),
                onFinish: () => setSavingScale(false),
                onError: () =>
                    toast.error('Check the scale settings and try again.'),
            },
        );
    };

    const handleSaveTax = () => {
        router.post(
            route('company-settings.tax'),
            {
                tax_enabled: taxEnabled,
                vat_registered: vatRegistered,
                vat_number: vatNumber.trim() ? vatNumber.trim() : null,
                default_tax_class: defaultTaxClass,
                prices_include_tax: pricesIncludeTax,
            },
            {
                preserveScroll: true,
                onStart: () => setSavingTax(true),
                onFinish: () => setSavingTax(false),
                onError: () =>
                    toast.error('Check the tax settings and try again.'),
            },
        );
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setFilterData('search', value);
        router.get(
            route('company-settings.index'),
            { ...filterForm.data, search: value },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleReset = () => {
        setFilterData('search', '');
        router.get(
            route('company-settings.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Company Settings" />
            <SuccessSheet
                open={showSuccessModal}
                onClose={() => setShowSuccessModal(false)}
                message={successMessage}
                title="Success"
            />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Company profiles"
                    count={totalCount}
                    description="Manage company details, logos and receipt headers. These appear on customer-facing documents and PDFs."
                />

                {brandProfile && (
                    <section className="overflow-hidden card-surface">
                        <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center">
                            <SmartImage
                                src={brandProfile.logo_url}
                                alt={brandProfile.name}
                                fallback={brandProfile.name}
                                fit="contain"
                                className="h-16 w-16 shrink-0 rounded-2xl border border-border bg-muted/30"
                                imgClassName="p-2"
                            />
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="truncate text-[15px] font-semibold text-foreground">
                                        {brandProfile.name}
                                    </h2>
                                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-primary">
                                        Default brand
                                    </span>
                                </div>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                    {brandProfile.slogan ||
                                        'Shown on invoices, receipts and PDF headers.'}
                                </p>
                                <p className="mt-1 text-[11px] text-muted-foreground/80">
                                    {[
                                        brandProfile.tax_pin &&
                                            `PIN ${brandProfile.tax_pin}`,
                                        brandProfile.city,
                                        brandProfile.phone,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                            <Button
                                variant="outline"
                                className="h-10 shrink-0"
                                onClick={() => handleEdit(brandProfile)}
                            >
                                <Pencil size={15} />
                                Edit branding
                            </Button>
                        </div>
                    </section>
                )}

                <section className="overflow-hidden card-surface">
                    <div className="border-b border-border px-5 py-4">
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Business model
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            What this business sells. Each switch adds its own
                            catalogue and sidebar module — goods, services and
                            cafe menus live side by side but are managed
                            separately.
                        </p>
                    </div>
                    <div className="divide-y divide-border">
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Package size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Products
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        Physical goods with stock, purchasing,
                                        serials or batches. Off hides the goods
                                        catalogue, stock screens and purchases.
                                        Cafe menus keep this on automatically.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {modules.products ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={modules.products}
                                    disabled={modules.recipes}
                                    onCheckedChange={(checked) =>
                                        handleToggleModule('products', checked)
                                    }
                                    aria-label="Toggle products module"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Wand2 size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Services
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        Labour, repairs, treatments and other
                                        work sold without stock. Off hides the
                                        service catalogue and its POS tab.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {modules.services ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={modules.services}
                                    onCheckedChange={(checked) =>
                                        handleToggleModule('services', checked)
                                    }
                                    aria-label="Toggle services module"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <UtensilsCrossed size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Cafe / Restaurant
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        A menu of dishes built from ingredients
                                        and sub-dishes, with recipes, add-ons,
                                        plate costing and variance. Selling a
                                        dish consumes its bill of materials.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {modules.recipes ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={modules.recipes}
                                    onCheckedChange={(checked) =>
                                        handleToggleModule('recipes', checked)
                                    }
                                    aria-label="Toggle cafe and restaurant module"
                                />
                            </div>
                        </div>
                    </div>
                </section>

                <section className="overflow-hidden card-surface">
                    <div className="border-b border-border px-5 py-4">
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Modules
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            Turn a whole module on or off for the business.
                            Nothing is deleted — switching it back on restores
                            the screens and the data behind them.
                        </p>
                    </div>
                    <div className="divide-y divide-border">
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Warehouse size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Warehousing
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        The warehousing board, branch packs,
                                        expected deliveries, docks, cycle counts
                                        and team tasks. Off hides it everywhere;
                                        branch settings are kept.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {modules.warehousing ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={modules.warehousing}
                                    onCheckedChange={(checked) =>
                                        handleToggleModule(
                                            'warehousing',
                                            checked,
                                        )
                                    }
                                    aria-label="Toggle warehousing module"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Scale size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Weighed sales
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        Weight and volume entry at the POS,
                                        portion weighing, scale labels and PLU
                                        export. Off sells measured products in
                                        whole units only and hides the scale
                                        tools.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {modules.weighed_sales ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={modules.weighed_sales}
                                    onCheckedChange={(checked) =>
                                        handleToggleModule(
                                            'weighed_sales',
                                            checked,
                                        )
                                    }
                                    aria-label="Toggle weighed sales module"
                                />
                            </div>
                        </div>
                    </div>
                </section>

                <section className="overflow-hidden card-surface">
                    <div className="border-b border-border px-5 py-4">
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Tax
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            Optional, and off by default. While it is off,
                            prices, receipts, POS and reports stay exactly as
                            they are. Turn it on if you need VAT records for
                            your own books, or to prepare for eTIMS.
                        </p>
                    </div>
                    <div className="divide-y divide-border">
                        <div className="flex items-center justify-between gap-4 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Percent size={17} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Track tax on products and sales
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                        Gives every product a tax class and
                                        shows net, VAT and total. Turning it on
                                        never changes prices or past sales.
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {taxEnabled ? 'On' : 'Off'}
                                </span>
                                <Switch
                                    checked={taxEnabled}
                                    onCheckedChange={setTaxEnabled}
                                    aria-label="Toggle tax tracking"
                                />
                            </div>
                        </div>

                        {taxEnabled && (
                            <div className="grid gap-5 px-5 py-4 sm:grid-cols-2">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-medium text-muted-foreground">
                                        VAT registered?
                                    </Label>
                                    <div className="flex h-10 items-center gap-3 rounded-lg border border-border bg-card px-3">
                                        <Switch
                                            checked={vatRegistered}
                                            onCheckedChange={setVatRegistered}
                                            aria-label="Toggle VAT registration"
                                        />
                                        <span className="text-[13px] text-foreground">
                                            {vatRegistered
                                                ? 'Registered for VAT'
                                                : 'Not registered for VAT yet'}
                                        </span>
                                    </div>
                                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                                        Registration, your KRA PIN and eTIMS
                                        onboarding are three separate steps. Tax
                                        can be tracked for your records even
                                        before you register.
                                    </p>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label
                                        htmlFor="vat-number"
                                        className="text-xs font-medium text-muted-foreground"
                                    >
                                        VAT number (optional)
                                    </Label>
                                    <Input
                                        id="vat-number"
                                        value={vatNumber}
                                        onChange={(e) =>
                                            setVatNumber(e.target.value)
                                        }
                                        placeholder="e.g. P051234567X"
                                        className="h-10 bg-card"
                                    />
                                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                                        Printed on tax documents when provided.
                                        Leave blank if you have none.
                                    </p>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-medium text-muted-foreground">
                                        Default tax class for new products
                                    </Label>
                                    <Select
                                        value={defaultTaxClass}
                                        onValueChange={setDefaultTaxClass}
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {taxClasses.map((option) => (
                                                <SelectItem
                                                    key={option.value}
                                                    value={option.value}
                                                >
                                                    {option.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                                        Products left blank use this class. You
                                        can still pick a different class per
                                        product.
                                    </p>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-medium text-muted-foreground">
                                        Prices include tax?
                                    </Label>
                                    <div className="flex h-10 items-center gap-3 rounded-lg border border-border bg-card px-3">
                                        <Switch
                                            checked={pricesIncludeTax}
                                            onCheckedChange={
                                                setPricesIncludeTax
                                            }
                                            aria-label="Toggle tax-inclusive prices"
                                        />
                                        <span className="text-[13px] text-foreground">
                                            {pricesIncludeTax
                                                ? 'Shelf price includes tax'
                                                : 'Tax is added on top'}
                                        </span>
                                    </div>
                                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                                        {pricesIncludeTax
                                            ? 'The price the customer sees is what they pay; VAT is calculated inside it.'
                                            : 'The shelf price is before tax; VAT is added at checkout.'}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="flex justify-end border-t border-border px-5 py-3">
                        <Button
                            className="h-10"
                            onClick={handleSaveTax}
                            disabled={savingTax}
                        >
                            {savingTax ? 'Saving…' : 'Save tax settings'}
                        </Button>
                    </div>
                </section>

                {modules.weighed_sales && (
                    <section className="overflow-hidden card-surface">
                        <div className="border-b border-border px-5 py-4">
                            <h2 className="text-[15px] font-semibold text-foreground">
                                Scale labels
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Match these to how your weighing scale is
                                programmed. The scale prints the barcode; the
                                POS reads it back.
                            </p>
                        </div>
                        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label className="text-xs font-medium text-muted-foreground">
                                    Labels encode
                                </Label>
                                <Select
                                    value={labelMode}
                                    onValueChange={(value) =>
                                        setLabelMode(
                                            value as 'weight' | 'price',
                                        )
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="weight">
                                            Weight (the scale weighs, POS
                                            prices)
                                        </SelectItem>
                                        <SelectItem value="price">
                                            Total price (the scale prices it)
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-[11px] leading-relaxed text-muted-foreground">
                                    {labelMode === 'weight'
                                        ? 'The barcode carries the portion weight; the POS multiplies by the unit price.'
                                        : 'The barcode carries the printed total; the POS adds that exact amount.'}
                                </p>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label className="text-xs font-medium text-muted-foreground">
                                    Minimum charge (KES)
                                </Label>
                                <Input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={minimumCharge}
                                    onChange={(e) =>
                                        setMinimumCharge(e.target.value)
                                    }
                                    disabled={labelMode !== 'price'}
                                    className="h-10 bg-card"
                                />
                                <p className="text-[11px] leading-relaxed text-muted-foreground">
                                    {labelMode === 'price'
                                        ? 'Any portion that prices below this is charged this amount instead.'
                                        : 'Only used when labels encode the total price.'}
                                </p>
                            </div>
                        </div>
                        <div className="flex justify-end border-t border-border px-5 py-3">
                            <Button
                                className="h-10"
                                onClick={handleSaveScale}
                                disabled={savingScale}
                            >
                                {savingScale
                                    ? 'Saving…'
                                    : 'Save scale settings'}
                            </Button>
                        </div>
                    </section>
                )}

                <StatStrip columns={3}>
                    <StatCard
                        label="Total profiles"
                        value={(stats.total_profiles || 0).toLocaleString()}
                        hint="Configured entities"
                        icon={Building2}
                        tone="primary"
                    />
                    <StatCard
                        label="Default active"
                        value={stats.has_default ? 'Yes' : 'No'}
                        hint="Used on receipts and PDFs"
                        icon={CheckCircle}
                        tone={stats.has_default ? 'success' : 'danger'}
                    />
                    <StatCard
                        label="Last updated"
                        value={stats.last_updated}
                        hint="Latest modification"
                        icon={Calendar}
                        tone="neutral"
                    />
                </StatStrip>

                <div className="flex flex-col gap-2.5 card-surface p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full sm:max-w-sm">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="text"
                            value={filterForm.data.search}
                            onChange={handleSearchChange}
                            className="h-10 w-full bg-card pl-9"
                            placeholder="Search name, phone or email…"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            onClick={handleReset}
                            variant="outline"
                            className="h-10 cursor-pointer"
                            aria-label="Clear search"
                        >
                            <X size={16} />
                            Clear
                        </Button>
                        {CompanySettingFormConfig.addButton && (
                            <Button
                                onClick={handleCreate}
                                className="flex h-10 items-center gap-2"
                            >
                                <CompanySettingFormConfig.addButton.icon
                                    size={18}
                                />
                                {CompanySettingFormConfig.addButton.label}
                            </Button>
                        )}
                    </div>
                </div>

                <ComplexTable
                    moduleName={CompanySettingTableConfig.moduleName}
                    columns={CompanySettingTableConfig.columns}
                    actions={CompanySettingTableConfig.actions}
                    data={settings.data}
                    from={settings.from}
                    onRowClick={(row: any) => handleEdit(row)}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onCustomAction={handleCustomAction}
                    isModal={true}
                />

                {settings.data && settings.data.length > 0 && (
                    <Pagination
                        products={settings}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={(val) => {
                            setFilterData('perPage', val);
                            router.get(route('company-settings.index'), {
                                ...filterForm.data,
                                perPage: val,
                            });
                        }}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}
            </div>

            {/* 🟢 STANDARD SIMPLE MODAL (Using Dialog) */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>
                            {mode === 'create'
                                ? 'Create Profile'
                                : 'Edit Profile'}
                        </DialogTitle>
                        <DialogDescription>
                            {CompanySettingFormConfig.description}
                        </DialogDescription>
                    </DialogHeader>

                    {mode === 'edit' && selectedSetting?.logo_url && (
                        <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                            <SmartImage
                                src={selectedSetting.logo_url}
                                alt={selectedSetting.name}
                                fallback={selectedSetting.name}
                                fit="contain"
                                className="h-12 w-12 shrink-0 rounded-lg border border-border bg-card"
                                imgClassName="p-1.5"
                            />
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                Current logo. Upload a new file below to replace
                                it on documents.
                            </p>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            {CompanySettingFormConfig.fields.map((field) => (
                                <div
                                    key={field.name}
                                    className={
                                        field.type === 'textarea' ||
                                        field.type === 'file'
                                            ? 'col-span-2'
                                            : ''
                                    }
                                >
                                    <Label htmlFor={field.name}>
                                        {field.label}
                                    </Label>

                                    {field.type === 'textarea' ? (
                                        <Textarea
                                            id={field.name}
                                            value={form.data[field.name] || ''}
                                            onChange={(e) =>
                                                setFormData(
                                                    field.name,
                                                    e.target.value,
                                                )
                                            }
                                            className="mt-1"
                                            placeholder={field.placeholder}
                                        />
                                    ) : field.type === 'file' ? (
                                        <Input
                                            id={field.name}
                                            type="file"
                                            accept={field.accept}
                                            onChange={(e) =>
                                                setFormData(
                                                    field.name,
                                                    e.target.files
                                                        ? e.target.files[0]
                                                        : null,
                                                )
                                            }
                                            className="mt-1 cursor-pointer"
                                        />
                                    ) : (
                                        <div className="relative mt-1">
                                            {field.icon && (
                                                <field.icon className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground/70" />
                                            )}
                                            <Input
                                                id={field.name}
                                                type={field.type}
                                                value={
                                                    form.data[field.name] || ''
                                                }
                                                onChange={(e) =>
                                                    setFormData(
                                                        field.name,
                                                        e.target.value,
                                                    )
                                                }
                                                className={
                                                    field.icon ? 'pl-9' : ''
                                                }
                                                placeholder={field.placeholder}
                                            />
                                        </div>
                                    )}
                                    {form.errors[field.name] && (
                                        <p className="mt-1 text-xs text-destructive">
                                            {form.errors[field.name]}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>

                        <DialogFooter className="mt-6">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setModalOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={form.processing}
                                className="bg-primary hover:bg-primary/90"
                            >
                                {form.processing ? 'Saving...' : 'Save Profile'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
