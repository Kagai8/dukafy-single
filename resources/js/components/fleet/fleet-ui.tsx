import { Button } from '@/components/ui/button';
import { type ReactNode } from 'react';

export function IconButton({
    label,
    onClick,
    destructive = false,
    children,
}: {
    label: string;
    onClick: () => void;
    destructive?: boolean;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            onClick={onClick}
            className={`rounded-md p-1.5 text-muted-foreground transition-colors ${
                destructive
                    ? 'hover:bg-destructive/10 hover:text-destructive'
                    : 'hover:bg-muted hover:text-foreground'
            }`}
        >
            {children}
        </button>
    );
}

export function EmptyState({
    title,
    description,
    actionLabel,
    onAction,
}: {
    title: string;
    description: string;
    actionLabel?: string;
    onAction?: () => void;
}) {
    return (
        <div className="rounded-lg border border-dashed border-border px-3 py-10 text-center">
            <p className="text-[13px] font-medium text-foreground">{title}</p>
            <p className="mx-auto mt-1 max-w-md text-[11.5px] text-muted-foreground">
                {description}
            </p>
            {actionLabel && onAction && (
                <Button size="sm" className="mt-3" onClick={onAction}>
                    {actionLabel}
                </Button>
            )}
        </div>
    );
}
