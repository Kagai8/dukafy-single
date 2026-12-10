import {
    defaultAppearance,
    normalizeHex,
    palettePresets,
} from '@/hooks/use-appearance-settings';
import { cn } from '@/lib/utils';
import { Check, Pipette } from 'lucide-react';
import { useEffect, useState } from 'react';

const previewChips = [
    { label: 'Primary', className: 'bg-primary text-primary-foreground' },
    {
        label: 'Secondary',
        className: 'bg-secondary text-secondary-foreground',
    },
    { label: 'Success', className: 'bg-success/10 text-success' },
    { label: 'Warning', className: 'bg-warning/10 text-warning' },
    { label: 'Danger', className: 'bg-destructive/10 text-destructive' },
];

interface PalettePickerProps {
    palette: string;
    onChange: (hex: string) => void;
}

export function PalettePicker({ palette, onChange }: PalettePickerProps) {
    const [draft, setDraft] = useState(palette);

    useEffect(() => {
        setDraft(palette);
    }, [palette]);

    const commitDraft = () => {
        const normalized = normalizeHex(draft);
        if (normalized) {
            onChange(normalized);
        } else {
            setDraft(palette);
        }
    };

    const isCustom = !palettePresets.some(
        (preset) => preset.hex.toUpperCase() === palette.toUpperCase(),
    );

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
                {palettePresets.map((preset) => {
                    const active =
                        preset.hex.toUpperCase() === palette.toUpperCase();
                    return (
                        <button
                            key={preset.name}
                            type="button"
                            onClick={() => onChange(preset.hex)}
                            aria-pressed={active}
                            aria-label={`${preset.name} palette`}
                            className="group flex flex-col items-center gap-1.5"
                        >
                            <span
                                className={cn(
                                    'flex h-10 w-10 items-center justify-center rounded-full transition-transform group-hover:scale-105',
                                    active && 'ring-2 ring-offset-2',
                                )}
                                style={{
                                    backgroundColor: preset.hex,
                                    ...(active
                                        ? {
                                              boxShadow: `0 0 0 2px ${preset.hex}55`,
                                              outlineColor: preset.hex,
                                          }
                                        : {}),
                                }}
                            >
                                {active && (
                                    <Check
                                        className="h-4 w-4 text-white"
                                        strokeWidth={3}
                                    />
                                )}
                            </span>
                            <span className="text-center text-[11.5px] leading-tight font-medium text-foreground">
                                {preset.name}
                            </span>
                            <span className="text-[10px] leading-none text-muted-foreground">
                                {preset.hex}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="flex flex-col gap-4 border-t border-border/70 pt-4 sm:flex-row sm:items-end sm:justify-between">
                <label className="block">
                    <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                        Custom colour
                    </span>
                    <span className="flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-card px-2 sm:w-52">
                        <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-border">
                            <span
                                className="absolute inset-0"
                                style={{ backgroundColor: palette }}
                            />
                            <Pipette className="relative h-3.5 w-3.5 text-white mix-blend-difference" />
                            <input
                                type="color"
                                value={palette}
                                onChange={(event) =>
                                    onChange(event.target.value.toUpperCase())
                                }
                                aria-label="Pick a custom brand colour"
                                className="absolute inset-0 cursor-pointer opacity-0"
                            />
                        </span>
                        <input
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            onBlur={commitDraft}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    event.preventDefault();
                                    commitDraft();
                                }
                                if (event.key === 'Escape') {
                                    setDraft(palette);
                                }
                            }}
                            spellCheck={false}
                            maxLength={7}
                            aria-label="Custom brand colour hex value"
                            className="h-full min-w-0 flex-1 bg-transparent text-[13px] font-medium tracking-wide text-foreground outline-none"
                        />
                        {isCustom && (
                            <button
                                type="button"
                                onClick={() =>
                                    onChange(defaultAppearance.palette)
                                }
                                className="shrink-0 text-[10.5px] font-semibold text-muted-foreground hover:text-foreground"
                            >
                                Reset
                            </button>
                        )}
                    </span>
                </label>

                <div>
                    <span className="mb-1.5 block text-[11.5px] font-semibold text-foreground">
                        Preview
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {previewChips.map((chip) => (
                            <span
                                key={chip.label}
                                className={cn(
                                    'inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold',
                                    chip.className,
                                )}
                            >
                                {chip.label}
                            </span>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
