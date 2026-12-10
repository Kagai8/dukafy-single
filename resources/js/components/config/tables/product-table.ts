// resources/js/components/config/tables/product-table.ts
import type { TableColumn, TableRow } from '@/components/complex-table';
import {
    BadgePercent,
    Eye,
    FileSpreadsheet,
    FileText,
    Pencil,
    ScanLine,
    Trash,
} from 'lucide-react';

// Default view stays narrow enough to fit md+ without horizontal scrolling;
// every other field remains available from the "Columns" menu.
const columns: TableColumn[] = [
    {
        label: 'Product',
        key: 'name',
        type: 'identity',
        subKey: 'sku',
        imageKey: 'main_image',
        className: 'min-w-[180px]',
        sortable: true,
    },
    {
        label: 'Category',
        key: 'category',
        className:
            'hidden w-28 max-w-[130px] truncate text-muted-foreground xl:table-cell',
    },
    {
        label: 'Stock',
        key: 'stock_total',
        type: 'stock-level',
        className: 'w-28 text-center',
    },
    {
        label: 'Price',
        key: 'retail_price',
        type: 'currency',
        className: 'w-24 text-right font-semibold text-success',
        sortable: true,
    },
    {
        label: 'Offer',
        key: 'offer.value_label',
        className: 'hidden w-24 text-center text-primary sm:table-cell',
    },
    {
        label: 'Status',
        key: 'is_active',
        type: 'boolean',
        className: 'w-16 text-center',
    },
    {
        label: 'Updated',
        key: 'updated_at',
        type: 'date-time',
        className: 'hidden w-28 text-center xl:table-cell',
        sortable: true,
    },

    // Secondary fields — off by default, shown from the "Columns" menu.
    { label: 'Barcode', key: 'barcode', defaultHidden: true, sortable: true },
    { label: 'Brand', key: 'brand', defaultHidden: true },
    { label: 'Suppliers', key: 'supplier', defaultHidden: true },
    {
        label: 'Unit',
        key: 'unit',
        className: 'hidden w-24 text-muted-foreground md:table-cell',
    },
    {
        label: 'Colors',
        key: 'colors',
        type: 'tag-array',
        defaultHidden: true,
    },
    {
        label: 'Special price',
        key: 'special_price',
        type: 'currency',
        defaultHidden: true,
        sortable: true,
    },
    {
        label: 'Wholesale price',
        key: 'wholesale_price',
        type: 'currency',
        defaultHidden: true,
        sortable: true,
    },
    {
        label: 'Buying price',
        key: 'buying_price',
        type: 'currency',
        defaultHidden: true,
        sortable: true,
    },
    { label: 'Weight', key: 'weight', defaultHidden: true },
    {
        label: 'Purchasable',
        key: 'is_purchasable',
        type: 'boolean',
        defaultHidden: true,
    },
    {
        label: 'Added',
        key: 'created_at',
        type: 'date-time',
        defaultHidden: true,
        sortable: true,
    },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-14',
    },
];

export const ProductTableConfig = {
    columns,
    actions: [
        { label: 'View', icon: Eye, permission: 'view-product' },
        { label: 'Edit', icon: Pencil, permission: 'edit-product' },
        {
            label: 'Serial units',
            icon: ScanLine,
            permission: 'edit-product',
            condition: (row: TableRow) => Boolean(row.tracks_serial),
        },
        {
            label: 'Apply offer',
            icon: BadgePercent,
            permission: 'create-discount',
            condition: (row: TableRow) => row.is_active !== false,
        },
        {
            label: 'Export PDF',
            icon: FileText,
            permission: 'export-pdf-product',
        },
        {
            label: 'Export Excel',
            icon: FileSpreadsheet,
            permission: 'export-excel-product',
        },
        { label: 'Delete', icon: Trash, permission: 'delete-product' },
    ],
};
