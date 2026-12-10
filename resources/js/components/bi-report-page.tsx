/* eslint-disable @typescript-eslint/no-explicit-any */
import { FilterGrid } from '@/components/filter-grid';
import { ModeNavigator } from '@/components/mode-navigator';
import { PageHeader } from '@/components/page-header';
import { ReportTable } from '@/components/report-table';
import { StatsGrid } from '@/components/stats-grid';
import Pagination from '@/components/ui/pagination';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { route } from 'ziggy-js';

interface BiReportPageProps {
    headTitle: string;
    description: string;
    breadcrumbs: BreadcrumbItem[];
    baseRoute: string;
    modes: Array<{ id: string; label: string; icon: string }>;
    activeModeId: string;
    activeMode: any;
    reportData: any;
    stats: Record<string, number>;
    lookups: any;
    filters: any;
    onCustomAction: (label: string, row: any) => void;
}

export function BiReportPage({
    headTitle,
    description,
    breadcrumbs,
    baseRoute,
    modes,
    activeModeId,
    activeMode,
    reportData,
    stats,
    lookups,
    filters,
    onCustomAction,
}: BiReportPageProps) {
    const go = (query: any) =>
        router.get(
            route(baseRoute),
            { ...filters, ...query, tab: activeModeId },
            { preserveState: true, preserveScroll: true },
        );

    const handleSort = (key: string, direction: 'asc' | 'desc') =>
        go({ sort: key, direction });

    const handleSearch = (value: string) => go({ search: value, page: 1 });

    const handleExport = (format: 'pdf' | 'excel') => {
        const url = route(activeMode.exportRoute || `${baseRoute}.export`, {
            ...filters,
            format,
            tab: activeModeId,
        }).toString();

        window.open(url, '_blank');
    };

    const rows = Array.isArray(reportData)
        ? reportData
        : (reportData?.data ?? []);
    const total = Array.isArray(reportData)
        ? rows.length
        : (reportData?.total ?? 0);
    const from = Array.isArray(reportData) ? 1 : (reportData?.from ?? 1);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={headTitle} />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title={activeMode.title}
                    count={total}
                    countLabel="rows"
                    description={description}
                />

                <ModeNavigator
                    modes={modes}
                    activeMode={activeModeId}
                    filters={filters}
                    routeName={baseRoute}
                />

                <StatsGrid config={activeMode.stats} data={stats} />

                <FilterGrid
                    lookups={lookups}
                    filters={filters}
                    config={activeMode.filters}
                    routeName={baseRoute}
                />

                <ReportTable
                    moduleName={activeMode.title}
                    columns={activeMode.columns}
                    actions={activeMode.actions || []}
                    data={rows}
                    from={from}
                    onSort={handleSort}
                    onExportPDF={() => handleExport('pdf')}
                    onExportExcel={() => handleExport('excel')}
                    onCustomAction={onCustomAction}
                    searchValue={filters?.search || ''}
                    onSearch={handleSearch}
                    searchPlaceholder={activeMode.searchPlaceholder}
                    footer={
                        total > 0 && !Array.isArray(reportData) ? (
                            <Pagination
                                products={reportData}
                                perPage={filters.perPage || '10'}
                                onPerPageChange={(value) =>
                                    go({ perPage: value, page: 1 })
                                }
                                totalCount={total}
                                filteredCount={rows.length}
                                search={filters.search || ''}
                                embedded
                            />
                        ) : null
                    }
                />
            </div>
        </AppLayout>
    );
}

export default BiReportPage;
