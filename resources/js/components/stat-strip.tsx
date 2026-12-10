import { Sparkline } from '@/components/dashboard/sparkline';
import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

type StatTone =
    | 'primary'
    | 'success'
    | 'warning'
    | 'danger'
    | 'info'
    | 'neutral';

const toneClasses: Record<StatTone, string> = {
    primary: 'bg-secondary text-primary',
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    danger: 'bg-destructive/10 text-destructive',
    info: 'bg-chart-2/10 text-chart-2',
    neutral: 'bg-muted text-muted-foreground',
};

interface StatCardProps {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon: LucideIcon;
    tone?: StatTone;
    sparkline?: number[];
    sparkTone?: 'primary' | 'success' | 'warning' | 'danger' | 'info';
}

export function StatCard({
    label,
    value,
    hint,
    icon: Icon,
    tone = 'primary',
    sparkline,
    sparkTone = 'primary',
}: StatCardProps) {
    const hasSparkline = sparkline && sparkline.length > 1;

    return (
        <div className="min-w-0 card-surface p-4">
            <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 pt-0.5 text-[10px] font-semibold tracking-[0.12em] break-words text-muted-foreground uppercase">
                    {label}
                </p>
                <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${toneClasses[tone]}`}
                >
                    <Icon className="h-[15px] w-[15px]" />
                </span>
            </div>
            <p className="mt-2.5 text-[22px] leading-none font-semibold tracking-tight break-words text-foreground tabular sm:text-[24px]">
                {value}
            </p>
            {hasSparkline ? (
                <div className="mt-2 flex items-end justify-between gap-2">
                    {hint ? (
                        <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                            {hint}
                        </p>
                    ) : (
                        <span />
                    )}
                    <Sparkline
                        data={sparkline}
                        tone={sparkTone}
                        className="hidden h-7 w-20 shrink-0 min-[420px]:block"
                    />
                </div>
            ) : (
                hint && (
                    <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                        {hint}
                    </p>
                )
            )}
        </div>
    );
}

export function StatStrip({
    children,
    columns = 4,
}: {
    children: ReactNode;
    columns?: 3 | 4 | 5;
}) {
    const gridClass =
        columns === 3
            ? 'grid-cols-1 sm:grid-cols-3'
            : columns === 5
              ? 'grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5'
              : 'grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4';

    return <div className={`grid gap-3 ${gridClass}`}>{children}</div>;
}
