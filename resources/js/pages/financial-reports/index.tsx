/* eslint-disable @typescript-eslint/no-explicit-any */
import { BiReportPage } from '@/components/bi-report-page';
import {
    FINANCE_MODES,
    MODE_REGISTRY,
} from '@/components/config/mode-registry/mode-registry';
import { toast } from '@/components/custom-toast';
import { type BreadcrumbItem } from '@/types';
import { router } from '@inertiajs/react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Finance', href: '/financial-reports' },
    { title: 'Intelligence hub', href: '/financial-reports' },
];

interface IndexProps {
    reportData: {
        data: any[];
        links: any[];
        from: number;
        to: number;
        total: number;
        current_page: number;
    };
    stats: Record<string, number>;
    lookups: any;
    filters: any;
}

export default function Index({
    reportData,
    stats,
    lookups,
    filters,
}: IndexProps) {
    const validTabs = FINANCE_MODES.map((mode) => mode.id);
    const currentTab = validTabs.includes(filters.tab)
        ? filters.tab
        : 'profit_loss';
    const activeMode = MODE_REGISTRY[currentTab];

    const handleCustomAction = (label: string, row: any) => {
        switch (label) {
            case 'View Sale':
                router.get(`/sales/${row.sale_id || row.id}`);
                break;
            case 'View Customer':
                router.get(`/customers?search=${row.customer_name ?? ''}`);
                break;
            default:
                toast.info(`Action "${label}" triggered.`);
        }
    };

    return (
        <BiReportPage
            headTitle={`Financial intelligence — ${activeMode.title}`}
            description="Margin, tax, payment splits and receivables across every branch — filter, compare and export."
            breadcrumbs={breadcrumbs}
            baseRoute="financial-reports.index"
            modes={FINANCE_MODES}
            activeModeId={currentTab}
            activeMode={activeMode}
            reportData={reportData}
            stats={stats}
            lookups={lookups}
            filters={filters}
            onCustomAction={handleCustomAction}
        />
    );
}
