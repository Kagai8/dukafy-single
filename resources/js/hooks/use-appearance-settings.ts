export type Density = 'comfortable' | 'compact';
export type SidebarStyle = 'expanded' | 'rail';

export interface AppearanceSettings {
    palette: string;
    radius: number;
    density: Density;
    sidebar: SidebarStyle;
}

export interface PalettePreset {
    name: string;
    hex: string;
}

export const palettePresets: PalettePreset[] = [
    { name: 'Indigo', hex: '#4F46E5' },
    { name: 'Royal blue', hex: '#2563EB' },
    { name: 'Teal', hex: '#0D9488' },
    { name: 'Emerald', hex: '#047857' },
    { name: 'Terracotta', hex: '#E85D4A' },
    { name: 'Graphite', hex: '#374151' },
    { name: 'Violet', hex: '#8B5CF6' },
];

export const defaultAppearance: AppearanceSettings = {
    palette: '#047857',
    radius: 50,
    density: 'comfortable',
    sidebar: 'expanded',
};

const STORAGE_KEY = 'dukafy.appearance-v2';
const STYLE_ID = 'dukafy-palette';

export function normalizeHex(value: string): string | null {
    const cleaned = value.trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
    return `#${cleaned.toUpperCase()}`;
}

function toRgb(hex: string): [number, number, number] {
    const value = hex.replace('#', '');
    return [
        parseInt(value.slice(0, 2), 16),
        parseInt(value.slice(2, 4), 16),
        parseInt(value.slice(4, 6), 16),
    ];
}

function toHex([r, g, b]: [number, number, number]): string {
    const part = (channel: number) =>
        Math.round(Math.min(255, Math.max(0, channel)))
            .toString(16)
            .padStart(2, '0');
    return `#${part(r)}${part(g)}${part(b)}`;
}

// weight = share of `target` in the mix (0 = base, 1 = target)
function mix(base: string, target: string, weight: number): string {
    const a = toRgb(base);
    const b = toRgb(target);
    return toHex([
        a[0] + (b[0] - a[0]) * weight,
        a[1] + (b[1] - a[1]) * weight,
        a[2] + (b[2] - a[2]) * weight,
    ]);
}

function isLight(hex: string): boolean {
    const [r, g, b] = toRgb(hex);
    return (r * 299 + g * 587 + b * 114) / 1000 > 160;
}

function buildPaletteStyles(hex: string): string {
    const primaryForeground = isLight(hex) ? '#10231a' : '#ffffff';
    const secondary = mix(hex, '#ffffff', 0.92);
    const secondaryForeground = mix(hex, '#000000', 0.3);
    const accent = mix(hex, '#ffffff', 0.94);
    const ring = mix(hex, '#ffffff', 0.35);

    const darkPrimary = mix(hex, '#ffffff', 0.45);
    const darkPrimaryForeground = mix(hex, '#000000', 0.82);
    const darkSecondary = mix(hex, '#0b1411', 0.86);
    const darkSecondaryForeground = mix(hex, '#ffffff', 0.82);
    const darkAccent = mix(hex, '#0b1411', 0.84);

    return `
:root {
    --primary: ${hex};
    --primary-foreground: ${primaryForeground};
    --secondary: ${secondary};
    --secondary-foreground: ${secondaryForeground};
    --accent: ${accent};
    --accent-foreground: ${secondaryForeground};
    --ring: ${ring};
    --chart-1: ${hex};
    --sidebar-primary: ${hex};
    --sidebar-primary-foreground: ${primaryForeground};
    --sidebar-accent: ${secondary};
    --sidebar-accent-foreground: ${secondaryForeground};
    --sidebar-ring: ${ring};
}
.dark {
    --primary: ${darkPrimary};
    --primary-foreground: ${darkPrimaryForeground};
    --secondary: ${darkSecondary};
    --secondary-foreground: ${darkSecondaryForeground};
    --accent: ${darkAccent};
    --accent-foreground: ${darkSecondaryForeground};
    --ring: ${darkPrimary};
    --chart-1: ${darkPrimary};
    --sidebar-primary: ${darkPrimary};
    --sidebar-primary-foreground: ${darkPrimaryForeground};
    --sidebar-accent: ${darkSecondary};
    --sidebar-accent-foreground: ${darkSecondaryForeground};
    --sidebar-ring: ${darkPrimary};
}`;
}

export function applyPalette(hex: string | null) {
    if (typeof document === 'undefined') return;

    const existing = document.getElementById(STYLE_ID);

    if (!hex || hex.toUpperCase() === defaultAppearance.palette) {
        existing?.remove();
        return;
    }

    const style =
        (existing as HTMLStyleElement | null) ??
        document.createElement('style');
    if (!existing) {
        style.id = STYLE_ID;
        document.head.appendChild(style);
    }
    style.textContent = buildPaletteStyles(hex);
}

function applyRadius(radius: number) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const rem = Math.round((radius / 100) * 1.5 * 1000) / 1000;

    root.style.setProperty('--radius', `${rem}rem`);
    root.style.setProperty('--radius-sm', `${(rem * 0.5).toFixed(3)}rem`);
    root.style.setProperty('--radius-md', `${(rem * 0.75).toFixed(3)}rem`);
    root.style.setProperty('--radius-lg', `${rem.toFixed(3)}rem`);
    root.style.setProperty('--radius-xl', `${rem.toFixed(3)}rem`);
    root.style.setProperty('--radius-2xl', `${(rem * 1.333).toFixed(3)}rem`);
    root.style.setProperty('--radius-3xl', `${(rem * 2).toFixed(3)}rem`);
}

export function applyAppearanceSettings(settings: AppearanceSettings) {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    applyPalette(settings.palette);
    applyRadius(settings.radius);
    root.dataset.density = settings.density;
    root.dataset.sidebar = settings.sidebar;
}

export function normalizeSettings(
    input?: Partial<AppearanceSettings> | null,
): AppearanceSettings {
    const palette = input?.palette ? normalizeHex(input.palette) : null;
    const radius = Number(input?.radius);

    return {
        palette: palette ?? defaultAppearance.palette,
        radius: Number.isFinite(radius)
            ? Math.min(100, Math.max(0, Math.round(radius)))
            : defaultAppearance.radius,
        density:
            input?.density === 'compact' || input?.density === 'comfortable'
                ? input.density
                : defaultAppearance.density,
        sidebar:
            input?.sidebar === 'expanded' || input?.sidebar === 'rail'
                ? input.sidebar
                : defaultAppearance.sidebar,
    };
}

export function readLocalSettings(): AppearanceSettings | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
        return normalizeSettings(parsed);
    } catch {
        return null;
    }
}

export function writeLocalSettings(settings: AppearanceSettings) {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Storage can be unavailable (private mode).
    }
}

export function clearLocalSettings() {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Storage can be unavailable (private mode).
    }
}

export function initializeAppearanceSettings(
    shared?: Partial<AppearanceSettings> | null,
) {
    if (typeof window === 'undefined') return;
    const local = readLocalSettings();
    applyAppearanceSettings(local ?? normalizeSettings(shared));
}
