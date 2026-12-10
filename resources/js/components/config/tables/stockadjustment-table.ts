import type { ActionConfig, TableColumn } from '@/components/custom-table';
import { FileSpreadsheet, FileText } from 'lucide-react';

const columns: TableColumn[] = [
    {
        label: 'Product',
        key: 'product_name',
        type: 'identity',
        subKey: 'product_sku',
        className: 'w-[150px]',
    },
    {
        label: 'Branch',
        key: 'branch_name',
        className: 'hidden w-[110px] lg:table-cell',
    },
    {
        label: 'Movement',
        key: 'movement_label',
        type: 'badge',
        badgeTones: { 'stock in': 'info', 'stock out': 'warning' },
        className: 'w-[92px] text-center',
    },
    {
        label: 'Qty',
        key: 'quantity_label',
        className: 'w-[64px] text-center',
    },
    {
        label: 'Reason',
        key: 'reason',
        className: 'hidden w-[110px] md:table-cell',
    },
    {
        label: 'After',
        key: 'new_stock',
        className: 'w-[64px] text-center',
    },
    {
        label: 'Adjusted by',
        key: 'adjusted_by',
        className: 'hidden w-[110px] xl:table-cell',
    },
    {
        label: 'When',
        key: 'created_label',
        className: 'hidden w-[92px] text-center xl:table-cell',
    },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-[64px] text-center',
    },
];

const actions: ActionConfig[] = [
    {
        label: 'Export PDF',
        icon: FileText,
        permission: 'access-stock-adjustments',
    },
    {
        label: 'Export Excel',
        icon: FileSpreadsheet,
        permission: 'access-stock-adjustments',
    },
];

export const StockAdjustmentTableConfig = {
    columns,
    actions,
};
