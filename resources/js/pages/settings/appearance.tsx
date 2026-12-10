import { Head, router, usePage } from '@inertiajs/react';
import {
    Building2,
    Image as ImageIcon,
    LayoutGrid,
    Palette,
    Pencil,
    Sparkles,
    SunMoon,
    Trash2,
    Upload,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { route } from 'ziggy-js';

import AppearanceTabs from '@/components/appearance-tabs';
import { toast } from '@/components/custom-toast';
import { AppearancePreview } from '@/components/settings/appearance-preview';
import { InterfacePicker } from '@/components/settings/interface-picker';
import { PalettePicker } from '@/components/settings/palette-picker';
import { SettingsCard } from '@/components/settings/settings-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    applyAppearanceSettings,
    clearLocalSettings,
    defaultAppearance,
    normalizeSettings,
    readLocalSettings,
    writeLocalSettings,
    type AppearanceSettings,
} from '@/hooks/use-appearance-settings';
import AppLayout from '@/layouts/app-layout';
import SettingsLayout from '@/layouts/settings/layout';
import { edit as editAppearance } from '@/routes/appearance';
import { type BreadcrumbItem } from '@/types';

const breadcrumbs: BreadcrumbItem[] = [
    {
        title: 'Appearance settings',
        href: editAppearance().url,
    },
];

interface Brand {
    id: number;
    name: string;
    slogan: string | null;
    logo_url: string | null;
    tax_pin: string | null;
    city: string | null;
    phone: string | null;
}

interface AppearanceProps {
    brand: Brand | null;
    appearance: Partial<AppearanceSettings>;
    canManageBranding: boolean;
}

const changeRows: Array<{ icon: LucideIcon; label: string }> = [
    { icon: ImageIcon, label: 'Your logo, display name and tagline' },
    { icon: Palette, label: 'App colours, buttons and highlights' },
    {
        icon: LayoutGrid,
        label: 'Interface style — radius, density and sidebar',
    },
    { icon: SunMoon, label: 'Theme stays per device (light, dark, system)' },
];

export default function Appearance({
    brand,
    appearance,
    canManageBranding,
}: AppearanceProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const initialSettings = useMemo(() => {
        const local =
            typeof window !== 'undefined' ? readLocalSettings() : null;
        return local ?? normalizeSettings(appearance);
    }, [appearance]);

    const [settings, setSettings] =
        useState<AppearanceSettings>(initialSettings);
    const [applyAll, setApplyAll] = useState(canManageBranding);
    const [saving, setSaving] = useState(false);

    const [name, setName] = useState(brand?.name ?? '');
    const [slogan, setSlogan] = useState(brand?.slogan ?? '');
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [logoPreview, setLogoPreview] = useState<string | null>(null);
    const [removeLogo, setRemoveLogo] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => {
        applyAppearanceSettings(settings);
    }, [settings]);

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    useEffect(() => {
        if (!logoFile) {
            setLogoPreview(null);
            return;
        }
        const url = URL.createObjectURL(logoFile);
        setLogoPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [logoFile]);

    const updateSettings = (patch: Partial<AppearanceSettings>) =>
        setSettings((current) => ({ ...current, ...patch }));

    const brandChanged =
        brand !== null &&
        (name !== brand.name ||
            slogan !== (brand.slogan ?? '') ||
            logoFile !== null ||
            removeLogo);

    const shownLogo = removeLogo
        ? null
        : (logoPreview ?? brand?.logo_url ?? null);
    const initial = (name.trim()[0] ?? 'D').toUpperCase();

    const finishAppearance = () => {
        if (applyAll && canManageBranding) {
            clearLocalSettings();
            router.patch(
                route('appearance.update'),
                {
                    palette: settings.palette,
                    radius: settings.radius,
                    density: settings.density,
                    sidebar: settings.sidebar,
                },
                {
                    preserveScroll: true,
                    onFinish: () => setSaving(false),
                    onError: () =>
                        toast.error('Could not save the shared appearance.'),
                },
            );
        } else {
            writeLocalSettings(settings);
            toast.success('Appearance updated on this device.');
            setSaving(false);
        }
    };

    const handleSave = () => {
        if (brandChanged && canManageBranding && brand && !name.trim()) {
            toast.error('Company display name is required.');
            return;
        }

        setSaving(true);

        if (brandChanged && canManageBranding && brand) {
            const data = new FormData();
            data.append('_method', 'PUT');
            data.append('name', name.trim());
            data.append('slogan', slogan);
            if (logoFile) data.append('logo', logoFile);
            if (removeLogo) data.append('remove_logo', '1');

            router.post(route('company-settings.update', brand.id), data, {
                forceFormData: true,
                preserveScroll: true,
                onSuccess: finishAppearance,
                onError: () => {
                    setSaving(false);
                    toast.error('Could not update the brand details.');
                },
            });
            return;
        }

        finishAppearance();
    };

    const handleReset = () => {
        setSettings(defaultAppearance);
        if (brand) {
            setName(brand.name);
            setSlogan(brand.slogan ?? '');
        }
        setLogoFile(null);
        setRemoveLogo(false);
        if (fileInput.current) fileInput.current.value = '';
    };

    const handleLogoPick = (file: File | null) => {
        if (!file) return;
        setLogoFile(file);
        setRemoveLogo(false);
    };

    const handleRemoveLogo = () => {
        if (logoFile) {
            setLogoFile(null);
            if (fileInput.current) fileInput.current.value = '';
            return;
        }
        setRemoveLogo(true);
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Appearance & branding" />

            <SettingsLayout wide>
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:items-start">
                    <div className="min-w-0 space-y-4">
                        <SettingsCard
                            icon={Building2}
                            title="Brand"
                            description="Your logo and company details."
                            footer={
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Address, PIN and receipt footer live
                                        under Company settings.
                                    </p>
                                    {canManageBranding && (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-8"
                                        >
                                            <a href="/company-settings">
                                                <Pencil className="h-3.5 w-3.5" />
                                                Full profile
                                            </a>
                                        </Button>
                                    )}
                                </div>
                            }
                        >
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center gap-4">
                                    <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted/30">
                                        {shownLogo ? (
                                            <img
                                                src={shownLogo}
                                                alt=""
                                                className="h-full w-full object-contain p-2"
                                            />
                                        ) : (
                                            <span className="text-[20px] font-semibold text-muted-foreground">
                                                {initial}
                                            </span>
                                        )}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input
                                            ref={fileInput}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            disabled={!canManageBranding}
                                            onChange={(event) =>
                                                handleLogoPick(
                                                    event.target.files?.[0] ??
                                                        null,
                                                )
                                            }
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-9"
                                            disabled={!canManageBranding}
                                            onClick={() =>
                                                fileInput.current?.click()
                                            }
                                        >
                                            <Upload className="h-3.5 w-3.5" />
                                            Replace
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-9 text-muted-foreground"
                                            disabled={
                                                !canManageBranding ||
                                                (!shownLogo && !logoFile)
                                            }
                                            onClick={handleRemoveLogo}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Remove
                                        </Button>
                                    </div>
                                    <p className="w-full text-[11px] text-muted-foreground sm:w-auto">
                                        PNG, JPG or SVG. Recommended 512 × 512.
                                    </p>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className="block">
                                        <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                                            Company display name
                                        </span>
                                        <Input
                                            value={name}
                                            onChange={(event) =>
                                                setName(event.target.value)
                                            }
                                            disabled={!canManageBranding}
                                            maxLength={255}
                                            className="h-10"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                                            Tagline (optional)
                                        </span>
                                        <Input
                                            value={slogan}
                                            onChange={(event) =>
                                                setSlogan(event.target.value)
                                            }
                                            disabled={!canManageBranding}
                                            maxLength={255}
                                            placeholder="Retail made simpler"
                                            className="h-10"
                                        />
                                    </label>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Shown on invoices and receipts.
                                    {!canManageBranding &&
                                        ' You need Company settings permission to edit branding.'}
                                </p>
                            </div>
                        </SettingsCard>

                        <SettingsCard
                            icon={Palette}
                            title="Palette"
                            description="Choose a colour palette or set a custom brand colour."
                        >
                            <PalettePicker
                                palette={settings.palette}
                                onChange={(palette) =>
                                    updateSettings({ palette })
                                }
                            />
                        </SettingsCard>

                        <SettingsCard
                            icon={LayoutGrid}
                            title="Interface"
                            description="Adjust the look and feel of the app."
                        >
                            <InterfacePicker
                                settings={settings}
                                onChange={updateSettings}
                            />
                            <div className="mt-5 border-t border-border/70 pt-4">
                                <span className="mb-2 block text-[11.5px] font-semibold text-foreground">
                                    Theme
                                </span>
                                <AppearanceTabs />
                            </div>
                        </SettingsCard>
                    </div>

                    <div className="min-w-0 space-y-4">
                        <AppearancePreview
                            name={name || 'Duka-Fy'}
                            slogan={slogan}
                            logoUrl={shownLogo}
                        />

                        <section className="card-surface p-5">
                            <div className="flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-primary" />
                                <h2 className="text-[14px] font-semibold text-foreground">
                                    What will change?
                                </h2>
                            </div>
                            <ul className="mt-3 space-y-2.5">
                                {changeRows.map((row) => (
                                    <li
                                        key={row.label}
                                        className="flex items-start gap-2.5 text-[12.5px] text-muted-foreground"
                                    >
                                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                            <row.icon className="h-3.5 w-3.5" />
                                        </span>
                                        {row.label}
                                    </li>
                                ))}
                            </ul>
                        </section>

                        <label
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                                canManageBranding
                                    ? 'border-border bg-card hover:border-primary/40'
                                    : 'cursor-not-allowed border-border/60 bg-muted/30 opacity-70'
                            }`}
                        >
                            <input
                                type="checkbox"
                                checked={applyAll && canManageBranding}
                                disabled={!canManageBranding}
                                onChange={(event) =>
                                    setApplyAll(event.target.checked)
                                }
                                className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                            />
                            <span className="min-w-0">
                                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                                    Apply to all users
                                </span>
                                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                    {canManageBranding
                                        ? 'Saves the palette and interface for everyone in your organisation. Otherwise they stay on this device.'
                                        : 'You need Company settings permission to share appearance changes.'}
                                </span>
                            </span>
                        </label>

                        <section className="flex flex-wrap items-center justify-between gap-3 card-surface p-3.5">
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10"
                                onClick={handleReset}
                            >
                                Reset to defaults
                            </Button>
                            <Button
                                type="button"
                                className="h-10 px-5 font-semibold"
                                disabled={saving}
                                onClick={handleSave}
                            >
                                {saving ? 'Saving…' : 'Save changes'}
                            </Button>
                        </section>
                    </div>
                </div>
            </SettingsLayout>
        </AppLayout>
    );
}
