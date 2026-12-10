/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import { route } from 'ziggy-js';

// Components
import ComplexTable from '@/components/complex-table';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { ArrowLeft, FileText, Wallet } from 'lucide-react';

// Config & Partials
import { DebtStatementTableConfig } from '@/components/config/tables/debt-statement-table';
import { DebtPaymentModal } from '@/components/Partials/DebtPaymentModal';
import { type BreadcrumbItem } from '@/types';

interface Props {
    customer: {
        id: number;
        name: string;
        phone: string;
        credit_limit: number;
        total_debt: number;
    };
    debts: any[];
}

export default function Show({ customer, debts }: Props) {
    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Finance', href: '/finance' },
        { title: 'Debtors', href: '/debts' },
        { title: customer.name, href: `/debts/${customer.id}` },
    ];

    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [showPaymentModal, setShowPaymentModal] = useState(false);

    // 🟢 DYNAMIC TOTAL CALCULATION
    const selectedTotal = useMemo(() => {
        return debts
            .filter((d) => selectedIds.includes(d.id))
            .reduce((sum, d) => sum + Number(d.balance), 0);
    }, [debts, selectedIds]);

    const handlePaySelected = () => {
        setShowPaymentModal(true);
    };

    const handlePayOnAccount = () => {
        setSelectedIds([]); // Clear specific selection to imply "Lump Sum"
        setShowPaymentModal(true);
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`Statement: ${customer.name}`} />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title={customer.name}
                    count={debts.length}
                    countLabel="open invoices"
                    description={`Phone ${customer.phone || 'not provided'} · Credit limit KSh ${Number(customer.credit_limit).toLocaleString()}`}
                    actions={
                        <div className="flex flex-wrap items-center gap-3">
                            <Button
                                variant="outline"
                                className="h-10"
                                onClick={() => window.history.back()}
                            >
                                <ArrowLeft size={16} />
                                Back
                            </Button>
                            <div className="rounded-lg border border-warning/30 bg-warning/10 px-5 py-2 text-right">
                                <div className="text-[11px] font-semibold tracking-wider text-warning uppercase">
                                    Total outstanding
                                </div>
                                <div className="mt-0.5 text-2xl font-semibold tracking-tight text-foreground tabular">
                                    <span className="mr-1 text-sm font-medium text-muted-foreground">
                                        KSh
                                    </span>
                                    {Number(
                                        customer.total_debt,
                                    ).toLocaleString()}
                                </div>
                            </div>
                        </div>
                    }
                />

                {/* 2. ACTION BAR */}
                <div
                    className={`flex flex-col gap-3 rounded-lg border p-3 transition-all sm:flex-row sm:items-center sm:justify-between ${selectedIds.length > 0 ? 'border-success/30 bg-success/10' : 'border-border bg-muted/40'}`}
                >
                    <div className="flex items-center gap-2">
                        {selectedIds.length > 0 ? (
                            <>
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success text-xs font-bold text-white">
                                    {selectedIds.length}
                                </span>
                                <span className="text-sm font-bold text-success">
                                    Selected total: KSh{' '}
                                    {selectedTotal.toLocaleString()}
                                </span>
                            </>
                        ) : (
                            <span className="flex items-center gap-2 text-sm text-muted-foreground italic">
                                <FileText size={16} className="shrink-0" />{' '}
                                Select invoices below to pay specific items.
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {/* Statement Export */}
                        <Button
                            variant="outline"
                            onClick={() =>
                                window.open(
                                    route(
                                        'debts.export.statement',
                                        customer.id,
                                    ),
                                    '_blank',
                                )
                            }
                        >
                            <FileText size={16} className="mr-2" /> Statement
                            PDF
                        </Button>

                        {/* Pay Button (Changes based on selection) */}
                        <Button
                            onClick={
                                selectedIds.length > 0
                                    ? handlePaySelected
                                    : handlePayOnAccount
                            }
                            className="flex items-center gap-2 shadow-sm"
                        >
                            <Wallet size={18} />
                            {selectedIds.length > 0
                                ? `Pay selected (${selectedTotal.toLocaleString()})`
                                : 'Pay on account'}
                        </Button>
                    </div>
                </div>

                {/* 3. TABLE */}
                <ComplexTable
                    moduleName={DebtStatementTableConfig.moduleName}
                    columns={DebtStatementTableConfig.columns}
                    actions={DebtStatementTableConfig.actions}
                    data={debts}
                    // 🟢 THIS IS THE KEY: Tracking Selection
                    onSelectionChange={(ids) => setSelectedIds(ids)}
                    // Disable bulk delete/export default buttons to keep UI clean, we use custom Pay button
                    isModal={false}
                />
            </div>

            {/* 4. PAYMENT MODAL */}
            <DebtPaymentModal
                isOpen={showPaymentModal}
                onClose={() => setShowPaymentModal(false)}
                customer={customer}
                // Logic: If IDs selected, pre-fill that sum. Else pre-fill total debt (for lump sum)
                preFilledAmount={
                    selectedIds.length > 0 ? selectedTotal : customer.total_debt
                }
                // Pass selected IDs so backend can allocate specifically
                selectedDebtIds={selectedIds} // Pass the IDs to the modal
            />
        </AppLayout>
    );
}
