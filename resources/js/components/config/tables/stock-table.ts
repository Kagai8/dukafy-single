// resources/js/components/config/tables/stock-table.ts
import type { ActionConfig, TableColumn } from '@/components/custom-table';
import {
    FileSpreadsheet,
    FileText,
    History,
    PackagePlus,
    Pencil,
} from 'lucide-react';

// Fixed widths keep the table inside md+ without a horizontal scrollbar; the
// date is the only column held back until xl, where there is room for it.
const columns: TableColumn[] = [
    {
        label: 'Product',
        key: 'product_name',
        type: 'identity',
        subKey: 'product_sku',
        className: 'w-[130px]',
    },
    {
        label: 'Branch',
        key: 'branch_name',
        subKey: 'branch_code',
        className: 'w-[82px]',
    },
    {
        label: 'Stock',
        key: 'current_stock_label',
        className: 'w-[72px] text-center',
    },
    {
        label: 'Status',
        key: 'stock_status',
        type: 'status',
        className: 'w-[116px] text-center',
    },
    {
        label: 'Reorder at',
        key: 'reorder_level_label',
        className: 'w-[94px] text-center',
    },
    {
        label: 'Order qty',
        key: 'reorder_quantity_label',
        className: 'w-[90px] text-center',
    },
    {
        label: 'Updated',
        key: 'updated_short',
        className:
            'hidden w-[92px] text-center text-muted-foreground xl:table-cell',
    },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-[76px] text-center',
    },
];

const actions: ActionConfig[] = [
    {
        label: 'Restock',
        icon: PackagePlus,
    },
    {
        label: 'Edit',
        icon: Pencil,
        permission: 'edit-stock-policy',
    },
    {
        label: 'History',
        icon: History,
        permission: 'access-stock-adjustments',
    },
    {
        label: 'Export PDF',
        icon: FileText,
        permission: 'export-stock-list',
    },
    {
        label: 'Export Excel',
        icon: FileSpreadsheet,
        permission: 'export-stock-list',
    },
];

export const StockTableConfig = {
    columns,
    actions,
};
