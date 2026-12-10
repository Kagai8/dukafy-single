/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ArrowRight, Check, Printer } from 'lucide-react';

export interface SuccessSaleReceipt {
    number?: string;
    change?: number;
    total_amount?: number;
    items?: any[];
}

interface SuccessSheetProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    message?: string;
    meta?: string;
    action?: { label: string; onClick: () => void };
    sale?: SuccessSaleReceipt | null;
    onPrint?: () => void;
}

const PREVIEW_LIMIT = 4;

export function SuccessSheet({
    open,
    onClose,
    title = 'Success',
    message,
    meta,
    action,
    sale,
    onPrint,
}: SuccessSheetProps) {
    const isSale = !!sale;
    const items: any[] = sale?.items ?? [];
    const previewItems = items.slice(0, PREVIEW_LIMIT);
    const hiddenCount = items.length - previewItems.length;

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent
                className={cn(
                    'overflow-hidden border-border p-0',
                    isSale ? 'sm:max-w-[400px]' : 'sm:max-w-sm',
                )}
            >
                {isSale ? (
                    <>
                        <div className="border-b border-border px-6 py-6 text-center">
                            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <Check size={24} strokeWidth={3} />
                            </span>
                            <DialogHeader className="space-y-1">
                                <DialogTitle className="text-center text-[19px] font-semibold tracking-tight">
                                    Sale complete
                                </DialogTitle>
                                <DialogDescription className="text-center font-mono text-[12px]">
                                    {sale?.number}
                                </DialogDescription>
                            </DialogHeader>
                        </div>

                        <div className="border-b border-border bg-secondary/30 px-6 py-5 text-center">
                            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Change due
                            </p>
                            <p className="mt-1 text-[32px] leading-none font-semibold tracking-tight tabular">
                                <span className="mr-1 text-[13px] font-medium text-muted-foreground">
                                    KSh
                                </span>
                                {formatMoney(sale?.change ?? 0)}
                            </p>
                        </div>

                        {previewItems.length > 0 && (
                            <div className="px-6 py-4">
                                <div className="rounded-lg border border-dashed border-border p-3">
                                    <p className="mb-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Receipt preview
                                    </p>
                                    <ul className="space-y-1.5">
                                        {previewItems.map((item, index) => (
                                            <li
                                                key={item.id ?? index}
                                                className="flex items-center justify-between gap-2 text-[12px]"
                                            >
                                                <span className="min-w-0 truncate text-muted-foreground">
                                                    {item.qty} × {item.name}
                                                </span>
                                                <span className="shrink-0 font-medium tabular">
                                                    {formatMoney(
                                                        item.line_total ??
                                                            item.price *
                                                                item.qty,
                                                    )}
                                                </span>
                                            </li>
                                        ))}
                                        {hiddenCount > 0 && (
                                            <li className="text-[11px] text-muted-foreground">
                                                +{hiddenCount} more item
                                                {hiddenCount === 1 ? '' : 's'}
                                            </li>
                                        )}
                                    </ul>
                                    <div className="mt-2 flex items-center justify-between border-t border-dashed border-border pt-2 text-[12px] font-semibold">
                                        <span>Total</span>
                                        <span className="tabular">
                                            KSh{' '}
                                            {formatMoney(
                                                sale?.total_amount ?? 0,
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 border-t border-border p-4">
                            <Button
                                variant="outline"
                                onClick={onClose}
                                className="h-11 rounded-lg border-border text-[12px] font-semibold"
                            >
                                No receipt
                                <ArrowRight size={14} className="ml-1.5" />
                            </Button>
                            <Button
                                onClick={onPrint}
                                disabled={!onPrint}
                                className="h-11 rounded-lg text-[12px] font-semibold"
                            >
                                <Printer size={15} />
                                Print receipt
                            </Button>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="flex flex-col items-center bg-secondary/50 px-6 pt-8 pb-6">
                            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-success shadow-sm ring-1 ring-success/20 duration-300 animate-in zoom-in-50">
                                <Check className="h-7 w-7" strokeWidth={2.5} />
                            </span>
                            <DialogHeader className="mt-4 space-y-1.5">
                                <DialogTitle className="text-center text-lg font-semibold tracking-tight text-foreground">
                                    {title}
                                </DialogTitle>
                                {message && (
                                    <DialogDescription className="text-center text-[13px] leading-snug text-muted-foreground">
                                        {message}
                                    </DialogDescription>
                                )}
                            </DialogHeader>
                            {meta && (
                                <p className="mt-3 text-center text-[11.5px] text-muted-foreground">
                                    {meta}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1 border-t border-border bg-card px-6 py-4">
                            <Button onClick={onClose} className="h-10 w-full">
                                Done
                            </Button>
                            {action && (
                                <Button
                                    variant="ghost"
                                    onClick={action.onClick}
                                    className="h-9 w-full text-[12.5px] font-medium text-primary hover:bg-secondary hover:text-primary"
                                >
                                    {action.label}
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
