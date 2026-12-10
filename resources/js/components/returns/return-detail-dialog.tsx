import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { StatusPill } from '@/components/ui/status-pill';
import { formatMoney } from '@/lib/format';
import { RotateCcw } from 'lucide-react';
import { type ReturnRow } from './types';

interface ReturnDetailDialogProps {
    record: ReturnRow | null;
    onClose: () => void;
    onCancelRequest: (record: ReturnRow) => void;
    canProcess: boolean;
}

const methodLabels: Record<string, string> = {
    cash: 'Cash',
    mpesa: 'M-Pesa',
    card: 'Card',
    bank: 'Bank transfer',
};

export function ReturnDetailDialog({
    record,
    onClose,
    onCancelRequest,
    canProcess,
}: ReturnDetailDialogProps) {
    const settlementLabel = record
        ? record.settlement === 'refund'
            ? 'Refund paid out'
            : 'Credit note recorded'
        : '';

    return (
        <Dialog open={!!record} onOpenChange={(open) => !open && onClose()}>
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
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        Customer
                                    </p>
                                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">
                                        {record.customer}
                                    </p>
                                    {record.customer_number && (
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {record.customer_number}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        Source
                                    </p>
                                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">
                                        {record.source_type}
                                    </p>
                                    {record.source_reference && (
                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                            {record.source_reference}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        Settlement
                                    </p>
                                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">
                                        {settlementLabel}
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        {record.settlement === 'refund'
                                            ? (methodLabels[
                                                  record.refund_method ?? ''
                                              ] ??
                                                  record.refund_method ??
                                                  '—') +
                                              (record.refund_reference
                                                  ? ` · ${record.refund_reference}`
                                                  : '')
                                            : (record.credit_note_number ??
                                              '—')}
                                    </p>
                                </div>
                            </div>

                            <div className="overflow-x-auto rounded-lg border border-border">
                                <div className="hidden grid-cols-[minmax(0,1fr)_62px_92px_96px] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase sm:grid">
                                    <span>Product</span>
                                    <span className="text-center">Qty</span>
                                    <span className="text-right">Unit</span>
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
                                                {item.sku ?? 'No SKU'} ·{' '}
                                                {item.disposition === 'restore'
                                                    ? 'Restocked'
                                                    : 'Damaged'}
                                                <span className="sm:hidden">
                                                    {' '}
                                                    · {item.quantity} ×{' '}
                                                    {formatMoney(
                                                        item.unit_price,
                                                    )}
                                                </span>
                                            </p>
                                        </div>
                                        <span className="hidden text-center text-[12px] text-foreground tabular sm:block">
                                            {item.quantity}
                                        </span>
                                        <span className="hidden text-right text-[12px] text-muted-foreground tabular sm:block">
                                            {formatMoney(item.unit_price)}
                                        </span>
                                        <span className="shrink-0 text-right text-[12.5px] font-medium text-foreground tabular">
                                            {formatMoney(item.amount)}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            <div className="grid gap-2 rounded-lg bg-muted/30 px-3 py-2.5 text-[12px] sm:grid-cols-3">
                                <div>
                                    <p className="text-muted-foreground">
                                        Restocked
                                    </p>
                                    <p className="mt-0.5 font-semibold text-foreground tabular">
                                        {record.restored_units} unit
                                        {record.restored_units === 1 ? '' : 's'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">
                                        Damaged
                                    </p>
                                    <p className="mt-0.5 font-semibold text-foreground tabular">
                                        {record.damaged_units} unit
                                        {record.damaged_units === 1 ? '' : 's'}
                                    </p>
                                </div>
                                <div className="sm:text-right">
                                    <p className="text-muted-foreground">
                                        {record.settlement === 'refund'
                                            ? 'Refunded'
                                            : 'Credit value'}
                                    </p>
                                    <p className="mt-0.5 text-[14px] font-semibold text-foreground tabular">
                                        KSh{' '}
                                        {formatMoney(
                                            record.settlement === 'refund'
                                                ? record.refunded_amount
                                                : record.total_amount,
                                        )}
                                    </p>
                                </div>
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
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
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
                                onClick={onClose}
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
