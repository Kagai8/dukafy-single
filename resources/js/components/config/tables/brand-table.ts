// resources/js/config/tables/brand-table.ts
import { Eye, FileSpreadsheet, FileText, Pencil, Trash } from 'lucide-react';

export const BrandTableConfig = {
    columns: [
        {
            label: 'Brand',
            key: 'name',
            type: 'identity',
            imageKey: 'logo',
            subKey: 'slug',
            className: 'min-w-[200px]',
            sortable: true,
        },
        {
            label: 'Products',
            key: 'products_count',
            className: 'text-center tabular',
            sortable: true,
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
            permission: 'view-brand',
        },
        {
            label: 'Edit',
            icon: Pencil,
            permission: 'edit-brand',
        },
        {
            label: 'Delete',
            icon: Trash,
            permission: 'delete-brand',
        },
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-brand',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-brand',
        },
    ],
};
