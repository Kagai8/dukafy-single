import {
    type AppearanceSettings,
    type Density,
    type SidebarStyle,
} from '@/hooks/use-appearance-settings';
import { cn } from '@/lib/utils';
import { PanelLeft, PanelLeftClose } from 'lucide-react';

interface InterfacePickerProps {
    settings: AppearanceSettings;
    onChange: (patch: Partial<AppearanceSettings>) => void;
}

export function InterfacePicker({ settings, onChange }: InterfacePickerProps) {
    const radiusPercent = settings.radius;

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11.5px] font-semibold text-foreground">
                            Corner radius
                        </span>
                        <span className="text-[10.5px] font-medium text-muted-foreground tabular">
                            {Math.round((settings.radius / 100) * 24)}px
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="h-4 w-4 shrink-0 rounded-[3px] border border-border bg-muted" />
                        <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={radiusPercent}
                            onChange={(event) =>
                                onChange({ radius: Number(event.target.value) })
                            }
                            aria-label="Corner radius"
                            className="appearance-slider h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
                            style={{
                                background: `linear-gradient(to right, var(--primary) ${radiusPercent}%, var(--muted) ${radiusPercent}%)`,
                            }}
                        />
                        <span className="h-4 w-4 shrink-0 rounded-full border border-border bg-muted" />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                        <span>Square</span>
                        <span>Round</span>
                    </div>
                </div>

                <div className="sm:w-52">
                    <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                        Density
                    </span>
                    <div
                        role="radiogroup"
                        aria-label="Density"
                        className="flex rounded-xl bg-muted/70 p-1"
                    >
                        {(
                            [
                                ['comfortable', 'Comfortable'],
                                ['compact', 'Compact'],
                            ] as Array<[Density, string]>
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={settings.density === value}
                                onClick={() => onChange({ density: value })}
                                className={cn(
                                    'flex-1 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-colors',
                                    settings.density === value
                                        ? 'bg-card text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="border-t border-border/70 pt-4">
                <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                    Sidebar style
                </span>
                <div
                    role="radiogroup"
                    aria-label="Sidebar style"
                    className="grid gap-3 sm:grid-cols-2"
                >
                    {(
                        [
                            {
                                value: 'expanded' as SidebarStyle,
                                label: 'Expanded',
                                hint: 'Icons and labels',
                                icon: PanelLeft,
                            },
                            {
                                value: 'rail' as SidebarStyle,
                                label: 'Icon rail',
                                hint: 'Icons only',
                                icon: PanelLeftClose,
                            },
                        ] as const
                    ).map(({ value, label, hint, icon: Icon }) => {
                        const active = settings.sidebar === value;
                        return (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => onChange({ sidebar: value })}
                                className={cn(
                                    'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                                    active
                                        ? 'border-primary/60 bg-secondary/40 ring-2 ring-primary/15'
                                        : 'border-border bg-card hover:border-primary/40',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                                        active
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    <Icon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-[12.5px] font-semibold text-foreground">
                                        {label}
                                    </span>
                                    <span className="block text-[10.5px] text-muted-foreground">
                                        {hint}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
