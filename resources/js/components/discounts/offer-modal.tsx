import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useForm } from '@inertiajs/react';
import { BadgePercent, Loader2, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

export interface DiscountProduct {
    id: number;
    name: string;
    retail_price: number;
    offer?: { value_label: string } | null;
}

interface OfferModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    products: DiscountProduct[];
    initialProductIds: number[];
}

const today = () => new Date().toISOString().slice(0, 10);
const inDays = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function OfferModal({
    open,
    onOpenChange,
    products,
    initialProductIds,
}: OfferModalProps) {
    const [search, setSearch] = useState('');
    const form = useForm({
        label: '',
        type: 'percent' as 'percent' | 'amount',
        value: '',
        scheduled: false,
        starts_at: today(),
        ends_at: inDays(7),
        note: '',
        product_ids: [] as number[],
    });
    const { data, setData, post, processing, errors, reset, transform } = form;

    transform((d) => ({
        label: d.label,
        type: d.type,
        value: d.value,
        starts_at: d.scheduled ? d.starts_at : null,
        ends_at: d.scheduled ? d.ends_at : null,
        note: d.note,
        product_ids: d.product_ids,
    }));

    useEffect(() => {
        if (!open) return;
        setSearch('');
        reset();
        setData('product_ids', initialProductIds);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const selected = useMemo(
        () => new Set(data.product_ids),
        [data.product_ids],
    );

    const visible = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return products.filter(
            (p) => !needle || p.name.toLowerCase().includes(needle),
        );
    }, [products, search]);

    const numericValue = Number(data.value) || 0;

    const priceFor = (retail: number) => {
        if (numericValue <= 0) return retail;
        const next =
            data.type === 'percent'
                ? retail * (1 - numericValue / 100)
                : retail - numericValue;
        return Math.max(0, Math.round(next * 100) / 100);
    };

    const toggleProduct = (id: number) => {
        setData(
            'product_ids',
            selected.has(id)
                ? data.product_ids.filter((pid) => pid !== id)
                : [...data.product_ids, id],
        );
    };

    const selectedProducts = products.filter((p) => selected.has(p.id));

    const submit = () => {
        post(route('discounts.store'), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-[720px]">
                <DialogHeader className="border-b border-border px-5 py-4">
                    <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <BadgePercent size={16} />
                        </span>
                        Apply discount / offer
                    </DialogTitle>
                    <DialogDescription className="text-[12px]">
                        Retail price only. One offer per product at a time;
                        submissions wait for approval before going live.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid max-h-[calc(92dvh-190px)] grid-cols-1 gap-4 overflow-y-auto px-5 py-4 md:grid-cols-[1fr_280px]">
                    <div className="space-y-3.5">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="offer-label"
                                className="text-[12px]"
                            >
                                Offer label
                            </Label>
                            <Input
                                id="offer-label"
                                value={data.label}
                                onChange={(e) =>
                                    setData('label', e.target.value)
                                }
                                placeholder="e.g. December clearance"
                                className="h-9"
                            />
                            {errors.label && (
                                <p className="text-[11px] text-destructive">
                                    {errors.label}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-[12px]">Type</Label>
                                <div className="flex rounded-lg border border-border p-0.5">
                                    {(
                                        [
                                            ['percent', '% off'],
                                            ['amount', 'KSh off'],
                                        ] as const
                                    ).map(([value, label]) => (
                                        <button
                                            key={value}
                                            type="button"
                                            onClick={() =>
                                                setData('type', value)
                                            }
                                            className={cn(
                                                'h-8 flex-1 rounded-md text-[12px] font-medium transition-colors',
                                                data.type === value
                                                    ? 'bg-primary text-primary-foreground'
                                                    : 'text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="offer-value"
                                    className="text-[12px]"
                                >
                                    {data.type === 'percent'
                                        ? 'Percent off'
                                        : 'Amount off (KSh)'}
                                </Label>
                                <Input
                                    id="offer-value"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={data.value}
                                    onChange={(e) =>
                                        setData('value', e.target.value)
                                    }
                                    placeholder={
                                        data.type === 'percent' ? '10' : '100'
                                    }
                                    className="h-9"
                                />
                            </div>
                        </div>
                        {errors.value && (
                            <p className="text-[11px] text-destructive">
                                {errors.value}
                            </p>
                        )}

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <div>
                                <p className="text-[12px] font-medium">
                                    Schedule a window
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Off means it starts on approval and runs
                                    until ended.
                                </p>
                            </div>
                            <Switch
                                checked={data.scheduled}
                                onCheckedChange={(v) => setData('scheduled', v)}
                            />
                        </div>

                        {data.scheduled && (
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-[12px]">
                                        Starts
                                    </Label>
                                    <Input
                                        type="date"
                                        value={data.starts_at}
                                        onChange={(e) =>
                                            setData('starts_at', e.target.value)
                                        }
                                        className="h-9"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-[12px]">Ends</Label>
                                    <Input
                                        type="date"
                                        value={data.ends_at}
                                        onChange={(e) =>
                                            setData('ends_at', e.target.value)
                                        }
                                        className="h-9"
                                    />
                                </div>
                                {errors.ends_at && (
                                    <p className="col-span-2 text-[11px] text-destructive">
                                        {errors.ends_at}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label className="text-[12px]">
                                Products ({data.product_ids.length} selected)
                            </Label>
                            {errors.product_ids && (
                                <p className="text-[11px] text-destructive">
                                    {errors.product_ids}
                                </p>
                            )}
                            <div className="relative">
                                <Search
                                    size={13}
                                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                                />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search products…"
                                    className="h-8 pl-8 text-[12px]"
                                />
                            </div>
                            <div className="max-h-44 overflow-y-auto rounded-lg border border-border">
                                {visible.length === 0 && (
                                    <p className="px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                                        No products match “{search}”.
                                    </p>
                                )}
                                {visible.map((product) => {
                                    const isSelected = selected.has(product.id);
                                    return (
                                        <button
                                            key={product.id}
                                            type="button"
                                            onClick={() =>
                                                toggleProduct(product.id)
                                            }
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left last:border-0',
                                                isSelected
                                                    ? 'bg-primary/5'
                                                    : 'hover:bg-secondary/60',
                                            )}
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-[12px] font-medium">
                                                    {product.name}
                                                </span>
                                                <span className="text-[10.5px] text-muted-foreground tabular">
                                                    Retail{' '}
                                                    {formatMoney(
                                                        product.retail_price,
                                                    )}
                                                    {product.offer && (
                                                        <span className="ml-1.5 text-primary">
                                                            · live offer
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                            <span
                                                className={cn(
                                                    'flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]',
                                                    isSelected
                                                        ? 'border-primary bg-primary text-primary-foreground'
                                                        : 'border-border',
                                                )}
                                            >
                                                {isSelected ? '✓' : ''}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="offer-note" className="text-[12px]">
                                Note for the approver (optional)
                            </Label>
                            <Textarea
                                id="offer-note"
                                rows={2}
                                value={data.note}
                                onChange={(e) =>
                                    setData('note', e.target.value)
                                }
                                placeholder="Why this offer, any limits…"
                            />
                        </div>
                    </div>

                    <aside className="space-y-2 rounded-xl border border-border bg-secondary/30 p-3">
                        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Preview
                        </p>
                        {selectedProducts.length === 0 ? (
                            <p className="text-[11.5px] text-muted-foreground">
                                Pick at least one product to see the new price.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {selectedProducts.slice(0, 6).map((product) => {
                                    const next = priceFor(product.retail_price);
                                    return (
                                        <div
                                            key={product.id}
                                            className="rounded-lg border border-border bg-card px-2.5 py-2"
                                        >
                                            <p className="truncate text-[11.5px] font-medium">
                                                {product.name}
                                            </p>
                                            <p className="mt-0.5 text-[11px] text-muted-foreground tabular">
                                                <span className="line-through">
                                                    {formatMoney(
                                                        product.retail_price,
                                                    )}
                                                </span>
                                                <span className="mx-1">→</span>
                                                <span className="font-semibold text-primary">
                                                    {formatMoney(next)}
                                                </span>
                                            </p>
                                            <p className="text-[10px] text-success tabular">
                                                Saves{' '}
                                                {formatMoney(
                                                    product.retail_price - next,
                                                )}
                                            </p>
                                        </div>
                                    );
                                })}
                                {selectedProducts.length > 6 && (
                                    <p className="text-[10.5px] text-muted-foreground">
                                        +{selectedProducts.length - 6} more
                                        product(s)
                                    </p>
                                )}
                            </div>
                        )}
                    </aside>
                </div>

                <DialogFooter className="border-t border-border px-5 py-3">
                    <Button
                        type="button"
                        variant="outline"
                        className="h-9 rounded-[10px] px-4 text-[12.5px]"
                        onClick={() => onOpenChange(false)}
                        disabled={processing}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
                        onClick={submit}
                        disabled={processing || data.product_ids.length === 0}
                    >
                        {processing && (
                            <Loader2 className="animate-spin" size={14} />
                        )}
                        Submit for approval
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
