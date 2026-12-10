import { Button } from '@/components/ui/button';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    type DashboardWidgetId,
    WIDGET_LABELS,
} from '@/hooks/use-dashboard-layout';
import { cn } from '@/lib/utils';
import {
    ArrowDown,
    ArrowUp,
    Eye,
    EyeOff,
    RotateCcw,
    SlidersHorizontal,
} from 'lucide-react';

interface DashboardLayoutMenuProps {
    order: DashboardWidgetId[];
    hidden: DashboardWidgetId[];
    onMove: (id: DashboardWidgetId, direction: -1 | 1) => void;
    onToggle: (id: DashboardWidgetId) => void;
    onReset: () => void;
}

export function DashboardLayoutMenu({
    order,
    hidden,
    onMove,
    onToggle,
    onReset,
}: DashboardLayoutMenuProps) {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" size="sm">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Layout
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[280px] p-2">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                    <div>
                        <p className="text-[12.5px] font-semibold text-foreground">
                            Dashboard widgets
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                            Reorder or hide panels
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Reset dashboard layout"
                        onClick={onReset}
                        className="text-muted-foreground hover:text-foreground"
                    >
                        <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                </div>

                <ul className="mt-1 space-y-0.5">
                    {order.map((id, index) => {
                        const isHidden = hidden.includes(id);

                        return (
                            <li
                                key={id}
                                className={cn(
                                    'flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/60',
                                    isHidden && 'opacity-55',
                                )}
                            >
                                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                                    {WIDGET_LABELS[id]}
                                </span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Move ${WIDGET_LABELS[id]} up`}
                                    disabled={index === 0}
                                    onClick={() => onMove(id, -1)}
                                    className="h-6 w-6 text-muted-foreground"
                                >
                                    <ArrowUp className="h-3 w-3" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Move ${WIDGET_LABELS[id]} down`}
                                    disabled={index === order.length - 1}
                                    onClick={() => onMove(id, 1)}
                                    className="h-6 w-6 text-muted-foreground"
                                >
                                    <ArrowDown className="h-3 w-3" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={
                                        isHidden
                                            ? `Show ${WIDGET_LABELS[id]}`
                                            : `Hide ${WIDGET_LABELS[id]}`
                                    }
                                    aria-pressed={isHidden}
                                    onClick={() => onToggle(id)}
                                    className={cn(
                                        'h-6 w-6',
                                        isHidden
                                            ? 'text-muted-foreground'
                                            : 'text-primary',
                                    )}
                                >
                                    {isHidden ? (
                                        <EyeOff className="h-3 w-3" />
                                    ) : (
                                        <Eye className="h-3 w-3" />
                                    )}
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            </PopoverContent>
        </Popover>
    );
}
