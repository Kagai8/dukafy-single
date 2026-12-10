/* eslint-disable @typescript-eslint/no-explicit-any */
import { StatCard, StatStrip } from '@/components/stat-strip';
import * as Icons from 'lucide-react';
import React from 'react';

interface StatItem {
    key: string;
    label: string;
    type: 'currency' | 'number' | 'percentage';
    icon: string;
    color?: string;
}

interface StatsGridProps {
    config: StatItem[];
    data: Record<string, any>;
    loading?: boolean;
}

type StatTone =
    | 'primary'
    | 'success'
    | 'warning'
    | 'danger'
    | 'info'
    | 'neutral';

const toneFromColor = (color?: string): StatTone => {
    if (!color) return 'primary';
    if (/emerald|green|success/.test(color)) return 'success';
    if (/orange|amber|yellow|warning/.test(color)) return 'warning';
    if (/red|rose|destructive/.test(color)) return 'danger';
    if (/blue|sky|indigo|cyan/.test(color)) return 'info';
    return 'primary';
};

const formatValue = (value: any, type: StatItem['type']) => {
    if (value === undefined || value === null || value === '') return '—';

    const numeric = Number(value);

    if (Number.isNaN(numeric)) return String(value);

    if (type === 'currency') {
        return new Intl.NumberFormat('en-KE', {
            style: 'currency',
            currency: 'KES',
            maximumFractionDigits: 2,
        }).format(numeric);
    }

    if (type === 'percentage') return `${numeric}%`;

    return numeric.toLocaleString('en-KE');
};

export const StatsGrid: React.FC<StatsGridProps> = ({
    config,
    data,
    loading,
}) => {
    return (
        <StatStrip columns={4}>
            {config.map((stat) => {
                const IconComponent =
                    (Icons as any)[stat.icon] || Icons.BarChart3;

                return (
                    <StatCard
                        key={stat.key}
                        label={stat.label}
                        value={
                            loading
                                ? '…'
                                : formatValue(data?.[stat.key], stat.type)
                        }
                        icon={IconComponent}
                        tone={toneFromColor(stat.color)}
                    />
                );
            })}
        </StatStrip>
    );
};

export default StatsGrid;
