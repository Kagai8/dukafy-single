// resources/js/config/forms/stock-transfer-form.ts
import { ArrowLeftRight } from 'lucide-react';

// Re-export the new FieldGroup interface for use in the component
export interface FieldGroup {
    header: string;
    fields: Array<{
        id: string;
        key: string;
        name: string;
        label: string;
        type:
            | 'text'
            | 'number'
            | 'email'
            | 'password'
            | 'textarea'
            | 'file'
            | 'multi-file'
            | 'single-select'
            | 'multi-select'
            | 'checkbox'
            | 'tag-input'
            | 'hidden'
            | 'date';
        placeholder?: string;
        autocomplete?: string;
        tabIndex?: number;
        autoFocus?: boolean;
        rows?: number;
        accept?: string;
        className?: string;
        optionsSource?: string;
        colSpan?: number;
        hint?: string;
        disabled?: boolean | ((mode: 'create' | 'view' | 'edit') => boolean);
    }>;
    columns: number;
}

export const StockTransferFormConfig = {
    moduleTitle: 'Stock Management',
    title: 'New stock transfer',
    description:
        'Pick the two branches, add the products and save it as a draft. The reference is issued automatically.',
    addButton: {
        id: 'add-transfer',
        label: 'New transfer',
        className:
            'flex items-center gap-2 bg-primary text-primary-foreground rounded-lg px-4 py-2 hover:bg-primary/90 cursor-pointer',
        icon: ArrowLeftRight,
        type: 'button',
        variant: 'default',
        permission: 'create-stock-transfer',
    },

    fields: [
        {
            header: 'Route',
            columns: 3,
            fields: [
                {
                    id: 'transfer-source',
                    key: 'source_branch_id',
                    name: 'source_branch_id',
                    label: 'From branch *',
                    type: 'single-select',
                    optionsSource: 'branches',
                    placeholder: 'Select the branch sending stock',
                    tabIndex: 1,
                    autoFocus: true,
                    colSpan: 1,
                    hint: 'Stock leaves this branch when the transfer is sent.',
                    disabled: (
                        mode: 'create' | 'view' | 'edit',
                        userContext?: { is_global_user?: boolean } | null,
                    ) => {
                        const isGlobalUser =
                            userContext?.is_global_user ?? false;

                        return mode === 'create' && !isGlobalUser;
                    },
                },
                {
                    id: 'transfer-destination',
                    key: 'destination_branch_id',
                    name: 'destination_branch_id',
                    label: 'To branch *',
                    type: 'single-select',
                    optionsSource: 'branches',
                    placeholder: 'Select the branch receiving stock',
                    tabIndex: 2,
                    colSpan: 1,
                    hint: 'Must be different from the sending branch.',
                },
                {
                    id: 'transfer-date',
                    key: 'transfer_date',
                    name: 'transfer_date',
                    label: 'Transfer date *',
                    type: 'date',
                    placeholder: 'Select transfer date',
                    tabIndex: 3,
                    colSpan: 1,
                },
            ],
        },
        {
            header: 'Notes',
            columns: 1,
            fields: [
                {
                    id: 'transfer-notes',
                    key: 'notes',
                    name: 'notes',
                    label: 'Notes for the receiving branch',
                    type: 'textarea',
                    placeholder:
                        'Optional — handling instructions, packing notes or anything the receiver should know.',
                    tabIndex: 4,
                    rows: 3,
                    colSpan: 1,
                },
            ],
        },
    ] as FieldGroup[],

    buttons: [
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
            label: 'Save as draft',
            variant: 'default',
            className: 'cursor-pointer bg-primary hover:bg-primary/90',
        },
    ],
};
