import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn, formatDate } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDownToLine,
    ArrowLeftRight,
    ArrowUpRight,
    CalendarClock,
    ClipboardCheck,
    ListChecks,
    MapPin,
    Package,
    PackageOpen,
    Printer,
    Receipt,
    Truck,
    Wallet,
    type LucideIcon,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { route } from 'ziggy-js';

export interface OverviewStats {
    due: number;
    overdue: number;
    dispatch: number;
    dispatch_overdue: number;
    stock_value: number;
    stock_lines: number;
    spend_30d: number;
    spend_unpaid: number;
}

export interface OverviewAttentionItem {
    type: 'delivery' | 'dispatch' | 'unplaced';
    title: string;
    subtitle: string;
    date: string | null;
    days: number;
    href: string;
}

export interface OverviewFlowPoint {
    date: string;
    label: string;
    short: string;
    inbound: number;
    outbound: number;
}

export interface OverviewCategory {
    name: string;
    value: number;
}

export interface OverviewSpendPoint {
    date: string;
    label: string;
    value: number;
}

export interface OverviewUpcoming {
    date: string;
    number: string;
    supplier: string;
    status: string;
}

export interface OverviewDock {
    time: string | null;
    dock: string;
    party: string;
    direction: 'inbound' | 'outbound';
    status: string;
}

export interface OverviewActivity {
    at: string | null;
    text: string;
    product: string;
    change: number;
    tone: 'in' | 'out';
}

export interface OverviewToday {
    docks: OverviewDock[];
    tasks: number;
    putaway: number;
}

export interface OverviewData {
    flow: OverviewFlowPoint[];
    categories: OverviewCategory[];
    spend: { series: OverviewSpendPoint[]; total: number };
    upcoming: OverviewUpcoming[];
    today: OverviewToday | null;
    recent: OverviewActivity[];
}

interface OverviewTabProps {
    branchName: string;
    features: string[];
    stats: OverviewStats;
    attention: OverviewAttentionItem[];
    overview: OverviewData;
    can: { viewPurchaseOrders: boolean; viewTransfers: boolean };
    canPrintLabels: boolean;
    onOpenLabels: () => void;
    go: (query: Record<string, string | number>) => void;
}

const money = (value: number) =>
    `KSh ${Number(value ?? 0).toLocaleString('en-KE', {
        maximumFractionDigits: 0,
    })}`;

function OverviewStat({
    label,
    value,
    hint,
    icon: Icon,
    tone = 'primary',
}: {
    label: string;
    value: ReactNode;
    hint: ReactNode;
    icon: LucideIcon;
    tone?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
}) {
    const tones: Record<string, string> = {
        primary: 'bg-primary/10 text-primary',
        success: 'bg-success/10 text-success',
        warning: 'bg-warning/10 text-warning',
        danger: 'bg-destructive/10 text-destructive',
        neutral: 'bg-muted text-muted-foreground',
    };

    return (
        <div className="card-surface p-4">
            <div className="flex items-center gap-2.5">
                <span
                    className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                        tones[tone],
                    )}
                >
                    <Icon size={15} />
                </span>
                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {label}
                </p>
            </div>
            <p className="mt-3 truncate text-[23px] leading-none font-semibold tracking-tight text-foreground tabular">
                {value}
            </p>
            <div className="mt-1.5 truncate text-[11px] leading-snug text-muted-foreground">
                {hint}
            </div>
        </div>
    );
}

function FlowChart({ flow }: { flow: OverviewFlowPoint[] }) {
    const max = Math.max(
        1,
        ...flow.flatMap((point) => [point.inbound, point.outbound]),
    );

    return (
        <div className="flex h-[150px] items-end gap-[3px] sm:gap-1.5">
            {flow.map((point, index) => (
                <div
                    key={point.date}
                    className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                >
                    <div className="flex h-[118px] w-full items-end justify-center gap-[2px] sm:gap-[3px]">
                        <div
                            className="w-1/2 max-w-[11px] rounded-t-[2px] bg-primary"
                            style={{
                                height: `${Math.max(3, (point.inbound / max) * 100)}%`,
                            }}
                            title={`${point.label} · ${point.inbound} in`}
                        />
                        <div
                            className="w-1/2 max-w-[11px] rounded-t-[2px] bg-muted-foreground/30"
                            style={{
                                height: `${Math.max(3, (point.outbound / max) * 100)}%`,
                            }}
                            title={`${point.label} · ${point.outbound} out`}
                        />
                    </div>
                    <span className="text-[9px] text-muted-foreground sm:hidden">
                        {index % 3 === 0 ? point.short : ''}
                    </span>
                    <span className="hidden text-[9.5px] text-muted-foreground sm:block">
                        {point.short}
                    </span>
                </div>
            ))}
        </div>
    );
}

function CategoryValue({ categories }: { categories: OverviewCategory[] }) {
    const max = Math.max(1, ...categories.map((row) => row.value));
    const shades = [
        'bg-primary',
        'bg-primary/80',
        'bg-primary/65',
        'bg-primary/50',
        'bg-primary/40',
    ];

    if (categories.length === 0) {
        return (
            <p className="py-10 text-center text-[12px] text-muted-foreground">
                No stock on hand yet.
            </p>
        );
    }

    return (
        <ul className="space-y-3.5 pt-1">
            {categories.map((row, index) => (
                <li key={row.name}>
                    <div className="mb-1 flex items-baseline justify-between gap-3">
                        <span className="truncate text-[12px] font-medium text-foreground">
                            {row.name}
                        </span>
                        <span className="shrink-0 text-[11.5px] text-muted-foreground tabular">
                            {money(row.value)}
                        </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                            className={cn(
                                'h-full rounded-full',
                                shades[index] ?? 'bg-primary/40',
                            )}
                            style={{
                                width: `${Math.max(4, (row.value / max) * 100)}%`,
                            }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

function SpendSparkline({
    series,
    total,
    unpaid,
}: {
    series: OverviewSpendPoint[];
    total: number;
    unpaid: number;
}) {
    const values = series.map((point) => point.value);
    const max = Math.max(1, ...values);
    const step = values.length > 1 ? 100 / (values.length - 1) : 100;
    const points = values.map((value, index) => ({
        x: index * step,
        y: 30 - (value / max) * 26,
    }));
    const line = points.map((point) => `${point.x},${point.y}`).join(' ');
    const area = points.length
        ? `M0,32 L${points.map((point) => `${point.x},${point.y}`).join(' L')} L100,32 Z`
        : '';

    return (
        <div>
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-[22px] font-semibold tracking-tight text-foreground tabular">
                    {money(total)}
                </p>
                <span
                    className={cn(
                        'text-[10.5px] font-semibold',
                        unpaid > 0 ? 'text-warning' : 'text-muted-foreground',
                    )}
                >
                    {unpaid > 0 ? `${money(unpaid)} unpaid` : 'Settled'}
                </span>
            </div>
            <svg
                viewBox="0 0 100 32"
                preserveAspectRatio="none"
                className="mt-3 h-24 w-full"
                role="img"
                aria-label="Delivery spend over the last 30 days"
            >
                <defs>
                    <linearGradient
                        id="overview-spend-fill"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                    >
                        <stop
                            offset="0%"
                            stopColor="currentColor"
                            stopOpacity="0.25"
                        />
                        <stop
                            offset="100%"
                            stopColor="currentColor"
                            stopOpacity="0"
                        />
                    </linearGradient>
                </defs>
                <g className="text-primary">
                    {area && <path d={area} fill="url(#overview-spend-fill)" />}
                    {line && (
                        <polyline
                            points={line}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.4"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                        />
                    )}
                </g>
            </svg>
            <div className="mt-1 flex justify-between text-[9.5px] text-muted-foreground">
                <span>{series[0]?.label}</span>
                <span>Last 30 days</span>
                <span>{series[series.length - 1]?.label}</span>
            </div>
        </div>
    );
}

function ShortcutTile({
    icon: Icon,
    label,
    hint,
    onClick,
    href,
}: {
    icon: LucideIcon;
    label: string;
    hint: string;
    onClick?: () => void;
    href?: string;
}) {
    const className =
        'group flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';
    const body = (
        <>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-foreground">
                    {label}
                </span>
                <span className="block truncate text-[10.5px] text-muted-foreground">
                    {hint}
                </span>
            </span>
            <ArrowUpRight
                size={13}
                className="shrink-0 text-muted-foreground/50 transition-colors group-hover:text-primary"
            />
        </>
    );

    if (href) {
        return (
            <Link href={href} className={className}>
                {body}
            </Link>
        );
    }

    return (
        <button type="button" onClick={onClick} className={className}>
            {body}
        </button>
    );
}

function AttentionCard({
    items,
    can,
}: {
    items: OverviewAttentionItem[];
    can: { viewPurchaseOrders: boolean; viewTransfers: boolean };
}) {
    return (
        <section className="flex flex-col card-surface p-4">
            <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-foreground">
                    Needs attention
                </h2>
                <Badge variant="outline" className="font-normal">
                    {items.length} item{items.length === 1 ? '' : 's'}
                </Badge>
            </div>

            {items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-[12px] text-muted-foreground">
                    Nothing overdue — inbound and dispatch are on schedule.
                </p>
            ) : (
                <ul className="divide-y divide-border">
                    {items.map((item) => {
                        const openable =
                            item.type === 'delivery'
                                ? can.viewPurchaseOrders
                                : item.type === 'dispatch'
                                  ? can.viewTransfers
                                  : true;

                        return (
                            <li
                                key={`${item.type}-${item.title}`}
                                className="flex items-center justify-between gap-3 py-2.5"
                            >
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
                                        <AlertTriangle size={14} />
                                    </span>
                                    <div className="min-w-0">
                                        <p className="truncate text-[12.5px] font-semibold text-foreground">
                                            {item.title}
                                        </p>
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            {item.type === 'unplaced'
                                                ? item.subtitle
                                                : `${
                                                      item.type === 'delivery'
                                                          ? 'From'
                                                          : 'To'
                                                  } ${item.subtitle} · due ${
                                                      item.date
                                                          ? formatDate(
                                                                item.date,
                                                            )
                                                          : '—'
                                                  }`}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                                        {item.type === 'unplaced'
                                            ? item.days > 0
                                                ? `oldest ${item.days}d`
                                                : 'not placed'
                                            : `${item.days}d late`}
                                    </span>
                                    {openable && (
                                        <Link
                                            href={item.href}
                                            className="text-[11px] font-semibold text-primary hover:underline"
                                        >
                                            Open
                                        </Link>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

function TodayCard({ today }: { today: OverviewToday }) {
    return (
        <section className="flex flex-col card-surface p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-foreground">
                Today
            </h2>

            {today.docks.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
                    No dock bookings today.
                </p>
            ) : (
                <ul className="space-y-2.5">
                    {today.docks.map((dock, index) => (
                        <li
                            key={`${dock.time}-${dock.dock}-${index}`}
                            className="flex gap-2.5"
                        >
                            <span className="w-10 shrink-0 pt-0.5 text-[11px] font-semibold text-foreground tabular">
                                {dock.time ?? '—'}
                            </span>
                            <span
                                className={cn(
                                    'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                                    dock.status === 'checked_in'
                                        ? 'bg-primary'
                                        : 'bg-muted-foreground/40',
                                )}
                            />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[12px] font-medium text-foreground">
                                    {dock.party}
                                </p>
                                <p className="truncate text-[10.5px] text-muted-foreground">
                                    {dock.dock} ·{' '}
                                    {dock.direction === 'inbound'
                                        ? 'Inbound'
                                        : 'Outbound'}
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
                <div className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                    <ListChecks size={14} className="shrink-0 text-primary" />
                    <div className="min-w-0">
                        <p className="text-[13px] leading-none font-semibold text-foreground tabular">
                            {today.tasks}
                        </p>
                        <p className="mt-0.5 truncate text-[9.5px] text-muted-foreground uppercase">
                            Open tasks
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                    <PackageOpen size={14} className="shrink-0 text-primary" />
                    <div className="min-w-0">
                        <p className="text-[13px] leading-none font-semibold text-foreground tabular">
                            {today.putaway}
                        </p>
                        <p className="mt-0.5 truncate text-[9.5px] text-muted-foreground uppercase">
                            Putaway lines
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}

function UpcomingCard({
    upcoming,
    canView,
}: {
    upcoming: OverviewUpcoming[];
    canView: boolean;
}) {
    return (
        <section className="flex flex-col card-surface p-4">
            <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-foreground">
                    Upcoming deliveries
                </h2>
                {canView && (
                    <Link
                        href="/warehousing?tab=inbound"
                        className="text-[10.5px] font-semibold text-primary hover:underline"
                    >
                        View all
                    </Link>
                )}
            </div>

            {upcoming.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
                    Nothing expected in the next 7 days.
                </p>
            ) : (
                <ul className="divide-y divide-border">
                    {upcoming.map((row) => (
                        <li
                            key={`${row.number}-${row.date}`}
                            className="flex items-center gap-2.5 py-2"
                        >
                            <span className="w-10 shrink-0 text-[10px] leading-tight font-semibold text-muted-foreground uppercase">
                                {new Date(row.date).toLocaleDateString(
                                    'en-GB',
                                    {
                                        day: '2-digit',
                                        month: 'short',
                                    },
                                )}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[12px] font-medium text-foreground">
                                    {row.number}
                                </p>
                                <p className="truncate text-[10.5px] text-muted-foreground">
                                    {row.supplier}
                                </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[9.5px] font-medium text-muted-foreground capitalize">
                                {row.status}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function RecentCard({ recent }: { recent: OverviewActivity[] }) {
    return (
        <section className="flex flex-col card-surface p-4">
            <h2 className="mb-2 text-[13px] font-semibold text-foreground">
                Recent movement
            </h2>

            {recent.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
                    No stock movements recorded yet.
                </p>
            ) : (
                <ul className="divide-y divide-border">
                    {recent.map((row, index) => (
                        <li
                            key={`${row.at}-${index}`}
                            className="flex items-center gap-2.5 py-2"
                        >
                            <span
                                className={cn(
                                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
                                    row.tone === 'in'
                                        ? 'bg-primary/10 text-primary'
                                        : 'bg-secondary text-muted-foreground',
                                )}
                            >
                                {row.tone === 'in' ? (
                                    <ArrowDownToLine size={12} />
                                ) : (
                                    <ArrowUpRight size={12} />
                                )}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[11.5px] font-medium text-foreground">
                                    {row.text}
                                </p>
                                <p className="truncate text-[10px] text-muted-foreground">
                                    {row.product}
                                </p>
                            </div>
                            <span
                                className={cn(
                                    'shrink-0 text-[10.5px] font-semibold tabular',
                                    row.change >= 0
                                        ? 'text-primary'
                                        : 'text-muted-foreground',
                                )}
                            >
                                {row.change >= 0 ? '+' : ''}
                                {row.change}
                            </span>
                            <span className="w-9 shrink-0 text-right text-[9.5px] text-muted-foreground tabular">
                                {row.at ?? ''}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function BranchCard({
    features,
    canPrintLabels,
    onOpenLabels,
}: {
    features: string[];
    canPrintLabels: boolean;
    onOpenLabels: () => void;
}) {
    return (
        <section className="flex flex-col card-surface p-4">
            <h2 className="text-[13px] font-semibold text-foreground">
                This branch
            </h2>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                Workflows switched on for this branch.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
                {features.length === 0 ? (
                    <span className="text-[11px] text-muted-foreground">
                        No workflows enabled.
                    </span>
                ) : (
                    features.map((feature) => (
                        <span
                            key={feature}
                            className="rounded-md border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground"
                        >
                            {feature}
                        </span>
                    ))
                )}
            </div>

            {canPrintLabels && (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onOpenLabels}
                    className="mt-auto w-full justify-center gap-1.5"
                >
                    <Printer size={13} />
                    Labels
                </Button>
            )}
        </section>
    );
}

export function OverviewTab({
    branchName,
    features,
    stats,
    attention,
    overview,
    can,
    canPrintLabels,
    onOpenLabels,
    go,
}: OverviewTabProps) {
    const hasToday = overview.today !== null;
    const advanced = hasToday;

    const shortcuts: {
        key: string;
        icon: LucideIcon;
        label: string;
        hint: string;
        onClick?: () => void;
        href?: string;
    }[] = [];

    if (can.viewPurchaseOrders) {
        shortcuts.push({
            key: 'new-po',
            icon: Receipt,
            label: 'New purchase order',
            hint: 'Raise and send to supplier',
            href: route('purchase-orders.create'),
        });
    }

    shortcuts.push({
        key: 'receive',
        icon: ArrowDownToLine,
        label: 'Receive delivery',
        hint: 'Land incoming stock',
        onClick: () => go({ tab: 'inbound', sub: 'po' }),
    });

    shortcuts.push({
        key: 'dispatch',
        icon: ArrowLeftRight,
        label: 'Dispatch transfer',
        hint: 'Move stock to a branch',
        onClick: () => go({ tab: 'dispatch' }),
    });

    if (advanced) {
        shortcuts.push(
            {
                key: 'counts',
                icon: ClipboardCheck,
                label: 'Count sheet',
                hint: 'Start a cycle count',
                onClick: () => go({ tab: 'counts' }),
            },
            {
                key: 'docks',
                icon: Truck,
                label: 'Book dock',
                hint: 'Reserve a loading bay',
                onClick: () => go({ tab: 'docks' }),
            },
        );
    } else {
        shortcuts.push({
            key: 'aging',
            icon: CalendarClock,
            label: 'Aging report',
            hint: 'Find slow-moving stock',
            onClick: () => go({ tab: 'aging' }),
        });
    }

    if (canPrintLabels) {
        shortcuts.push({
            key: 'labels',
            icon: Printer,
            label: 'Labels',
            hint: 'Products, locations, docks',
            onClick: onOpenLabels,
        });
    }

    const overdue = stats.overdue + stats.dispatch_overdue;

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                <OverviewStat
                    label="Stock on hand"
                    value={money(stats.stock_value)}
                    hint={`${stats.stock_lines.toLocaleString()} lines · at retail`}
                    icon={Package}
                    tone="primary"
                />
                <OverviewStat
                    label="Inbound due"
                    value={stats.due}
                    hint={
                        stats.overdue > 0 ? (
                            <span className="font-medium text-warning">
                                {stats.overdue} overdue
                            </span>
                        ) : (
                            'All on schedule'
                        )
                    }
                    icon={Truck}
                    tone={stats.overdue > 0 ? 'warning' : 'primary'}
                />
                <OverviewStat
                    label="Dispatch queue"
                    value={stats.dispatch}
                    hint={
                        stats.dispatch_overdue > 0 ? (
                            <span className="font-medium text-destructive">
                                {stats.dispatch_overdue} late
                            </span>
                        ) : (
                            'Nothing late'
                        )
                    }
                    icon={ArrowLeftRight}
                    tone={stats.dispatch_overdue > 0 ? 'danger' : 'neutral'}
                />
                <OverviewStat
                    label="Needs attention"
                    value={attention.length}
                    hint={
                        overdue > 0
                            ? `${overdue} across inbound & dispatch`
                            : 'Orders & transfers'
                    }
                    icon={AlertTriangle}
                    tone={attention.length > 0 ? 'warning' : 'neutral'}
                />
                <OverviewStat
                    label="Delivery spend"
                    value={money(stats.spend_30d)}
                    hint={
                        stats.spend_unpaid > 0 ? (
                            <span className="font-medium text-warning">
                                {money(stats.spend_unpaid)} unpaid · 30 days
                            </span>
                        ) : (
                            'Settled · 30 days'
                        )
                    }
                    icon={Wallet}
                    tone={stats.spend_unpaid > 0 ? 'warning' : 'success'}
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
                <section className="card-surface p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-[13px] font-semibold text-foreground">
                            Inbound vs dispatch — last 14 days
                        </h2>
                        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                            <span className="flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-primary" />
                                Inbound
                            </span>
                            <span className="flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                                Dispatch
                            </span>
                        </div>
                    </div>
                    <FlowChart flow={overview.flow} />
                </section>

                <section className="card-surface p-4">
                    {advanced ? (
                        <>
                            <div className="mb-2 flex items-center justify-between">
                                <h2 className="text-[13px] font-semibold text-foreground">
                                    Stock value by category
                                </h2>
                                <MapPin
                                    size={13}
                                    className="text-muted-foreground/60"
                                />
                            </div>
                            <CategoryValue categories={overview.categories} />
                        </>
                    ) : (
                        <>
                            <div className="mb-2 flex items-center justify-between">
                                <h2 className="text-[13px] font-semibold text-foreground">
                                    Delivery spend — last 30 days
                                </h2>
                                <Wallet
                                    size={13}
                                    className="text-muted-foreground/60"
                                />
                            </div>
                            <SpendSparkline
                                series={overview.spend.series}
                                total={overview.spend.total}
                                unpaid={stats.spend_unpaid}
                            />
                        </>
                    )}
                </section>
            </div>

            <div>
                <p className="mb-2 px-1 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                    Shortcuts
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                    {shortcuts.map((shortcut) => (
                        <ShortcutTile
                            key={shortcut.key}
                            icon={shortcut.icon}
                            label={shortcut.label}
                            hint={shortcut.hint}
                            onClick={shortcut.onClick}
                            href={shortcut.href}
                        />
                    ))}
                </div>
            </div>

            <div
                className={cn(
                    'grid gap-4',
                    hasToday
                        ? 'lg:grid-cols-[1.25fr_0.85fr_0.9fr]'
                        : 'lg:grid-cols-[1.15fr_0.95fr_0.7fr]',
                )}
            >
                <AttentionCard items={attention} can={can} />

                {hasToday && overview.today ? (
                    <TodayCard today={overview.today} />
                ) : (
                    <UpcomingCard
                        upcoming={overview.upcoming}
                        canView={can.viewPurchaseOrders}
                    />
                )}

                {hasToday ? (
                    <RecentCard recent={overview.recent} />
                ) : (
                    <BranchCard
                        features={features}
                        canPrintLabels={canPrintLabels}
                        onOpenLabels={onOpenLabels}
                    />
                )}
            </div>

            <p className="px-1 text-[10.5px] text-muted-foreground">
                Signed in at {branchName} · figures follow the stock ledger and
                delivery records as they are written.
            </p>
        </div>
    );
}
