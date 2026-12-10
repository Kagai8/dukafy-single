import { CirclePlus } from 'lucide-react';
// Assuming FieldGroup is imported from the ComplexModalForm component or defined nearby
import { FieldGroup } from '@/components/complex-modal-form';

export const UserModalFormConfig = {
    moduleTitle: 'Manage Users',
    title: 'Create New User',
    description:
        'Provide core user credentials and assign their system role and branch location.',
    addButton: {
        id: 'add-user',
        label: 'Add User',
        className:
            'flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 cursor-pointer',
        icon: CirclePlus,
        type: 'button',
        variant: 'default',
        permission: 'create-user',
    },

    fields: [
        // 1. Core Identity & Credentials
        {
            header: 'Core Details & Authentication',
            columns: 2,
            fields: [
                {
                    id: 'user-name',
                    key: 'name',
                    name: 'name',
                    label: 'Full Name',
                    type: 'text',
                    placeholder: 'Enter user full name',
                    autocomplete: 'name',
                    tabIndex: 1,
                    autoFocus: true,
                    colSpan: 1,
                },
                {
                    id: 'user-email',
                    key: 'email',
                    name: 'email',
                    label: 'Email Address',
                    type: 'email',
                    placeholder: 'Enter unique email address',
                    autocomplete: 'email',
                    tabIndex: 2,
                    colSpan: 1,
                },
                {
                    id: 'user-password',
                    key: 'password',
                    name: 'password',
                    label: 'Password',
                    type: 'password',
                    placeholder: 'Only required for creation or if resetting',
                    autocomplete: 'new-password',
                    tabIndex: 3,
                    colSpan: 1,
                    // Hide password field in edit/view modes (default practice)
                    disabled: (mode) => mode !== 'create',
                },
                {
                    id: 'user-password-confirmation',
                    key: 'password_confirmation',
                    name: 'password_confirmation',
                    label: 'Confirm Password',
                    type: 'password',
                    placeholder: 'Confirm new password',
                    autocomplete: 'new-password',
                    tabIndex: 4,
                    colSpan: 1,
                    // Hide password confirmation field in edit/view modes
                    disabled: (mode) => mode !== 'create',
                },
            ],
        },

        // 2. Organization & Authorization
        {
            header: 'Role and Location',
            columns: 2,
            fields: [
                {
                    id: 'user-role',
                    key: 'role_id',
                    name: 'role_id',
                    label: 'Assigned Role *',
                    type: 'single-select',
                    optionsSource: 'roles', // Will fetch roles from the API
                    placeholder: 'Select User Role',
                    tabIndex: 5,
                    colSpan: 1,
                    // 🛑 SECURITY: Prevent changing the role of the Super Admin (ID 1)
                    disabled: (mode, data) => mode === 'edit' && data?.id === 1,
                },
                {
                    id: 'user-branch',
                    key: 'branch_id',
                    name: 'branch_id',
                    label: 'Assigned Branch *',
                    type: 'single-select',
                    optionsSource: 'branches', // Will fetch branches from the API
                    placeholder: 'Select Default Branch',
                    tabIndex: 6,
                    colSpan: 1,
                    // 🛑 SECURITY: Prevent changing the branch of the Super Admin (ID 1)
                    disabled: (mode, data) => mode === 'edit' && data?.id === 1,
                },
            ],
        },

        // 3. Warehousing console (shown only while a warehouse branch exists)
        {
            header: 'Warehousing',
            columns: 1,
            fields: [
                {
                    id: 'user-warehouse-console',
                    key: 'warehouse_console',
                    name: 'warehouse_console',
                    label: 'Works in Warehousing',
                    type: 'checkbox',
                    tabIndex: 7,
                    colSpan: 1,
                    placeholder:
                        'This user works from the Warehousing board. Stock Transfers and Transfer Items leave their sidebar, and those screens redirect into the board. If their branch runs no warehousing, the board will not appear for them.',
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
            label: 'Save User',
            variant: 'default',
            className: 'cursor-pointer bg-primary hover:bg-primary/90',
        },
    ],
};
