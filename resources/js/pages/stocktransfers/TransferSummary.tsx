import { StatusPill } from '@/components/ui/status-pill';
import { formatMoney, formatQuantity } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    ArrowRight,
    CheckCircle2,
    ClipboardList,
    PackageCheck,
    Send,
    Truck,
    XCircle,
} from 'lucide-react';
import type { ElementType } from 'react';
import type { StockTransfer } from './types';

export function TransferSummary({ transfer }: { transfer: StockTransfer }) {
    const submitted = [
        'initiated',
        'accepted',
        'denied',
        'sent',
        'received',
    ].includes(transfer.status);
    const approved = transfer.approved_status === 'approved';
    const rejected = transfer.approved_status === 'rejected';
    const sent = ['sent', 'received'].includes(transfer.status);
    const received = transfer.status === 'received';

    const deliveryLabel =
        transfer.delivery_type === 'internal'
            ? 'Internal delivery'
            : transfer.delivery_type === 'external'
              ? 'External carrier'
              : null;
    const hasDeliveryData = Boolean(
        deliveryLabel ||
            transfer.driver_name ||
            transfer.vehicle_name ||
            transfer.carrier_name ||
            transfer.tracking_reference ||
            transfer.delivery_cost,
    );

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-foreground">
                    {transfer.reference}
                </span>
                <StatusPill status={transfer.status} />
                <StatusPill
                    status={`approval ${transfer.approved_status}`}
                    tone={
                        rejected ? 'danger' : approved ? 'success' : 'warning'
                    }
                />
                <span className="ml-auto text-[11.5px] text-muted-foreground">
                    Raised {transfer.created_at} by {transfer.user_name}
                </span>
            </div>

            <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <BranchCard label="From" branch={transfer.source_branch} />
                <div className="flex items-center justify-center text-muted-foreground">
                    <ArrowRight size={18} />
                </div>
                <BranchCard label="To" branch={transfer.destination_branch} />
            </div>

            <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        Items
                    </h3>
                    <span className="text-[11.5px] text-muted-foreground">
                        For {transfer.transfer_date}
                    </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                    <div className="divide-y divide-border/70">
                        {transfer.items.length === 0 ? (
                            <p className="px-3 py-4 text-[12px] text-muted-foreground">
                                No items recorded on this transfer.
                            </p>
                        ) : (
                            transfer.items.map((item) => (
                                <div
                                    key={`${item.product_id}-${item.product_sku}`}
                                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                            {item.product_name ?? 'Product'}
                                        </p>
                                        <p className="font-mono text-[11px] text-muted-foreground">
                                            {item.product_sku ?? '—'}
                                        </p>
                                    </div>
                                    <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11.5px] font-semibold text-foreground tabular-nums">
                                        {formatQuantity(item.quantity)}
                                        {item.unit_code
                                            ? ` ${item.unit_code}`
                                            : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </section>

            <section className="space-y-2">
                <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                    Workflow
                </h3>
                <ol className="rounded-xl border border-border/80 bg-card px-4 py-4">
                    <Step
                        icon={ClipboardList}
                        title="Drafted"
                        meta={`${transfer.created_at} · ${transfer.user_name}`}
                        state="done"
                    />
                    <Step
                        icon={Send}
                        title="Submitted for review"
                        meta={
                            submitted
                                ? approved || rejected
                                    ? 'Reviewed'
                                    : 'Waiting for approval'
                                : 'Not submitted yet'
                        }
                        state={submitted ? 'done' : 'current'}
                    />
                    <Step
                        icon={rejected ? XCircle : CheckCircle2}
                        title={rejected ? 'Rejected' : 'Approved'}
                        meta={
                            rejected
                                ? 'Sent back to draft'
                                : approved
                                  ? `${transfer.approved_by ?? 'Approver'}${transfer.approved_at ? ` · ${transfer.approved_at}` : ''}`
                                  : 'Pending approval'
                        }
                        state={
                            rejected
                                ? 'danger'
                                : approved
                                  ? 'done'
                                  : submitted
                                    ? 'current'
                                    : 'todo'
                        }
                    />
                    <Step
                        icon={Truck}
                        title="Dispatched"
                        meta={
                            sent
                                ? (deliveryLabel ?? 'Stock left the source')
                                : 'Not sent yet'
                        }
                        state={sent ? 'done' : approved ? 'current' : 'todo'}
                    />
                    <Step
                        icon={PackageCheck}
                        title="Received"
                        meta={
                            received
                                ? `${transfer.received_by ?? 'Receiver'}${transfer.received_at ? ` · ${transfer.received_at}` : ''}`
                                : 'Not received yet'
                        }
                        state={received ? 'done' : sent ? 'current' : 'todo'}
                        last
                    />
                </ol>
            </section>

            {hasDeliveryData && (
                <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        Delivery
                    </h3>
                    <div className="grid gap-3 rounded-xl border border-border/80 bg-card px-4 py-3 sm:grid-cols-2">
                        <Detail label="Type" value={deliveryLabel ?? '—'} />
                        {transfer.delivery_type === 'internal' ? (
                            <>
                                <Detail
                                    label="Driver"
                                    value={
                                        transfer.driver_name ??
                                        transfer.assigned_to_user_name ??
                                        '—'
                                    }
                                />
                                <Detail
                                    label="Vehicle"
                                    value={transfer.vehicle_name ?? '—'}
                                />
                            </>
                        ) : (
                            <>
                                <Detail
                                    label="Carrier"
                                    value={transfer.carrier_name ?? '—'}
                                />
                                <Detail
                                    label="Contact"
                                    value={transfer.contact_number ?? '—'}
                                />
                                <Detail
                                    label="Tracking"
                                    value={transfer.tracking_reference ?? '—'}
                                />
                            </>
                        )}
                        {transfer.delivery_cost !== null &&
                            transfer.delivery_cost !== undefined && (
                                <Detail
                                    label="Delivery cost"
                                    value={`${formatMoney(transfer.delivery_cost)}${
                                        transfer.delivery_cost_paid
                                            ? ' · paid'
                                            : ' · unpaid'
                                    }${
                                        transfer.delivery_payment_timing_label
                                            ? ` · ${transfer.delivery_payment_timing_label}`
                                            : ''
                                    }`}
                                />
                            )}
                    </div>
                </section>
            )}

            {transfer.notes && (
                <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        Notes
                    </h3>
                    <p className="rounded-xl border border-border/80 bg-muted/30 px-4 py-3 text-[12.5px] leading-relaxed whitespace-pre-line text-foreground">
                        {transfer.notes}
                    </p>
                </section>
            )}
        </div>
    );
}

function BranchCard({ label, branch }: { label: string; branch: string }) {
    return (
        <div className="rounded-xl border border-border/80 bg-card px-3 py-2.5">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {label}
            </p>
            <p className="mt-0.5 truncate text-[13px] font-semibold text-foreground">
                {branch}
            </p>
        </div>
    );
}

function Detail({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {label}
            </p>
            <p className="truncate text-[12.5px] text-foreground">{value}</p>
        </div>
    );
}

type StepState = 'done' | 'current' | 'todo' | 'danger';

function Step({
    icon: Icon,
    title,
    meta,
    state,
    last,
}: {
    icon: ElementType;
    title: string;
    meta: string;
    state: StepState;
    last?: boolean;
}) {
    return (
        <li className="relative flex gap-3 pb-4 last:pb-0">
            {!last && (
                <span
                    className={cn(
                        'absolute top-7 bottom-0 left-[13px] w-px',
                        state === 'done' ? 'bg-primary/30' : 'bg-border',
                    )}
                />
            )}
            <span
                className={cn(
                    'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
                    state === 'done' &&
                        'border-primary/30 bg-primary/10 text-primary',
                    state === 'current' &&
                        'border-primary bg-primary text-primary-foreground',
                    state === 'todo' &&
                        'border-border bg-muted text-muted-foreground',
                    state === 'danger' &&
                        'border-destructive/30 bg-destructive/10 text-destructive',
                )}
            >
                <Icon size={14} />
            </span>
            <div className="min-w-0 pt-0.5">
                <p
                    className={cn(
                        'text-[12.5px] font-medium',
                        state === 'todo'
                            ? 'text-muted-foreground'
                            : state === 'danger'
                              ? 'text-destructive'
                              : 'text-foreground',
                    )}
                >
                    {title}
                </p>
                <p className="text-[11.5px] text-muted-foreground">{meta}</p>
            </div>
        </li>
    );
}
