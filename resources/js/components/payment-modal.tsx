/* eslint-disable @typescript-eslint/no-explicit-any */
import { PaymentDialog } from '@/components/payment/payment-dialog';
import { formatMoney } from '@/lib/format';
import { router, useForm } from '@inertiajs/react';
import React from 'react';
import { route } from 'ziggy-js';

interface PaymentModalProps {
    invoice: any;
    isOpen: boolean;
    onClose: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
    invoice,
    isOpen,
    onClose,
}) => {
    const { processing } = useForm();

    if (!invoice) return null;

    const totalAmount = Number(invoice.total_amount || 0);
    const paidAmount = Number(invoice.paid_amount || 0);
    const balanceDue = Math.max(0, totalAmount - paidAmount);
    const creditLimit = Number(
        invoice.customer_available_credit ?? invoice.customer_credit_limit ?? 0,
    );

    return (
        <PaymentDialog
            open={isOpen}
            onClose={onClose}
            title="Receive payment"
            subtitle={
                <>
                    Invoice{' '}
                    <span className="font-semibold text-foreground">
                        {invoice.invoice_number}
                    </span>
                    {' · '}
                    {invoice.customer_name}
                </>
            }
            amountDue={balanceDue}
            creditLimit={creditLimit}
            layout="split"
            maxWidthClass="sm:max-w-[1040px]"
            resetKey={invoice.id}
            heroRight={() => (
                <>
                    <p>
                        Invoice total{' '}
                        <span className="font-semibold text-foreground tabular">
                            KSh {formatMoney(totalAmount)}
                        </span>
                    </p>
                    <p className="mt-1">
                        Paid so far{' '}
                        <span className="font-semibold text-primary tabular">
                            KSh {formatMoney(paidAmount)}
                        </span>
                    </p>
                </>
            )}
            summaryTitle="Invoice summary"
            summaryRows={[
                { label: 'Invoice total', value: totalAmount },
                { label: 'Already paid', value: paidAmount },
                { label: 'This payment', value: 'tendered' },
            ]}
            balanceAfter="balance"
            processing={processing}
            onSubmit={({ payments }) => {
                const paymentDate = new Date().toISOString().split('T')[0];

                router.post(
                    route('invoices.payment', invoice.id),
                    {
                        payments: payments.map((payment) => ({
                            ...payment,
                            payment_date: paymentDate,
                        })),
                    },
                    {
                        onSuccess: () => onClose(),
                    },
                );
            }}
        />
    );
};
