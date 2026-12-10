import { Appearance, useAppearance } from '@/hooks/use-appearance';
import { cn } from '@/lib/utils';
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { HTMLAttributes } from 'react';

export default function AppearanceToggleTab({
    className = '',
    ...props
}: HTMLAttributes<HTMLDivElement>) {
    const { appearance, updateAppearance } = useAppearance();

    const themes: Array<{
        value: Appearance;
        icon: LucideIcon;
        label: string;
        description: string;
    }> = [
        {
            value: 'light',
            icon: Sun,
            label: 'Light',
            description: 'Bright, paper-white surfaces',
        },
        {
            value: 'dark',
            icon: Moon,
            label: 'Dark',
            description: 'Easy on the eyes at night',
        },
        {
            value: 'system',
            icon: Monitor,
            label: 'System',
            description: 'Follows your device setting',
        },
    ];

    return (
        <div
            role="radiogroup"
            aria-label="Appearance"
            className={cn('grid gap-3 sm:grid-cols-3', className)}
            {...props}
        >
            {themes.map(({ value, icon: Icon, label, description }) => {
                const active = appearance === value;

                return (
                    <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => updateAppearance(value)}
                        className={cn(
                            'group rounded-xl border p-2.5 text-left transition-all',
                            active
                                ? 'border-primary/60 bg-secondary/40 ring-2 ring-primary/15'
                                : 'border-border bg-card hover:border-primary/40',
                        )}
                    >
                        <span className="relative block h-[74px] overflow-hidden rounded-lg border border-border/70">
                            {value === 'dark' ? (
                                <span className="absolute inset-0 bg-[#0b1411]">
                                    <span className="absolute inset-x-0 top-0 flex h-4 items-center gap-1 border-b border-[#21352b] bg-[#101d17] px-2">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#21352b]" />
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#21352b]" />
                                    </span>
                                    <span className="absolute top-7 left-2 h-1.5 w-16 rounded-full bg-[#34d399]/70" />
                                    <span className="absolute top-10 left-2 h-1.5 w-24 rounded-full bg-[#21352b]" />
                                    <span className="absolute top-13 left-2 h-1.5 w-20 rounded-full bg-[#21352b]" />
                                </span>
                            ) : value === 'system' ? (
                                <span className="absolute inset-0 grid grid-cols-2">
                                    <span className="bg-[#f7f9f7]">
                                        <span className="absolute top-3 left-2 h-1.5 w-12 rounded-full bg-[#047857]/70" />
                                        <span className="absolute top-6 left-2 h-1.5 w-16 rounded-full bg-[#e4eae6]" />
                                        <span className="absolute top-9 left-2 h-1.5 w-14 rounded-full bg-[#e4eae6]" />
                                    </span>
                                    <span className="bg-[#0b1411]">
                                        <span className="absolute top-3 right-2 h-1.5 w-10 rounded-full bg-[#34d399]/70" />
                                        <span className="absolute top-6 right-2 h-1.5 w-14 rounded-full bg-[#21352b]" />
                                        <span className="absolute top-9 right-2 h-1.5 w-12 rounded-full bg-[#21352b]" />
                                    </span>
                                </span>
                            ) : (
                                <span className="absolute inset-0 bg-[#f7f9f7]">
                                    <span className="absolute inset-x-0 top-0 flex h-4 items-center gap-1 border-b border-[#e4eae6] bg-white px-2">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#e4eae6]" />
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#e4eae6]" />
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#e4eae6]" />
                                    </span>
                                    <span className="absolute top-7 left-2 h-1.5 w-16 rounded-full bg-[#047857]/70" />
                                    <span className="absolute top-10 left-2 h-1.5 w-24 rounded-full bg-[#e4eae6]" />
                                    <span className="absolute top-13 left-2 h-1.5 w-20 rounded-full bg-[#e4eae6]" />
                                </span>
                            )}
                        </span>
                        <span className="mt-2.5 flex items-center justify-between gap-1 px-0.5">
                            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                                <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                                {label}
                            </span>
                            {active && (
                                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <Check className="h-2.5 w-2.5" />
                                </span>
                            )}
                        </span>
                        <span className="mt-0.5 block px-0.5 text-[10.5px] text-muted-foreground">
                            {description}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
