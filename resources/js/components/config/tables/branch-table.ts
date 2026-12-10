// resources/js/components/config/tables/branch-table.ts
import type { TableColumn } from '@/components/custom-table';
import { Eye, FileSpreadsheet, FileText, Pencil, Trash } from 'lucide-react';

const columns: TableColumn[] = [
    {
        label: 'Branch',
        key: 'name',
        type: 'identity',
        subKey: 'code',
        badgeKey: 'type',
        badgeTones: {
            retail: 'success',
            warehouse: 'info',
            office: 'warning',
            online: 'neutral',
        },
        className: 'min-w-[180px]',
    },
    {
        label: 'Location',
        key: 'location',
        className:
            'hidden max-w-[200px] break-words text-muted-foreground xl:table-cell',
    },
    {
        label: 'Team',
        key: 'users_count',
        className: 'w-16 text-center tabular',
    },
    {
        label: 'Items',
        key: 'stocks_count',
        className: 'w-20 text-center tabular',
    },
    {
        label: 'Abilities',
        key: 'abilities',
        type: 'flags',
        className: 'w-[120px]',
        flags: [
            {
                key: 'sells_to_customers',
                label: 'Sells',
                offLabel: 'No sales',
                tone: 'success',
            },
            {
                key: 'receives_supplier_deliveries',
                label: 'Receives',
                offLabel: 'Transfer',
                tone: 'info',
            },
            {
                key: 'holds_stock',
                label: 'Stock',
                offLabel: 'No stock',
                tone: 'warning',
            },
        ],
    },
    {
        label: 'Machinery',
        key: 'warehouse_pack_label',
        type: 'badge',
        badgeTones: {
            none: 'neutral',
            standard: 'info',
            advanced: 'success',
            custom: 'warning',
        },
        className: 'hidden w-24 text-center xl:table-cell',
    },
    {
        label: 'Status',
        key: 'is_active',
        type: 'status',
        badgeTones: {
            active: 'success',
            inactive: 'warning',
        },
        className: 'w-[88px]',
    },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-14',
    },
];

export const BranchTableConfig = {
    columns,
    actions: [
        { label: 'View', icon: Eye, permission: 'view-branch' },
        { label: 'Edit', icon: Pencil, permission: 'edit-branch' },
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-pdf-branch',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-excel-branch',
        },
        { label: 'Delete', icon: Trash, permission: 'delete-branch' },
    ],
};
