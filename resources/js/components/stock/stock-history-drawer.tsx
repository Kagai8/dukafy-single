import { toast } from '@/components/custom-toast';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface LedgerStock {
    id: number;
    current_stock: number;
    product: { name: string; sku: string };
    branch: { name: string; code: string };
}

interface LedgerEntry {
    id: number;
    movement: string;
    movement_label: string;
    type: 'in' | 'out';
    quantity: number;
    old_stock: number;
    new_stock: number;
    reason: string | null;
    notes: string | null;
    by: string | null;
    at: string | null;
}

interface LedgerPayload {
    product: { name: string; sku: string } | null;
    branch: { name: string; code: string } | null;
    current_stock: number;
    entries: LedgerEntry[];
}

interface StockHistoryDrawerProps {
    stock: LedgerStock | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function StockHistoryDrawer({
    stock,
    open,
    onOpenChange,
}: StockHistoryDrawerProps) {
    const [payload, setPayload] = useState<LedgerPayload | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open || !stock) return;

        const controller = new AbortController();
        setPayload(null);
        setLoading(true);

        fetch(route('stocks.ledger', stock.id), {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error(
                        `History request failed (${response.status})`,
                    );
                }
                return (await response.json()) as LedgerPayload;
            })
            .then((data) => {
                if (!controller.signal.aborted) setPayload(data);
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                if (
                    error instanceof DOMException &&
                    error.name === 'AbortError'
                ) {
                    return;
                }
                toast.error('Could not load the stock history.');
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => controller.abort();
    }, [open, stock]);

    useEffect(() => {
        if (!open) return;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onOpenChange(false);
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [open, onOpenChange]);

    if (!open || !stock) return null;

    const entries = payload?.entries ?? [];

    return (
        <div className="fixed inset-0 z-[60]">
            <div
                className="absolute inset-0 bg-[rgba(16,35,26,0.44)] backdrop-blur-[2px] duration-150 animate-in fade-in"
                onClick={() => onOpenChange(false)}
            />

            <aside
                role="dialog"
                aria-modal="true"
                aria-label="Stock history"
                className="absolute inset-y-0 right-0 flex w-full max-w-[430px] flex-col border-l border-border bg-card shadow-[0_24px_70px_-30px_rgba(16,35,26,0.45)] duration-200 animate-in slide-in-from-right"
            >
                <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4.5">
                    <div className="min-w-0">
                        <h2 className="truncate text-[16px] font-semibold tracking-tight text-foreground">
                            {stock.product.name}
                        </h2>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {stock.product.sku} · {stock.branch.name}
                        </p>
                        <div className="mt-2 flex items-center gap-2 text-[11.5px]">
                            <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold text-foreground tabular">
                                {stock.current_stock.toLocaleString()} on hand
                            </span>
                            <span className="text-muted-foreground">
                                Latest 100 movements
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        onClick={() => onOpenChange(false)}
                        aria-label="Close stock history"
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="flex-1 overflow-y-auto px-5 py-4">
                    {loading && (
                        <div className="space-y-3">
                            {[0, 1, 2].map((row) => (
                                <div
                                    key={row}
                                    className="h-16 animate-pulse rounded-xl bg-secondary/60"
                                />
                            ))}
                        </div>
                    )}

                    {!loading && entries.length === 0 && (
                        <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
                            <p className="text-sm font-semibold text-foreground">
                                No movements recorded
                            </p>
                            <p className="mt-1 text-[11.5px] text-muted-foreground">
                                Sales, transfers, receipts and adjustments for
                                this line will appear here.
                            </p>
                        </div>
                    )}

                    {!loading && entries.length > 0 && (
                        <ol className="space-y-2">
                            {entries.map((entry) => (
                                <li
                                    key={entry.id}
                                    className="rounded-xl border border-border bg-background px-3.5 py-3"
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <span
                                            className={
                                                entry.type === 'in'
                                                    ? 'rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold text-primary'
                                                    : 'rounded-full bg-destructive/10 px-2 py-0.5 text-[10.5px] font-semibold text-destructive'
                                            }
                                        >
                                            {entry.movement_label}
                                        </span>
                                        <span
                                            className={
                                                entry.type === 'in'
                                                    ? 'text-[13px] font-semibold text-primary tabular'
                                                    : 'text-[13px] font-semibold text-destructive tabular'
                                            }
                                        >
                                            {entry.type === 'in' ? '+' : '−'}
                                            {entry.quantity.toLocaleString()}
                                        </span>
                                    </div>

                                    <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px]">
                                        <span className="text-muted-foreground tabular">
                                            {entry.old_stock.toLocaleString()} →{' '}
                                            {entry.new_stock.toLocaleString()}
                                        </span>
                                        <span className="text-muted-foreground">
                                            {entry.at}
                                        </span>
                                    </div>

                                    {(entry.notes || entry.reason) && (
                                        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                                            {entry.notes}
                                            {entry.notes && entry.reason
                                                ? ' · '
                                                : ''}
                                            {entry.reason}
                                        </p>
                                    )}

                                    {entry.by && (
                                        <p className="mt-1 text-[10.5px] text-muted-foreground/80">
                                            By {entry.by}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            </aside>
        </div>
    );
}
