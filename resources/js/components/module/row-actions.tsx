import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';

export interface RowAction {
    key: string;
    label: string;
    icon?: LucideIcon;
    destructive?: boolean;
    onSelect: () => void;
}

export function RowActions({
    actions,
    label = 'Row actions',
}: {
    actions: RowAction[];
    label?: string;
}) {
    if (actions.length === 0) {
        return <span className="text-[11px] text-muted-foreground">—</span>;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-[7px] text-muted-foreground hover:bg-secondary hover:text-primary"
                    aria-label={label}
                    onClick={(event) => event.stopPropagation()}
                >
                    <MoreHorizontal className="h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
                {actions.map((action) => (
                    <DropdownMenuItem
                        key={action.key}
                        variant={action.destructive ? 'destructive' : 'default'}
                        onSelect={action.onSelect}
                    >
                        {action.icon && <action.icon className="h-3.5 w-3.5" />}
                        {action.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
