import type { FieldProps } from '@/components/simple-custom-modal-form';

const fields: FieldProps[] = [
    { id: 'history-id', key: 'id', name: 'id', label: 'ID', type: 'hidden' },
    {
        id: 'history-product',
        key: 'product_name',
        name: 'product_name',
        label: 'Product',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-branch',
        key: 'branch_name',
        name: 'branch_name',
        label: 'Branch',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-movement',
        key: 'movement_label',
        name: 'movement_label',
        label: 'Movement',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-quantity',
        key: 'quantity_label',
        name: 'quantity_label',
        label: 'Quantity',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-reason',
        key: 'reason',
        name: 'reason',
        label: 'Reason',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-before',
        key: 'old_stock',
        name: 'old_stock',
        label: 'Stock before',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-after',
        key: 'new_stock',
        name: 'new_stock',
        label: 'Stock after',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-user',
        key: 'adjusted_by',
        name: 'adjusted_by',
        label: 'Adjusted by',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-when',
        key: 'created_label',
        name: 'created_label',
        label: 'Adjusted at',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'history-notes',
        key: 'notes',
        name: 'notes',
        label: 'Notes',
        type: 'textarea',
        viewOnly: true,
        colSpan: 2,
    },
];

export const StockAdjustmentHistoryConfig = {
    title: 'Stock adjustment',
    description:
        'Manual stock corrections only. Bin moves and cycle-count variances live in Warehousing history.',
    entityLabel: 'Adjustment',
    fields,
};
