/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatMoney, QUANTITY_STEP } from '@/lib/format';
import {
    computeTax,
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { usePage } from '@inertiajs/react';
import { Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

// --- Interface Definitions ---

interface ProductLookup {
    id: number;
    name: string;
    sku: string;
    retail_price: number;
    wholesale_price: number;
    special_price: number;
    offer?: {
        id: number;
        label: string;
        value_label: string;
        price: number;
    } | null;
    tax_class?: string | null;
    item_type?: 'goods' | 'service' | 'recipe';
    has_bom?: boolean;
}

interface InvoiceItem {
    key: number;
    product_id: string;
    quantity: number;
    price_category: 'retail' | 'wholesale' | 'special' | 'manual' | 'offer';
    unit_price: number;
    sub_total: number;
}

interface InvoiceItemEditorProps {
    data: any[]; // Incoming data from the form
    // 🟢 UPDATED: onUpdate now accepts items AND grandTotal
    onUpdate: (items: any[], grandTotal: number) => void;
    products: ProductLookup[];
    mode: 'create' | 'view' | 'edit';
    // Store-wide stock per product, or a per-location map of it.
    productStocks: Record<string, number | Record<string, number>>;
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
}

// Global counter for unique item keys
let nextKey = 0;

export const InvoiceItemEditor: React.FC<InvoiceItemEditorProps> = ({
    data: initialData,
    onUpdate,
    products,
    mode,
    productStocks,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
}) => {
    // 1. Initialize State
    const [items, setItems] = useState<InvoiceItem[]>(() => {
        if (!initialData || initialData.length === 0) {
            return [
                {
                    key: nextKey++,
                    product_id: '',
                    quantity: 1,
                    price_category: 'retail',
                    unit_price: 0,
                    sub_total: 0,
                },
            ];
        }
        return initialData.map((item) => ({
            ...item,
            product_id: String(item.product_id),
            key: nextKey++,
            // Offers re-resolve server-side; show them as the retail tier.
            price_category:
                item.price_category === 'offer'
                    ? 'retail'
                    : item.price_category,
            // Ensure numbers are numbers
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            sub_total: Number(item.quantity) * Number(item.unit_price),
        }));
    });

    // 2. Sync to Parent Form
    const productOf = (item: InvoiceItem) =>
        products.find((p) => String(p.id) === item.product_id);

    const catalogue = usePage<any>().props.catalogue as
        | { products?: boolean; services?: boolean; recipes?: boolean }
        | undefined;
    const [kind, setKind] = useState<
        'all' | 'products' | 'services' | 'recipes'
    >('all');
    const kindTabs = useMemo(
        () => [
            { key: 'all' as const, label: 'All' },
            ...((catalogue?.products ?? true)
                ? [{ key: 'products' as const, label: 'Products' }]
                : []),
            ...(catalogue?.services
                ? [{ key: 'services' as const, label: 'Services' }]
                : []),
            ...(catalogue?.recipes
                ? [{ key: 'recipes' as const, label: 'Cafe' }]
                : []),
        ],
        [catalogue?.products, catalogue?.services, catalogue?.recipes],
    );

    const matchesKind = (product: ProductLookup) => {
        if (kind === 'all') return true;

        const isRecipe =
            Boolean(product.has_bom) || product.item_type === 'recipe';

        if (kind === 'services') return product.item_type === 'service';
        if (kind === 'recipes') return isRecipe;

        return product.item_type !== 'service' && !isRecipe;
    };

    const movesStockFor = (product?: ProductLookup) =>
        Boolean(product) &&
        product?.item_type !== 'service' &&
        !product?.has_bom;

    const lineTax = (item: InvoiceItem) =>
        tax.enabled
            ? computeTax(Number(item.unit_price), {
                  class: productOf(item)?.tax_class,
                  defaultClass: tax.default_class,
                  inclusive: tax.prices_include_tax,
                  quantity: Number(item.quantity),
                  classes: taxClasses,
              })
            : null;

    const lineGross = (item: InvoiceItem) =>
        lineTax(item)?.gross ?? Number(item.quantity) * Number(item.unit_price);

    useEffect(() => {
        if (mode === 'view') return;

        const cleanedItems = items
            .filter((item) => item.product_id && item.quantity > 0)
            .map((item) => ({
                product_id: Number(item.product_id),
                quantity: Number(item.quantity),
                price_category: item.price_category,
                unit_price: Number(item.unit_price),
                sub_total: lineGross(item),
            }));

        // 🟢 Calculate Grand Total
        const calculatedTotal = cleanedItems.reduce(
            (sum, item) => sum + item.sub_total,
            0,
        );

        // 🟢 Send both back to parent
        onUpdate(cleanedItems, calculatedTotal);

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, mode]);

    // 3. Helper: Get Stock
    const getStock = (productId: string) => {
        if (!productId) return 0;
        const entry = productStocks[productId];
        if (typeof entry === 'number') return entry;
        if (entry && typeof entry === 'object') {
            return Object.values(entry)[0] ?? 0;
        }
        return 0;
    };

    // 4. Handlers
    const handleAddItem = () => {
        setItems((prev) => [
            ...prev,
            {
                key: nextKey++,
                product_id: '',
                quantity: 1,
                price_category: 'retail',
                unit_price: 0,
                sub_total: 0,
            },
        ]);
    };

    const handleRemoveItem = (keyToRemove: number) => {
        if (mode !== 'view' && items.length === 1) {
            // Reset last item instead of removing
            setItems([
                {
                    key: nextKey++,
                    product_id: '',
                    quantity: 1,
                    price_category: 'retail',
                    unit_price: 0,
                    sub_total: 0,
                },
            ]);
            return;
        }
        setItems((prev) => prev.filter((item) => item.key !== keyToRemove));
    };

    // 🟢 SMART CHANGE HANDLER
    const handleFieldChange = (
        key: number,
        field: keyof InvoiceItem,
        value: any,
    ) => {
        setItems((prev) =>
            prev.map((item) => {
                if (item.key !== key) return item;

                const updatedItem = { ...item, [field]: value };

                // Logic: If Product Changes -> Auto-set Price
                if (field === 'product_id') {
                    const product = products.find(
                        (p) => String(p.id) === String(value),
                    );
                    if (product) {
                        // Default to retail, or keep current category if valid
                        const category =
                            item.price_category === 'manual'
                                ? 'retail'
                                : item.price_category;

                        if (category === 'wholesale')
                            updatedItem.unit_price = Number(
                                product.wholesale_price,
                            );
                        else if (category === 'special')
                            updatedItem.unit_price = Number(
                                product.special_price,
                            );
                        else
                            updatedItem.unit_price = Number(
                                product.offer?.price ?? product.retail_price,
                            );
                    }
                }

                // Logic: If Category Changes -> Auto-update Price
                if (field === 'price_category') {
                    const product = products.find(
                        (p) => String(p.id) === String(item.product_id),
                    );
                    if (product && value !== 'manual') {
                        if (value === 'wholesale')
                            updatedItem.unit_price = Number(
                                product.wholesale_price,
                            );
                        else if (value === 'special')
                            updatedItem.unit_price = Number(
                                product.special_price,
                            );
                        else
                            updatedItem.unit_price = Number(
                                product.offer?.price ?? product.retail_price,
                            );
                    }
                }

                // Logic: Recalculate Subtotal
                updatedItem.sub_total =
                    Number(updatedItem.quantity) *
                    Number(updatedItem.unit_price);

                return updatedItem;
            }),
        );
    };

    // Prepare options for the SearchableSelect
    const productOptions = useMemo(() => {
        return products.filter(matchesKind).map((p) => ({
            value: String(p.id),
            label: `${p.sku} - ${p.name}`,
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [products, kind]);

    // Calculate Grand Total for Display (Local Display)
    const grandTotal = items.reduce((sum, item) => sum + lineGross(item), 0);
    const taxTotal = tax.enabled
        ? Math.round(
              items.reduce((sum, item) => sum + (lineTax(item)?.tax ?? 0), 0) *
                  100,
          ) / 100
        : 0;
    const isDisabled = mode === 'view';

    return (
        <div className="space-y-4">
            {kindTabs.length > 2 && (
                <div className="flex flex-wrap items-center gap-1">
                    {kindTabs.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setKind(tab.key)}
                            className={`h-7 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                kind === tab.key
                                    ? 'bg-primary/10 text-primary'
                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            )}

            {/* Table Header  */}
            <div className="hidden grid-cols-12 gap-2 border-b pb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase sm:grid">
                <div className="col-span-4">Product</div>
                <div className="col-span-1 text-center">Stock</div>
                <div className="col-span-2">Price Tier</div>
                <div className="col-span-2">Unit Price</div>
                <div className="col-span-1 text-center">Qty</div>
                <div className="col-span-2 text-right">Total</div>
            </div>

            {/* Rows */}
            <div className="space-y-4 sm:space-y-2">
                {items.map((item) => {
                    const selectedProduct = products.find(
                        (p) => String(p.id) === item.product_id,
                    );
                    const tracksStock = movesStockFor(selectedProduct);
                    const currentStock = tracksStock
                        ? getStock(item.product_id)
                        : 0;
                    // Validation: Check if stock is low
                    const isLowStock =
                        tracksStock &&
                        currentStock < item.quantity &&
                        item.product_id !== '';

                    return (
                        <div
                            key={item.key}
                            className="grid grid-cols-1 items-center gap-2 rounded-lg border bg-muted/50 p-3 sm:grid-cols-12 sm:border-none sm:bg-transparent sm:p-0"
                        >
                            {/* 🟢 Product Select (NOW SEARCHABLE) */}
                            <div className="col-span-4">
                                <Label className="text-xs text-muted-foreground sm:hidden">
                                    Product
                                </Label>
                                <SearchableSelect
                                    options={productOptions}
                                    value={item.product_id}
                                    onChange={(v) =>
                                        handleFieldChange(
                                            item.key,
                                            'product_id',
                                            v,
                                        )
                                    }
                                    placeholder="Select Item..."
                                    disabled={isDisabled}
                                    className="bg-card"
                                />
                            </div>

                            {/* Stock Display */}
                            <div className="col-span-1 flex flex-col justify-center text-center">
                                <span
                                    className={`rounded-md px-2 py-1 text-xs font-medium tabular ${isLowStock ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'}`}
                                >
                                    {selectedProduct && !tracksStock
                                        ? '—'
                                        : item.product_id
                                          ? currentStock
                                          : '-'}
                                </span>
                            </div>

                            {/* Category Select (Standard Dropdown is fine here) */}
                            <div className="col-span-2">
                                <Label className="text-xs text-muted-foreground sm:hidden">
                                    Tier
                                </Label>
                                <Select
                                    disabled={isDisabled}
                                    value={item.price_category}
                                    onValueChange={(v) =>
                                        handleFieldChange(
                                            item.key,
                                            'price_category',
                                            v,
                                        )
                                    }
                                >
                                    <SelectTrigger className="h-9 bg-card text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="retail">
                                            {selectedProduct?.offer
                                                ? `Retail (${selectedProduct.offer.value_label})`
                                                : 'Retail'}
                                        </SelectItem>
                                        {selectedProduct?.offer && (
                                            <SelectItem value="offer">
                                                Offer (
                                                {selectedProduct.offer.label})
                                            </SelectItem>
                                        )}
                                        <SelectItem value="wholesale">
                                            Wholesale
                                        </SelectItem>
                                        <SelectItem value="special">
                                            Special
                                        </SelectItem>
                                        <SelectItem value="manual">
                                            Manual
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Price Input */}
                            <div className="col-span-2">
                                <Label className="text-xs text-muted-foreground sm:hidden">
                                    Price
                                </Label>
                                <Input
                                    type="number"
                                    className="h-9 bg-card text-right"
                                    min="0"
                                    value={item.unit_price}
                                    onChange={(e) =>
                                        handleFieldChange(
                                            item.key,
                                            'unit_price',
                                            e.target.value,
                                        )
                                    }
                                    // Disable unless Manual or Special
                                    disabled={
                                        isDisabled ||
                                        (item.price_category !== 'manual' &&
                                            item.price_category !== 'special')
                                    }
                                />
                            </div>

                            {/* Quantity */}
                            <div className="col-span-1">
                                <Label className="text-xs text-muted-foreground sm:hidden">
                                    Qty
                                </Label>
                                <Input
                                    type="number"
                                    className={`h-9 text-center ${isLowStock ? 'border-destructive/50 text-destructive focus-visible:border-destructive' : ''}`}
                                    min={QUANTITY_STEP}
                                    step={QUANTITY_STEP}
                                    value={item.quantity}
                                    onChange={(e) =>
                                        handleFieldChange(
                                            item.key,
                                            'quantity',
                                            e.target.value,
                                        )
                                    }
                                    disabled={isDisabled}
                                />
                            </div>

                            {/* Subtotal (Read Only) */}
                            <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                                <Label className="text-xs font-bold sm:hidden">
                                    Total:
                                </Label>
                                <div className="text-[13px] font-semibold text-foreground tabular">
                                    {formatMoney(lineGross(item))}
                                </div>
                                {!isDisabled && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                        onClick={() =>
                                            handleRemoveItem(item.key)
                                        }
                                    >
                                        <Trash2 size={16} />
                                    </Button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col items-center justify-between gap-4 border-t pt-4 sm:flex-row">
                {!isDisabled ? (
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleAddItem}
                        className="w-full border-dashed border-border text-primary hover:border-primary/40 hover:bg-primary/5 sm:w-auto"
                    >
                        <Plus size={16} className="mr-2" /> Add Item
                    </Button>
                ) : (
                    <div></div>
                )}

                <div className="flex flex-col items-end gap-1 rounded-xl border border-border bg-muted/60 px-4 py-2">
                    {tax.enabled && taxTotal > 0 && (
                        <>
                            <div className="flex items-center gap-4 text-[12px] text-muted-foreground">
                                <span>Subtotal (excl. tax)</span>
                                <span className="w-24 text-right tabular">
                                    {formatMoney(grandTotal - taxTotal)}
                                </span>
                            </div>
                            <div className="flex items-center gap-4 text-[12px] text-muted-foreground">
                                <span>
                                    VAT
                                    {tax.prices_include_tax
                                        ? ' (included)'
                                        : ''}
                                </span>
                                <span className="w-24 text-right tabular">
                                    {formatMoney(taxTotal)}
                                </span>
                            </div>
                        </>
                    )}
                    <div className="flex items-center gap-4">
                        <span className="text-sm font-medium text-muted-foreground">
                            Grand total:
                        </span>
                        <span className="w-24 text-right text-lg font-semibold text-foreground tabular">
                            {formatMoney(grandTotal)}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
};
