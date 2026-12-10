// resources/js/components/config/tables/category-table.ts
import { Eye, FileSpreadsheet, FileText, Pencil, Trash } from 'lucide-react';

export const CategoryTableConfig = {
    columns: [
        {
            label: 'Category',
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
            permission: 'view-category',
        },
        {
            label: 'Edit',
            icon: Pencil,
            permission: 'edit-category',
        },
        {
            label: 'Delete',
            icon: Trash,
            permission: 'delete-category',
        },
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-category',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-category',
        },
    ],
};
