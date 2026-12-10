/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

import { PosSessionFormConfig } from '@/components/config/forms/pos-session-modal-form';
import { PosSessionTableConfig } from '@/components/config/tables/pos-session-table';

import ComplexTable from '@/components/complex-table';
import { toast } from '@/components/custom-toast';
import FinanceModalForm from '@/components/finance-modal-form';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import Pagination from '@/components/ui/pagination';
import { formatMoney } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import { AlertOctagon, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import { PosSessionRecord } from './PosSessionRecord';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/finance' },
    { title: 'POS Audit', href: '/pos-sessions' },
];

interface PosSession {
    id: number;
    user_name: string;
    branch_name: string;
    start_time: string;
    end_time: string;
    opening_cash: number;
    closing_cash: number;
    cash_difference: number;
    status: string;
    notes: string;
}

interface Stats {
    total_sessions: number;
    open_sessions: number;
    total_discrepancy: number;
    shortage_count: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom: string | null;
    dateTo: string | null;
}

interface IndexProps {
    sessions: {
        data: PosSession[];
        links: any[];
        from: number;
        to: number;
        total: number;
    };
    filters: any;
    totalCount: number;
    filteredCount: number;
    stats: Stats;
}

export default function Index({
    sessions,
    filters,
    totalCount,
    filteredCount,
    stats,
}: IndexProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedSession, setSelectedSession] = useState<PosSession | null>(
        null,
    );

    // Explicit shape so `any`-typed filters don't make FormDataKeys recurse infinitely.
    const filterForm = useForm<FilterProps>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    // Mock form handlers (Read Only)
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setModalOpen(false);
    };

    // --- EXPORT HANDLERS ---
    const handleExportPDF = (session: PosSession) => {
        window.open(route('pos-sessions.export.pdf', session.id), '_blank');
    };

    const handleExportExcel = (session: PosSession) => {
        window.open(route('pos-sessions.export.excel', session.id), '_blank');
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('pos-sessions.bulk-export.pdf', { ids: ids.join(',') }),
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No items selected');
        window.open(
            route('pos-sessions.bulk-export.excel', { ids: ids.join(',') }),
            '_blank',
        );
    };

    // --- VIEW ACTIONS ---
    const handleView = (session: PosSession) => {
        setSelectedSession(session);
        setModalOpen(true);
    };

    const handleCustomAction = (label: string, session: PosSession) => {
        if (label === 'Export Z-Report') handleExportPDF(session);
        if (label === 'Export Excel') handleExportExcel(session);
    };

    // --- FILTERS ---
    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (['search', 'perPage', 'dateFrom', 'dateTo'] as const).forEach(
            (key) => {
                const value = merged[key];
                if (value !== null && value !== undefined && value !== '') {
                    query[key] = String(value);
                }
            },
        );
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'date-range',
            label: 'Sessions starting between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0;

    const drawerValues: FilterValues = {
        dateFrom: filterForm.data.dateFrom || '',
        dateTo: filterForm.data.dateTo || '',
    };

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = new Date();
    monthStart.setDate(1);
    const sessionPresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(route('pos-sessions.index'), buildQuery({ search: value }), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('pos-sessions.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(
            route('pos-sessions.index'),
            buildQuery({ perPage: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterForm.data.search,
            perPage: filterForm.data.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('pos-sessions.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('pos-sessions.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    // Prepare view data
    const viewData = selectedSession
        ? {
              ...selectedSession,
              opening_cash: `KSh ${formatMoney(selectedSession.opening_cash)}`,
              closing_cash: `KSh ${formatMoney(selectedSession.closing_cash)}`,
              cash_difference: `KSh ${formatMoney(selectedSession.cash_difference)}`,
          }
        : {};

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="POS Sessions" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="POS audit log"
                    count={totalCount}
                    description="Review cash drawer activity, open shifts and closing discrepancies for every till."
                />

                <StatStrip>
                    <StatCard
                        label="Total shifts"
                        value={(stats?.total_sessions || 0).toLocaleString()}
                        hint="Sessions recorded"
                        icon={Clock}
                        tone="primary"
                    />
                    <StatCard
                        label="Active now"
                        value={(stats?.open_sessions || 0).toLocaleString()}
                        hint="Tills currently open"
                        icon={CheckCircle}
                        tone="success"
                    />
                    <StatCard
                        label="Total discrepancy"
                        value={`KSh ${formatMoney(stats?.total_discrepancy || 0)}`}
                        hint="Net over/short amount"
                        icon={AlertOctagon}
                        tone={
                            (stats?.total_discrepancy || 0) < 0
                                ? 'danger'
                                : 'neutral'
                        }
                    />
                    <StatCard
                        label="Shortage events"
                        value={(stats?.shortage_count || 0).toLocaleString()}
                        hint="Closed with less cash"
                        icon={AlertTriangle}
                        tone="warning"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Sessions
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by cashier, session ID or branch, then open a
                        session for its cash movement.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search cashier, ID or branch…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <FinanceModalForm
                            key={
                                selectedSession
                                    ? `sess-view-${selectedSession.id}`
                                    : 'sess-view'
                            }
                            title={
                                selectedSession
                                    ? `Session #${selectedSession.id}`
                                    : 'POS session'
                            }
                            description="Cash drawer activity and closing reconciliation for this shift."
                            fields={[]}
                            buttons={PosSessionFormConfig.buttons}
                            data={viewData}
                            setData={() => {}}
                            processing={false}
                            handleSubmit={handleSubmit}
                            errors={{}}
                            open={modalOpen}
                            onOpenChange={setModalOpen}
                            mode="view"
                            extraData={{}}
                            currentUserContext={null}
                            addButton={null}
                        >
                            {selectedSession && (
                                <div className="mt-5 border-t border-border/70 pt-5">
                                    <PosSessionRecord
                                        session={selectedSession}
                                    />
                                </div>
                            )}
                        </FinanceModalForm>
                    }
                >
                    <SavedViews
                        moduleKey="pos-sessions"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={sessionPresets}
                    />
                </ModuleToolbar>

                <ComplexTable
                    moduleName={PosSessionTableConfig.moduleName}
                    columns={PosSessionTableConfig.columns}
                    actions={PosSessionTableConfig.actions}
                    data={sessions.data}
                    from={sessions.from}
                    onView={handleView}
                    onRowClick={handleView}
                    onCustomAction={handleCustomAction}
                    onExportPDF={handleExportPDF}
                    onExportExcel={handleExportExcel}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {sessions.data && sessions.data.length > 0 && (
                    <Pagination
                        products={sessions}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter POS sessions"
                    description="Narrow the audit log by when the shift started."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>
        </AppLayout>
    );
}
