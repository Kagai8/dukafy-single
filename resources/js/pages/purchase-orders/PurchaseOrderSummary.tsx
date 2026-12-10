import { StatusPill } from '@/components/ui/status-pill';
import { formatMoney, formatQuantity } from '@/lib/format';
import {
    ArrowRightLeft,
    Building2,
    CalendarDays,
    MailCheck,
    Truck,
    UserRound,
} from 'lucide-react';
import type { ElementType } from 'react';

interface POLine {
    product_name: string;
    sku: string;
    qty: number;
    cost: number;
    total: number;
}

export interface PurchaseOrderProfile {
    po_number: string;
    status: string;
    supplier_name: string;
    branch_name: string;
    order_date: string;
    expected_date: string;
    total_amount: number;
    delivery_cost_display?: string | null;
    delivery_cost_paid?: boolean;
    created_by: string;
    approved_by?: string | null;
    received_by?: string | null;
    approval_notes?: string | null;
    notes?: string | null;
    items: POLine[];
    emails?: Array<{
        sent_to: string;
        status: string;
        sent_at?: string | null;
    }>;
}

export function PurchaseOrderSummary({ po }: { po: PurchaseOrderProfile }) {
    const lastEmail = po.emails?.[0];
    const money = (value: number) => `KSh ${formatMoney(value)}`;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-foreground">
                    {po.po_number}
                </span>
                <StatusPill
                    status={po.status}
                    tone={po.status === 'ordered' ? 'info' : undefined}
                />
                <span className="ml-auto text-[13px] font-semibold text-foreground tabular-nums">
                    {money(po.total_amount)}
                </span>
            </div>

            <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <Card
                    icon={UserRound}
                    label="Supplier"
                    value={po.supplier_name}
                />
                <div className="flex items-center justify-center text-muted-foreground">
                    <ArrowRightLeft size={16} />
                </div>
                <Card
                    icon={Building2}
                    label="Destination"
                    value={po.branch_name}
                />
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
                <Meta
                    icon={CalendarDays}
                    label="Ordered"
                    value={po.order_date}
                />
                <Meta icon={Truck} label="Expected" value={po.expected_date} />
                <Meta
                    icon={MailCheck}
                    label="Supplier email"
                    value={
                        lastEmail
                            ? `${lastEmail.status} · ${lastEmail.sent_to}`
                            : 'Not sent yet'
                    }
                />
            </div>

            <section className="space-y-2">
                <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                    Order lines
                </h3>
                <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                    <div className="divide-y divide-border/70">
                        {po.items.map((line, index) => (
                            <div
                                key={`${line.sku}-${index}`}
                                className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_80px_100px_100px] sm:items-center"
                            >
                                <div className="min-w-0">
                                    <p className="truncate text-[12.5px] font-medium text-foreground">
                                        {line.product_name}
                                    </p>
                                    <p className="font-mono text-[11px] text-muted-foreground">
                                        {line.sku}
                                    </p>
                                </div>
                                <span className="hidden text-right text-[12px] text-muted-foreground tabular-nums sm:block">
                                    {formatQuantity(line.qty)} ×{' '}
                                    {money(line.cost)}
                                </span>
                                <span className="hidden text-right text-[12px] text-muted-foreground tabular-nums sm:block">
                                    {formatQuantity(line.qty)}
                                </span>
                                <span className="text-right text-[12.5px] font-semibold text-foreground tabular-nums">
                                    {money(line.total)}
                                </span>
                                <span className="col-span-2 text-[11px] text-muted-foreground sm:hidden">
                                    {formatQuantity(line.qty)} ×{' '}
                                    {money(line.cost)}
                                </span>
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-3 py-2 text-[12.5px]">
                        <span className="text-muted-foreground">
                            {po.delivery_cost_display
                                ? `Delivery ${po.delivery_cost_display}${po.delivery_cost_paid ? ' (paid)' : ' (unpaid)'}`
                                : 'No delivery cost recorded'}
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                            {money(po.total_amount)}
                        </span>
                    </div>
                </div>
            </section>

            <div className="grid gap-3 sm:grid-cols-3">
                <Person label="Raised by" value={po.created_by} />
                <Person label="Approved by" value={po.approved_by ?? '—'} />
                <Person label="Received by" value={po.received_by ?? '—'} />
            </div>

            {po.approval_notes && (
                <div className="rounded-xl border border-warning/30 bg-warning/5 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-[0.1em] text-warning uppercase">
                        Approver note
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed whitespace-pre-line text-foreground">
                        {po.approval_notes}
                    </p>
                </div>
            )}

            {po.notes && (
                <div className="rounded-xl border border-border/80 bg-muted/30 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                        Notes
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed whitespace-pre-line text-foreground">
                        {po.notes}
                    </p>
                </div>
            )}
        </div>
    );
}

function Card({
    icon: Icon,
    label,
    value,
}: {
    icon: ElementType;
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border border-border/80 bg-card px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                <Icon size={12} /> {label}
            </p>
            <p className="mt-0.5 truncate text-[13px] font-semibold text-foreground">
                {value}
            </p>
        </div>
    );
}

function Meta({
    icon: Icon,
    label,
    value,
}: {
    icon: ElementType;
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border border-border/80 bg-card px-3 py-2">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                <Icon size={12} /> {label}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-foreground">
                {value}
            </p>
        </div>
    );
}

function Person({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-border/80 bg-card px-3 py-2">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {label}
            </p>
            <p className="mt-0.5 truncate text-[12.5px] text-foreground">
                {value}
            </p>
        </div>
    );
}
