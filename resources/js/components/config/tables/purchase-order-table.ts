/* eslint-disable @typescript-eslint/no-explicit-any */
import {
    Ban,
    Eye,
    FileSpreadsheet,
    FileText,
    Mail,
    PackageCheck,
    Pencil,
    Receipt,
    Send,
    ShieldCheck,
    Trash2,
    Undo2,
} from 'lucide-react';

export const PurchaseOrderTableConfig = {
    moduleName: 'Purchase Orders',

    columns: [
        // 1. IDENTITY
        {
            label: 'PO #',
            key: 'po_number',
            className: 'p-4 border font-bold text-foreground font-mono w-32',
        },

        // 2. CORE INFO
        {
            label: 'Supplier',
            key: 'supplier_name',
            className: 'p-4 border font-medium',
        },
        {
            label: 'Destination',
            key: 'branch_name',
            className: 'p-4 border text-sm text-muted-foreground',
        },

        // 3. DATES
        {
            label: 'Order Date',
            key: 'order_date',
            className: 'p-4 border text-center whitespace-nowrap text-sm',
        },
        {
            label: 'Expected',
            key: 'expected_date',
            className:
                'p-4 border text-center whitespace-nowrap text-xs text-muted-foreground',
            defaultHidden: true,
        },

        // 4. FINANCIALS
        {
            label: 'Total Amount',
            key: 'total_amount',
            type: 'currency',
            className: 'p-4 border text-right font-bold text-success',
        },
        {
            label: 'Delivery Cost',
            key: 'delivery_cost_display',
            className:
                'p-4 border text-right whitespace-nowrap text-sm tabular',
            defaultHidden: true,
        },

        // 5. STATUS
        {
            label: 'Status',
            key: 'status',
            type: 'tag-status', // draft=gray, ordered=blue, received=green, cancelled=red
            className: 'p-4 border text-center font-bold w-28',
        },

        // 6. AUDIT TRAIL (Hidden by default)
        {
            label: 'Created By',
            key: 'created_by',
            className: 'p-4 border text-sm text-muted-foreground',
            defaultHidden: true,
        },
        {
            label: 'Approved By',
            key: 'approved_by',
            className: 'p-4 border text-sm text-muted-foreground',
            defaultHidden: true,
        },
        {
            label: 'Received By',
            key: 'received_by',
            className: 'p-4 border text-sm text-muted-foreground',
            defaultHidden: true,
        },

        // 7. ACTIONS
        {
            label: 'Actions',
            key: 'actions',
            isAction: true,
            isMandatory: true,
            className: 'p-4 border text-center w-48',
        },
    ],

    actions: [
        // 1. VIEW
        {
            label: 'View',
            icon: Eye,
            className:
                'flex items-center gap-1 bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'view-purchase-order',
        },

        // 2. EMAIL TO SUPPLIER (Draft / Ordered, same PDF as print)
        {
            label: 'Email PO',
            icon: Mail,
            className:
                'flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'edit-purchase-order',
            condition: (po: any) =>
                ['draft', 'ordered'].includes(po.status) &&
                (!po.requires_approval || po.status === 'ordered'),
            tooltip: 'Email the purchase order PDF to the supplier.',
        },

        // 3. APPROVE (shop orders awaiting sign-off)
        {
            label: 'Approve',
            icon: ShieldCheck,
            className:
                'flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'approve-purchase-orders',
            condition: (po: any) =>
                po.status === 'pending_approval' && po.can_approve,
            tooltip: 'Approve this shop order and send it to the supplier.',
        },

        // 4. RETURN (reject back to draft with a reason)
        {
            label: 'Return',
            icon: Undo2,
            className:
                'flex items-center gap-1 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'approve-purchase-orders',
            condition: (po: any) =>
                po.status === 'pending_approval' && po.can_approve,
            tooltip: 'Send back to the requester with a reason.',
        },

        // 5. MARK ORDERED (Draft -> Ordered)
        {
            label: 'Mark Ordered',
            icon: Send,
            className:
                'flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'edit-purchase-order',
            conditionKey: 'status',
            conditionValue: 'draft',
            tooltip: 'Send to the supplier. Shop orders go for approval first.',
        },

        // 6. RECEIVE STOCK (Ordered/Partial -> Received)
        {
            label: 'Receive Goods',
            icon: PackageCheck,
            className:
                'flex items-center gap-1 bg-primary hover:bg-primary/90 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'receive-purchase-order',
            condition: (po: any) => ['ordered', 'partial'].includes(po.status),
            tooltip: 'Confirm arrival of goods and update inventory.',
        },

        // 7. DELIVERY COST (Received only)
        {
            label: 'Delivery Cost',
            icon: Receipt,
            className:
                'flex items-center gap-1 bg-slate-600 hover:bg-slate-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'edit-purchase-order',
            conditionKey: 'status',
            conditionValue: 'received',
            tooltip:
                'Record or correct what the supplier charged for delivery.',
        },

        // 8. CANCEL (Draft/Ordered -> Cancelled)
        {
            label: 'Cancel Order',
            icon: Ban,
            className:
                'flex items-center gap-1 bg-gray-600 hover:bg-gray-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150',
            permission: 'edit-purchase-order',
            // Can cancel unless already received or already cancelled
            condition: (po: any) =>
                !['received', 'cancelled'].includes(po.status),
            tooltip: 'Cancel this order.',
        },

        // 9. EDIT (Draft Only)
        {
            label: 'Edit',
            icon: Pencil,
            className:
                'flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150 ms-1',
            permission: 'edit-purchase-order',
            conditionKey: 'status',
            conditionValue: 'draft',
        },

        // 10. DELETE (Draft Only)
        {
            label: 'Delete',
            icon: Trash2,
            className:
                'flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-2 py-1 rounded-lg shadow-sm transition-all duration-150 ms-1',
            permission: 'delete-purchase-order',
            conditionKey: 'status',
            conditionValue: 'draft',
        },

        // 11. EXPORTS
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-purchase-order',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-purchase-order',
        },
    ],
};
