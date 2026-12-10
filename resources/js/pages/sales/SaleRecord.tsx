import { RecordSheet } from '@/components/record-sheet';
import { CalendarDays, Store, UserRound } from 'lucide-react';

export interface SaleRecordData {
    reference_no: string;
    created_at_formatted: string;
    customer_name: string;
    branch_name: string;
    user_name: string;
    source_type_label: string;
    total_amount: number;
    paid_amount: number;
    payment_status: string;
    status: string;
    items: Array<{
        product_name: string;
        quantity: number;
        unit_price: number;
        total_price: number;
    }>;
}

export function SaleRecord({ sale }: { sale: SaleRecordData }) {
    const paid = Number(sale.paid_amount || 0);
    const total = Number(sale.total_amount || 0);

    return (
        <RecordSheet
            reference={sale.reference_no}
            status={sale.status}
            secondaryStatus={sale.payment_status}
            amount={total}
            amountCaption="Sale total"
            partyLabel="Customer"
            partyName={sale.customer_name}
            contextLabel="Sold at"
            contextValue={sale.branch_name}
            meta={[
                {
                    icon: CalendarDays,
                    label: 'Recorded',
                    value: sale.created_at_formatted,
                },
                { icon: UserRound, label: 'Cashier', value: sale.user_name },
                {
                    icon: Store,
                    label: 'Source',
                    value: sale.source_type_label,
                },
            ]}
            lines={sale.items.map((item) => ({
                name: item.product_name,
                qty: Number(item.quantity),
                unitPrice: Number(item.unit_price),
                amount: Number(item.total_price),
            }))}
            linesTitle="Sold items"
            totals={[
                { label: 'Total', value: total },
                { label: 'Paid', value: paid },
                { label: 'Balance', value: total - paid, strong: true },
            ]}
        />
    );
}
