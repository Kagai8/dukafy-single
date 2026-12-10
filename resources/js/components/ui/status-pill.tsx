import { cn } from '@/lib/utils';

type Tone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

const toneStyles: Record<Tone, { pill: string; dot: string }> = {
    success: { pill: 'bg-success/10 text-success', dot: 'bg-success' },
    warning: { pill: 'bg-warning/10 text-warning', dot: 'bg-warning' },
    info: { pill: 'bg-chart-2/10 text-chart-2', dot: 'bg-chart-2' },
    danger: { pill: 'bg-destructive/10 text-destructive', dot: 'bg-destructive' },
    neutral: {
        pill: 'bg-muted text-muted-foreground',
        dot: 'bg-muted-foreground/50',
    },
};

export function statusTone(status: string): Tone {
    const value = status.toLowerCase();

    if (/^(completed|posted|received|approved|paid|active|in stock|healthy)$/.test(value)) {
        return 'success';
    }
    if (
        value.startsWith('pending') ||
        /^(draft|void|low|low stock|partial)$/.test(value)
    ) {
        return 'warning';
    }
    if (/^(in_progress|in-progress|processing|sent|shipped)$/.test(value)) {
        return 'info';
    }
    if (/^(cancelled|canceled|failed|denied|rejected|unpaid|overdue|out|out of stock|refunded|inactive)$/.test(value)) {
        return 'danger';
    }
    return 'neutral';
}

export function StatusPill({
    status,
    tone,
    className,
}: {
    status: string;
    tone?: Tone;
    className?: string;
}) {
    const label = status ? status.replace(/_/g, ' ') : '—';
    const style = toneStyles[tone ?? statusTone(status)];

    return (
        <span
            className={cn(
                'inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[10.5px] font-semibold whitespace-nowrap capitalize',
                style.pill,
                className,
            )}
        >
            <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
            {label}
        </span>
    );
}
