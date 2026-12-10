import { Button } from '@/components/ui/button';
import { Check, X } from 'lucide-react';
import { type ReactNode } from 'react';

interface BulkBarProps {
    count: number;
    onClear: () => void;
    children?: ReactNode;
}

export function BulkBar({ count, onClear, children }: BulkBarProps) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-[#eef7f2] px-4 py-2.5 dark:bg-secondary/40">
            <div className="flex items-center gap-2.5 text-[12px]">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check size={13} />
                </span>
                <span className="font-semibold text-foreground">
                    {count} selected
                </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
                {children}
                <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-[12px] text-muted-foreground hover:bg-card hover:text-foreground"
                    onClick={onClear}
                >
                    <X size={14} />
                    Clear
                </Button>
            </div>
        </div>
    );
}
