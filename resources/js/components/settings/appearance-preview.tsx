import { StatusPill } from '@/components/ui/status-pill';
import { cn } from '@/lib/utils';
import {
    BarChart3,
    Bell,
    Box,
    Store as Branch,
    Moon,
    Search,
    ShoppingBag,
    Sun,
    Users,
} from 'lucide-react';
import { useState } from 'react';

interface AppearancePreviewProps {
    name: string;
    slogan: string | null;
    logoUrl: string | null;
}

const orders = [
    {
        id: '#10248',
        customer: 'Priya Shah',
        items: 3,
        total: '$129.00',
        status: 'paid',
        date: 'Jan 31',
    },
    {
        id: '#10247',
        customer: 'Maya Chen',
        items: 1,
        total: '$49.00',
        status: 'paid',
        date: 'Jan 31',
    },
    {
        id: '#10246',
        customer: 'Daniel Kim',
        items: 5,
        total: '$245.00',
        status: 'processing',
        date: 'Jan 31',
    },
    {
        id: '#10245',
        customer: 'Sara Ali',
        items: 2,
        total: '$89.00',
        status: 'paid',
        date: 'Jan 30',
    },
];

const stats = [
    { label: 'Total sales', value: 'KSh 24,320' },
    { label: 'Orders', value: '142' },
    { label: 'Customers', value: '1,284' },
    { label: 'Products', value: '892' },
];

const navRows = [
    { label: 'Dashboard', icon: ShoppingBag, active: true },
    { label: 'Sales', icon: BarChart3 },
    { label: 'Products', icon: Box },
    { label: 'Inventory', icon: Branch },
    { label: 'Customers', icon: Users },
];

export function AppearancePreview({
    name,
    slogan,
    logoUrl,
}: AppearancePreviewProps) {
    const [previewDark, setPreviewDark] = useState(false);
    const initial = (name.trim()[0] ?? 'D').toUpperCase();

    return (
        <section className="overflow-hidden card-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                <div>
                    <h2 className="text-[14.5px] font-semibold text-foreground">
                        Live preview
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        See how Duka-Fy will look with your settings.
                    </p>
                </div>
                <div
                    role="radiogroup"
                    aria-label="Preview theme"
                    className="flex rounded-lg border border-border bg-muted/50 p-0.5"
                >
                    <button
                        type="button"
                        role="radio"
                        aria-checked={!previewDark}
                        onClick={() => setPreviewDark(false)}
                        className={cn(
                            'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors',
                            !previewDark
                                ? 'bg-card text-foreground shadow-sm'
                                : 'text-muted-foreground',
                        )}
                    >
                        <Sun className="h-3 w-3" />
                        Light
                    </button>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={previewDark}
                        onClick={() => setPreviewDark(true)}
                        className={cn(
                            'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors',
                            previewDark
                                ? 'bg-card text-foreground shadow-sm'
                                : 'text-muted-foreground',
                        )}
                    >
                        <Moon className="h-3 w-3" />
                        Dark
                    </button>
                </div>
            </div>

            <div className="p-4">
                <div
                    className={cn(
                        'overflow-hidden rounded-xl border border-border bg-background text-foreground',
                        previewDark && 'dark',
                    )}
                >
                    <div className="flex min-h-[290px]">
                        <aside className="hidden w-[104px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-2.5 sm:flex">
                            <div className="flex items-center gap-1.5 px-1 pb-3">
                                {logoUrl ? (
                                    <img
                                        src={logoUrl}
                                        alt=""
                                        className="h-5 w-5 rounded-md object-contain"
                                    />
                                ) : (
                                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary text-[9px] font-bold text-primary-foreground">
                                        {initial}
                                    </span>
                                )}
                                <span className="truncate text-[10px] font-semibold">
                                    {name.split(' ')[0]}
                                </span>
                            </div>
                            <div className="space-y-1">
                                {navRows.map((row) => (
                                    <div
                                        key={row.label}
                                        className={cn(
                                            'flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[9px] font-medium',
                                            row.active
                                                ? 'bg-secondary text-primary'
                                                : 'text-muted-foreground',
                                        )}
                                    >
                                        <row.icon className="h-3 w-3 shrink-0" />
                                        <span className="truncate">
                                            {row.label}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </aside>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
                                <span className="flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-[9px] text-muted-foreground">
                                    <Search className="h-2.5 w-2.5" />
                                    Search anything…
                                </span>
                                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[7px] font-bold text-primary-foreground">
                                    <Bell className="h-2 w-2" />
                                </span>
                            </div>

                            <div className="space-y-2.5 p-3">
                                <div>
                                    <p className="text-[12px] font-semibold">
                                        Good morning
                                    </p>
                                    <p className="text-[9px] text-muted-foreground">
                                        {slogan ||
                                            'Here’s what’s happening with your business today.'}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-1.5">
                                    {stats.map((stat) => (
                                        <div
                                            key={stat.label}
                                            className="rounded-lg border border-border bg-card px-2 py-1.5"
                                        >
                                            <p className="text-[8px] text-muted-foreground">
                                                {stat.label}
                                            </p>
                                            <p className="text-[10.5px] font-semibold tabular">
                                                {stat.value}
                                            </p>
                                        </div>
                                    ))}
                                </div>

                                <div className="overflow-hidden rounded-lg border border-border bg-card">
                                    <div className="flex items-center justify-between border-b border-border/70 px-2 py-1">
                                        <span className="text-[9px] font-semibold">
                                            Recent orders
                                        </span>
                                        <span className="text-[8px] font-semibold text-primary">
                                            View all
                                        </span>
                                    </div>
                                    <div className="divide-y divide-border/60">
                                        {orders.map((order) => (
                                            <div
                                                key={order.id}
                                                className="flex items-center gap-1.5 px-2 py-1 text-[8px]"
                                            >
                                                <span className="w-9 shrink-0 font-medium tabular">
                                                    {order.id}
                                                </span>
                                                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                                                    {order.customer}
                                                </span>
                                                <span className="tabular">
                                                    {order.total}
                                                </span>
                                                <StatusPill
                                                    status={order.status}
                                                    className="px-1 py-0 text-[7px]"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
