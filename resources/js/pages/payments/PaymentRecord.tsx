import { RecordSheet } from '@/components/record-sheet';
import { CalendarDays, UserRound } from 'lucide-react';

export interface PaymentRecordData {
    transaction_ref: string;
    payment_date: string;
    amount: number;
    method: string;
    status: string;
    customer_name: string;
    branch_name: string;
    user_name: string;
    payable_type_label: string;
}

export function PaymentRecord({ payment }: { payment: PaymentRecordData }) {
    return (
        <RecordSheet
            reference={payment.transaction_ref}
            status={payment.status}
            amount={payment.amount}
            amountCaption="Amount received"
            partyLabel="Customer"
            partyName={payment.customer_name}
            contextLabel="Branch"
            contextValue={payment.branch_name}
            meta={[
                {
                    icon: CalendarDays,
                    label: 'Received on',
                    value: payment.payment_date,
                },
                {
                    icon: UserRound,
                    label: 'Recorded by',
                    value: payment.user_name,
                },
            ]}
            facts={[
                {
                    label: 'Method',
                    value: payment.method,
                },
                {
                    label: 'Applied to',
                    value: payment.payable_type_label,
                },
            ]}
        />
    );
}
