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
import { StatusPill } from '@/components/ui/status-pill';
import { formatMoney } from '@/lib/format';
import { router } from '@inertiajs/react';
import { BadgeCheck, Loader2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { route } from 'ziggy-js';
import { type SupplierReturnRow } from './types';

interface SupplierReturnDetailDialogProps {
    record: SupplierReturnRow | null;
    onClose: () => void;
    onCancelRequest: (record: SupplierReturnRow) => void;
    canProcess: boolean;
}

const labelClass =
    'text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase';

export function SupplierReturnDetailDialog({
    record,
    onClose,
    onCancelRequest,
    canProcess,
}: SupplierReturnDetailDialogProps) {
    const [receiving, setReceiving] = useState(false);
    const [reference, setReference] = useState('');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);

    const resetForm = () => {
        setReceiving(false);
        setReference('');
        setNotes('');
        setError(null);
    };

    const close = () => {
        resetForm();
        onClose();
    };

    const submitCredit = () => {
        if (!record) return;

        if (!reference.trim()) {
            setError('Record the supplier credit reference.');
            return;
        }

        setProcessing(true);
        setError(null);
        router.post(
            route('supplier-returns.credit', record.id),
            {
                credit_reference: reference.trim(),
                notes: notes.trim() || null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    resetForm();
                    onClose();
                },
                onError: () => setError('The credit could not be recorded.'),
                onFinish: () => setProcessing(false),
            },
        );
    };

    return (
        <Dialog open={!!record} onOpenChange={(open) => !open && close()}>
            <DialogContent className="max-h-[92vh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[720px]">
                {record && (
                    <>
                        <DialogHeader className="border-b border-border px-5 py-4 text-left">
                            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 pr-12">
                                <div className="min-w-0">
                                    <DialogTitle className="font-mono text-[15px] font-semibold tracking-tight">
                                        {record.return_number}
                                    </DialogTitle>
                                    <DialogDescription className="mt-1 text-[12px] text-muted-foreground">
                                        {record.return_date ?? '—'} ·{' '}
                                        {record.branch ?? 'Branch'}
                                        {record.branch_code
                                            ? ` (${record.branch_code})`
                                            : ''}{' '}
                                        · by {record.processed_by ?? '—'}
                                    </DialogDescription>
                                </div>
                                <StatusPill
                                    status={
                                        record.status === 'active'
                                            ? 'Active'
                                            : 'Cancelled'
                                    }
                                    tone={
                                        record.status === 'active'
                                            ? 'success'
                                            : 'neutral'
                                    }
                                />
                            </div>
                        </DialogHeader>

                        <div className="min-h-0 min-w-0 space-y-4 overflow-y-auto px-5 py-4">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div>
                                    <p className={labelClass}>Supplier</p>
                                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">
                                        {record.supplier}
                                    </p>
                                </div>
                                <div>
                                    <p className={labelClass}>Source</p>
                                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">
                                        {record.source_reference
                                            ? 'Purchase order'
                                            : 'No PO'}
                                    </p>
                                    {record.source_reference && (
                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                            {record.source_reference}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <p className={labelClass}>
                                        Supplier credit
                                    </p>
                                    <div className="mt-1">
                                        <StatusPill
                                            status={
                                                record.credit_status ===
                                                'received'
                                                    ? 'Credit received'
                                                    : 'Credit pending'
                                            }
                                            tone={
                                                record.credit_status ===
                                                'received'
                                                    ? 'success'
                                                    : 'warning'
                                            }
                                        />
                                    </div>
                                    <p className="mt-1 text-[10.5px] text-muted-foreground">
                                        {record.credit_status === 'received'
                                            ? `${record.credit_reference ?? '—'}${record.credit_received_at ? ` · ${record.credit_received_at}` : ''}`
                                            : 'Waiting on the supplier'}
                                    </p>
                                </div>
                            </div>

                            <div className="overflow-x-auto rounded-lg border border-border">
                                <div className="hidden grid-cols-[minmax(0,1fr)_62px_92px_96px] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase sm:grid">
                                    <span>Product</span>
                                    <span className="text-center">Qty</span>
                                    <span className="text-right">
                                        Unit cost
                                    </span>
                                    <span className="text-right">Amount</span>
                                </div>
                                {record.items.map((item, index) => (
                                    <div
                                        key={`${item.product}-${index}`}
                                        className="flex items-start justify-between gap-3 border-b border-border/60 px-3 py-2 last:border-b-0 sm:grid sm:grid-cols-[minmax(0,1fr)_62px_92px_96px] sm:items-center sm:gap-2"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {item.product}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {item.sku ?? 'No SKU'}
                                                <span className="sm:hidden">
                                                    {' '}
                                                    · {item.quantity} ×{' '}
                                                    {formatMoney(
                                                        item.unit_cost,
                                                    )}
                                                </span>
                                            </p>
                                        </div>
                                        <span className="hidden text-center text-[12px] text-foreground tabular sm:block">
                                            {item.quantity}
                                        </span>
                                        <span className="hidden text-right text-[12px] text-muted-foreground tabular sm:block">
                                            {formatMoney(item.unit_cost)}
                                        </span>
                                        <span className="shrink-0 text-right text-[12.5px] font-medium text-foreground tabular">
                                            {formatMoney(item.amount)}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            <div className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2.5 text-[12px]">
                                <span className="text-muted-foreground">
                                    {record.units_out} unit
                                    {record.units_out === 1 ? '' : 's'} sent
                                    back
                                </span>
                                <span className="text-[14px] font-semibold text-foreground tabular">
                                    KSh {formatMoney(record.total_amount)}
                                </span>
                            </div>

                            {(record.reason || record.notes) && (
                                <div className="space-y-1 rounded-lg border border-border/70 px-3 py-2 text-[12px]">
                                    {record.reason && (
                                        <p>
                                            <span className="font-medium text-foreground">
                                                Reason:
                                            </span>{' '}
                                            <span className="text-muted-foreground">
                                                {record.reason}
                                            </span>
                                        </p>
                                    )}
                                    {record.notes && (
                                        <p>
                                            <span className="font-medium text-foreground">
                                                Notes:
                                            </span>{' '}
                                            <span className="text-muted-foreground">
                                                {record.notes}
                                            </span>
                                        </p>
                                    )}
                                </div>
                            )}

                            {receiving && (
                                <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                                    <div>
                                        <Label className={labelClass}>
                                            Credit reference
                                        </Label>
                                        <Input
                                            value={reference}
                                            onChange={(event) =>
                                                setReference(event.target.value)
                                            }
                                            placeholder="Credit note number from the supplier"
                                            className="mt-1 h-[38px] text-[13px]"
                                        />
                                        <InputError
                                            message={error ?? undefined}
                                        />
                                    </div>
                                    <div>
                                        <Label className={labelClass}>
                                            Notes (optional)
                                        </Label>
                                        <Input
                                            value={notes}
                                            onChange={(event) =>
                                                setNotes(event.target.value)
                                            }
                                            placeholder="Where the credit was applied"
                                            className="mt-1 h-[38px] text-[13px]"
                                        />
                                    </div>
                                    <div className="flex justify-end gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 px-3 text-[12px]"
                                            onClick={resetForm}
                                            disabled={processing}
                                        >
                                            Cancel
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-8 px-3 text-[12px] font-semibold"
                                            onClick={submitCredit}
                                            disabled={processing}
                                        >
                                            {processing && (
                                                <Loader2
                                                    className="animate-spin"
                                                    size={13}
                                                />
                                            )}
                                            Confirm credit
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
                            {canProcess &&
                                record.status === 'active' &&
                                record.credit_status === 'pending' &&
                                !receiving && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-9 rounded-[10px] px-3 text-[12.5px]"
                                        onClick={() => setReceiving(true)}
                                    >
                                        <BadgeCheck size={14} /> Mark credit
                                        received
                                    </Button>
                                )}
                            {canProcess && record.status === 'active' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9 rounded-[10px] px-3 text-[12.5px] text-destructive hover:text-destructive"
                                    onClick={() => onCancelRequest(record)}
                                >
                                    <RotateCcw size={14} /> Cancel return
                                </Button>
                            )}
                            <Button
                                type="button"
                                className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
                                onClick={close}
                            >
                                Close
                            </Button>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
