import { cn } from '@/lib/utils';
import { Inbox, SearchX, type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

export function EmptyState({
    filtered = false,
    title,
    description,
    action,
    icon: Icon,
    className,
}: {
    filtered?: boolean;
    title?: string;
    description?: string;
    action?: ReactNode;
    icon?: LucideIcon;
    className?: string;
}) {
    const IconComponent = Icon ?? (filtered ? SearchX : Inbox);

    return (
        <div className={cn('flex flex-col items-center px-4 py-11 text-center', className)}>
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-primary/70 dark:bg-secondary/60">
                <IconComponent className="h-6 w-6" />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-foreground">
                {title ?? (filtered ? 'No matches found' : 'No records yet')}
            </p>
            <p className="mt-1 max-w-[320px] text-[12px] leading-relaxed text-muted-foreground">
                {description ??
                    (filtered
                        ? 'Try a different search or clear the active filters.'
                        : 'New records will appear here once they are added.')}
            </p>
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
