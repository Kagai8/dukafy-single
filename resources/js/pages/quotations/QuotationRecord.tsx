import { RecordSheet } from '@/components/record-sheet';
import { CalendarClock, CalendarDays, UserRound } from 'lucide-react';

export interface QuotationRecordData {
    quotation_number: string;
    quotation_date: string;
    valid_until: string | null;
    customer_name: string;
    branch_name: string;
    user_name: string;
    total_amount: number;
    status: string;
    notes: string | null;
    items: Array<{
        product_name: string;
        quantity: number;
        unit_price: number;
        sub_total: number;
        price_category: string;
        discount_amount?: number;
    }>;
}

export function QuotationRecord({ quote }: { quote: QuotationRecordData }) {
    const priceLabels: Record<string, string> = {
        retail: 'Retail',
        wholesale: 'Wholesale',
        special: 'Special',
        manual: 'Manual price',
        offer: 'Offer',
    };
    const subtotal = quote.items.reduce(
        (sum, item) => sum + Number(item.sub_total || 0),
        0,
    );
    const discounts = quote.items.reduce(
        (sum, item) => sum + Number(item.discount_amount || 0),
        0,
    );

    const totals = [
        ...(discounts > 0
            ? [
                  { label: 'Subtotal', value: subtotal },
                  { label: 'Discounts', value: -discounts },
              ]
            : []),
        { label: 'Total', value: quote.total_amount, strong: true },
    ];

    return (
        <RecordSheet
            reference={quote.quotation_number}
            status={quote.status}
            tone={quote.status === 'accepted' ? 'success' : undefined}
            amount={quote.total_amount}
            amountCaption="Quotation total"
            partyLabel="Customer"
            partyName={quote.customer_name}
            contextLabel="Branch"
            contextValue={quote.branch_name}
            meta={[
                {
                    icon: CalendarDays,
                    label: 'Quoted',
                    value: quote.quotation_date,
                },
                {
                    icon: CalendarClock,
                    label: 'Valid until',
                    value: quote.valid_until ?? 'No expiry set',
                },
                {
                    icon: UserRound,
                    label: 'Prepared by',
                    value: quote.user_name,
                },
            ]}
            lines={quote.items.map((item) => ({
                name: item.product_name,
                meta:
                    priceLabels[item.price_category] ??
                    item.price_category.replace(/_/g, ' '),
                qty: item.quantity,
                unitPrice: item.unit_price,
                amount: item.sub_total,
            }))}
            linesTitle="Quoted lines"
            totals={totals}
            note={quote.notes}
            noteTitle="Notes & terms"
        />
    );
}
