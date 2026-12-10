import { FileSpreadsheet, FileText } from 'lucide-react';

export const SaleItemTableConfig = {
    moduleName: 'Item Sales',

    columns: [
        {
            label: 'Date',
            key: 'created_at',
            type: 'date-time',
            className:
                'p-4 border text-center whitespace-nowrap text-xs text-muted-foreground',
        },
        {
            label: 'Product',
            key: 'product_name',
            className: 'p-4 border font-bold text-foreground',
        },
        {
            label: 'Price Type',
            key: 'price_category',
            className:
                'p-4 border text-center text-xs font-semibold uppercase text-chart-2',
        },
        {
            label: 'Qty',
            key: 'quantity',
            className: 'p-4 border text-center font-bold',
        },
        {
            label: 'Total',
            key: 'total_price',
            type: 'currency',
            className: 'p-4 border text-right font-mono font-bold text-success',
        },
        {
            label: 'Ref',
            key: 'reference_no',
            className: 'p-4 border text-center font-mono text-xs',
        },
        {
            label: 'Branch',
            key: 'branch_name',
            className: 'p-4 border text-sm text-muted-foreground',
        },
        {
            label: 'Source',
            key: 'source_type',
            className: 'p-4 border text-center text-xs',
        },

        // Actions
        {
            label: 'Actions',
            key: 'actions',
            isAction: true,
            isMandatory: true,
            className: 'p-4 border text-center w-24',
        },
    ],

    actions: [
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-sales',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-sales',
        },
    ],
};
