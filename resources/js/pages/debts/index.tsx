/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { DebtTableConfig } from '@/components/config/tables/debt-table';

import ComplexTable from '@/components/complex-table';
import { toast } from '@/components/custom-toast';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { DebtPaymentModal } from '@/components/Partials/DebtPaymentModal';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { SuccessSheet } from '@/components/success-sheet';
import { Button } from '@/components/ui/button';
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { AlertCircle, TrendingUp, Users, Wallet } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'Debtors List', href: '/debts' },
];

interface Debtor {
    id: number;
    name: string;
    phone: string;
    credit_limit: number;
    total_debt: number;
    usage_percent: number;
}

interface PaginationData {
    data: Debtor[];
    links: any[];
    from: number;
    to: number;
    total: number;
}

// 🟢 STATS INTERFACE
interface DebtStats {
    total_outstanding: number;
    debtors_count: number;
    avg_debt: number;
}

interface FilterProps {
    search: string;
    perPage: string;
}

interface IndexProps {
    debtors: PaginationData;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    stats: DebtStats; // 🟢
}

// 🟢 STAT CARD
export default function Index({
    debtors,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [selectedDebtor, setSelectedDebtor] = useState<Debtor | null>(null);
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [successModalMessage, setSuccessModalMessage] = useState('');

    // Explicit shape keeps FormDataKeys shallow and mirrors the backend contract.
    const filterForm = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
    });

    useEffect(() => {
        if (flash?.success) {
            setSuccessModalMessage(flash.success);
            setShowSuccessModal(true);
        } else if (flash?.error) {
            toast.error(flash.error);
        }
    }, [flash]);

    const handleCustomAction = (label: string, row: Debtor) => {
        const cleanLabel = label.trim();
        switch (cleanLabel) {
            case 'View Statement':
                router.visit(route('debts.show', row.id));
                break;
            case 'Record Payment':
                setSelectedDebtor(row);
                setShowPaymentModal(true);
                break;
            case 'Export Statement (PDF)':
                window.open(route('debts.export.statement', row.id), '_blank');
                break;
            default:
                toast.error(`Action "${cleanLabel}" not configured.`);
        }
    };

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (['search', 'perPage'] as const).forEach((key) => {
            const value = merged[key];
            if (value !== null && value !== undefined && value !== '') {
                query[key] = String(value);
            }
        });
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
        });
    };

    // Search is not a facet, so it never counts towards the filter badge.
    const activeFilterCount = 0;

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(route('debts.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('debts.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(route('debts.index'), buildQuery({ perPage: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('debts.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleQuickRepayment = () => {
        setSelectedDebtor(null);
        setShowPaymentModal(true);
    };

    // 🟢 Update these handlers
    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('debts.export.pdf.bulk', { ids: ids.join(',') }),
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('debts.export.excel.bulk', { ids: ids.join(',') }),
            '_blank',
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Debtors List" />

            <SuccessSheet
                key={successModalMessage}
                open={showSuccessModal}
                onClose={() => setShowSuccessModal(false)}
                message={successModalMessage}
                title="Success"
            />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Accounts receivable"
                    count={totalCount}
                    description="Manage outstanding customer balances and record repayments. Keeping this list current keeps your cash position honest."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Total outstanding"
                        value={`KSh ${formatMoney(stats?.total_outstanding || 0)}`}
                        hint="Owed by all customers"
                        icon={AlertCircle}
                        tone="danger"
                    />
                    <StatCard
                        label="Active debtors"
                        value={(stats?.debtors_count || 0).toLocaleString()}
                        hint="Customers with a balance"
                        icon={Users}
                        tone="primary"
                    />
                    <StatCard
                        label="Average debt"
                        value={`KSh ${formatMoney(stats?.avg_debt || 0)}`}
                        hint="Exposure per customer"
                        icon={TrendingUp}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Debtors
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by customer name or phone, then open a balance to
                        review its history or record a repayment.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search customer name or phone…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    actions={
                        <Button
                            onClick={handleQuickRepayment}
                            className="flex items-center gap-2"
                        >
                            <Wallet size={18} />
                            Record repayment
                        </Button>
                    }
                >
                    <SavedViews
                        moduleKey="debts"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={DebtTableConfig.moduleName}
                    columns={DebtTableConfig.columns}
                    actions={DebtTableConfig.actions}
                    data={debtors.data}
                    from={debtors.from}
                    onRowClick={(row: any) =>
                        router.visit(route('debts.show', row.id))
                    }
                    onCustomAction={handleCustomAction}
                    isModal={false}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={!!filterForm.data.search}
                    onClearFilters={handleReset}
                />

                {debtors.data && debtors.data.length > 0 && (
                    <Pagination
                        products={debtors}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}
            </div>

            <DebtPaymentModal
                isOpen={showPaymentModal}
                onClose={() => {
                    setShowPaymentModal(false);
                    setSelectedDebtor(null);
                }}
                customer={selectedDebtor}
                preFilledAmount={selectedDebtor?.total_debt ?? 0}
                allCustomers={!selectedDebtor ? debtors.data : []}
            />
        </AppLayout>
    );
}
