import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ListFilter, Search, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

interface ToolbarSegment {
    label: string;
    active: boolean;
    onClick: () => void;
}

interface ModuleToolbarProps {
    search: string;
    onSearchChange: (value: string) => void;
    searchPlaceholder: string;
    onClear: () => void;
    activeFilterCount?: number;
    onOpenFilters?: () => void;
    segments?: ToolbarSegment[];
    children?: ReactNode;
    actions?: ReactNode;
}

export function ModuleToolbar({
    search,
    onSearchChange,
    searchPlaceholder,
    onClear,
    activeFilterCount = 0,
    onOpenFilters,
    segments,
    children,
    actions,
}: ModuleToolbarProps) {
    const [query, setQuery] = useState(search);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setQuery(search);
    }, [search]);

    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );

    const handleChange = (value: string) => {
        setQuery(value);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => onSearchChange(value), 300);
    };

    const handleClear = () => {
        if (timer.current) clearTimeout(timer.current);
        setQuery('');
        onClear();
    };

    return (
        <div className="flex w-full flex-wrap items-center gap-2">
            {segments && segments.length > 0 && (
                <div className="flex h-9 shrink-0 items-center overflow-hidden rounded-[10px] border border-border bg-card">
                    {segments.map((segment) => (
                        <button
                            key={segment.label}
                            type="button"
                            onClick={segment.onClick}
                            aria-pressed={segment.active}
                            className={cn(
                                'h-full px-3 text-[12px] font-semibold whitespace-nowrap transition-colors',
                                segment.active
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                            )}
                        >
                            {segment.label}
                        </button>
                    ))}
                </div>
            )}

            <div className="relative min-w-[12rem] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    type="search"
                    value={query}
                    onChange={(e) => handleChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="h-9 pr-9 pl-9 text-[12.5px]"
                />
                {query && (
                    <button
                        type="button"
                        onClick={handleClear}
                        aria-label="Clear search"
                        className="absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    >
                        <X size={13} />
                    </button>
                )}
            </div>

            {onOpenFilters && (
                <Button
                    variant="outline"
                    className="h-9 shrink-0 px-3 text-[12.5px]"
                    onClick={onOpenFilters}
                >
                    <ListFilter size={15} />
                    Filters
                    {activeFilterCount > 0 && (
                        <span className="ml-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular">
                            {activeFilterCount}
                        </span>
                    )}
                </Button>
            )}

            {children}

            {(query || activeFilterCount > 0) && (
                <Button
                    variant="ghost"
                    className="h-9 shrink-0 px-2.5 text-[12.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                    onClick={handleClear}
                >
                    Clear
                </Button>
            )}

            {actions && (
                <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:justify-end">
                    {actions}
                </div>
            )}
        </div>
    );
}
