import { toast } from '@/components/custom-toast';
import { DashboardLayoutMenu } from '@/components/dashboard/dashboard-layout-menu';
import { SalesGoal } from '@/components/dashboard/sales-goal';
import RestockChooser, {
    type RestockTarget,
} from '@/components/restock-chooser';
import { StatCard, StatStrip } from '@/components/stat-strip';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { useChartTokens } from '@/hooks/use-chart-tokens';
import {
    useDashboardLayout,
    type DashboardWidgetId,
} from '@/hooks/use-dashboard-layout';
import { useInertiaPending } from '@/hooks/use-inertia-pending';
import AppLayout from '@/layouts/app-layout';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDownRight,
    ArrowRight,
    ArrowUpRight,
    Banknote,
    Boxes,
    Store as BranchIcon,
    Check,
    ChevronDown,
    CreditCard,
    FileText,
    HandCoins,
    Package,
    PackagePlus,
    Plus,
    ShoppingCart,
    Smartphone,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
];

interface DashboardProps {
    stats: {
        total_branches: number;
        active_products: number;
        pending_transfers: number;
        low_stock_items: number;
        today_revenue: number;
        total_debt: number;
    };
    chartData: Array<{ date: string; total: number }>;
    salesSummary: {
        current: number;
        change_percent: number | null;
    };
    branchComparison: Array<{
        name: string;
        total: number;
        change_percent: number | null;
        share: number;
    }>;
    sparklines: { revenue: number[]; debt: number[] };
    goal: { month_to_date: number };
    lowStockItems: Array<{
        product_id: number;
        branch_id: number | null;
        name: string;
        sku: string;
        branch: string | null;
        current_stock: number;
        reorder_level: number;
        reorder_quantity: number;
    }>;
    cashUp: {
        total: number;
        methods: Array<{
            method: string;
            label: string;
            amount: number;
            percent: number;
        }>;
    };
    recentPayments: Array<{
        customer: string;
        reference: string;
        time: string | null;
        amount: number;
        method: string;
        status: string;
    }>;
    topProducts: Array<{
        name: string;
        sku: string;
        category: string;
        qty: number;
        revenue: number;
    }>;
    filters: { days: number };
    branches: Array<{ id: number; name: string }>;
    branchFilter: 'all' | number | null;
    canSwitchBranches: boolean;
    auth: {
        permissions?: string[];
        roles?: string[] | null;
    };
    flash?: { success?: string; error?: string; warning?: string };
}

const currency = (value: number) =>
    `KSh ${Number(value ?? 0).toLocaleString('en-KE', {
        maximumFractionDigits: 0,
    })}`;

const quickActions = [
    {
        title: 'New sale',
        href: '/pos',
        icon: ShoppingCart,
        permission: 'access-pos',
    },
    {
        title: 'New invoice',
        href: '/invoices?create=1',
        icon: FileText,
        permission: 'access-invoices',
    },
    {
        title: 'Add product',
        href: '/products?create=1',
        icon: PackagePlus,
        permission: 'access-products',
    },
    {
        title: 'Record payment',
        href: '/payments',
        icon: Wallet,
        permission: 'access-payments',
    },
    {
        title: 'Transfer stock',
        href: '/stock-transfers',
        icon: Boxes,
        permission: 'access-stock-transfers',
    },
    {
        title: 'View reports',
        href: '/valuation-reports',
        icon: TrendingUp,
        permission: 'access-valuation-reports',
    },
];

const methodIcon: Record<string, typeof Banknote> = {
    cash: Banknote,
    mpesa: Smartphone,
    card: CreditCard,
    bank_transfer: Banknote,
};

const POLL_INTERVAL_MS = 60_000;

const DASHBOARD_DATA_PROPS = [
    'stats',
    'chartData',
    'salesSummary',
    'branchComparison',
    'sparklines',
    'goal',
    'lowStockItems',
    'cashUp',
    'recentPayments',
    'topProducts',
] as const;

const widgetClass: Record<DashboardWidgetId, string> = {
    sales: 'md:col-span-2 xl:col-span-2',
    goal: '',
    comparison: '',
    lowstock: '',
    cashup: '',
    recent: '',
    topproducts: 'md:col-span-2',
};

const ChangeChip = ({ value }: { value: number | null }) => {
    if (value === null) {
        return (
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                New
            </span>
        );
    }

    const positive = value >= 0;

    return (
        <span
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                positive
                    ? 'bg-secondary text-primary'
                    : 'bg-destructive/10 text-destructive'
            }`}
        >
            {positive ? (
                <ArrowUpRight className="h-3 w-3" />
            ) : (
                <ArrowDownRight className="h-3 w-3" />
            )}
            {positive ? '+' : ''}
            {value}%
        </span>
    );
};

const StatStripSkeleton = () => (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
            <div key={index} className="card-surface p-4">
                <div className="flex items-start justify-between">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-9 w-9 rounded-xl" />
                </div>
                <Skeleton className="mt-3 h-6 w-28" />
                <Skeleton className="mt-3 h-3 w-full" />
            </div>
        ))}
    </div>
);

export default function Dashboard({
    stats,
    chartData,
    salesSummary,
    branchComparison,
    sparklines,
    goal,
    lowStockItems,
    cashUp,
    recentPayments,
    topProducts,
    filters,
    branches,
    branchFilter,
    canSwitchBranches,
    auth,
    flash,
}: DashboardProps) {
    const tokens = useChartTokens();
    const pending = useInertiaPending();
    const { layout, visible, move, toggle, reset } = useDashboardLayout();
    const [updatedAt, setUpdatedAt] = useState(() => new Date());
    const [restockTarget, setRestockTarget] = useState<RestockTarget | null>(
        null,
    );
    const pollingRef = useRef(false);
    const showSkeleton = pending && !pollingRef.current;

    const chartTotal = chartData.reduce((sum, point) => sum + point.total, 0);
    const dailyAverage =
        chartData.length > 0 ? chartTotal / chartData.length : 0;
    const bestDay = chartData.reduce<{ label: string; total: number } | null>(
        (best, point) =>
            best === null || point.total > best.total
                ? { label: point.date, total: point.total }
                : best,
        null,
    );

    const permissions = auth.permissions ?? [];
    const isSuperAdmin = auth.roles?.includes('super-administrator') ?? false;

    const periodLabel = filters.days === 7 ? 'week' : 'month';

    const selectedBranchName =
        branchFilter === null || branchFilter === 'all'
            ? 'All branches'
            : (branches.find((branch) => branch.id === branchFilter)?.name ??
              'All branches');

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        else if (flash?.error) toast.error(flash.error);
        else if (flash?.warning) toast.warning(flash.warning);
    }, [flash]);

    useEffect(() => {
        setUpdatedAt(new Date());
    }, [filters.days, branchFilter]);

    useEffect(() => {
        const interval = window.setInterval(() => {
            if (document.visibilityState !== 'visible') {
                return;
            }

            pollingRef.current = true;
            router.reload({
                only: [...DASHBOARD_DATA_PROPS],
                onFinish: () => {
                    pollingRef.current = false;
                    setUpdatedAt(new Date());
                },
            });
        }, POLL_INTERVAL_MS);

        return () => window.clearInterval(interval);
    }, []);

    const visibleActions = quickActions.filter(
        (action) =>
            isSuperAdmin ||
            !action.permission ||
            permissions.includes(action.permission),
    );

    const setPeriod = (days: number) => {
        router.get(
            '/dashboard',
            {
                days,
                ...(branchFilter !== null ? { branch: branchFilter } : {}),
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const setBranch = (value: 'all' | number) => {
        router.get(
            '/dashboard',
            { days: filters.days, branch: value },
            { preserveState: true, preserveScroll: true },
        );
    };

    const widgets: Record<DashboardWidgetId, ReactNode> = {
        sales: (
            <section className="flex h-full flex-col card-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Sales this {periodLabel}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Total sales across all channels
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="flex rounded-lg bg-muted p-0.5">
                            {[7, 30].map((days) => (
                                <button
                                    key={days}
                                    type="button"
                                    aria-pressed={filters.days === days}
                                    onClick={() => setPeriod(days)}
                                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                                        filters.days === days
                                            ? 'bg-primary text-primary-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {days === 7 ? 'Week' : 'Month'}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-2 flex flex-wrap items-end gap-2.5">
                    <p className="text-[30px] leading-none font-semibold tracking-tight text-foreground tabular">
                        {currency(salesSummary.current)}
                    </p>
                    <ChangeChip value={salesSummary.change_percent} />
                    <span className="pb-0.5 text-[11px] text-muted-foreground">
                        vs last {periodLabel}
                    </span>
                </div>

                {showSkeleton ? (
                    <Skeleton className="mt-3 h-[212px] w-full rounded-xl" />
                ) : (
                    <div className="relative mt-3 h-[212px] w-full">
                        {salesSummary.current === 0 && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl">
                                <p className="text-sm font-medium text-foreground">
                                    No sales recorded this {periodLabel}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    Sales will chart here as your team records
                                    them.
                                </p>
                            </div>
                        )}
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                                data={chartData}
                                margin={{
                                    top: 8,
                                    right: 8,
                                    left: 0,
                                    bottom: 0,
                                }}
                            >
                                <defs>
                                    <linearGradient
                                        id="salesFill"
                                        x1="0"
                                        y1="0"
                                        x2="0"
                                        y2="1"
                                    >
                                        <stop
                                            offset="0%"
                                            stopColor={tokens.primary}
                                            stopOpacity={0.24}
                                        />
                                        <stop
                                            offset="100%"
                                            stopColor={tokens.primary}
                                            stopOpacity={0.02}
                                        />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid
                                    strokeDasharray="4 4"
                                    stroke={tokens.border}
                                    vertical={false}
                                />
                                <XAxis
                                    dataKey="date"
                                    tickLine={false}
                                    axisLine={false}
                                    tick={{
                                        fontSize: 11,
                                        fill: tokens.mutedForeground,
                                    }}
                                    minTickGap={16}
                                    interval={0}
                                />
                                <YAxis
                                    tickLine={false}
                                    axisLine={false}
                                    width={56}
                                    tick={{
                                        fontSize: 11,
                                        fill: tokens.mutedForeground,
                                    }}
                                    tickFormatter={(value: number) =>
                                        value >= 1000
                                            ? `${Math.round(value / 1000)}K`
                                            : `${value}`
                                    }
                                />
                                <Tooltip
                                    cursor={{
                                        stroke: tokens.success,
                                        strokeDasharray: '4 4',
                                    }}
                                    contentStyle={{
                                        borderRadius: 12,
                                        border: `1px solid ${tokens.border}`,
                                        background: tokens.popover,
                                        color: tokens.popoverForeground,
                                        fontSize: 12,
                                    }}
                                    formatter={(value) =>
                                        currency(Number(value))
                                    }
                                />
                                <Area
                                    type="monotone"
                                    dataKey="total"
                                    name="Sales"
                                    stroke={tokens.primary}
                                    strokeWidth={2.5}
                                    fill="url(#salesFill)"
                                    dot={{
                                        r: 2.5,
                                        strokeWidth: 2,
                                        stroke: tokens.card,
                                        fill: tokens.primary,
                                    }}
                                    activeDot={{
                                        r: 4,
                                        strokeWidth: 2,
                                        stroke: tokens.card,
                                        fill: tokens.primary,
                                    }}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                )}

                {!showSkeleton && chartTotal > 0 && (
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                        <span>
                            Daily average{' '}
                            <span className="font-semibold text-foreground tabular">
                                {currency(dailyAverage)}
                            </span>
                        </span>
                        {bestDay && (
                            <span>
                                Best day {bestDay.label} ·{' '}
                                <span className="font-semibold text-foreground tabular">
                                    {currency(bestDay.total)}
                                </span>
                            </span>
                        )}
                    </div>
                )}
            </section>
        ),
        goal: <SalesGoal monthToDate={goal.month_to_date} />,
        comparison: (
            <section className="flex h-full flex-col card-surface p-4">
                <h2 className="text-[15px] font-semibold text-foreground">
                    Top branches
                </h2>
                <p className="text-xs text-muted-foreground">
                    Total sales this {periodLabel}
                </p>

                {showSkeleton ? (
                    <div className="mt-4 space-y-4">
                        {[0, 1, 2].map((index) => (
                            <div key={index}>
                                <Skeleton className="h-3 w-24" />
                                <Skeleton className="mt-2 h-3 w-16" />
                                <Skeleton className="mt-2 h-1.5 w-full" />
                            </div>
                        ))}
                    </div>
                ) : branchComparison.length === 0 ? (
                    <div className="mt-8 text-center text-xs text-muted-foreground">
                        No branch sales in this period.
                    </div>
                ) : (
                    <>
                        <div className="mt-4 space-y-4">
                            {branchComparison.slice(0, 4).map((branch) => (
                                <div key={branch.name}>
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="truncate text-[13px] font-semibold text-foreground">
                                            {branch.name}
                                        </p>
                                        <ChangeChip
                                            value={branch.change_percent}
                                        />
                                    </div>
                                    <p className="mt-0.5 text-[12px] font-semibold text-foreground tabular">
                                        {currency(branch.total)}
                                    </p>
                                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                        <div
                                            className="h-full rounded-full bg-primary transition-all"
                                            style={{
                                                width: `${Math.max(4, branch.share)}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                        {branchComparison.length > 4 && (
                            <Link
                                href="/branches"
                                className="mt-auto flex items-center justify-between border-t border-border/60 pt-3 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                            >
                                +{branchComparison.length - 4} more branches
                                <ArrowRight className="h-3 w-3" />
                            </Link>
                        )}
                    </>
                )}
            </section>
        ),
        lowstock: (
            <section className="flex h-full flex-col card-surface p-4">
                <div className="mb-3 flex items-start justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Low stock items
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            {stats.low_stock_items}{' '}
                            {stats.low_stock_items === 1 ? 'item' : 'items'}{' '}
                            below reorder level
                        </p>
                    </div>
                    <Link
                        href="/stocks"
                        className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        View all <ArrowRight className="h-3 w-3" />
                    </Link>
                </div>

                {lowStockItems.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                        Stock levels look healthy.
                    </div>
                ) : (
                    <ul className="flex-1 divide-y divide-border/60">
                        {lowStockItems.map((item, index) => (
                            <li
                                key={`${item.sku}-${index}`}
                                className="flex items-center gap-2.5 py-2"
                            >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                                    <Boxes className="h-4 w-4" />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <Link
                                        href={`/stocks?search=${encodeURIComponent(item.sku)}`}
                                        className="block truncate text-[12.5px] font-medium text-foreground transition-colors hover:text-primary"
                                    >
                                        {item.name}
                                    </Link>
                                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                                        SKU: {item.sku}
                                        {item.branch ? ` · ${item.branch}` : ''}
                                    </p>
                                </div>
                                <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                                    {item.current_stock} left
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setRestockTarget({
                                            product_id: item.product_id,
                                            branch_id: item.branch_id,
                                            name: item.name,
                                            sku: item.sku,
                                            branch_name: item.branch,
                                            current_stock: item.current_stock,
                                            reorder_level: item.reorder_level,
                                            reorder_quantity:
                                                item.reorder_quantity,
                                        })
                                    }
                                    aria-label={`Restock ${item.name}`}
                                    title={`Restock ${item.name}`}
                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                                >
                                    <Plus className="h-3 w-3" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        ),
        cashup: (
            <section className="flex h-full flex-col card-surface p-4">
                <div className="flex items-start justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Cash-up today
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Total collected and reconciled
                        </p>
                    </div>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-secondary-foreground">
                        Today
                    </span>
                </div>

                <p className="mt-2 text-[24px] leading-none font-semibold tracking-tight text-foreground tabular">
                    {currency(cashUp.total)}
                </p>

                <div className="mt-4 flex-1 space-y-3">
                    {cashUp.methods.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                            No payments recorded today yet.
                        </div>
                    ) : (
                        cashUp.methods.map((method) => {
                            const Icon = methodIcon[method.method] ?? Banknote;

                            return (
                                <div
                                    key={method.method}
                                    className="flex items-center gap-2.5"
                                >
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                        <Icon className="h-3.5 w-3.5" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[12px] font-medium text-foreground">
                                                {method.label}
                                            </span>
                                            <span className="text-[11px] text-muted-foreground tabular">
                                                {method.percent}%
                                            </span>
                                        </div>
                                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
                                            <div
                                                className="h-full rounded-full bg-primary"
                                                style={{
                                                    width: `${method.percent}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                    <span className="w-20 shrink-0 text-right text-[12px] font-semibold text-foreground tabular">
                                        {currency(method.amount)}
                                    </span>
                                </div>
                            );
                        })
                    )}
                </div>
            </section>
        ),
        recent: (
            <section className="flex h-full flex-col card-surface p-4">
                <div className="mb-3 flex items-start justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Recent payments
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Latest customer payments
                        </p>
                    </div>
                    <Link
                        href="/payments"
                        className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        View all <ArrowRight className="h-3 w-3" />
                    </Link>
                </div>

                {recentPayments.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                        Payments will appear as customers pay.
                    </div>
                ) : (
                    <ul className="flex-1 divide-y divide-border/60">
                        {recentPayments.map((payment, index) => {
                            const methodKey = payment.method
                                .toLowerCase()
                                .replace(/\s+/g, '_');
                            const MethodIcon =
                                methodIcon[methodKey] ?? Banknote;

                            return (
                                <li
                                    key={`${payment.reference}-${index}`}
                                    className="flex items-center gap-2.5 py-2"
                                >
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                                        <MethodIcon className="h-3.5 w-3.5" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                            {payment.customer}
                                        </p>
                                        <p className="truncate text-[10px] text-muted-foreground">
                                            {payment.reference}
                                            {payment.time
                                                ? ` · ${payment.time}`
                                                : ''}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[12px] font-semibold text-foreground tabular">
                                            {currency(payment.amount)}
                                        </p>
                                        <StatusPill
                                            status={payment.status}
                                            className="px-1.5 py-0"
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        ),
        topproducts: (
            <section className="flex h-full flex-col card-surface p-4">
                <div className="mb-2 flex items-start justify-between">
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Top products
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Best performing products this {periodLabel}
                        </p>
                    </div>
                    <Link
                        href="/sale-items"
                        className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        View all <ArrowRight className="h-3 w-3" />
                    </Link>
                </div>

                {topProducts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                        Sold products will be ranked here.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-0 text-left sm:min-w-[560px]">
                            <thead>
                                <tr className="border-b border-border text-[10px] tracking-wide text-muted-foreground uppercase">
                                    <th className="py-2 pr-3 font-medium">#</th>
                                    <th className="py-2 pr-3 font-medium">
                                        Product
                                    </th>
                                    <th className="hidden py-2 pr-3 font-medium sm:table-cell">
                                        SKU
                                    </th>
                                    <th className="hidden py-2 pr-3 font-medium sm:table-cell">
                                        Category
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Units sold
                                    </th>
                                    <th className="py-2 text-right font-medium">
                                        Revenue
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {topProducts.map((product, index) => (
                                    <tr
                                        key={`${product.sku}-${index}`}
                                        className="text-[12.5px] transition-colors hover:bg-muted/40"
                                    >
                                        <td className="py-2.5 pr-3 text-muted-foreground tabular">
                                            {index + 1}
                                        </td>
                                        <td className="max-w-[150px] truncate py-2.5 pr-3 font-medium text-foreground sm:max-w-none">
                                            {product.name}
                                        </td>
                                        <td className="hidden py-2.5 pr-3 font-mono text-[11px] text-muted-foreground sm:table-cell">
                                            {product.sku}
                                        </td>
                                        <td className="hidden py-2.5 pr-3 text-muted-foreground sm:table-cell">
                                            {product.category}
                                        </td>
                                        <td className="py-2.5 pr-3 text-right text-foreground tabular">
                                            {product.qty.toLocaleString()}
                                        </td>
                                        <td className="py-2.5 text-right font-semibold text-foreground tabular">
                                            {currency(product.revenue)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        ),
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Dashboard" />

            <div className="flex flex-col gap-4 p-4 pt-0 lg:p-5 lg:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                        title="Refreshes every minute"
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground"
                    >
                        <span className="relative flex h-1.5 w-1.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                        </span>
                        Live
                        <span className="font-normal text-muted-foreground/80">
                            · updated {formatTime(updatedAt)}
                        </span>
                    </span>
                    <div className="flex items-center gap-2">
                        {canSwitchBranches && (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button
                                        type="button"
                                        className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
                                    >
                                        <BranchIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                        <span className="truncate">
                                            {selectedBranchName}
                                        </span>
                                        <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                                    </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                    align="end"
                                    className="w-56"
                                >
                                    <DropdownMenuLabel className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        View analytics for
                                    </DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onSelect={() => setBranch('all')}
                                    >
                                        <BranchIcon className="h-4 w-4" />
                                        <span className="flex-1">
                                            All branches
                                        </span>
                                        {branchFilter === 'all' && (
                                            <Check className="h-4 w-4 text-primary" />
                                        )}
                                    </DropdownMenuItem>
                                    {branches.length > 0 && (
                                        <DropdownMenuSeparator />
                                    )}
                                    {branches.map((branch) => (
                                        <DropdownMenuItem
                                            key={branch.id}
                                            onSelect={() =>
                                                setBranch(branch.id)
                                            }
                                        >
                                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-secondary text-[9px] font-semibold text-primary">
                                                {branch.name
                                                    .slice(0, 1)
                                                    .toUpperCase()}
                                            </span>
                                            <span className="flex-1 truncate">
                                                {branch.name}
                                            </span>
                                            {branchFilter === branch.id && (
                                                <Check className="h-4 w-4 text-primary" />
                                            )}
                                        </DropdownMenuItem>
                                    ))}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}
                        <DashboardLayoutMenu
                            order={layout.order}
                            hidden={layout.hidden}
                            onMove={move}
                            onToggle={toggle}
                            onReset={reset}
                        />
                    </div>
                </div>

                {showSkeleton ? (
                    <StatStripSkeleton />
                ) : (
                    <StatStrip columns={4}>
                        <StatCard
                            label="Collected today"
                            value={currency(stats.today_revenue)}
                            hint="Received today · 7-day trend"
                            icon={Banknote}
                            tone="success"
                            sparkline={sparklines.revenue}
                            sparkTone="success"
                        />
                        <StatCard
                            label="Outstanding debt"
                            value={currency(stats.total_debt)}
                            hint="New debt added over the last 7 days"
                            icon={HandCoins}
                            tone="warning"
                            sparkline={sparklines.debt}
                            sparkTone="warning"
                        />
                        <StatCard
                            label="Active catalogue"
                            value={stats.active_products.toLocaleString()}
                            hint={
                                stats.total_branches > 1
                                    ? `Catalogue-wide · ${stats.total_branches} branches`
                                    : 'Catalogue-wide · stock varies per branch'
                            }
                            icon={Package}
                            tone="info"
                        />
                        <StatCard
                            label="Low stock"
                            value={stats.low_stock_items.toLocaleString()}
                            hint={`${stats.pending_transfers} transfers awaiting dispatch`}
                            icon={AlertTriangle}
                            tone="danger"
                        />
                    </StatStrip>
                )}

                <section className="card-surface p-4">
                    <h2 className="mb-3 text-[15px] font-semibold text-foreground">
                        Quick actions
                    </h2>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                        {visibleActions.map((action) => (
                            <Link
                                key={action.title}
                                href={action.href}
                                className="group flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-2 py-3 text-center transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-secondary/40"
                            >
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                                    <action.icon className="h-[18px] w-[18px]" />
                                </span>
                                <span className="text-[12.5px] font-medium text-foreground">
                                    {action.title}
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {visible
                        .filter(
                            (id) =>
                                !(
                                    id === 'comparison' &&
                                    typeof branchFilter === 'number'
                                ),
                        )
                        .map((id) => (
                            <div
                                key={id}
                                className={cn('min-w-0', widgetClass[id])}
                            >
                                {widgets[id]}
                            </div>
                        ))}
                </div>
            </div>
            <RestockChooser
                target={restockTarget}
                onClose={() => setRestockTarget(null)}
            />
        </AppLayout>
    );
}
