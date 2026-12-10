import { cn } from '@/lib/utils';
import { AlertTriangle, Info, OctagonAlert, X } from 'lucide-react';
import { type ReactNode } from 'react';

type AlertTone = 'info' | 'warning' | 'destructive';

const toneMap: Record<
    AlertTone,
    { wrapper: string; icon: string; iconNode: ReactNode }
> = {
    info: {
        wrapper: 'border-chart-2/20 bg-chart-2/8 text-foreground',
        icon: 'text-chart-2',
        iconNode: <Info size={16} />,
    },
    warning: {
        wrapper: 'border-warning/25 bg-warning/8 text-foreground',
        icon: 'text-warning',
        iconNode: <AlertTriangle size={16} />,
    },
    destructive: {
        wrapper: 'border-destructive/25 bg-destructive/8 text-foreground',
        icon: 'text-destructive',
        iconNode: <OctagonAlert size={16} />,
    },
};

interface InlineAlertProps {
    tone?: AlertTone;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    onDismiss?: () => void;
    className?: string;
}

export function InlineAlert({
    tone = 'info',
    title,
    description,
    action,
    onDismiss,
    className,
}: InlineAlertProps) {
    const styles = toneMap[tone];

    return (
        <div
            role="alert"
            className={cn(
                'flex items-start gap-3 rounded-xl border px-4 py-3',
                styles.wrapper,
                className,
            )}
        >
            <span className={cn('mt-0.5 shrink-0', styles.icon)}>
                {styles.iconNode}
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-foreground">
                    {title}
                </p>
                {description && (
                    <div className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                        {description}
                    </div>
                )}
            </div>
            {action}
            {onDismiss && (
                <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={onDismiss}
                    className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                    <X size={14} />
                </button>
            )}
        </div>
    );
}
