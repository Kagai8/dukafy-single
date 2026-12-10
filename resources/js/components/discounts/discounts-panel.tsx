import { ConfirmDialog } from '@/components/confirm-dialog';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    Archive,
    BadgePercent,
    CalendarClock,
    Check,
    Hourglass,
    MoreHorizontal,
    PencilLine,
    Plus,
    TimerOff,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { route } from 'ziggy-js';

export interface DiscountRow {
    id: number;
    label: string;
    type: 'percent' | 'amount';
    value: number;
    value_label: string;
    status: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled';
    starts_at: string | null;
    ends_at: string | null;
    note: string | null;
    reject_reason: string | null;
    created_by: string;
    approved_by: string | null;
    approved_at: string | null;
    products: Array<{ id: number; name: string; retail_price: number }>;
    products_count: number;
    product_names: string;
    is_live: boolean;
}

interface DiscountsPanelProps {
    discounts: DiscountRow[];
    stats: {
        live: number;
        scheduled: number;
        pending: number;
        expired: number;
    } | null;
    canCreate: boolean;
    canApprove: boolean;
    canCancel: boolean;
    onNewOffer: () => void;
}

const statusMeta: Record<
    DiscountRow['status'],
    { label: string; className: string }
> = {
    pending: {
        label: 'Pending approval',
        className: 'bg-warning/15 text-warning',
    },
    approved: {
        label: 'Approved',
        className: 'bg-success/15 text-success',
    },
    rejected: {
        label: 'Rejected',
        className: 'bg-destructive/10 text-destructive',
    },
    expired: {
        label: 'Expired',
        className: 'bg-muted text-muted-foreground',
    },
    cancelled: {
        label: 'Cancelled',
        className: 'bg-muted text-muted-foreground',
    },
};

const windowLabel = (discount: DiscountRow) => {
    const format = (value: string) =>
        new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });

    if (!discount.starts_at && !discount.ends_at)
        return 'From approval, open-ended';
    if (!discount.ends_at) return `${format(discount.starts_at!)} → open-ended`;
    if (!discount.starts_at) return `Until ${format(discount.ends_at)}`;
    return `${format(discount.starts_at)} → ${format(discount.ends_at)}`;
};

const statusChip = (discount: DiscountRow) => {
    const meta = statusMeta[discount.status];
    const label =
        discount.status === 'approved'
            ? discount.is_live
                ? 'Live'
                : 'Scheduled'
            : meta.label;
    const className =
        discount.status === 'approved' && discount.is_live
            ? 'bg-primary/10 text-primary'
            : meta.className;

    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                className,
            )}
        >
            {label}
        </span>
    );
};

export function DiscountsPanel({
    discounts,
    stats,
    canCreate,
    canApprove,
    canCancel,
    onNewOffer,
}: DiscountsPanelProps) {
    const [rejecting, setRejecting] = useState<DiscountRow | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [extending, setExtending] = useState<DiscountRow | null>(null);
    const [extendTo, setExtendTo] = useState('');
    const [cancelling, setCancelling] = useState<DiscountRow | null>(null);
    const [busyId, setBusyId] = useState<number | null>(null);

    const post = (
        id: number,
        path: string,
        payload?: Record<string, string>,
    ) => {
        setBusyId(id);
        router.post(path, payload ?? {}, {
            preserveScroll: true,
            onFinish: () => setBusyId(null),
        });
    };

    const openReject = (discount: DiscountRow) => {
        setRejecting(discount);
        setRejectReason('');
    };

    const openExtend = (discount: DiscountRow) => {
        setExtending(discount);
        setExtendTo(
            discount.ends_at &&
                discount.ends_at > new Date().toISOString().slice(0, 10)
                ? discount.ends_at
                : new Date(Date.now() + 7 * 86_400_000)
                      .toISOString()
                      .slice(0, 10),
        );
    };

    return (
        <div className="space-y-4">
            {stats && (
                <StatStrip columns={4}>
                    <StatCard
                        label="Live now"
                        value={stats.live.toLocaleString()}
                        hint="Offers shoppers can use today"
                        icon={BadgePercent}
                        tone="primary"
                    />
                    <StatCard
                        label="Scheduled"
                        value={stats.scheduled.toLocaleString()}
                        hint="Approved, starting later"
                        icon={CalendarClock}
                        tone="info"
                    />
                    <StatCard
                        label="Pending approval"
                        value={stats.pending.toLocaleString()}
                        hint="Waiting on an approver"
                        icon={Hourglass}
                        tone="warning"
                    />
                    <StatCard
                        label="Expired"
                        value={stats.expired.toLocaleString()}
                        hint="Automatically closed"
                        icon={Archive}
                        tone="neutral"
                    />
                </StatStrip>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Discounts & offers
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Offers apply to the retail tier; wholesale, special and
                        manual prices bypass them. One offer per product at a
                        time, and every submission needs approval.
                    </p>
                </div>
                {canCreate && (
                    <Button
                        type="button"
                        onClick={onNewOffer}
                        className="h-9 shrink-0 rounded-[10px] px-3.5 text-[12.5px] font-semibold"
                    >
                        <Plus size={14} />
                        New offer
                    </Button>
                )}
            </div>

            {discounts.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary/60 text-muted-foreground">
                        <BadgePercent size={22} />
                    </span>
                    <p className="text-[13px] font-semibold">No offers yet</p>
                    <p className="max-w-sm text-[12px] text-muted-foreground">
                        Select products in the catalogue and apply a discount,
                        or start a fresh offer here. Approvers are notified as
                        soon as you submit.
                    </p>
                </div>
            ) : (
                <div className="overflow-hidden rounded-xl border border-border bg-card">
                    <div className="hidden grid-cols-[1.4fr_1.2fr_1fr_110px_1fr_70px] items-center gap-2 border-b border-border bg-secondary/40 px-4 py-2 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase md:grid">
                        <span>Offer</span>
                        <span>Products</span>
                        <span>Window</span>
                        <span>Status</span>
                        <span>Submitted by</span>
                        <span className="text-right">Actions</span>
                    </div>

                    <div className="divide-y divide-border">
                        {discounts.map((discount) => {
                            const canApproveRow =
                                canApprove && discount.status === 'pending';
                            const canExtendRow =
                                canApprove &&
                                (discount.status === 'approved' ||
                                    discount.status === 'expired');
                            const canCancelRow =
                                canCancel &&
                                (discount.status === 'pending' ||
                                    discount.status === 'approved');

                            return (
                                <div
                                    key={discount.id}
                                    className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[1.4fr_1.2fr_1fr_110px_1fr_70px] md:items-center md:gap-2"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <span className="truncate text-[12.5px] font-semibold">
                                                {discount.label}
                                            </span>
                                            <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                                {discount.value_label}
                                            </span>
                                        </div>
                                        {discount.note && (
                                            <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                                                {discount.note}
                                            </p>
                                        )}
                                        {discount.status === 'rejected' &&
                                            discount.reject_reason && (
                                                <p className="mt-0.5 truncate text-[10.5px] text-destructive">
                                                    Rejected:{' '}
                                                    {discount.reject_reason}
                                                </p>
                                            )}
                                    </div>

                                    <div
                                        className="min-w-0 text-[11.5px] text-muted-foreground"
                                        title={discount.product_names}
                                    >
                                        <span className="truncate">
                                            {discount.products_count === 1
                                                ? discount.product_names
                                                : `${discount.products_count} products`}
                                        </span>
                                        <span className="block truncate text-[10.5px] text-muted-foreground/80 md:hidden">
                                            {discount.product_names}
                                        </span>
                                    </div>

                                    <div className="text-[11.5px] text-muted-foreground">
                                        {windowLabel(discount)}
                                    </div>

                                    <div>{statusChip(discount)}</div>

                                    <div className="min-w-0 text-[11.5px] text-muted-foreground">
                                        <span className="block truncate">
                                            {discount.created_by}
                                        </span>
                                        {discount.approved_by && (
                                            <span className="block truncate text-[10.5px]">
                                                Approved by{' '}
                                                {discount.approved_by}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex justify-end">
                                        {(canApproveRow ||
                                            canExtendRow ||
                                            canCancelRow) && (
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-8 w-8 p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                                                        aria-label={`Actions for ${discount.label}`}
                                                        disabled={
                                                            busyId ===
                                                            discount.id
                                                        }
                                                    >
                                                        <MoreHorizontal
                                                            size={16}
                                                        />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent
                                                    align="end"
                                                    className="w-44"
                                                >
                                                    {canApproveRow && (
                                                        <>
                                                            <DropdownMenuItem
                                                                onClick={() =>
                                                                    post(
                                                                        discount.id,
                                                                        route(
                                                                            'discounts.approve',
                                                                            discount.id,
                                                                        ),
                                                                    )
                                                                }
                                                            >
                                                                <Check
                                                                    size={14}
                                                                />
                                                                Approve
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem
                                                                onClick={() =>
                                                                    openReject(
                                                                        discount,
                                                                    )
                                                                }
                                                            >
                                                                <X size={14} />
                                                                Reject
                                                            </DropdownMenuItem>
                                                        </>
                                                    )}
                                                    {canExtendRow && (
                                                        <DropdownMenuItem
                                                            onClick={() =>
                                                                openExtend(
                                                                    discount,
                                                                )
                                                            }
                                                        >
                                                            <TimerOff
                                                                size={14}
                                                            />
                                                            Extend window
                                                        </DropdownMenuItem>
                                                    )}
                                                    {canCancelRow && (
                                                        <DropdownMenuItem
                                                            variant="destructive"
                                                            onClick={() =>
                                                                setCancelling(
                                                                    discount,
                                                                )
                                                            }
                                                        >
                                                            <PencilLine
                                                                size={14}
                                                            />
                                                            Cancel offer
                                                        </DropdownMenuItem>
                                                    )}
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <Dialog
                open={Boolean(rejecting)}
                onOpenChange={(open) => !open && setRejecting(null)}
            >
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            Reject {rejecting?.label}?
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Give the submitter a reason. They will be notified
                            immediately.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-1.5">
                        <Label className="text-[12px]">Reason</Label>
                        <Textarea
                            rows={3}
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="e.g. Margin too thin for December"
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="h-9 rounded-[10px] px-4 text-[12.5px]"
                            onClick={() => setRejecting(null)}
                        >
                            Keep pending
                        </Button>
                        <Button
                            variant="destructive"
                            className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
                            disabled={
                                rejectReason.trim().length < 3 ||
                                busyId === rejecting?.id
                            }
                            onClick={() => {
                                if (!rejecting) return;
                                post(
                                    rejecting.id,
                                    route('discounts.reject', rejecting.id),
                                    { reject_reason: rejectReason.trim() },
                                );
                                setRejecting(null);
                            }}
                        >
                            Reject offer
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={Boolean(extending)}
                onOpenChange={(open) => !open && setExtending(null)}
            >
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            Extend {extending?.label}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Pick the new end date. An expired offer goes back
                            live for the new window.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-1.5">
                        <Label className="text-[12px]">New end date</Label>
                        <Input
                            type="date"
                            value={extendTo}
                            min={new Date().toISOString().slice(0, 10)}
                            onChange={(e) => setExtendTo(e.target.value)}
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="h-9 rounded-[10px] px-4 text-[12.5px]"
                            onClick={() => setExtending(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
                            disabled={!extendTo || busyId === extending?.id}
                            onClick={() => {
                                if (!extending) return;
                                post(
                                    extending.id,
                                    route('discounts.extend', extending.id),
                                    { ends_at: extendTo },
                                );
                                setExtending(null);
                            }}
                        >
                            Extend offer
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={Boolean(cancelling)}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={`Cancel ${cancelling?.label}?`}
                confirmLabel="Cancel offer"
                tone="destructive"
                description="The offer stops applying immediately. Approved and pending offers can be cancelled; this cannot be undone."
                onConfirm={() => {
                    if (!cancelling) return;
                    post(
                        cancelling.id,
                        route('discounts.cancel', cancelling.id),
                    );
                    setCancelling(null);
                }}
            />
        </div>
    );
}
