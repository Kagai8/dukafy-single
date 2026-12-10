import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import type { Paginated } from '@/components/warehouse/types';
import { Link, router } from '@inertiajs/react';
import { ScrollText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SearchField } from './search-field';

export interface StockMovementRow {
    id: number;
    at: string;
    date: string;
    product: string;
    sku: string | null;
    movement: string;
    movement_label: string;
    change: number;
    old_stock: number;
    new_stock: number;
    reason: string | null;
    source: string | null;
    source_id: number | null;
    notes: string | null;
    by: string;
}

export interface StockMovementOption {
    id: string;
    name: string;
}

const toneFor = (change: number): string => {
    if (change > 0) {
        return 'text-success';
    }

    if (change < 0) {
        return 'text-destructive';
    }

    return 'text-muted-foreground';
};

const sourceFor = (row: StockMovementRow): string =>
    row.reason ??
    row.source ??
    (row.movement === 'relocation' ? 'Bin move' : 'Manual entry');

export function HistoryTab({
    branchId,
    branchName,
    stockHistory,
    stockMovements,
}: {
    branchId: number;
    branchName: string;
    stockHistory: Paginated<StockMovementRow>;
    stockMovements: StockMovementOption[];
}) {
    const params = new URLSearchParams(window.location.search);
    const [search, setSearch] = useState(params.get('search') ?? '');
    const [movement, setMovement] = useState(params.get('movement') ?? '');
    const [dateFrom, setDateFrom] = useState(params.get('date_from') ?? '');
    const [dateTo, setDateTo] = useState(params.get('date_to') ?? '');

    const visit = (
        next: {
            search?: string;
            movement?: string;
            dateFrom?: string;
            dateTo?: string;
            page?: number;
        } = {},
    ) =>
        router.get(
            '/warehousing',
            {
                tab: 'history',
                branch: branchId,
                search: (next.search ?? search).trim() || undefined,
                movement: (next.movement ?? movement) || undefined,
                date_from: (next.dateFrom ?? dateFrom) || undefined,
                date_to: (next.dateTo ?? dateTo) || undefined,
                page: next.page && next.page > 1 ? next.page : undefined,
            },
            { preserveState: true, preserveScroll: true },
        );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        visit({ search, movement, page: 1 });
    };

    const dated = Boolean(dateFrom || dateTo);

    const clearDates = () => {
        setDateFrom('');
        setDateTo('');
        visit({ dateFrom: '', dateTo: '', page: 1 });
    };

    return (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <ScrollText className="h-4 w-4 text-primary" />
                            Stock history in {branchName}
                        </h2>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            Every ledger movement — receipts, sales, transfers,
                            adjustments, bin moves, voids and refunds.
                        </p>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground">
                        {stockHistory.total === 0
                            ? 'No movements'
                            : `Showing ${stockHistory.from}–${stockHistory.to} of ${stockHistory.total}`}
                    </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    <form onSubmit={submit} className="flex-1 sm:max-w-[300px]">
                        <SearchField
                            value={search}
                            onChange={setSearch}
                            onClear={() => visit({ search: '', page: 1 })}
                            placeholder="Search product or SKU"
                            className="sm:max-w-none"
                        />
                    </form>
                    <Select
                        value={movement || 'all'}
                        onValueChange={(value) => {
                            const next = value === 'all' ? '' : value;
                            setMovement(next);
                            visit({ movement: next, page: 1 });
                        }}
                    >
                        <SelectTrigger
                            className="h-9 w-full text-[12px] sm:w-[190px]"
                            aria-label="Filter by movement type"
                        >
                            <SelectValue placeholder="All movements" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All movements</SelectItem>
                            {stockMovements.map((option) => (
                                <SelectItem key={option.id} value={option.id}>
                                    {option.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <div className="flex items-center gap-1.5">
                        <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                            <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                From
                            </span>
                            <input
                                type="date"
                                value={dateFrom}
                                max={dateTo || undefined}
                                onChange={(event) => {
                                    setDateFrom(event.target.value);
                                    visit({
                                        dateFrom: event.target.value,
                                        page: 1,
                                    });
                                }}
                                className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                aria-label="Show movements from this date"
                            />
                        </label>
                        <span className="text-[11px] text-muted-foreground/70">
                            →
                        </span>
                        <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                            <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                To
                            </span>
                            <input
                                type="date"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(event) => {
                                    setDateTo(event.target.value);
                                    visit({
                                        dateTo: event.target.value,
                                        page: 1,
                                    });
                                }}
                                className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                aria-label="Show movements up to this date"
                            />
                        </label>
                        {dated && (
                            <button
                                type="button"
                                onClick={clearDates}
                                className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="hidden w-full text-[12.5px] md:table">
                    <thead>
                        <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                            <th className="px-3 py-2 font-semibold">When</th>
                            <th className="px-3 py-2 font-semibold">Product</th>
                            <th className="px-3 py-2 font-semibold">
                                Movement
                            </th>
                            <th className="px-3 py-2 text-right font-semibold">
                                Change
                            </th>
                            <th className="px-3 py-2 text-right font-semibold">
                                Balance
                            </th>
                            <th className="px-3 py-2 font-semibold">
                                Source / reason
                            </th>
                            <th className="px-3 py-2 font-semibold">By</th>
                        </tr>
                    </thead>
                    <tbody>
                        {stockHistory.data.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={7}
                                    className="px-3 py-10 text-center text-muted-foreground"
                                >
                                    No ledger movements match this view.
                                </td>
                            </tr>
                        ) : (
                            stockHistory.data.map((row) => (
                                <tr
                                    key={row.id}
                                    className="border-b border-border/60 last:border-0"
                                >
                                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                                        {row.at}
                                    </td>
                                    <td className="px-3 py-2.5">
                                        <p className="font-medium text-foreground">
                                            {row.product}
                                        </p>
                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                            {row.sku ?? 'No SKU'}
                                        </p>
                                    </td>
                                    <td className="px-3 py-2.5">
                                        <Badge variant="outline">
                                            {row.movement_label}
                                        </Badge>
                                    </td>
                                    <td
                                        className={`px-3 py-2.5 text-right font-semibold tabular-nums ${toneFor(row.change)}`}
                                    >
                                        {row.change > 0
                                            ? `+${row.change}`
                                            : row.change}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        <span className="text-muted-foreground">
                                            {row.old_stock}
                                        </span>
                                        <span className="mx-1 text-muted-foreground/60">
                                            →
                                        </span>
                                        <span className="font-semibold">
                                            {row.new_stock}
                                        </span>
                                    </td>
                                    <td className="px-3 py-2.5">
                                        <p className="text-foreground">
                                            {sourceFor(row)}
                                            {row.source_id
                                                ? ` #${row.source_id}`
                                                : ''}
                                        </p>
                                        {row.notes && (
                                            <p className="max-w-[220px] truncate text-[10.5px] text-muted-foreground">
                                                {row.notes}
                                            </p>
                                        )}
                                    </td>
                                    <td className="px-3 py-2.5 text-muted-foreground">
                                        {row.by}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>

                <ul className="divide-y divide-border md:hidden">
                    {stockHistory.data.length === 0 ? (
                        <li className="px-3 py-8 text-center text-[12px] text-muted-foreground">
                            No ledger movements match this view.
                        </li>
                    ) : (
                        stockHistory.data.map((row) => (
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
                                    <span
                                        className={`text-[13px] font-semibold tabular-nums ${toneFor(row.change)}`}
                                    >
                                        {row.change > 0
                                            ? `+${row.change}`
                                            : row.change}
                                    </span>
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                                    <Badge variant="outline">
                                        {row.movement_label}
                                    </Badge>
                                    <span>
                                        {row.old_stock} → {row.new_stock}
                                    </span>
                                    <span className="ml-auto">{row.at}</span>
                                </div>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                    {sourceFor(row)}
                                    {row.source_id
                                        ? ` #${row.source_id}`
                                        : ''}{' '}
                                    · {row.by}
                                </p>
                            </li>
                        ))
                    )}
                </ul>
            </div>

            <Pager paginated={stockHistory} />
        </section>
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
