import { Eye, FileSpreadsheet, FileText, Pencil, Trash } from 'lucide-react';

export const AdjustmentReasonTableConfig = {
    columns: [
        {
            label: 'Reason',
            key: 'name',
            className: 'min-w-[200px]',
            sortable: true,
        },
        {
            label: 'Description',
            key: 'description',
            className: 'min-w-[240px]',
        },
        {
            label: 'Status',
            key: 'is_active',
            type: 'boolean',
            className: 'text-center',
        },
        {
            label: 'Created',
            key: 'created_at',
            type: 'date',
            className: 'text-center',
            sortable: true,
        },
        {
            label: 'Actions',
            key: 'actions',
            isAction: true,
        },
    ],
    actions: [
        {
            label: 'View',
            icon: Eye,
            permission: 'view-adjustment-reason',
        },
        {
            label: 'Edit',
            icon: Pencil,
            permission: 'edit-adjustment-reason',
        },
        {
            label: 'Delete',
            icon: Trash,
            permission: 'delete-adjustment-reason',
        },
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-adjustmentreason',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-adjustmentreason',
        },
    ],
};
