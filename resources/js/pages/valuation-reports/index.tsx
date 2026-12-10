/* eslint-disable @typescript-eslint/no-explicit-any */
import { BiReportPage } from '@/components/bi-report-page';
import {
    INVENTORY_MODES,
    MODE_REGISTRY,
} from '@/components/config/mode-registry/mode-registry';
import { toast } from '@/components/custom-toast';
import { type BreadcrumbItem } from '@/types';
import { router } from '@inertiajs/react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/stocks' },
    { title: 'BI reporting hub', href: '/valuation-reports' },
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
    const validTabs = INVENTORY_MODES.map((mode) => mode.id);
    const currentTab = validTabs.includes(filters.tab)
        ? filters.tab
        : 'valuation';
    const activeMode = MODE_REGISTRY[currentTab];

    const handleCustomAction = (label: string, row: any) => {
        switch (label) {
            case 'View Product': {
                const query =
                    row.product?.sku || row.sku || row.product?.name || '';
                router.get(
                    query
                        ? `/products?search=${encodeURIComponent(query)}`
                        : '/products',
                );
                break;
            }
            default:
                toast.info(`Action "${label}" triggered.`);
        }
    };

    return (
        <BiReportPage
            headTitle={`Inventory BI — ${activeMode.title}`}
            description="Stock value, movement, adjustments and low-stock exposure across your branches."
            breadcrumbs={breadcrumbs}
            baseRoute="valuation-reports.index"
            modes={INVENTORY_MODES}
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
