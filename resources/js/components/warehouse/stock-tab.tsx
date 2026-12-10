import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Paginated } from '@/components/warehouse/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Link, router } from '@inertiajs/react';
import { Boxes, PackageSearch, Warehouse } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SearchField } from './search-field';

export interface StockRow {
    id: number;
    product_id: number;
    product: string;
    sku: string | null;
    on_hand: number;
    binned: number;
    unassigned: number;
    reorder_level: number;
    reorder_quantity: number;
    low: boolean;
    out: boolean;
    value: number;
    last_movement: string | null;
}

export interface StockSummary {
    lines: number;
    units: number;
    binned: number;
    unassigned: number;
    value: number;
}

const filters = [
    { id: 'all', label: 'All lines' },
    { id: 'low', label: 'At or below reorder' },
    { id: 'out', label: 'Out of stock' },
];

export function StockTab({
    branchId,
    branchName,
    stocks,
    summary,
}: {
    branchId: number;
    branchName: string;
    stocks: Paginated<StockRow>;
    summary: StockSummary;
}) {
    const params = new URLSearchParams(window.location.search);
    const [search, setSearch] = useState(params.get('search') ?? '');
    const [filter, setFilter] = useState(params.get('stock_filter') ?? 'all');

    const visit = (next: {
        search?: string;
        stock_filter?: string;
        page?: number;
    }) =>
        router.get(
            '/warehousing',
            {
                tab: 'stock',
                branch: branchId,
                search: next.search?.trim() || undefined,
                stock_filter:
                    next.stock_filter && next.stock_filter !== 'all'
                        ? next.stock_filter
                        : undefined,
                page: next.page && next.page > 1 ? next.page : undefined,
            },
            { preserveState: true, preserveScroll: true },
        );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        visit({ search, stock_filter: filter, page: 1 });
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <SummaryCard
                    label="On hand"
                    value={`${summary.units.toLocaleString()} units`}
                    hint={`${summary.lines} product lines`}
                    icon={<Boxes className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Binned"
                    value={`${summary.binned.toLocaleString()} units`}
                    hint="Placed in zones, racks and bins"
                    icon={<Warehouse className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Unassigned"
                    value={`${summary.unassigned.toLocaleString()} units`}
                    hint="On hand outside a bin"
                    icon={<PackageSearch className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Retail value"
                    value={formatCurrency(summary.value)}
                    hint="At the current retail price"
                />
            </div>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <Boxes className="h-4 w-4 text-primary" />
                                Stock in {branchName}
                            </h2>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Live from the stock ledger — every receipt,
                                sale, transfer and adjustment lands here.
                            </p>
                        </div>
                        <p className="text-[11.5px] text-muted-foreground">
                            {stocks.total === 0
                                ? 'No rows'
                                : `Showing ${stocks.from}–${stocks.to} of ${stocks.total}`}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <form
                            onSubmit={submit}
                            className="flex-1 sm:max-w-[300px]"
                        >
                            <SearchField
                                value={search}
                                onChange={setSearch}
                                onClear={() =>
                                    visit({
                                        search: '',
                                        stock_filter: filter,
                                        page: 1,
                                    })
                                }
                                placeholder="Search product or SKU"
                                className="sm:max-w-none"
                            />
                        </form>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {filters.map((item) => (
                                <Button
                                    key={item.id}
                                    type="button"
                                    size="sm"
                                    variant={
                                        filter === item.id
                                            ? 'default'
                                            : 'outline'
                                    }
                                    className="h-8 text-[11.5px]"
                                    onClick={() => {
                                        setFilter(item.id);
                                        visit({
                                            search,
                                            stock_filter: item.id,
                                            page: 1,
                                        });
                                    }}
                                >
                                    {item.label}
                                </Button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                <th className="px-3 py-2 font-semibold">
                                    Product
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    On hand
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Binned
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Unassigned
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Reorder at
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Retail value
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Last moved
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {stocks.data.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-3 py-10 text-center text-muted-foreground"
                                    >
                                        No stock lines match this view.
                                    </td>
                                </tr>
                            ) : (
                                stocks.data.map((row) => (
                                    <tr
                                        key={row.id}
                                        className="border-b border-border/60 last:border-0"
                                    >
                                        <td className="px-3 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <p className="font-medium text-foreground">
                                                    {row.product}
                                                </p>
                                                {row.out ? (
                                                    <Badge variant="destructive">
                                                        Out
                                                    </Badge>
                                                ) : row.low ? (
                                                    <Badge variant="outline">
                                                        Low
                                                    </Badge>
                                                ) : null}
                                            </div>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {row.sku ?? 'No SKU'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                                            {row.on_hand}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {row.binned}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {row.unassigned}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {row.reorder_level}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            {formatCurrency(row.value)}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground">
                                            {row.last_movement
                                                ? formatDate(row.last_movement)
                                                : '—'}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>

                    <ul className="divide-y divide-border md:hidden">
                        {stocks.data.length === 0 ? (
                            <li className="px-3 py-8 text-center text-[12px] text-muted-foreground">
                                No stock lines match this view.
                            </li>
                        ) : (
                            stocks.data.map((row) => (
                                <li key={row.id} className="px-3 py-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {row.product}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {row.sku ?? 'No SKU'}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {row.out ? (
                                                <Badge variant="destructive">
                                                    Out
                                                </Badge>
                                            ) : row.low ? (
                                                <Badge variant="outline">
                                                    Low
                                                </Badge>
                                            ) : null}
                                            <span className="text-[13px] font-semibold tabular-nums">
                                                {row.on_hand}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                                        <span>{row.binned} binned</span>
                                        <span>{row.unassigned} unassigned</span>
                                        <span>reorder {row.reorder_level}</span>
                                        <span className="ml-auto text-foreground tabular-nums">
                                            {formatCurrency(row.value)}
                                        </span>
                                    </div>
                                </li>
                            ))
                        )}
                    </ul>
                </div>

                <Pager paginated={stocks} />
            </section>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    hint,
    icon,
}: {
    label: string;
    value: string;
    hint: string;
    icon?: React.ReactNode;
}) {
    return (
        <div className="card-surface p-3.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {label}
                </p>
                {icon && <span className="text-primary">{icon}</span>}
            </div>
            <p className="mt-1.5 text-lg font-semibold text-foreground tabular-nums">
                {value}
            </p>
            <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
    );
}

function Pager({ paginated }: { paginated: Paginated<unknown> }) {
    if (paginated.last_page <= 1) {
        return null;
    }

    return (
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <PagerLink link={paginated.links[0]} label="Previous" />
            <p className="text-[11.5px] text-muted-foreground">
                Page {paginated.current_page} of {paginated.last_page}
            </p>
            <PagerLink
                link={paginated.links[paginated.links.length - 1]}
                label="Next"
            />
        </div>
    );
}

function PagerLink({
    link,
    label,
}: {
    link: { url: string | null } | undefined;
    label: string;
}) {
    if (!link?.url) {
        return (
            <span className="cursor-not-allowed text-[11.5px] text-muted-foreground/50">
                {label}
            </span>
        );
    }

    return (
        <Link
            href={link.url}
            preserveScroll
            className="text-[11.5px] font-medium text-primary hover:underline"
        >
            {label}
        </Link>
    );
}
