import { PlusCircle } from 'lucide-react';

import type {
    AddButtonProps,
    ButtonProps,
    FieldProps,
} from '@/components/simple-custom-modal-form';

const fields: FieldProps[] = [
    { id: 'adjustment-id', key: 'id', name: 'id', label: 'ID', type: 'hidden' },
    {
        id: 'adjustment-name',
        key: 'name',
        name: 'name',
        label: 'Product',
        type: 'hidden',
    },
    {
        id: 'adjustment-branch',
        key: 'branch_id',
        name: 'branch_id',
        label: 'Branch *',
        type: 'single-select',
        optionsSource: 'branches',
        placeholder: 'Select branch',
        autoFocus: true,
    },
    {
        id: 'adjustment-product',
        key: 'product_id',
        name: 'product_id',
        label: 'Product *',
        type: 'single-select',
        optionsSource: 'products',
        placeholder: 'Select product',
    },
    {
        id: 'current-stock-display',
        key: 'current_stock_display',
        name: 'current_stock_display',
        label: 'Current stock on hand',
        type: 'text',
        readOnly: true,
        hint: 'Stock already at the selected branch. Read-only.',
    },
    {
        id: 'adjustment-reason',
        key: 'adjustment_reason_id',
        name: 'adjustment_reason_id',
        label: 'Adjustment reason *',
        type: 'single-select',
        optionsSource: 'adjustmentReasons',
        placeholder: 'Select reason',
    },
    {
        id: 'adjustment-quantity',
        key: 'quantity',
        name: 'quantity',
        label: 'Quantity *',
        type: 'number',
        step: 0.001,
        placeholder: 'e.g. 10 or -4',
        hint: 'Positive adds stock, negative removes it.',
    },
    {
        id: 'adjustment-notes',
        key: 'notes',
        name: 'notes',
        label: 'Internal notes',
        type: 'textarea',
        placeholder: 'e.g. spoilage, theft, miscount',
        rows: 3,
        colSpan: 2,
    },
    {
        id: 'audit-requester',
        key: 'requester_name',
        name: 'requester_name',
        label: 'Requested by',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'audit-requested-at',
        key: 'requested_at',
        name: 'requested_at',
        label: 'Requested at',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'audit-status',
        key: 'status_label',
        name: 'status_label',
        label: 'Status',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'audit-movement',
        key: 'movement_label',
        name: 'movement_label',
        label: 'Movement',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'audit-decided-by',
        key: 'approver_name',
        name: 'approver_name',
        label: 'Decided by',
        type: 'text',
        viewOnly: true,
    },
    {
        id: 'audit-decided-at',
        key: 'approved_at',
        name: 'approved_at',
        label: 'Decided at',
        type: 'text',
        viewOnly: true,
    },
];

const buttons: ButtonProps[] = [
    {
        key: 'cancel',
        type: 'button',
        label: 'Cancel',
        variant: 'ghost',
        className: 'cursor-pointer',
    },
    {
        key: 'submit',
        type: 'submit',
        label: 'Save draft',
        variant: 'default',
        className: 'cursor-pointer bg-primary hover:bg-primary/90',
    },
];

const addButton: AddButtonProps = {
    id: 'add-adjustment-request',
    label: 'Request stock adjustment',
    className:
        'flex items-center gap-2 bg-primary text-primary-foreground rounded-lg px-4 py-2 hover:bg-primary/90 cursor-pointer',
    icon: PlusCircle,
    type: 'button',
    variant: 'default',
    permission: 'create-stock-adjustment-request',
};

export const StockAdjustmentRequestFormConfig = {
    title: 'Request stock adjustment',
    editTitle: 'Edit draft request',
    description:
        'Saved as a draft first. Stock only moves after a manager approves the submitted request.',
    entityLabel: 'Adjustment request',
    fields,
    buttons,
    addButton,
};
