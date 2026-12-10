/* eslint-disable @typescript-eslint/no-explicit-any */
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import * as Icons from 'lucide-react';
import React from 'react';
import { route } from 'ziggy-js';

interface Mode {
    id: string;
    label: string;
    icon: string;
}

interface ModeNavigatorProps {
    modes: Mode[];
    activeMode: string;
    filters: any;
    routeName: string;
}

export const ModeNavigator: React.FC<ModeNavigatorProps> = ({
    modes,
    activeMode,
    filters,
    routeName,
}) => {
    return (
        <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {modes.map((mode) => {
                const IconComponent =
                    (Icons as any)[mode.icon] || Icons.BarChart3;
                const isActive = activeMode === mode.id;

                const handleTabChange = () => {
                    if (isActive) return;

                    router.get(
                        route(routeName),
                        { ...filters, tab: mode.id, page: 1 },
                        { preserveState: true, preserveScroll: true },
                    );
                };

                return (
                    <button
                        key={mode.id}
                        type="button"
                        onClick={handleTabChange}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                            'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all',
                            isActive
                                ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                : 'text-muted-foreground hover:bg-card/70 hover:text-foreground',
                        )}
                    >
                        <IconComponent
                            size={15}
                            className={isActive ? 'text-primary' : ''}
                        />
                        {mode.label}
                    </button>
                );
            })}
        </div>
    );
};

export default ModeNavigator;
