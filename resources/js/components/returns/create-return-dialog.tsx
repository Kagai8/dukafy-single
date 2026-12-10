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
import { Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';
import {
    type BranchOption,
    type CustomerOption,
    type LookupDoc,
    type ProductOption,
    type WalkLine,
} from './types';

interface CreateReturnDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    branches: BranchOption[];
    products: ProductOption[];
    customers: CustomerOption[];
    refundMethods: string[];
    reasons: string[];
    defaultBranchId?: number | null;
}

type Mode = 'walkin' | 'invoice' | 'pos';

const OTHER_REASON = '__other';

const parseSerials = (value: string | undefined): string[] =>
    (value ?? '')
        .split(/[\s,;]+/)
        .map((serial) => serial.trim().toUpperCase())
        .filter(Boolean);

const labelClass =
    'text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase';

const methodLabels: Record<string, string> = {
    cash: 'Cash',
    mpesa: 'M-Pesa',
    card: 'Card',
    bank: 'Bank transfer',
};

const emptyWalkLine = (key: number): WalkLine => ({
    key,
    product_id: '',
    quantity: 1,
    unit_price: 0,
    disposition: 'restore',
    serialsText: '',
});

export function CreateReturnDialog({
    open,
    onOpenChange,
    branches,
    products,
    customers,
    refundMethods,
    reasons,
    defaultBranchId,
}: CreateReturnDialogProps) {
    const [branchId, setBranchId] = useState('');
    const [mode, setMode] = useState<Mode>('walkin');
    const [sourceQuery, setSourceQuery] = useState('');
    const [lookupLoading, setLookupLoading] = useState(false);
    const [lookupTouched, setLookupTouched] = useState(false);
    const [lookupError, setLookupError] = useState<string | null>(null);
    const [results, setResults] = useState<LookupDoc[]>([]);
    const [doc, setDoc] = useState<LookupDoc | null>(null);
    const [qty, setQty] = useState<Record<number, number>>({});
    const [disposition, setDisposition] = useState<
        Record<number, 'restore' | 'damaged'>
    >({});
    const [serialPicks, setSerialPicks] = useState<Record<number, string[]>>(
        {},
    );
    const [walkLines, setWalkLines] = useState<WalkLine[]>([emptyWalkLine(1)]);
    const [customerId, setCustomerId] = useState('');
    const [reasonChoice, setReasonChoice] = useState('');
    const [reasonOther, setReasonOther] = useState('');
    const [settlement, setSettlement] = useState<'refund' | 'credit_note'>(
        'refund',
    );
    const [refundMethod, setRefundMethod] = useState(
        refundMethods[0] ?? 'cash',
    );
    const [refundReference, setRefundReference] = useState('');
    const [creditNote, setCreditNote] = useState('');
    const [notes, setNotes] = useState('');
    const [processing, setProcessing] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    const branch = branches.find((item) => String(item.id) === branchId);

    useEffect(() => {
        if (!open) return;

        setBranchId(
            defaultBranchId
                ? String(defaultBranchId)
                : String(branches[0]?.id ?? ''),
        );
        setMode('walkin');
        setSourceQuery('');
        setResults([]);
        setDoc(null);
        setQty({});
        setDisposition({});
        setSerialPicks({});
        setWalkLines([{ ...emptyWalkLine(1), key: Date.now() }]);
        setCustomerId('');
        setReasonChoice('');
        setReasonOther('');
        setSettlement('refund');
        setRefundMethod(refundMethods[0] ?? 'cash');
        setRefundReference('');
        setCreditNote('');
        setNotes('');
        setErrors({});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const docSubtotal = useMemo(
        () =>
            doc
                ? doc.items.reduce(
                      (sum, item) => sum + item.quantity * item.unit_price,
                      0,
                  )
                : 0,
        [doc],
    );

    const docRate = doc && docSubtotal > 0 ? doc.total / docSubtotal : 1;

    const docLines = useMemo(
        () =>
            (doc?.items ?? [])
                .map((item) => ({
                    ...item,
                    take: qty[item.item_id] ?? 0,
                    mode: disposition[item.item_id] ?? 'restore',
                }))
                .filter((item) => item.take > 0),
        [doc, qty, disposition],
    );

    const walkValid = walkLines.filter(
        (line) => line.product_id && line.quantity > 0,
    );

    const estimatedTotal = useMemo(() => {
        if (mode === 'walkin') {
            return walkValid.reduce(
                (sum, line) => sum + line.quantity * line.unit_price,
                0,
            );
        }

        return docLines.reduce(
            (sum, item) => sum + item.take * item.unit_price * docRate,
            0,
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, walkLines, docLines, docRate]);

    const resetDoc = () => {
        setDoc(null);
        setQty({});
        setDisposition({});
        setSerialPicks({});
        setResults([]);
        setLookupTouched(false);
        setLookupError(null);
        setSourceQuery('');
    };

    const changeMode = (next: Mode) => {
        setMode(next);
        resetDoc();
    };

    useEffect(() => {
        if (!open || mode === 'walkin' || doc) return;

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
                const response = await axios.get(route('returns.lookup'), {
                    params: {
                        source: mode === 'invoice' ? 'invoice' : 'pos',
                        q: query,
                        branch_id: branchId || undefined,
                    },
                });

                if (cancelled) return;

                setResults(response.data as LookupDoc[]);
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

    const pickDoc = (picked: LookupDoc) => {
        setDoc(picked);
        setResults([]);
        setQty({});
        setDisposition({});
        setSerialPicks({});
        if (picked.customer) {
            const match = customers.find((c) => c.name === picked.customer);
            if (match) setCustomerId(String(match.id));
        }
    };

    const setTake = (itemId: number, returnable: number, value: number) => {
        const clamped = Math.max(0, Math.min(returnable, value || 0));
        setQty((previous) => ({ ...previous, [itemId]: clamped }));
        setSerialPicks((previous) => ({
            ...previous,
            [itemId]: (previous[itemId] ?? []).slice(0, Math.round(clamped)),
        }));
    };

    const toggleSerial = (itemId: number, serial: string, max: number) => {
        setSerialPicks((previous) => {
            const current = previous[itemId] ?? [];
            const next = current.includes(serial)
                ? current.filter((value) => value !== serial)
                : current.length >= Math.round(max)
                  ? current
                  : [...current, serial];

            return { ...previous, [itemId]: next };
        });
    };

    const updateWalkLine = (key: number, patch: Partial<WalkLine>) => {
        setWalkLines((previous) =>
            previous.map((line) =>
                line.key === key ? { ...line, ...patch } : line,
            ),
        );
    };

    const pickWalkProduct = (key: number, productId: string) => {
        const product = products.find((p) => String(p.id) === productId);
        updateWalkLine(key, {
            product_id: productId,
            unit_price: product?.retail_price ?? 0,
        });
    };

    const handleSubmit = () => {
        const next: Record<string, string> = {};

        if (!branchId)
            next.branch_id = 'Choose the branch taking the goods back.';
        if (settlement === 'refund' && !refundMethod) {
            next.refund_method = 'Choose how the money goes back.';
        }
        if (settlement === 'credit_note' && !creditNote.trim()) {
            next.credit_note_number = 'Record the credit note number.';
        }
        if (mode !== 'walkin' && !doc) {
            next.source_id = 'Search for the sale and pick it.';
        }
        if (mode === 'walkin' && walkValid.length === 0) {
            next.items = 'Add at least one product and quantity.';
        }
        if (mode !== 'walkin' && docLines.length === 0) {
            next.items = 'Set a quantity on at least one line.';
        }

        if (mode === 'walkin') {
            const missing = walkValid.find((line) => {
                const product = products.find(
                    (option) => String(option.id) === line.product_id,
                );
                return (
                    product?.tracks_serial &&
                    parseSerials(line.serialsText).length !==
                        Math.round(line.quantity)
                );
            });

            if (missing) {
                next.items =
                    'Enter one serial number for each unit of a serial-tracked product.';
            }
        } else {
            const missing = docLines.find(
                (line) =>
                    line.tracks_serial &&
                    (serialPicks[line.item_id] ?? []).length !==
                        Math.round(line.take),
            );

            if (missing) {
                next.items = `Pick the exact ${Math.round(missing.take)} serial unit(s) for ${missing.name}.`;
            }
        }
        if (reasonChoice === OTHER_REASON && !reasonOther.trim()) {
            next.reason = 'Describe the reason.';
        }

        if (Object.keys(next).length > 0) {
            setErrors(next);
            return;
        }

        const items =
            mode === 'walkin'
                ? walkValid.map((line) => ({
                      product_id: Number(line.product_id),
                      item_id: null,
                      quantity: line.quantity,
                      unit_price: line.unit_price,
                      disposition: line.disposition,
                      serials: parseSerials(line.serialsText),
                  }))
                : docLines.map((line) => ({
                      product_id: line.product_id,
                      item_id: line.item_id,
                      quantity: line.take,
                      disposition: line.mode,
                      serials: serialPicks[line.item_id] ?? [],
                  }));

        setProcessing(true);
        setErrors({});
        router.post(
            route('returns.store'),
            {
                branch_id: Number(branchId),
                customer_id: customerId ? Number(customerId) : null,
                source_type: mode === 'walkin' ? null : mode,
                source_id: doc?.id ?? null,
                reason:
                    reasonChoice === OTHER_REASON
                        ? reasonOther.trim()
                        : reasonChoice || null,
                settlement,
                refund_method: settlement === 'refund' ? refundMethod : null,
                refund_reference: refundReference || null,
                credit_note_number:
                    settlement === 'credit_note' ? creditNote : null,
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

    const walkInBlocked =
        mode === 'walkin' && branch && !branch.sells_to_customers;

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => !processing && onOpenChange(next)}
        >
            <DialogContent className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-[880px]">
                <DialogHeader className="border-b border-border px-5 py-4 pr-11 text-left">
                    <DialogTitle className="text-[15px] font-semibold tracking-tight">
                        Record a customer return
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                        Take goods back against an invoice, a POS receipt, or a
                        walk-in at a branch that sells to customers. Restocked
                        lines go back into inventory; damaged lines do not.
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
                            {branch && !branch.sells_to_customers && (
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                    This branch does not sell to customers —
                                    record the return against an invoice or
                                    receipt instead.
                                </p>
                            )}
                        </div>

                        <div>
                            <Label className={labelClass}>Source</Label>
                            <div className="mt-1 flex rounded-[10px] border border-border bg-muted/40 p-0.5">
                                {[
                                    { id: 'walkin', label: 'Walk-in' },
                                    { id: 'invoice', label: 'Invoice' },
                                    { id: 'pos', label: 'POS receipt' },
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

                    {mode !== 'walkin' && (
                        <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
                            <Label className={labelClass}>
                                {mode === 'invoice'
                                    ? 'Invoice number'
                                    : 'Receipt number'}
                            </Label>
                            <div className="relative mt-1">
                                <Input
                                    value={sourceQuery}
                                    onChange={(event) =>
                                        setSourceQuery(event.target.value)
                                    }
                                    placeholder={
                                        mode === 'invoice'
                                            ? 'Start typing, e.g. INV-2026-00001'
                                            : 'Start typing, e.g. RCPT-000123'
                                    }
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
                            <InputError message={errors.source_id} />
                            {lookupError && (
                                <p className="mt-1 text-[11px] text-destructive">
                                    {lookupError}
                                </p>
                            )}

                            {lookupTouched &&
                                !lookupLoading &&
                                !lookupError &&
                                results.length === 0 && (
                                    <p className="mt-2 rounded-lg border border-dashed border-border px-3 py-2 text-[11.5px] text-muted-foreground">
                                        Nothing matches that number in this
                                        branch yet.
                                    </p>
                                )}

                            {results.length > 0 && (
                                <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-border bg-card">
                                    {results.map((result) => (
                                        <button
                                            key={`${result.type}-${result.id}`}
                                            type="button"
                                            onClick={() => pickDoc(result)}
                                            className="flex w-full items-center justify-between gap-3 border-b border-border/70 px-3 py-2 text-left last:border-b-0 hover:bg-muted/50"
                                        >
                                            <span>
                                                <span className="block font-mono text-[12px] font-semibold text-foreground">
                                                    {result.reference}
                                                </span>
                                                <span className="block text-[11px] text-muted-foreground">
                                                    {result.customer ??
                                                        'Walk-in customer'}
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

                            {doc && (
                                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2">
                                    <div>
                                        <p className="font-mono text-[12px] font-semibold text-foreground">
                                            {doc.reference}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {doc.customer ?? 'Walk-in customer'}{' '}
                                            · {doc.items.length} line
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

                    {mode === 'walkin' && (
                        <div className="grid gap-3 rounded-xl border border-border/80 bg-muted/20 p-3 sm:grid-cols-2">
                            <div>
                                <Label className={labelClass}>
                                    Customer (optional)
                                </Label>
                                <Select
                                    value={customerId}
                                    onValueChange={setCustomerId}
                                >
                                    <SelectTrigger className="mt-1 h-[38px] w-full text-[13px]">
                                        <SelectValue placeholder="Walk-in customer" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {customers.map((customer) => (
                                            <SelectItem
                                                key={customer.id}
                                                value={String(customer.id)}
                                            >
                                                {customer.name}
                                                {customer.number
                                                    ? ` · ${customer.number}`
                                                    : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    )}

                    <div>
                        <div className="flex items-center justify-between">
                            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                                <span className="h-3.5 w-1 rounded-full bg-primary" />
                                Items coming back
                            </h3>
                            {mode === 'walkin' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-[12px]"
                                    onClick={() =>
                                        setWalkLines((previous) => [
                                            ...previous,
                                            emptyWalkLine(Date.now()),
                                        ])
                                    }
                                >
                                    <Plus size={14} /> Add line
                                </Button>
                            )}
                        </div>
                        <InputError message={errors.items} />

                        {mode === 'walkin' ? (
                            <div className="mt-2 space-y-2">
                                {walkLines.map((line) => (
                                    <div
                                        key={line.key}
                                        className="grid gap-2 rounded-lg border border-border bg-card p-2 sm:grid-cols-[minmax(0,1fr)_80px_110px_130px_34px]"
                                    >
                                        <Select
                                            value={line.product_id}
                                            onValueChange={(value) =>
                                                pickWalkProduct(line.key, value)
                                            }
                                        >
                                            <SelectTrigger className="h-[34px] w-full text-[12px]">
                                                <SelectValue placeholder="Choose a product" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {products.map((product) => (
                                                    <SelectItem
                                                        key={product.id}
                                                        value={String(
                                                            product.id,
                                                        )}
                                                    >
                                                        {product.name}
                                                        {product.sku
                                                            ? ` · ${product.sku}`
                                                            : ''}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <Input
                                            type="number"
                                            min={QUANTITY_STEP}
                                            step={QUANTITY_STEP}
                                            value={line.quantity}
                                            onChange={(event) =>
                                                updateWalkLine(line.key, {
                                                    quantity: Number(
                                                        event.target.value,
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
                                            value={line.unit_price}
                                            onChange={(event) =>
                                                updateWalkLine(line.key, {
                                                    unit_price: Number(
                                                        event.target.value,
                                                    ),
                                                })
                                            }
                                            className="h-[34px] text-[12px]"
                                            aria-label="Unit price"
                                        />
                                        <Select
                                            value={line.disposition}
                                            onValueChange={(value) =>
                                                updateWalkLine(line.key, {
                                                    disposition: value as
                                                        | 'restore'
                                                        | 'damaged',
                                                })
                                            }
                                        >
                                            <SelectTrigger className="h-[34px] w-full text-[12px]">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="restore">
                                                    Restock
                                                </SelectItem>
                                                <SelectItem value="damaged">
                                                    Damaged
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-[34px] w-[34px] p-0 text-muted-foreground"
                                            onClick={() =>
                                                setWalkLines((previous) =>
                                                    previous.length === 1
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
                                        {products.find(
                                            (option) =>
                                                String(option.id) ===
                                                line.product_id,
                                        )?.tracks_serial && (
                                            <div className="sm:col-span-5">
                                                <Input
                                                    value={
                                                        line.serialsText ?? ''
                                                    }
                                                    onChange={(event) =>
                                                        updateWalkLine(
                                                            line.key,
                                                            {
                                                                serialsText:
                                                                    event.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                    placeholder="Scan or type one serial per unit, separated by spaces"
                                                    className="h-[32px] font-mono text-[12px]"
                                                />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : doc ? (
                            <div className="mt-2 overflow-hidden rounded-lg border border-border">
                                <div className="grid grid-cols-[minmax(0,1fr)_68px_84px_130px] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                    <span>Product</span>
                                    <span className="text-center">Returns</span>
                                    <span className="text-center">Qty</span>
                                    <span className="text-right">
                                        Disposition
                                    </span>
                                </div>
                                {doc.items.map((item) => (
                                    <div
                                        key={item.item_id}
                                        className="grid grid-cols-[minmax(0,1fr)_68px_84px_130px] items-center gap-2 border-b border-border/60 px-3 py-2 last:border-b-0"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {item.name}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {item.sku ?? 'No SKU'} · KSh{' '}
                                                {formatMoney(item.unit_price)}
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
                                                setTake(
                                                    item.item_id,
                                                    item.returnable,
                                                    Number(event.target.value),
                                                )
                                            }
                                            className="h-[32px] text-center text-[12px]"
                                        />
                                        <Select
                                            value={
                                                disposition[item.item_id] ??
                                                'restore'
                                            }
                                            onValueChange={(value) =>
                                                setDisposition((previous) => ({
                                                    ...previous,
                                                    [item.item_id]: value as
                                                        | 'restore'
                                                        | 'damaged',
                                                }))
                                            }
                                        >
                                            <SelectTrigger className="h-[32px] w-full text-[12px]">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="restore">
                                                    Restock
                                                </SelectItem>
                                                <SelectItem value="damaged">
                                                    Damaged
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                        {item.tracks_serial &&
                                            (item.serials?.length ?? 0) > 0 && (
                                                <div className="col-span-4 flex flex-wrap items-center gap-1.5 rounded-md bg-muted/40 px-2 py-1.5">
                                                    <span className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                                        Units
                                                    </span>
                                                    {item.serials?.map(
                                                        (serial) => {
                                                            const selected = (
                                                                serialPicks[
                                                                    item.item_id
                                                                ] ?? []
                                                            ).includes(serial);
                                                            const take =
                                                                qty[
                                                                    item.item_id
                                                                ] ?? 0;

                                                            return (
                                                                <button
                                                                    key={serial}
                                                                    type="button"
                                                                    disabled={
                                                                        take ===
                                                                        0
                                                                    }
                                                                    onClick={() =>
                                                                        toggleSerial(
                                                                            item.item_id,
                                                                            serial,
                                                                            take,
                                                                        )
                                                                    }
                                                                    className={cn(
                                                                        'rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] transition-colors',
                                                                        selected
                                                                            ? 'border-primary bg-primary/10 text-primary'
                                                                            : 'border-border bg-card text-muted-foreground hover:text-foreground',
                                                                    )}
                                                                >
                                                                    {serial}
                                                                </button>
                                                            );
                                                        },
                                                    )}
                                                    <span className="ml-auto text-[10px] text-muted-foreground">
                                                        {
                                                            (
                                                                serialPicks[
                                                                    item.item_id
                                                                ] ?? []
                                                            ).length
                                                        }
                                                        /
                                                        {Math.round(
                                                            qty[item.item_id] ??
                                                                0,
                                                        )}{' '}
                                                        picked
                                                    </span>
                                                </div>
                                            )}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="mt-2 rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                Search above and pick the sale to see its lines.
                            </p>
                        )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <Label className={labelClass}>Settlement</Label>
                            <div className="mt-1 flex rounded-[10px] border border-border bg-muted/40 p-0.5">
                                {[
                                    { id: 'refund', label: 'Refund now' },
                                    { id: 'credit_note', label: 'Credit note' },
                                ].map((option) => (
                                    <button
                                        key={option.id}
                                        type="button"
                                        onClick={() =>
                                            setSettlement(
                                                option.id as
                                                    | 'refund'
                                                    | 'credit_note',
                                            )
                                        }
                                        className={cn(
                                            'flex-1 rounded-[8px] px-2 py-1.5 text-[12px] font-medium transition-colors',
                                            settlement === option.id
                                                ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {settlement === 'refund' ? (
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <Label className={labelClass}>Method</Label>
                                    <Select
                                        value={refundMethod}
                                        onValueChange={setRefundMethod}
                                    >
                                        <SelectTrigger className="mt-1 h-[38px] w-full text-[13px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {refundMethods.map((method) => (
                                                <SelectItem
                                                    key={method}
                                                    value={method}
                                                >
                                                    {methodLabels[method] ??
                                                        method}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <InputError
                                        message={errors.refund_method}
                                    />
                                </div>
                                <div>
                                    <Label className={labelClass}>
                                        Reference
                                    </Label>
                                    <Input
                                        value={refundReference}
                                        onChange={(event) =>
                                            setRefundReference(
                                                event.target.value,
                                            )
                                        }
                                        placeholder="M-Pesa code, cheque…"
                                        className="mt-1 h-[38px] text-[13px]"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div>
                                <Label className={labelClass}>
                                    Credit note number
                                </Label>
                                <Input
                                    value={creditNote}
                                    onChange={(event) =>
                                        setCreditNote(event.target.value)
                                    }
                                    placeholder="e.g. CN-0007"
                                    className="mt-1 h-[38px] text-[13px]"
                                />
                                <InputError
                                    message={errors.credit_note_number}
                                />
                            </div>
                        )}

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
                                placeholder="Anything the next person should know."
                                className="mt-1 text-[13px]"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-[12px] text-muted-foreground">
                        Estimated{' '}
                        {settlement === 'refund' ? 'refund' : 'credit'}{' '}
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
                            disabled={processing || walkInBlocked}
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
