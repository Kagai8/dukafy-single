import { StatusPill } from '@/components/ui/status-pill';
import React from 'react';

interface StockData {
    current_stock: number;
    reorder_level: number;
}

interface StockStatusIconProps {
    data: StockData;
}

const StockStatusIcon: React.FC<StockStatusIconProps> = ({ data }) => {
    const currentStock = Number(data.current_stock) || 0;
    const reorderLevel = Number(data.reorder_level) || 0;

    if (reorderLevel === 0) {
        return (
            <span
                title="Reorder policy not set"
                className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground"
            >
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
                Not set
            </span>
        );
    }

    if (currentStock <= 0) {
        return (
            <span title={`Out of stock — 0 on hand (reorder at ${reorderLevel})`}>
                <StatusPill tone="danger" status="Out 0" />
            </span>
        );
    }

    if (currentStock <= reorderLevel) {
        return (
            <span
                title={`Low — ${currentStock} on hand (reorder at ${reorderLevel})`}
            >
                <StatusPill tone="warning" status={`Low ${currentStock}`} />
            </span>
        );
    }

    return (
        <span title={`In stock — ${currentStock} on hand`}>
            <StatusPill tone="success" status={`In stock ${currentStock}`} />
        </span>
    );
};

export default StockStatusIcon;
