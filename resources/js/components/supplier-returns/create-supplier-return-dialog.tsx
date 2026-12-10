import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatMoney, QUANTITY_STEP } from '@/lib/format';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import axios from 'axios';
import { AlertTriangle, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';
import {
    type SupplierBranchOption,
    type SupplierBranchStock,
    type SupplierLine,
    type SupplierLookupDoc,
    type SupplierOption,
    type SupplierProductOption,
} from './types';

interface CreateSupplierReturnDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    branches: SupplierBranchOption[];
    suppliers: SupplierOption[];
    products: SupplierProductOption[];
    reasons: string[];
    branchStocks: SupplierBranchStock[];
    defaultBranchId?: number | null;
}

type Mode = 'po' | 'standalone';

const OTHER_REASON = '__other';

const labelClass =
    'text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase';

const emptyLine = (key: number): SupplierLine => ({
    key,
    product_id: '',
    quantity: 1,
    unit_cost: 0,
});

export function CreateSupplierReturnDialog({
    open,
    onOpenChange,
    branches,
    suppliers,
    products,
    reasons,
    branchStocks,
    defaultBranchId,
}: CreateSupplierReturnDialogProps) {
    const [branchId, setBranchId] = useState('');
    const [mode, setMode] = useState<Mode>('po');
    const [sourceQuery, setSourceQuery] = useState('');
    const [lookupLoading, setLookupLoading] = useState(false);
    const [lookupTouched, setLookupTouched] = useState(false);
    const [lookupError, setLookupError] = useState<string | null>(null);
    const [results, setResults] = useState<SupplierLookupDoc[]>([]);
    const [doc, setDoc] = useState<SupplierLookupDoc | null>(null);
    const [qty, setQty] = useState<Record<number, number>>({});
    const [lines, setLines] = useState<SupplierLine[]>([emptyLine(1)]);
    const [supplierId, setSupplierId] = useState('');
    const [reasonChoice, setReasonChoice] = useState('');
    const [reasonOther, setReasonOther] = useState('');
    const [notes, setNotes] = useState('');
    const [processing, setProcessing] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open) return;

        setBranchId(
            defaultBranchId
                ? String(defaultBranchId)
                : String(branches[0]?.id ?? ''),
        );
        setMode('po');
        setSourceQuery('');
        setResults([]);
        setLookupTouched(false);
        setLookupError(null);
        setDoc(null);
        setQty({});
        setLines([{ ...emptyLine(1), key: Date.now() }]);
        setSupplierId('');
        setReasonChoice('');
        setReasonOther('');
        setNotes('');
        setErrors({});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const stockIndex = useMemo(() => {
        const map = new Map<string, number>();

        branchStocks.forEach((row) => {
            map.set(`${row.branch_id}:${row.product_id}`, row.current_stock);
        });

        return map;
    }, [branchStocks]);

    const docLines = useMemo(
        () =>
            (doc?.items ?? [])
                .map((item) => ({
                    ...item,
                    take: qty[item.item_id] ?? 0,
                }))
                .filter((item) => item.take > 0),
        [doc, qty],
    );

    const validLines = lines.filter(
        (line) => line.product_id && line.quantity > 0,
    );

    const stockIssues = useMemo(() => {
        const issues = new Map<number, string>();

        if (mode !== 'standalone') return issues;

        lines.forEach((line) => {
            if (!line.product_id) return;

            if (line.quantity < 1) {
                issues.set(line.key, 'Quantity must be at least 1.');

                return;
            }

            const available =
                stockIndex.get(`${branchId}:${line.product_id}`) ?? 0;

            if (line.quantity > available) {
                issues.set(
                    line.key,
                    available === 0
                        ? 'None of this product is on hand at this branch.'
                        : `Only ${available} on hand at this branch.`,
                );

                return;
            }

            if (line.unit_cost < 0) {
                issues.set(line.key, 'Unit cost cannot be negative.');
            }
        });

        return issues;
    }, [mode, lines, stockIndex, branchId]);

    const hasStockIssue = stockIssues.size > 0;

    const estimatedTotal = useMemo(() => {
        if (mode === 'standalone') {
            return validLines.reduce(
                (sum, line) => sum + line.quantity * line.unit_cost,
                0,
            );
        }

        return docLines.reduce(
            (sum, item) => sum + item.take * item.unit_cost,
            0,
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, lines, docLines]);

    useEffect(() => {
        if (!open || mode !== 'po' || doc) return;

        const query = sourceQuery.trim();

        if (query.length < 2) {
            setResults([]);
            setLookupTouched(false);
            setLookupError(null);

            return;
        }

        let cancelled = false;

        const timer = setTimeout(async () => {
            setLookupLoading(true);
            setLookupError(null);

            try {
                const response = await axios.get(
                    route('supplier-returns.lookup'),
                    {
                        params: {
                            q: query,
                            branch_id: branchId || undefined,
                        },
                    },
                );

                if (cancelled) return;

                setResults(response.data as SupplierLookupDoc[]);
                setLookupTouched(true);
            } catch {
                if (cancelled) return;

                setResults([]);
                setLookupTouched(true);
                setLookupError(
                    'Search failed. Check the number and try again.',
                );
            } finally {
                if (!cancelled) setLookupLoading(false);
            }
        }, 300);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [sourceQuery, branchId, mode, open, doc]);

    const resetDoc = () => {
        setDoc(null);
        setQty({});
        setResults([]);
        setLookupTouched(false);
        setLookupError(null);
        setSourceQuery('');
    };

    const changeMode = (next: Mode) => {
        setMode(next);
        resetDoc();
    };

    const pickDoc = (picked: SupplierLookupDoc) => {
        setDoc(picked);
        setResults([]);
        setQty({});
    };

    const updateLine = (key: number, patch: Partial<SupplierLine>) => {
        setLines((previous) =>
            previous.map((line) =>
                line.key === key ? { ...line, ...patch } : line,
            ),
        );
    };

    const pickProduct = (key: number, productId: string) => {
        const product = products.find((p) => String(p.id) === productId);
        updateLine(key, {
            product_id: productId,
            unit_cost: product?.cost_price ?? 0,
        });
    };

    const handleSubmit = () => {
        const next: Record<string, string> = {};

        if (!branchId)
            next.branch_id = 'Choose the branch sending the goods back.';
        if (mode === 'po' && !doc) {
            next.purchase_order_id =
                'Search for the purchase order and pick it.';
        }
        if (mode === 'standalone' && validLines.length === 0) {
            next.items = 'Add at least one product and quantity.';
        }
        if (mode === 'po' && docLines.length === 0) {
            next.items = 'Set a quantity on at least one line.';
        }
        if (mode === 'standalone' && hasStockIssue) {
            next.items =
                'Some lines exceed the stock on hand at this branch. Adjust the quantities first.';
        }
        if (reasonChoice === OTHER_REASON && !reasonOther.trim()) {
            next.reason = 'Describe the reason.';
        }

        if (Object.keys(next).length > 0) {
            setErrors(next);
            return;
        }

        const items =
            mode === 'standalone'
                ? validLines.map((line) => ({
                      product_id: Number(line.product_id),
                      po_item_id: null,
                      quantity: line.quantity,
                      unit_cost: line.unit_cost,
                  }))
                : docLines.map((line) => ({
                      product_id: line.product_id,
                      po_item_id: line.item_id,
                      quantity: line.take,
                  }));

        const reason =
            reasonChoice === OTHER_REASON
                ? reasonOther.trim()
                : reasonChoice || null;

        setProcessing(true);
        setErrors({});
        router.post(
            route('supplier-returns.store'),
            {
                branch_id: Number(branchId),
                supplier_id:
                    mode === 'standalone' && supplierId
                        ? Number(supplierId)
                        : null,
                purchase_order_id: mode === 'po' ? (doc?.id ?? null) : null,
                reason,
                notes: notes || null,
                items,
            },
            {
                preserveScroll: true,
                onSuccess: () => onOpenChange(false),
                onError: (formErrors) =>
                    setErrors(formErrors as Record<string, string>),
                onFinish: () => setProcessing(false),
            },
        );
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => !processing && onOpenChange(next)}
        >
            <DialogContent className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-[860px]">
                <DialogHeader className="border-b border-border px-5 py-4 pr-11 text-left">
                    <DialogTitle className="text-[15px] font-semibold tracking-tight">
                        Return goods to a supplier
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                        Send stock back against a received purchase order, or
                        write goods off without one. The value is tracked as a
                        credit you expect back until the supplier settles it.
                    </DialogDescription>
                </DialogHeader>

                <div className="max-h-[calc(92vh-9.5rem)] space-y-5 overflow-y-auto px-5 py-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <Label className={labelClass}>Branch</Label>
                            <Select
                                value={branchId}
                                onValueChange={setBranchId}
                            >
                                <SelectTrigger className="mt-1 h-[38px] w-full text-[13px]">
                                    <SelectValue placeholder="Choose a branch" />
                                </SelectTrigger>
                                <SelectContent>
                                    {branches.map((option) => (
                                        <SelectItem
                                            key={option.id}
                                            value={String(option.id)}
                                        >
                                            {option.name}
                                            {option.code
                                                ? ` · ${option.code}`
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <InputError message={errors.branch_id} />
                        </div>

                        <div>
                            <Label className={labelClass}>Source</Label>
                            <div className="mt-1 flex rounded-[10px] border border-border bg-muted/40 p-0.5">
                                {[
                                    { id: 'po', label: 'Purchase order' },
                                    { id: 'standalone', label: 'No PO' },
                                ].map((option) => (
                                    <button
                                        key={option.id}
                                        type="button"
                                        onClick={() =>
                                            changeMode(option.id as Mode)
                                        }
                                        className={cn(
                                            'flex-1 rounded-[8px] px-2 py-1.5 text-[12px] font-medium transition-colors',
                                            mode === option.id
                                                ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {mode === 'po' && (
                        <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
                            <Label className={labelClass}>
                                Purchase order number
                            </Label>
                            <div className="relative mt-1">
                                <Input
                                    value={sourceQuery}
                                    onChange={(event) =>
                                        setSourceQuery(event.target.value)
                                    }
                                    placeholder="Start typing, e.g. PO-2026-00012"
                                    className="h-[38px] pr-9 text-[13px]"
                                />
                                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground">
                                    {lookupLoading ? (
                                        <Loader2
                                            className="animate-spin"
                                            size={15}
                                        />
                                    ) : (
                                        <Search size={15} />
                                    )}
                                </span>
                            </div>
                            <InputError message={errors.purchase_order_id} />
                            {lookupError && (
                                <p className="mt-1 text-[11px] text-destructive">
                                    {lookupError}
                                </p>
                            )}

                            {results.length > 0 && (
                                <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-border bg-card">
                                    {results.map((result) => (
                                        <button
                                            key={result.id}
                                            type="button"
                                            onClick={() => pickDoc(result)}
                                            className="flex w-full items-center justify-between gap-3 border-b border-border/70 px-3 py-2 text-left last:border-b-0 hover:bg-muted/50"
                                        >
                                            <span>
                                                <span className="block font-mono text-[12px] font-semibold text-foreground">
                                                    {result.reference}
                                                </span>
                                                <span className="block text-[11px] text-muted-foreground">
                                                    {result.supplier ??
                                                        'No supplier'}
                                                    {result.date
                                                        ? ` · ${result.date}`
                                                        : ''}
                                                </span>
                                            </span>
                                            <span className="text-[12px] font-semibold text-foreground tabular">
                                                KSh {formatMoney(result.total)}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {lookupTouched &&
                                !lookupLoading &&
                                !lookupError &&
                                results.length === 0 && (
                                    <p className="mt-2 rounded-lg border border-dashed border-border px-3 py-2 text-[11.5px] text-muted-foreground">
                                        No received purchase order matches that
                                        number. Only received or partly received
                                        orders can be returned against.
                                    </p>
                                )}

                            {doc && (
                                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2">
                                    <div>
                                        <p className="font-mono text-[12px] font-semibold text-foreground">
                                            {doc.reference}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {doc.supplier ?? 'No supplier'} ·{' '}
                                            {doc.items.length} line
                                            {doc.items.length === 1 ? '' : 's'}
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={resetDoc}
                                    >
                                        <X size={14} />
                                    </Button>
                                </div>
                            )}
                        </div>
                    )}

                    {mode === 'standalone' && (
                        <div>
                            <Label className={labelClass}>
                                Supplier (optional)
                            </Label>
                            <Select
                                value={supplierId}
                                onValueChange={setSupplierId}
                            >
                                <SelectTrigger className="mt-1 h-[38px] w-full text-[13px]">
                                    <SelectValue placeholder="No supplier recorded" />
                                </SelectTrigger>
                                <SelectContent>
                                    {suppliers.map((supplier) => (
                                        <SelectItem
                                            key={supplier.id}
                                            value={String(supplier.id)}
                                        >
                                            {supplier.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <div>
                        <div className="flex items-center justify-between">
                            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                                <span className="h-3.5 w-1 rounded-full bg-primary" />
                                Items going back
                            </h3>
                            {mode === 'standalone' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-[12px]"
                                    onClick={() =>
                                        setLines((previous) => [
                                            ...previous,
                                            emptyLine(Date.now()),
                                        ])
                                    }
                                >
                                    <Plus size={14} /> Add line
                                </Button>
                            )}
                        </div>
                        {hasStockIssue && (
                            <div className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11.5px] text-destructive">
                                <AlertTriangle
                                    size={14}
                                    className="mt-0.5 shrink-0"
                                />
                                <span>
                                    Not enough stock for one or more lines.
                                    Adjust the quantities before recording —
                                    nothing can leave a branch it is not
                                    holding.
                                </span>
                            </div>
                        )}
                        <InputError message={errors.items} />

                        {mode === 'standalone' ? (
                            <div className="mt-2 space-y-2">
                                {lines.map((line) => {
                                    const lineIssue = stockIssues.get(line.key);

                                    return (
                                        <div key={line.key}>
                                            <div
                                                className={cn(
                                                    'grid gap-2 rounded-lg border bg-card p-2 sm:grid-cols-[minmax(0,1fr)_80px_120px_34px]',
                                                    lineIssue
                                                        ? 'border-destructive/50'
                                                        : 'border-border',
                                                )}
                                            >
                                                <Select
                                                    value={line.product_id}
                                                    onValueChange={(value) =>
                                                        pickProduct(
                                                            line.key,
                                                            value,
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger className="h-[34px] w-full text-[12px]">
                                                        <SelectValue placeholder="Choose a product" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {products.map(
                                                            (product) => (
                                                                <SelectItem
                                                                    key={
                                                                        product.id
                                                                    }
                                                                    value={String(
                                                                        product.id,
                                                                    )}
                                                                >
                                                                    {
                                                                        product.name
                                                                    }
                                                                    {product.sku
                                                                        ? ` · ${product.sku}`
                                                                        : ''}
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                                <Input
                                                    type="number"
                                                    min={QUANTITY_STEP}
                                                    step={QUANTITY_STEP}
                                                    value={line.quantity}
                                                    onChange={(event) =>
                                                        updateLine(line.key, {
                                                            quantity: Number(
                                                                event.target
                                                                    .value,
                                                            ),
                                                        })
                                                    }
                                                    className="h-[34px] text-[12px]"
                                                    aria-label="Quantity"
                                                />
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    value={line.unit_cost}
                                                    onChange={(event) =>
                                                        updateLine(line.key, {
                                                            unit_cost: Number(
                                                                event.target
                                                                    .value,
                                                            ),
                                                        })
                                                    }
                                                    className="h-[34px] text-[12px]"
                                                    aria-label="Unit cost"
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-[34px] w-[34px] p-0 text-muted-foreground"
                                                    onClick={() =>
                                                        setLines((previous) =>
                                                            previous.length ===
                                                            1
                                                                ? previous
                                                                : previous.filter(
                                                                      (item) =>
                                                                          item.key !==
                                                                          line.key,
                                                                  ),
                                                        )
                                                    }
                                                    aria-label="Remove line"
                                                >
                                                    <Trash2 size={14} />
                                                </Button>
                                            </div>
                                            {lineIssue && (
                                                <p className="mt-1 pl-1 text-[11px] text-destructive">
                                                    {lineIssue}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : doc ? (
                            <div className="mt-2 overflow-hidden rounded-lg border border-border">
                                <div className="grid grid-cols-[minmax(0,1fr)_80px_84px_100px] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                    <span>Product</span>
                                    <span className="text-center">
                                        Returnable
                                    </span>
                                    <span className="text-center">Qty</span>
                                    <span className="text-right">
                                        Unit cost
                                    </span>
                                </div>
                                {doc.items.map((item) => (
                                    <div
                                        key={item.item_id}
                                        className="grid grid-cols-[minmax(0,1fr)_80px_84px_100px] items-center gap-2 border-b border-border/60 px-3 py-2 last:border-b-0"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {item.name}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {item.sku ?? 'No SKU'}
                                            </p>
                                        </div>
                                        <span className="text-center text-[12px] text-muted-foreground tabular">
                                            {item.returnable}/{item.quantity}
                                        </span>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={item.returnable}
                                            step={QUANTITY_STEP}
                                            value={qty[item.item_id] ?? 0}
                                            disabled={item.returnable === 0}
                                            onChange={(event) =>
                                                setQty((previous) => ({
                                                    ...previous,
                                                    [item.item_id]: Math.max(
                                                        0,
                                                        Math.min(
                                                            item.returnable,
                                                            Number(
                                                                event.target
                                                                    .value,
                                                            ) || 0,
                                                        ),
                                                    ),
                                                }))
                                            }
                                            className="h-[32px] text-center text-[12px]"
                                        />
                                        <span className="text-right text-[12px] text-foreground tabular">
                                            KSh {formatMoney(item.unit_cost)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="mt-2 rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                Search above and pick the purchase order to see
                                what can still be returned.
                            </p>
                        )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <Label className={labelClass}>Reason</Label>
                            <Select
                                value={reasonChoice}
                                onValueChange={setReasonChoice}
                            >
                                <SelectTrigger className="mt-1 h-[38px] w-full text-[13px]">
                                    <SelectValue placeholder="Choose a reason" />
                                </SelectTrigger>
                                <SelectContent>
                                    {reasons.map((reason) => (
                                        <SelectItem key={reason} value={reason}>
                                            {reason}
                                        </SelectItem>
                                    ))}
                                    <SelectItem value={OTHER_REASON}>
                                        Other
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            {reasonChoice === OTHER_REASON && (
                                <Input
                                    value={reasonOther}
                                    onChange={(event) =>
                                        setReasonOther(event.target.value)
                                    }
                                    placeholder="Describe the reason"
                                    className="mt-2 h-[38px] text-[13px]"
                                />
                            )}
                            <InputError message={errors.reason} />
                        </div>
                        <div>
                            <Label className={labelClass}>Notes</Label>
                            <Textarea
                                value={notes}
                                onChange={(event) =>
                                    setNotes(event.target.value)
                                }
                                rows={2}
                                placeholder="Anything the supplier or next person should know."
                                className="mt-1 text-[13px]"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-[12px] text-muted-foreground">
                        Credit expected{' '}
                        <span className="ml-1 text-[14px] font-semibold text-foreground tabular">
                            KSh{' '}
                            {formatMoney(
                                Math.round(estimatedTotal * 100) / 100,
                            )}
                        </span>
                    </div>
                    <div className="flex justify-end gap-2">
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
                            onClick={handleSubmit}
                            disabled={processing || hasStockIssue}
                        >
                            {processing && (
                                <Loader2 className="animate-spin" size={14} />
                            )}
                            Record return
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
