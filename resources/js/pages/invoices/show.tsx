import AppLayout from '@/layouts/app-layout';
import { Head, Link, router } from '@inertiajs/react';
import { useMemo, useState, type ElementType } from 'react';
import { route } from 'ziggy-js';

import { PageHeader } from '@/components/page-header';
import { PaymentModal } from '@/components/payment-modal';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type BreadcrumbItem } from '@/types';
import {
    ArrowLeft,
    ArrowUpRight,
    Ban,
    Banknote,
    Building2,
    ChevronDown,
    CreditCard,
    FileDown,
    FileText,
    Mail,
    MapPin,
    Phone,
    Plus,
    Printer,
    ReceiptText,
    RotateCcw,
    Smartphone,
    UserCheck,
    Wallet,
} from 'lucide-react';

interface InvoiceItem {
    id: number;
    product_name: string;
    sku: string | null;
    quantity: number;
    unit_price: number;
    price_category: string;
    discount_amount: number;
    sub_total: number;
}

interface InvoiceDetail {
    id: number;
    invoice_number: string;
    invoice_date: string;
    due_date: string | null;
    status: 'draft' | 'posted' | 'void' | 'refunded';
    payment_status: 'unpaid' | 'partial' | 'paid';
    payment_arrangement: string | null;
    sub_total: number;
    tax_amount: number;
    discount_amount: number;
    total_amount: number;
    paid_amount: number;
    balance_due: number;
    notes: string | null;
    prepared_by: string;
    branch_name: string;
    branch_address: string | null;
    branch_phone: string | null;
    branch_email: string | null;
    customer_id: number;
    customer_name: string;
    customer_phone: string | null;
    customer_email: string | null;
    customer_credit_limit: number;
    customer_available_credit: number;
    voided_at: string | null;
    void_reason: string | null;
    voided_by_name: string | null;
    refunded_at: string | null;
    refunded_by_name: string | null;
    items: InvoiceItem[];
}

interface PaymentEntry {
    id: number;
    amount: number;
    method: string;
    transaction_ref: string | null;
    status: string;
    payment_date: string | null;
    recorded_by: string;
}

interface ReturnItemEntry {
    product_name: string;
    sku: string | null;
    quantity: number;
    unit_price: number;
    amount: number;
    disposition: 'restore' | 'damaged';
}

interface ReturnEntry {
    id: number;
    return_number: string;
    return_date: string;
    settlement: 'refund' | 'credit_note';
    refund_method: string | null;
    refund_reference: string | null;
    credit_note_number: string | null;
    total_amount: number;
    refunded_amount: number;
    status: 'active' | 'cancelled';
    reason: string | null;
    recorded_by: string;
    items: ReturnItemEntry[];
}

interface ReturnsSummary {
    returned_total: number;
    refunded_total: number;
    credit_total: number;
    net_total: number;
}

interface Props {
    invoice: InvoiceDetail;
    payments: PaymentEntry[];
    returns: ReturnEntry[];
    returns_summary: ReturnsSummary;
}

const METHOD_META: Record<string, { label: string; icon: ElementType }> = {
    cash: { label: 'Cash', icon: Banknote },
    mpesa: { label: 'M-Pesa', icon: Smartphone },
    card: { label: 'Card', icon: CreditCard },
    bank_transfer: { label: 'Bank transfer', icon: Building2 },
    credit_limit: { label: 'Credit', icon: UserCheck },
    other: { label: 'Other', icon: Banknote },
};

const PILL_TONES: Record<string, string> = {
    draft: 'bg-secondary text-secondary-foreground',
    posted: 'bg-primary/10 text-primary',
    void: 'bg-destructive/10 text-destructive',
    refunded: 'bg-warning/10 text-warning',
    unpaid: 'bg-secondary text-secondary-foreground',
    partial: 'bg-warning/10 text-warning',
    paid: 'bg-primary/10 text-primary',
    active: 'bg-primary/10 text-primary',
    cancelled: 'bg-secondary text-muted-foreground',
};

const TIMELINE_TONES: Record<string, string> = {
    primary: 'bg-primary/10 text-primary',
    warning: 'bg-warning/10 text-warning',
    danger: 'bg-destructive/10 text-destructive',
    muted: 'bg-secondary text-muted-foreground',
};

const formatMoney = (value: number) =>
    `KSh ${Number(value ?? 0).toLocaleString('en-KE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

const formatDate = (value: string | null | undefined) => {
    if (!value) return '—';
    const date = new Date(
        value.includes(' ') ? value.replace(' ', 'T') : value,
    );
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-KE', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
};

const initialsOf = (name: string) =>
    name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');

export default function Show({
    invoice,
    payments,
    returns,
    returns_summary,
}: Props) {
    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Finance', href: '/finance' },
        { title: 'Invoices', href: '/invoices' },
        { title: invoice.invoice_number, href: `/invoices/${invoice.id}` },
    ];

    const [showPayment, setShowPayment] = useState(false);

    const canPay =
        invoice.status === 'posted' && invoice.payment_status !== 'paid';
    const isDraft = invoice.status === 'draft';

    const stamp =
        invoice.status === 'void'
            ? 'VOID'
            : invoice.status === 'refunded'
              ? 'REFUNDED'
              : invoice.payment_status === 'paid'
                ? 'PAID'
                : invoice.payment_status === 'partial'
                  ? 'PARTLY PAID'
                  : null;

    const stampTone =
        invoice.status === 'void'
            ? 'border-destructive/50 text-destructive'
            : invoice.status === 'refunded' ||
                invoice.payment_status === 'partial'
              ? 'border-warning/60 text-warning'
              : 'border-primary/50 text-primary/80';

    const timeline = useMemo(() => {
        const entries: {
            icon: ElementType;
            tone: keyof typeof TIMELINE_TONES;
            title: string;
            meta: string;
        }[] = [
            {
                icon: FileText,
                tone: 'primary',
                title: isDraft ? 'Invoice drafted' : 'Invoice issued',
                meta: `${invoice.prepared_by} · ${formatDate(invoice.invoice_date)}`,
            },
        ];

        payments
            .slice()
            .sort((a, b) =>
                (a.payment_date ?? '').localeCompare(b.payment_date ?? ''),
            )
            .forEach((payment) => {
                const meta = METHOD_META[payment.method] ?? METHOD_META.other;
                entries.push({
                    icon: meta.icon,
                    tone: 'primary',
                    title: `Payment received · ${formatMoney(payment.amount)}`,
                    meta: `${meta.label} · ${formatDate(payment.payment_date)}`,
                });
            });

        if (invoice.voided_at) {
            entries.push({
                icon: Ban,
                tone: 'danger',
                title: 'Invoice voided',
                meta: `${invoice.voided_by_name ?? 'System'} · ${formatDate(invoice.voided_at)}${invoice.void_reason ? ` · ${invoice.void_reason}` : ''}`,
            });
        }

        returns
            .filter((entry) => entry.status === 'active')
            .forEach((entry) => {
                entries.push({
                    icon: RotateCcw,
                    tone: 'warning',
                    title: `${entry.settlement === 'refund' ? 'Refund' : 'Credit note'} · ${formatMoney(entry.total_amount)}`,
                    meta: `${entry.return_number} · ${formatDate(entry.return_date)} · ${entry.recorded_by}`,
                });
            });

        if (invoice.refunded_at) {
            entries.push({
                icon: RotateCcw,
                tone: 'warning',
                title: 'Refund processed',
                meta: `${invoice.refunded_by_name ?? 'System'} · ${formatDate(invoice.refunded_at)}`,
            });
        }

        return entries;
    }, [invoice, payments, isDraft, returns]);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`Invoice ${invoice.invoice_number}`} />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title={invoice.invoice_number}
                    description={`Issued to ${invoice.customer_name} · ${formatDate(invoice.invoice_date)}`}
                    crumbs={breadcrumbs}
                    actions={
                        <>
                            <Button
                                variant="outline"
                                className="h-10 rounded-lg"
                                onClick={() =>
                                    router.get(route('invoices.index'))
                                }
                            >
                                <ArrowLeft size={15} className="mr-1.5" />
                                Back
                            </Button>
                            <Button
                                variant="outline"
                                className="h-10 rounded-lg"
                                onClick={() =>
                                    window.open(
                                        route(
                                            'invoices.export.pdf.single',
                                            invoice.id,
                                        ),
                                        '_blank',
                                    )
                                }
                            >
                                <FileDown size={15} className="mr-1.5" />
                                PDF
                            </Button>
                            {!isDraft && (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="outline"
                                            className="h-10 rounded-lg"
                                        >
                                            <Printer
                                                size={15}
                                                className="mr-1.5"
                                            />
                                            Receipt
                                            <ChevronDown
                                                size={14}
                                                className="ml-1.5 opacity-60"
                                            />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        className="w-52"
                                    >
                                        <DropdownMenuItem
                                            onClick={() =>
                                                window.open(
                                                    route(
                                                        'invoices.print-receipt',
                                                        invoice.id,
                                                    ),
                                                    '_blank',
                                                )
                                            }
                                        >
                                            <FileText
                                                size={14}
                                                className="mr-2"
                                            />
                                            A5 receipt
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onClick={() =>
                                                window.open(
                                                    route(
                                                        'invoices.thermal-receipt',
                                                        invoice.id,
                                                    ),
                                                    '_blank',
                                                )
                                            }
                                        >
                                            <ReceiptText
                                                size={14}
                                                className="mr-2"
                                            />
                                            80mm thermal
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )}
                            {canPay && (
                                <Button
                                    className="h-10 rounded-lg bg-primary px-4 font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
                                    onClick={() => setShowPayment(true)}
                                >
                                    <Wallet size={15} className="mr-1.5" />
                                    Record payment
                                </Button>
                            )}
                        </>
                    }
                >
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ${PILL_TONES[invoice.status]}`}
                        >
                            {invoice.status}
                        </span>
                        <span
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ${PILL_TONES[invoice.payment_status]}`}
                        >
                            {invoice.payment_status}
                        </span>
                        <span className="text-[11.5px] text-muted-foreground">
                            {invoice.due_date
                                ? `Due ${formatDate(invoice.due_date)}`
                                : 'No due date set'}
                        </span>
                    </div>
                </PageHeader>

                <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="min-w-0 space-y-5">
                        {/* Document */}
                        <section className="relative overflow-hidden rounded-xl border border-border bg-card">
                            {stamp && (
                                <div
                                    className={`pointer-events-none absolute top-5 right-5 rotate-[-8deg] rounded-lg border-2 px-3.5 py-1 text-[13px] font-bold tracking-[0.2em] uppercase ${stampTone}`}
                                >
                                    {stamp}
                                </div>
                            )}

                            <div className="flex flex-col gap-6 border-b border-border p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
                                <div className="min-w-0">
                                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-[14px] font-bold text-primary-foreground">
                                        {initialsOf(invoice.branch_name)}
                                    </div>
                                    <div className="mt-3 text-[15px] font-semibold tracking-tight text-foreground">
                                        {invoice.branch_name}
                                    </div>
                                    <div className="mt-1.5 space-y-1 text-[11.5px] text-muted-foreground">
                                        {invoice.branch_address && (
                                            <div className="flex items-start gap-1.5">
                                                <MapPin
                                                    size={12}
                                                    className="mt-0.5 shrink-0"
                                                />
                                                <span>
                                                    {invoice.branch_address}
                                                </span>
                                            </div>
                                        )}
                                        {invoice.branch_phone && (
                                            <div className="flex items-center gap-1.5">
                                                <Phone size={12} />
                                                <span>
                                                    {invoice.branch_phone}
                                                </span>
                                            </div>
                                        )}
                                        {invoice.branch_email && (
                                            <div className="flex items-center gap-1.5">
                                                <Mail size={12} />
                                                <span>
                                                    {invoice.branch_email}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="lg:text-right">
                                    <div className="text-[10.5px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
                                        Invoice
                                    </div>
                                    <div className="mt-1 text-[19px] font-semibold tracking-tight text-foreground">
                                        {invoice.invoice_number}
                                    </div>
                                    <div className="mt-1 space-y-0.5 text-[11.5px] text-muted-foreground">
                                        <div>
                                            Issued{' '}
                                            {formatDate(invoice.invoice_date)}
                                        </div>
                                        <div>
                                            {invoice.due_date
                                                ? `Due ${formatDate(invoice.due_date)}`
                                                : 'No due date'}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="grid gap-5 border-b border-border p-5 sm:grid-cols-3 sm:p-6">
                                <div>
                                    <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Billed to
                                    </div>
                                    <div className="mt-1.5 text-[13.5px] font-semibold text-foreground">
                                        {invoice.customer_name}
                                    </div>
                                    <div className="mt-1 space-y-0.5 text-[11.5px] text-muted-foreground">
                                        {invoice.customer_phone && (
                                            <div>{invoice.customer_phone}</div>
                                        )}
                                        {invoice.customer_email && (
                                            <div>{invoice.customer_email}</div>
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Payment terms
                                    </div>
                                    <div className="mt-1.5 text-[13px] font-medium text-foreground capitalize">
                                        {invoice.payment_arrangement ===
                                        'partial'
                                            ? 'Part payment'
                                            : 'Full payment'}
                                    </div>
                                    <div className="mt-1 text-[11.5px] text-muted-foreground">
                                        Prepared by {invoice.prepared_by}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Balance due
                                    </div>
                                    <div
                                        className={`mt-1.5 text-[16px] font-semibold tabular ${invoice.balance_due > 0 ? 'text-warning' : 'text-primary'}`}
                                    >
                                        {formatMoney(invoice.balance_due)}
                                    </div>
                                    <div className="mt-0.5 text-[11.5px] text-muted-foreground tabular">
                                        of {formatMoney(invoice.total_amount)}
                                    </div>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[520px] text-[12.5px]">
                                    <thead className="bg-secondary/60 text-[10.5px] tracking-wide text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-5 py-2.5 text-left font-semibold sm:px-6">
                                                Item
                                            </th>
                                            <th className="px-3 py-2.5 text-center font-semibold">
                                                Qty
                                            </th>
                                            <th className="px-3 py-2.5 text-right font-semibold">
                                                Unit price
                                            </th>
                                            <th className="px-5 py-2.5 text-right font-semibold sm:px-6">
                                                Amount
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {invoice.items.map((item) => (
                                            <tr key={item.id}>
                                                <td className="px-5 py-3 sm:px-6">
                                                    <div className="font-medium text-foreground">
                                                        {item.product_name}
                                                    </div>
                                                    <div className="mt-0.5 text-[11px] text-muted-foreground capitalize">
                                                        {item.sku
                                                            ? `${item.sku} · `
                                                            : ''}
                                                        {item.price_category ===
                                                        'offer'
                                                            ? 'Offer'
                                                            : item.price_category}
                                                        {item.price_category ===
                                                            'offer' &&
                                                            item.discount_amount >
                                                                0 && (
                                                                <span className="ml-1 font-medium text-primary">
                                                                    −
                                                                    {formatMoney(
                                                                        item.discount_amount,
                                                                    )}
                                                                </span>
                                                            )}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3 text-center text-foreground tabular">
                                                    {item.quantity}
                                                </td>
                                                <td className="px-3 py-3 text-right text-muted-foreground tabular">
                                                    {formatMoney(
                                                        item.unit_price,
                                                    )}
                                                </td>
                                                <td className="px-5 py-3 text-right font-medium text-foreground tabular sm:px-6">
                                                    {formatMoney(
                                                        item.sub_total,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex justify-end border-t border-border p-5 sm:p-6">
                                <div className="w-full space-y-1.5 text-[12.5px] sm:max-w-[280px]">
                                    <div className="flex items-center justify-between text-muted-foreground">
                                        <span>
                                            {invoice.tax_amount > 0
                                                ? 'Net (excl. tax)'
                                                : 'Subtotal'}
                                        </span>
                                        <span className="text-foreground tabular">
                                            {formatMoney(
                                                invoice.tax_amount > 0
                                                    ? invoice.total_amount -
                                                          invoice.tax_amount
                                                    : invoice.sub_total,
                                            )}
                                        </span>
                                    </div>
                                    {invoice.discount_amount > 0 && (
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>Discount</span>
                                            <span className="text-foreground tabular">
                                                −
                                                {formatMoney(
                                                    invoice.discount_amount,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                    {invoice.tax_amount > 0 && (
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>Tax</span>
                                            <span className="text-foreground tabular">
                                                {formatMoney(
                                                    invoice.tax_amount,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between border-t border-border pt-2 font-semibold text-foreground">
                                        <span>Total</span>
                                        <span className="tabular">
                                            {formatMoney(invoice.total_amount)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between text-muted-foreground">
                                        <span>Amount paid</span>
                                        <span className="text-primary tabular">
                                            {formatMoney(invoice.paid_amount)}
                                        </span>
                                    </div>
                                    <div
                                        className={`flex items-center justify-between border-t border-border pt-2 text-[13.5px] font-semibold ${invoice.balance_due > 0 ? 'text-warning' : 'text-primary'}`}
                                    >
                                        <span>Balance due</span>
                                        <span className="tabular">
                                            {formatMoney(invoice.balance_due)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {invoice.notes && (
                                <div className="border-t border-border px-5 py-4 sm:px-6">
                                    <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Notes
                                    </div>
                                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                                        {invoice.notes}
                                    </p>
                                </div>
                            )}
                        </section>

                        {/* Returns & refunds */}
                        {returns.length > 0 && (
                            <section className="rounded-xl border border-border bg-card">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                                    <div>
                                        <h2 className="text-[14px] font-semibold tracking-tight text-foreground">
                                            Returns & refunds
                                        </h2>
                                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                            {returns.length} return
                                            {returns.length === 1
                                                ? ''
                                                : 's'}{' '}
                                            recorded against this invoice
                                        </p>
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-9 rounded-lg text-[12px]"
                                        onClick={() =>
                                            router.get(route('returns.index'), {
                                                search: invoice.invoice_number,
                                            })
                                        }
                                    >
                                        Returns register
                                        <ArrowUpRight
                                            size={14}
                                            className="ml-1.5"
                                        />
                                    </Button>
                                </div>

                                <div className="grid gap-4 border-b border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
                                    {[
                                        {
                                            label: 'Returned value',
                                            value: returns_summary.returned_total,
                                            tone: 'text-foreground',
                                        },
                                        {
                                            label: 'Cash refunded',
                                            value: returns_summary.refunded_total,
                                            tone: 'text-warning',
                                        },
                                        {
                                            label: 'Credit notes',
                                            value: returns_summary.credit_total,
                                            tone: 'text-muted-foreground',
                                        },
                                        {
                                            label: 'Net sales',
                                            value: returns_summary.net_total,
                                            tone: 'text-primary',
                                        },
                                    ].map((cell) => (
                                        <div key={cell.label}>
                                            <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                                {cell.label}
                                            </div>
                                            <div
                                                className={`mt-1 text-[13.5px] font-semibold tabular ${cell.tone}`}
                                            >
                                                {formatMoney(cell.value)}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <ul className="divide-y divide-border">
                                    {returns.map((entry) => {
                                        const restored = entry.items
                                            .filter(
                                                (item) =>
                                                    item.disposition ===
                                                    'restore',
                                            )
                                            .reduce(
                                                (sum, item) =>
                                                    sum + item.quantity,
                                                0,
                                            );
                                        const damaged = entry.items
                                            .filter(
                                                (item) =>
                                                    item.disposition ===
                                                    'damaged',
                                            )
                                            .reduce(
                                                (sum, item) =>
                                                    sum + item.quantity,
                                                0,
                                            );

                                        return (
                                            <li
                                                key={entry.id}
                                                className="flex flex-wrap items-start justify-between gap-3 px-5 py-4"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-[12.5px] font-medium text-foreground">
                                                            {
                                                                entry.return_number
                                                            }
                                                        </span>
                                                        <span className="text-[11.5px] text-muted-foreground">
                                                            {formatDate(
                                                                entry.return_date,
                                                            )}
                                                        </span>
                                                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold tracking-wide text-secondary-foreground uppercase">
                                                            {entry.settlement ===
                                                            'refund'
                                                                ? 'Refund'
                                                                : 'Credit note'}
                                                        </span>
                                                        <span
                                                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${PILL_TONES[entry.status]}`}
                                                        >
                                                            {entry.status}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 text-[11.5px] text-muted-foreground">
                                                        {restored} unit
                                                        {restored === 1
                                                            ? ''
                                                            : 's'}{' '}
                                                        restocked
                                                        {damaged > 0
                                                            ? ` · ${damaged} damaged`
                                                            : ''}
                                                        {entry.settlement ===
                                                        'refund'
                                                            ? ` · ${entry.refund_method ?? 'cash'}${entry.refund_reference ? ` ${entry.refund_reference}` : ''}`
                                                            : ` · ${entry.credit_note_number ?? 'credit note'}`}
                                                        {entry.reason
                                                            ? ` · ${entry.reason}`
                                                            : ''}
                                                    </div>
                                                    <div className="mt-1 text-[11px] text-muted-foreground/80">
                                                        {entry.items
                                                            .map(
                                                                (item) =>
                                                                    `${item.product_name} ×${item.quantity}${item.disposition === 'damaged' ? ' (damaged)' : ''}`,
                                                            )
                                                            .join(' · ')}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-[13px] font-semibold text-foreground tabular">
                                                        {formatMoney(
                                                            entry.total_amount,
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        by {entry.recorded_by}
                                                    </div>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        )}

                        {/* Payment history */}
                        <section className="rounded-xl border border-border bg-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
                                <div>
                                    <h2 className="text-[14px] font-semibold tracking-tight text-foreground">
                                        Payment history
                                    </h2>
                                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                        {payments.length} payment
                                        {payments.length === 1 ? '' : 's'}{' '}
                                        recorded
                                    </p>
                                </div>
                                {canPay && (
                                    <Button
                                        size="sm"
                                        className="h-9 rounded-lg bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90"
                                        onClick={() => setShowPayment(true)}
                                    >
                                        <Plus size={14} className="mr-1.5" />
                                        Add payment
                                    </Button>
                                )}
                            </div>

                            {payments.length === 0 ? (
                                <div className="flex flex-col items-center justify-center gap-3 px-5 py-10 text-center">
                                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                                        <Wallet className="h-5 w-5" />
                                    </span>
                                    <div>
                                        <div className="text-[13px] font-medium text-foreground">
                                            No payments yet
                                        </div>
                                        <p className="mx-auto mt-0.5 max-w-[280px] text-[11.5px] leading-relaxed text-muted-foreground">
                                            {isDraft
                                                ? 'Post this invoice to start recording payments against it.'
                                                : 'Payments recorded against this invoice will appear here.'}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[560px] text-[12.5px]">
                                        <thead className="bg-secondary/60 text-[10.5px] tracking-wide text-muted-foreground uppercase">
                                            <tr>
                                                <th className="px-5 py-2.5 text-left font-semibold">
                                                    Date
                                                </th>
                                                <th className="px-3 py-2.5 text-left font-semibold">
                                                    Method
                                                </th>
                                                <th className="px-3 py-2.5 text-left font-semibold">
                                                    Reference
                                                </th>
                                                <th className="px-3 py-2.5 text-left font-semibold">
                                                    Recorded by
                                                </th>
                                                <th className="px-5 py-2.5 text-right font-semibold">
                                                    Amount
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                            {payments.map((payment) => {
                                                const meta =
                                                    METHOD_META[
                                                        payment.method
                                                    ] ?? METHOD_META.other;
                                                const Icon = meta.icon;
                                                return (
                                                    <tr key={payment.id}>
                                                        <td className="px-5 py-3 whitespace-nowrap text-muted-foreground">
                                                            {formatDate(
                                                                payment.payment_date,
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                                                <Icon
                                                                    size={13}
                                                                    className="text-muted-foreground"
                                                                />
                                                                {meta.label}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-3 font-mono text-[11.5px] text-muted-foreground">
                                                            {payment.transaction_ref ||
                                                                '—'}
                                                        </td>
                                                        <td className="px-3 py-3 text-muted-foreground">
                                                            {
                                                                payment.recorded_by
                                                            }
                                                        </td>
                                                        <td className="px-5 py-3 text-right font-semibold text-primary tabular">
                                                            {formatMoney(
                                                                payment.amount,
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </div>

                    {/* Right rail */}
                    <aside className="min-w-0 space-y-4">
                        <section className="rounded-xl border border-border bg-card p-5">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-semibold text-primary">
                                    {initialsOf(invoice.customer_name)}
                                </div>
                                <div className="min-w-0">
                                    <div className="truncate text-[13.5px] font-semibold text-foreground">
                                        {invoice.customer_name}
                                    </div>
                                    <div className="text-[11.5px] text-muted-foreground">
                                        Customer
                                    </div>
                                </div>
                            </div>

                            <div className="mt-4 space-y-2 border-t border-border pt-4 text-[12px]">
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">
                                        Phone
                                    </span>
                                    <span className="truncate font-medium text-foreground">
                                        {invoice.customer_phone || '—'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">
                                        Email
                                    </span>
                                    <span className="truncate font-medium text-foreground">
                                        {invoice.customer_email || '—'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">
                                        Credit limit
                                    </span>
                                    <span className="font-medium text-foreground tabular">
                                        {formatMoney(
                                            invoice.customer_credit_limit,
                                        )}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">
                                        Available credit
                                    </span>
                                    <span className="font-semibold text-primary tabular">
                                        {formatMoney(
                                            invoice.customer_available_credit,
                                        )}
                                    </span>
                                </div>
                            </div>

                            <Link
                                href={`/customers?search=${encodeURIComponent(invoice.customer_name)}`}
                                className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
                            >
                                View customer
                                <ArrowUpRight size={13} />
                            </Link>
                        </section>

                        <section className="rounded-xl border border-border bg-card p-5">
                            <h3 className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Activity
                            </h3>
                            <ol className="mt-4 space-y-4">
                                {timeline.map((entry, index) => {
                                    const Icon = entry.icon;
                                    return (
                                        <li
                                            key={`${entry.title}-${index}`}
                                            className="relative flex gap-3"
                                        >
                                            {index < timeline.length - 1 && (
                                                <span className="absolute top-8 left-[13px] h-[calc(100%-4px)] w-px bg-border" />
                                            )}
                                            <span
                                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${TIMELINE_TONES[entry.tone]}`}
                                            >
                                                <Icon size={13} />
                                            </span>
                                            <div className="min-w-0 pt-0.5">
                                                <div className="text-[12px] font-medium text-foreground">
                                                    {entry.title}
                                                </div>
                                                <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                                                    {entry.meta}
                                                </div>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        </section>
                    </aside>
                </div>
            </div>

            <PaymentModal
                isOpen={showPayment}
                invoice={
                    showPayment
                        ? {
                              id: invoice.id,
                              invoice_number: invoice.invoice_number,
                              customer_name: invoice.customer_name,
                              total_amount: invoice.total_amount,
                              paid_amount: invoice.paid_amount,
                              customer_credit_limit:
                                  invoice.customer_credit_limit,
                              customer_available_credit:
                                  invoice.customer_available_credit,
                          }
                        : null
                }
                onClose={() => {
                    setShowPayment(false);
                    router.reload();
                }}
            />
        </AppLayout>
    );
}
