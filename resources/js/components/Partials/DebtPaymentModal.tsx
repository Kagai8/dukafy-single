/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
import { PaymentDialog } from '@/components/payment/payment-dialog';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import React, { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface DebtPaymentModalProps {
    customer: any | null;
    isOpen: boolean;
    onClose: () => void;
    preFilledAmount?: number;
    allCustomers?: any[];
    selectedDebtIds?: number[];
}

const DEBT_METHODS = ['cash', 'mpesa', 'card', 'bank_transfer'] as const;

export const DebtPaymentModal: React.FC<DebtPaymentModalProps> = ({
    customer,
    isOpen,
    onClose,
    preFilledAmount,
    allCustomers = [],
    selectedDebtIds = [],
}) => {
    const [selectedCustomer, setSelectedCustomer] = useState<any>(customer);
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        setSelectedCustomer(customer);
    }, [customer, isOpen]);

    const targetAmount = selectedCustomer
        ? preFilledAmount && preFilledAmount > 0
            ? preFilledAmount
            : (selectedCustomer.total_debt ?? 0)
        : 0;

    return (
        <PaymentDialog
            open={isOpen}
            onClose={onClose}
            title="Record debt repayment"
            subtitle={
                selectedCustomer ? (
                    <>
                        Customer:{' '}
                        <span className="font-semibold text-foreground">
                            {selectedCustomer.name}
                        </span>
                    </>
                ) : (
                    'Select a customer to receive payment from.'
                )
            }
            amountDue={targetAmount}
            allowedMethods={[...DEBT_METHODS]}
            layout="stacked"
            maxWidthClass="sm:max-w-3xl"
            resetKey={`${selectedCustomer?.id ?? 'none'}-${targetAmount}`}
            disabled={!selectedCustomer}
            processing={processing}
            headerExtra={
                !customer ? (
                    <div className="border-b border-border px-5 py-4">
                        <label className="mb-1 block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Search customer
                        </label>
                        <SearchableSelect
                            options={allCustomers.map((entry) => ({
                                value: entry.id,
                                label:
                                    entry.name +
                                    (entry.total_debt > 0
                                        ? ` (Debt: ${formatMoney(entry.total_debt)})`
                                        : ''),
                            }))}
                            value={selectedCustomer?.id}
                            onChange={(value) => {
                                const found = allCustomers.find(
                                    (entry) => entry.id === Number(value),
                                );
                                if (found) setSelectedCustomer(found);
                            }}
                            placeholder="Type to search..."
                        />
                    </div>
                ) : null
            }
            heroExtra={({ tendered, remaining }) => (
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-secondary/40 p-4">
                    <div>
                        <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Target amount
                        </p>
                        <p className="mt-1 text-[16px] font-semibold tabular">
                            KSh {formatMoney(targetAmount)}
                        </p>
                    </div>
                    <div>
                        <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Tendered
                        </p>
                        <p className="mt-1 text-[16px] font-semibold text-primary tabular">
                            KSh {formatMoney(tendered)}
                        </p>
                    </div>
                    <div>
                        <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Balance / excess
                        </p>
                        <p
                            className={cn(
                                'mt-1 text-[16px] font-semibold tabular',
                                remaining > 0 ? 'text-warning' : 'text-primary',
                            )}
                        >
                            KSh {formatMoney(Math.abs(remaining))}
                        </p>
                    </div>
                </div>
            )}
            footerHint="The system allocates this payment to the oldest debts first."
            onSubmit={({ payments, tendered, mode }) => {
                if (!selectedCustomer) return;

                setProcessing(true);

                router.post(
                    route('debts.store'),
                    {
                        customer_id: selectedCustomer.id,
                        amount: tendered,
                        payment_date: new Date().toISOString().split('T')[0],
                        payments: payments.map((payment) => ({
                            amount: Number(payment.amount),
                            method: payment.method,
                            transaction_ref: payment.transaction_ref,
                            card_type: payment.card_type,
                            card_last_four: payment.card_last_four,
                            card_auth_code: payment.card_auth_code,
                        })),
                        selected_debt_ids: selectedDebtIds || [],
                        notes:
                            mode === 'split'
                                ? 'Split payment via debt modal'
                                : 'Lump sum payment',
                    },
                    {
                        onSuccess: () => onClose(),
                        onError: (errors) => {
                            const message = Object.values(errors)
                                .flat()
                                .join(' ');
                            toast.error(
                                message || 'Could not record the payment',
                            );
                        },
                        onFinish: () => setProcessing(false),
                    },
                );
            }}
        />
    );
};
