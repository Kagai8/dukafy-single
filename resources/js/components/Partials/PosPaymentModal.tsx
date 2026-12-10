/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
import { PaymentDialog } from '@/components/payment/payment-dialog';
import { formatMoney } from '@/lib/format';
import { router } from '@inertiajs/react';
import { useRef, useState } from 'react';
import { route } from 'ziggy-js';

interface PosPaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    totalAmount: number;
    customer: any;
    cartData: any[];
    initialMethod?: 'cash' | 'mpesa' | 'card' | 'split';
    initialTendered?: number;
    delivery?: {
        enabled: boolean;
        address: string;
        contactName: string;
        contactPhone: string;
        scheduledFor: string;
    };
    onSaleCompleted?: () => void;
}

export default function PosPaymentModal({
    isOpen,
    onClose,
    totalAmount,
    customer,
    cartData,
    initialMethod,
    initialTendered,
    delivery,
    onSaleCompleted,
}: PosPaymentModalProps) {
    const [processing, setProcessing] = useState(false);

    // One key per checkout attempt: a retried submit after a network hiccup
    // replays the same sale instead of ringing a second one.
    const idempotencyKey = useRef<string | null>(null);

    const creditLimit = customer
        ? Number(customer.available_credit ?? customer.credit_limit ?? 0)
        : 0;

    const handleClose = () => {
        idempotencyKey.current = null;
        onClose();
    };

    return (
        <PaymentDialog
            open={isOpen}
            onClose={handleClose}
            skin="terminal"
            title="Receive payment"
            subtitle={
                <>
                    POS sale ·{' '}
                    <span className="font-medium text-foreground">
                        {customer?.name || 'Walk-in Customer'}
                    </span>
                </>
            }
            amountDue={totalAmount}
            creditLimit={creditLimit}
            layout="split"
            maxWidthClass="sm:max-w-[980px]"
            resetKey={`${customer?.id ?? 'walk-in'}-${totalAmount}`}
            initialAmount={
                initialTendered && initialTendered > 0
                    ? initialTendered
                    : undefined
            }
            initialMethod={
                initialMethod && initialMethod !== 'split'
                    ? initialMethod
                    : undefined
            }
            initialSplit={initialMethod === 'split'}
            requireFull
            processing={processing}
            heroRight={({ tendered, remaining, isOverpaid }) => (
                <>
                    <p>
                        Tendered{' '}
                        <span className="font-semibold text-foreground tabular">
                            KSh {formatMoney(tendered)}
                        </span>
                    </p>
                    <p className="mt-1">
                        {isOverpaid ? 'Change' : 'Remaining'}{' '}
                        <span className="font-semibold text-foreground tabular">
                            KSh {formatMoney(Math.abs(remaining))}
                        </span>
                    </p>
                </>
            )}
            summaryTitle="Sale summary"
            summaryRows={[
                { label: 'Sale total', value: totalAmount },
                { label: 'Tendered', value: 'tendered' },
            ]}
            balanceAfter="change"
            asideNote="M-Pesa and credit lines must be verified before you can confirm. Change is handed back in cash."
            onSubmit={({ payments, remaining }) => {
                if (remaining > 0.009) {
                    toast.error(
                        `Amount is short by KSh ${formatMoney(remaining)}.`,
                    );
                    return;
                }

                if (delivery?.enabled && !delivery.address.trim()) {
                    toast.error('Add the delivery address before completing.');
                    return;
                }

                setProcessing(true);
                idempotencyKey.current ??=
                    typeof crypto !== 'undefined' && 'randomUUID' in crypto
                        ? crypto.randomUUID()
                        : `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`;

                router.post(
                    route('pos.store'),
                    {
                        customer_id: customer?.id,
                        cart: cartData,
                        status: 'completed',
                        idempotency_key: idempotencyKey.current,
                        delivery: delivery?.enabled
                            ? {
                                  requested: true,
                                  address: delivery.address,
                                  contact_name: delivery.contactName || null,
                                  contact_phone: delivery.contactPhone || null,
                                  scheduled_for: delivery.scheduledFor || null,
                              }
                            : undefined,
                        payments: payments.map((payment) => ({
                            amount: payment.amount,
                            method: payment.method,
                            transaction_ref: payment.transaction_ref,
                            mpesaMode: payment.mpesaMode,
                            mpesaPhone: payment.mpesaPhone,
                            card_type: payment.card_type,
                            card_last_four: payment.card_last_four,
                            card_auth_code: payment.card_auth_code,
                        })),
                    },
                    {
                        preserveState: true,
                        preserveScroll: true,
                        onSuccess: () => {
                            setProcessing(false);
                            idempotencyKey.current = null;
                            onSaleCompleted?.();
                            onClose();
                        },
                        onError: (errors) => {
                            setProcessing(false);
                            const first = Object.values(errors)[0] as string;
                            toast.error(
                                first || 'Could not complete the sale.',
                            );
                        },
                    },
                );
            }}
        />
    );
}
