import { AlertCircle } from 'lucide-react';

export const AdjustmentTableConfig = {
    moduleName: 'Stock Adjustments',

    columns: [
        {
            label: 'Date',
            key: 'created_at',
            type: 'date-time',
            className: 'p-4 border text-center',
        },
        {
            label: 'Product',
            key: 'product_name', // Matches joined product name
            className: 'p-4 border font-bold',
        },
        {
            label: 'Branch',
            key: 'branch_name', // Matches joined branch name
            className: 'p-4 border',
        },
        {
            label: 'Reason',
            key: 'reason_name', // Maps to the adjustment reason name
            type: 'tag-status',
            className: 'p-4 border text-center font-bold',
        },
        {
            label: 'Before',
            key: 'old_stock', // From your StockAdjustment Model
            className: 'p-4 border text-center text-muted-foreground',
        },
        {
            label: 'Qty Adj',
            key: 'adjusted_qty', // Matches the Controller alias
            className: 'p-4 border text-center text-destructive font-bold',
            isTotalable: true,
        },
        {
            label: 'After',
            key: 'new_stock', // From your StockAdjustment Model
            className: 'p-4 border text-center text-success',
        },
        {
            label: 'Loss/Gain Value',
            key: 'value_impact',
            type: 'currency',
            className: 'p-4 border text-right font-semibold',
            isTotalable: true,
        },
        {
            label: 'Notes',
            key: 'notes',
            className: 'p-4 border text-sm text-muted-foreground italic',
            defaultHidden: true,
        },
    ],

    actions: [
        {
            label: 'View Audit',
            icon: AlertCircle,
            className:
                'bg-primary hover:bg-primary/90 text-white p-2 rounded-lg',
            permission: 'view-adjustment-audit',
        },
    ],
};
