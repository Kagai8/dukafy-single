import { RecordSheet } from '@/components/record-sheet';
import { CalendarDays, UserRound } from 'lucide-react';

export interface CustomerPaymentRecordData {
    id: number;
    payment_date: string;
    amount: number;
    type: string;
    method: string;
    notes: string | null;
    customer_name: string;
    branch_name: string;
    user_name: string;
    source_label: string;
}

export function CustomerPaymentRecord({
    payment,
}: {
    payment: CustomerPaymentRecordData;
}) {
    return (
        <RecordSheet
            reference={`Payout #${payment.id}`}
            status={payment.type}
            tone="info"
            amount={payment.amount}
            amountCaption="Amount paid out"
            partyLabel="Customer"
            partyName={payment.customer_name}
            contextLabel="Branch"
            contextValue={payment.branch_name}
            meta={[
                {
                    icon: CalendarDays,
                    label: 'Paid on',
                    value: payment.payment_date,
                },
                {
                    icon: UserRound,
                    label: 'Recorded by',
                    value: payment.user_name,
                },
            ]}
            facts={[
                { label: 'Method', value: payment.method },
                { label: 'Against', value: payment.source_label },
            ]}
            note={payment.notes}
            noteTitle="Reason"
        />
    );
}
