/* eslint-disable @typescript-eslint/no-explicit-any */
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
import { formatMoney, formatQuantity } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Scale } from 'lucide-react';
import { useEffect, useState } from 'react';

interface WeightDialogProps {
    open: boolean;
    product: any | null;
    initialQty?: number;
    mode?: 'add' | 'edit';
    available?: number;
    onClose: () => void;
    onConfirm: (quantity: number) => void;
}

const QUICK_WEIGHTS = ['0.25', '0.5', '1', '2'];

export default function WeightDialog({
    open,
    product,
    initialQty = 1,
    mode = 'add',
    available,
    onClose,
    onConfirm,
}: WeightDialogProps) {
    const [value, setValue] = useState(String(initialQty));
    const [touched, setTouched] = useState(false);

    useEffect(() => {
        if (open) {
            setValue(String(initialQty));
            setTouched(false);
        }
    }, [open, initialQty, product?.id]);

    if (!product) return null;

    const unit = (product.unit_name || 'unit').toLowerCase();
    const quantity = Number(value);
    const valid = Number.isFinite(quantity) && quantity > 0;
    const decimalsOk = /^\d*(\.\d{0,3})?$/.test(value.trim());
    const withinStock =
        available === undefined || !valid || quantity <= available;
    const price =
        (product.offer?.price ?? product.retail_price ?? 0) * quantity;

    const error = !value.trim()
        ? `Enter a weight in ${unit}.`
        : !decimalsOk
          ? 'Use at most three decimals, for example 0.75.'
          : !valid
            ? 'Weight must be more than zero.'
            : !withinStock
              ? `Only ${formatQuantity(available ?? 0)} ${unit} left in stock.`
              : null;

    const submit = () => {
        setTouched(true);

        if (error) {
            return;
        }

        onConfirm(Number(quantity.toFixed(3)));
    };

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Scale size={15} />
                        </span>
                        {product.name}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === 'edit'
                            ? 'Change the weight for this line.'
                            : 'Weigh the portion, then enter the reading.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    <div className="flex items-baseline justify-between rounded-lg border border-border bg-secondary/30 px-3 py-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Price per {unit}
                        </span>
                        <span className="text-[13px] font-semibold tabular">
                            {formatMoney(
                                product.offer?.price ??
                                    product.retail_price ??
                                    0,
                            )}
                        </span>
                    </div>

                    <div>
                        <label
                            htmlFor="weigh-quantity"
                            className="mb-1.5 block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
                        >
                            Weight ({unit})
                        </label>
                        <div className="relative">
                            <Input
                                id="weigh-quantity"
                                type="number"
                                inputMode="decimal"
                                min="0.001"
                                max={available ?? undefined}
                                step="0.001"
                                value={value}
                                onChange={(event) =>
                                    setValue(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        submit();
                                    }
                                }}
                                autoFocus
                                className={cn(
                                    'h-11 rounded-lg pr-12 text-[16px] font-semibold tabular',
                                    touched && error && 'border-destructive',
                                )}
                            />
                            <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[11px] font-medium text-muted-foreground">
                                {unit}
                            </span>
                        </div>
                        {touched && error ? (
                            <p className="mt-1.5 text-[11px] font-medium text-destructive">
                                {error}
                            </p>
                        ) : null}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                        {QUICK_WEIGHTS.map((weight) => (
                            <button
                                key={weight}
                                type="button"
                                onClick={() => setValue(weight)}
                                className={cn(
                                    'flex h-8 items-center justify-center rounded-md border text-[11px] font-semibold tabular transition-colors',
                                    value === weight
                                        ? 'border-primary bg-primary/10 text-primary'
                                        : 'border-border bg-card text-muted-foreground hover:bg-secondary/60',
                                )}
                            >
                                {weight} {unit}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-end justify-between border-t border-border pt-2.5">
                        <span className="text-[12px] font-medium text-muted-foreground">
                            Line total
                        </span>
                        <span className="text-[20px] leading-none font-semibold tracking-tight tabular">
                            <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                                KSh
                            </span>
                            {formatMoney(valid ? price : 0)}
                        </span>
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={submit}>
                        {mode === 'edit' ? 'Update weight' : 'Add to cart'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
