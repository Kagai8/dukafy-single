// resources/js/components/config/forms/stock-modal-form.ts
import type {
    ButtonProps,
    FieldProps,
} from '@/components/simple-custom-modal-form';

const fields: FieldProps[] = [
    {
        id: 'stock-product',
        key: 'stock-product',
        name: 'name',
        label: 'Product',
        type: 'hidden',
    },
    {
        id: 'stock-branch',
        key: 'stock-branch',
        name: 'branch_name',
        label: 'Branch',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'stock-current',
        key: 'stock-current',
        name: 'current_stock',
        label: 'Current stock',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'stock-status',
        key: 'stock-status',
        name: 'status',
        label: 'Status',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'stock-reorder-level',
        key: 'stock-reorder-level',
        name: 'reorder_level',
        label: 'Reorder level (units)',
        type: 'number',
        min: 0,
        step: 0.001,
        placeholder: '0',
        hint: 'Flag this line for replenishment when stock drops to or below this level.',
        tabIndex: 1,
        autoFocus: true,
        colSpan: 1,
    },
    {
        id: 'stock-reorder-quantity',
        key: 'stock-reorder-quantity',
        name: 'reorder_quantity',
        label: 'Order quantity (units)',
        type: 'number',
        min: 0,
        step: 0.001,
        placeholder: '0',
        hint: 'The batch size to bring in each time this line is replenished.',
        tabIndex: 2,
        colSpan: 1,
    },
    {
        id: 'stock-updated',
        key: 'stock-updated',
        name: 'updated_at',
        label: 'Last updated',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'stock-id',
        key: 'stock-id',
        name: 'id',
        label: 'ID',
        type: 'hidden',
    },
];

const buttons: ButtonProps[] = [
    {
        key: 'cancel',
        type: 'button',
        label: 'Cancel',
        variant: 'ghost',
    },
    {
        key: 'submit',
        type: 'submit',
        label: 'Save policy',
        variant: 'default',
    },
];

export const StockModalFormConfig = {
    title: 'Update reorder policy',
    description:
        'Set the level that triggers a reorder alert and the quantity to bring in. Changes apply to this product at this branch only.',
    entityLabel: 'Stock line',
    fields,
    buttons,
};
