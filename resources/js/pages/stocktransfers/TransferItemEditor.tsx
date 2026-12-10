/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { formatQuantity, quantityStep } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PackageOpen, Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

// --- Interface Definitions ---

export interface ProductLookup {
    id: number;
    name: string;
    sku: string;
    unit?: {
        name: string;
        code: string;
        sold_by: string;
    } | null;
}

interface TransferItem {
    key: number;
    product_id: number | string;
    quantity: number | string;
}

interface TransferItemEditorProps {
    data: TransferItem[];
    onUpdate: (items: Array<{ product_id: number; quantity: number }>) => void;
    products: ProductLookup[];
    sourceBranchId: number | string;
    mode: 'create' | 'view' | 'edit';
    // { product_id: { branch_id: stock_qty, ... } }
    productStocks: Record<string, Record<string, number>>;
}

// Global counter for unique item keys
let nextKey = 0;

export const TransferItemEditor: React.FC<TransferItemEditorProps> = ({
    data: initialData,
    onUpdate,
    products,
    sourceBranchId,
    mode,
    productStocks,
}) => {
    const [items, setItems] = useState<TransferItem[]>(() =>
        initialData.map((item) => ({
            ...item,
            product_id: item.product_id ?? '',
            key: nextKey++,
        })),
    );

    const productById = useMemo(() => {
        const map = new Map<string, ProductLookup>();
        products.forEach((p) => map.set(String(p.id), p));
        return map;
    }, [products]);

    const productOptions = useMemo(
        () =>
            products.map((p) => ({
                value: String(p.id),
                label: `${p.sku} · ${p.name}`,
            })),
        [products],
    );

    useEffect(() => {
        if (mode === 'view') {
            return;
        }

        const cleanedItems = items
            .filter((item) => item.product_id && Number(item.quantity) > 0)
            .map((item) => ({
                product_id: Number(item.product_id),
                quantity: Number(item.quantity),
            }));

        onUpdate(cleanedItems);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [JSON.stringify(items), mode]);

    const getProductStock = (
        productId: string | number,
        branchId: string | number,
    ): number | null => {
        const productKey = String(productId);
        const branchKey = String(branchId);

        if (!productKey || !branchKey || branchKey === '0') {
            return null;
        }

        return Number(productStocks[productKey]?.[branchKey] ?? 0);
    };

    const quantityAlreadyAdded = (item: TransferItem) =>
        items
            .filter(
                (other) =>
                    other.key !== item.key &&
                    String(other.product_id) === String(item.product_id),
            )
            .reduce((sum, other) => sum + Number(other.quantity || 0), 0);

    const handleAddItem = () => {
        setItems((prev) => [
            ...prev,
            { key: nextKey++, product_id: '', quantity: 1 },
        ]);
    };

    const handleRemoveItem = (keyToRemove: number) => {
        setItems((prev) => prev.filter((item) => item.key !== keyToRemove));
    };

    const handleItemChange = (
        keyToChange: number,
        field: keyof TransferItem,
        value: any,
    ) => {
        setItems((prev) =>
            prev.map((item) =>
                item.key === keyToChange ? { ...item, [field]: value } : item,
            ),
        );
    };

    const filledCount = items.filter((item) => item.product_id).length;

    return (
        <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">
                        Products to send
                    </h3>
                    <p className="text-[11.5px] text-muted-foreground">
                        Quantities are checked against the sending branch.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddItem}
                    className="h-9 gap-1.5 rounded-lg border-dashed border-border text-[12px] font-medium text-primary hover:border-primary/40 hover:bg-primary/5"
                >
                    <Plus size={15} /> Add item
                </Button>
            </div>

            <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                {items.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            <PackageOpen size={18} />
                        </span>
                        <p className="text-[13px] font-medium text-foreground">
                            No items yet
                        </p>
                        <p className="max-w-[32ch] text-[11.5px] text-muted-foreground">
                            Add at least one product before saving the transfer.
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-border/70">
                        {items.map((item) => {
                            const product = productById.get(
                                String(item.product_id),
                            );
                            const unit = product?.unit ?? null;
                            const step = quantityStep(unit?.sold_by);
                            const available = getProductStock(
                                item.product_id,
                                sourceBranchId,
                            );
                            const requested = Number(item.quantity || 0);
                            const needed =
                                requested + quantityAlreadyAdded(item);
                            const overStock =
                                available !== null &&
                                requested > 0 &&
                                needed > available;

                            return (
                                <div
                                    key={item.key}
                                    className="space-y-1.5 px-3 py-3"
                                >
                                    <div className="flex flex-col gap-2 md:flex-row md:items-center">
                                        <div className="min-w-0 flex-1">
                                            <SearchableSelect
                                                options={productOptions}
                                                value={item.product_id}
                                                onChange={(v) =>
                                                    handleItemChange(
                                                        item.key,
                                                        'product_id',
                                                        v,
                                                    )
                                                }
                                                placeholder="Search product by name or SKU"
                                                className="h-10 rounded-lg border-border bg-card text-[13px]"
                                            />
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <div className="relative w-[124px] shrink-0">
                                                <Input
                                                    type="number"
                                                    inputMode="decimal"
                                                    min={step}
                                                    step={step}
                                                    placeholder="Qty"
                                                    aria-label="Quantity"
                                                    className="h-10 pr-12 text-right"
                                                    value={item.quantity}
                                                    onChange={(e) =>
                                                        handleItemChange(
                                                            item.key,
                                                            'quantity',
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                                {unit?.code && (
                                                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-medium text-muted-foreground uppercase">
                                                        {unit.code}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="w-[140px] shrink-0">
                                                <StockChip
                                                    available={available}
                                                    overStock={overStock}
                                                />
                                            </div>

                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() =>
                                                    handleRemoveItem(item.key)
                                                }
                                                aria-label="Remove item"
                                                className="h-10 w-10 shrink-0 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                            >
                                                <Trash2 size={16} />
                                            </Button>
                                        </div>
                                    </div>

                                    {overStock && (
                                        <p className="text-[11.5px] font-medium text-destructive">
                                            Only {formatQuantity(available)}{' '}
                                            {unit?.code ?? ''} available at the
                                            sending branch
                                            {quantityAlreadyAdded(item) > 0
                                                ? ' for this product across all lines'
                                                : ''}
                                            .
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {items.length > 0 && (
                    <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-3 py-2">
                        <span className="text-[11.5px] text-muted-foreground">
                            {filledCount}{' '}
                            {filledCount === 1
                                ? 'product selected'
                                : 'products selected'}
                        </span>
                    </div>
                )}
            </div>
        </section>
    );
};

function StockChip({
    available,
    overStock,
}: {
    available: number | null;
    overStock: boolean;
}) {
    if (available === null) {
        return (
            <span className="flex h-10 items-center justify-center rounded-lg border border-dashed border-border px-2 text-center text-[11px] text-muted-foreground">
                Choose a branch
            </span>
        );
    }

    if (overStock) {
        return (
            <span className="flex h-10 items-center justify-center rounded-lg bg-destructive/10 px-2 text-center text-[11px] font-semibold text-destructive">
                Not enough stock
            </span>
        );
    }

    return (
        <span
            className={cn(
                'flex h-10 items-center justify-center rounded-lg px-2 text-center text-[11px] font-medium',
                available > 0
                    ? 'bg-success/10 text-success'
                    : 'bg-warning/10 text-warning',
            )}
        >
            {formatQuantity(available)} available
        </span>
    );
}
