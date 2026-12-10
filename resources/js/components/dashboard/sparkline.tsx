import { cn } from '@/lib/utils';
import { useId } from 'react';

type SparkTone = 'primary' | 'success' | 'warning' | 'danger' | 'info';

const toneClass: Record<SparkTone, string> = {
    primary: 'text-primary',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-destructive',
    info: 'text-chart-2',
};

export function Sparkline({
    data,
    tone = 'primary',
    className,
}: {
    data: number[];
    tone?: SparkTone;
    className?: string;
}) {
    const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

    if (data.length < 2) {
        return null;
    }

    const width = 100;
    const height = 32;
    const pad = 3;
    const max = Math.max(...data);
    const min = Math.min(...data);
    const span = max - min || 1;

    const points = data.map((value, index) => {
        const x = pad + (index / (data.length - 1)) * (width - pad * 2);
        const y = height - pad - ((value - min) / span) * (height - pad * 2);

        return `${x.toFixed(1)} ${y.toFixed(1)}`;
    });

    const line = `M ${points.join(' L ')}`;
    const lastX = pad + width - pad * 2;
    const area = `${line} L ${lastX.toFixed(1)} ${height} L ${pad} ${height} Z`;

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className={cn('overflow-visible', toneClass[tone], className)}
        >
            <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                        offset="0%"
                        stopColor="currentColor"
                        stopOpacity={0.22}
                    />
                    <stop
                        offset="100%"
                        stopColor="currentColor"
                        stopOpacity={0}
                    />
                </linearGradient>
            </defs>
            <path d={area} fill={`url(#${gradientId})`} />
            <path
                d={line}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
            />
        </svg>
    );
}
