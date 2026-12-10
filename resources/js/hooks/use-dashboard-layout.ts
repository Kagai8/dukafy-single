import { useEffect, useState } from 'react';

export const DASHBOARD_WIDGETS = [
    'sales',
    'goal',
    'comparison',
    'lowstock',
    'cashup',
    'recent',
    'topproducts',
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGETS)[number];

export const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
    sales: 'Sales trend',
    goal: 'Sales goal',
    comparison: 'Branch comparison',
    lowstock: 'Low stock items',
    cashup: 'Cash-up today',
    recent: 'Recent payments',
    topproducts: 'Top products',
};

export interface DashboardLayout {
    order: DashboardWidgetId[];
    hidden: DashboardWidgetId[];
}

const STORAGE_KEY = 'dukafy.dashboard.layout.v1';

function isWidgetId(value: unknown): value is DashboardWidgetId {
    return DASHBOARD_WIDGETS.includes(value as DashboardWidgetId);
}

function readLayout(): DashboardLayout {
    const fallback: DashboardLayout = {
        order: [...DASHBOARD_WIDGETS],
        hidden: [],
    };

    if (typeof window === 'undefined') {
        return fallback;
    }

    try {
        const parsed = JSON.parse(
            window.localStorage.getItem(STORAGE_KEY) ?? 'null',
        ) as Partial<DashboardLayout> | null;

        if (!parsed || !Array.isArray(parsed.order)) {
            return fallback;
        }

        const order = parsed.order.filter(isWidgetId);
        const missing = DASHBOARD_WIDGETS.filter((id) => !order.includes(id));
        const hidden = Array.isArray(parsed.hidden)
            ? parsed.hidden.filter(isWidgetId)
            : [];

        return { order: [...order, ...missing], hidden };
    } catch {
        return fallback;
    }
}

export function useDashboardLayout() {
    const [layout, setLayout] = useState<DashboardLayout>(readLayout);

    useEffect(() => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    }, [layout]);

    const move = (id: DashboardWidgetId, direction: -1 | 1) => {
        setLayout((prev) => {
            const index = prev.order.indexOf(id);
            const target = index + direction;

            if (index < 0 || target < 0 || target >= prev.order.length) {
                return prev;
            }

            const order = [...prev.order];
            [order[index], order[target]] = [order[target], order[index]];

            return { ...prev, order };
        });
    };

    const toggle = (id: DashboardWidgetId) => {
        setLayout((prev) => ({
            ...prev,
            hidden: prev.hidden.includes(id)
                ? prev.hidden.filter((entry) => entry !== id)
                : [...prev.hidden, id],
        }));
    };

    const reset = () => {
        setLayout({ order: [...DASHBOARD_WIDGETS], hidden: [] });
    };

    const visible = layout.order.filter((id) => !layout.hidden.includes(id));

    return { layout, visible, move, toggle, reset };
}
