// resources/js/components/config/forms/branch-modal-form.ts
import { CirclePlus } from 'lucide-react';

export const BranchModalFormConfig = {
    title: 'Add a new branch',
    description:
        'A unique code is generated automatically once the branch is saved.',

    fields: [
        {
            id: 'name',
            key: 'name',
            name: 'name',
            label: 'Branch name',
            type: 'text',
            placeholder: 'e.g., Main Street Branch',
            autoFocus: true,
            colSpan: 1,
        },
        {
            id: 'type',
            key: 'type',
            name: 'type',
            label: 'Branch profile',
            type: 'single-select',
            placeholder: 'Select branch profile',
            options: [
                { id: 'retail', name: 'Shop / retail outlet' },
                { id: 'warehouse', name: 'Warehouse / inventory hub' },
                { id: 'office', name: 'Office / HQ' },
                { id: 'online', name: 'Online / fulfilment' },
            ],
            colSpan: 1,
            resetOnChange: {
                retail: {
                    receives_supplier_deliveries: true,
                    sells_to_customers: true,
                    holds_stock: true,
                    warehouse_pack: 'none',
                },
                warehouse: {
                    receives_supplier_deliveries: true,
                    sells_to_customers: false,
                    holds_stock: true,
                },
                office: {
                    receives_supplier_deliveries: false,
                    sells_to_customers: false,
                    holds_stock: false,
                    warehouse_pack: 'none',
                },
                online: {
                    receives_supplier_deliveries: false,
                    sells_to_customers: true,
                    holds_stock: false,
                    warehouse_pack: 'none',
                },
            },
            resetNotice:
                'Abilities were reset to this profile’s defaults. Adjust the switches below if this branch works differently.',
        },
        {
            id: 'receives_supplier_deliveries',
            key: 'receives_supplier_deliveries',
            name: 'receives_supplier_deliveries',
            label: 'Receives stock from suppliers',
            type: 'switch',
            hint: 'Supplier deliveries arrive here. Off means stock reaches this branch by transfer.',
            colSpan: 2,
            onLabel: 'Yes',
            offLabel: 'No',
        },
        {
            id: 'sells_to_customers',
            key: 'sells_to_customers',
            name: 'sells_to_customers',
            label: 'Sells to customers',
            type: 'switch',
            hint: 'Enables POS, invoices, quotations and customer accounts for this branch.',
            colSpan: 2,
            onLabel: 'Yes',
            offLabel: 'No',
        },
        {
            id: 'holds_stock',
            key: 'holds_stock',
            name: 'holds_stock',
            label: 'Holds stock',
            type: 'switch',
            hint: 'Branch keeps inventory. Turn off for offices, drop-ship and online branches that fulfil elsewhere.',
            colSpan: 2,
            onLabel: 'Yes',
            offLabel: 'No',
        },
        {
            id: 'warehouse_pack',
            key: 'warehouse_pack',
            name: 'warehouse_pack',
            label: 'Warehouse workflows',
            type: 'single-select',
            placeholder: 'Select warehouse workflows',
            options: [
                { id: 'none', name: 'None — no warehouse workflows' },
                {
                    id: 'standard',
                    name: 'Standard — receive, store and dispatch',
                },
                {
                    id: 'advanced',
                    name: 'Advanced — bins, counts, docks and tasks',
                },
                {
                    id: 'custom',
                    name: 'Custom — choose the workflows below',
                },
            ],
            hint: 'Shown for warehouses and branches that receive deliveries and hold stock. Branches without a pack do not appear on the warehousing board. Standard covers scheduled dispatch, expected deliveries, stock aging and labels. Advanced adds zones, racks and bins (with putaway and bin capacity), plus cycle counts, dock bookings and team tasks.',
            colSpan: 2,
            visibleWhen: (values: Record<string, unknown>) =>
                values.type === 'warehouse' ||
                (!!values.receives_supplier_deliveries && !!values.holds_stock),
        },
        {
            id: 'warehouse_features',
            key: 'warehouse_features',
            name: 'warehouse_features',
            label: 'Custom workflows',
            type: 'checkbox-map',
            hint: 'Only the workflows you tick are switched on. Bins include putaway and bin capacity.',
            colSpan: 2,
            options: [
                {
                    id: 'expected_deliveries',
                    name: 'Expected deliveries',
                },
                {
                    id: 'scheduled_dispatch',
                    name: 'Scheduled dispatch',
                },
                { id: 'aging_report', name: 'Stock aging' },
                { id: 'stock_labels', name: 'Stock labels' },
                { id: 'dock_slots', name: 'Dock slots' },
                { id: 'bins', name: 'Bins, racks & putaway' },
                { id: 'cycle_counts', name: 'Cycle counts' },
                { id: 'team_tasks', name: 'Team tasks' },
            ],
            visibleWhen: (values: Record<string, unknown>) =>
                values.warehouse_pack === 'custom' &&
                (values.type === 'warehouse' ||
                    (!!values.receives_supplier_deliveries &&
                        !!values.holds_stock)),
        },
        {
            id: 'phone',
            key: 'phone',
            name: 'phone',
            label: 'Contact number',
            type: 'text',
            placeholder: 'e.g., 0712 345 678',
            colSpan: 1,
        },
        {
            id: 'email',
            key: 'email',
            name: 'email',
            label: 'Email address',
            type: 'email',
            placeholder: 'branch@example.com',
            colSpan: 1,
        },
        {
            id: 'town',
            key: 'town',
            name: 'town',
            label: 'Town / City',
            type: 'text',
            placeholder: 'e.g., Westlands, Nairobi',
            colSpan: 1,
        },
        {
            id: 'address',
            key: 'address',
            name: 'address',
            label: 'Physical address',
            type: 'textarea',
            placeholder: 'Street, building, estate',
            rows: 2,
            colSpan: 2,
        },
        {
            id: 'is_active',
            key: 'is_active',
            name: 'is_active',
            label: 'Active branch',
            type: 'switch',
            hint: 'Active branches are available for sales, stock and receipts.',
            colSpan: 2,
        },
    ],

    buttons: [
        { key: 'cancel', label: 'Cancel', type: 'button', variant: 'outline' },
        {
            key: 'submit',
            label: 'Save branch',
            type: 'submit',
            variant: 'default',
            className: 'font-semibold',
        },
    ],

    addButton: {
        id: 'add-branch',
        label: 'Add branch',
        icon: CirclePlus,
        type: 'button',
        variant: 'default',
        className: 'h-9 rounded-[10px] px-4 text-[12.5px] font-semibold',
        permission: 'create-branch',
    },
};
