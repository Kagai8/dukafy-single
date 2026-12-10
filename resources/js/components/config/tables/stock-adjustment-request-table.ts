import type { ActionConfig, TableColumn } from '@/components/custom-table';
import {
    CheckCircle2,
    FileSpreadsheet,
    FileText,
    Pencil,
    Send,
    Trash2,
    XCircle,
} from 'lucide-react';

const isDraftOwn = (row: { status?: string; is_requester?: boolean }) =>
    row.status === 'draft' && row.is_requester === true;

const columns: TableColumn[] = [
    {
        label: 'Product',
        key: 'product_name',
        type: 'identity',
        subKey: 'product_sku',
        className: 'w-[140px]',
    },
    {
        label: 'Branch',
        key: 'branch_name',
        className: 'w-[104px]',
    },
    {
        label: 'Movement',
        key: 'movement_label',
        type: 'badge',
        badgeTones: { 'stock in': 'info', 'stock out': 'warning' },
        className: 'w-[92px] text-center',
    },
    {
        label: 'Qty',
        key: 'quantity_label',
        className: 'w-[66px] text-center',
    },
    {
        label: 'Status',
        key: 'status_label',
        type: 'status',
        badgeTones: {
            draft: 'neutral',
            'pending approval': 'warning',
            approved: 'success',
            rejected: 'danger',
        },
        className: 'w-[124px] text-center',
    },
    {
        label: 'Requested',
        key: 'requested_short',
        className:
            'hidden w-[94px] text-center text-muted-foreground xl:table-cell',
    },
    {
        label: 'Actions',
        key: 'actions',
        isAction: true,
        className: 'w-[64px] text-center',
    },
];

const actions: ActionConfig[] = [
    {
        label: 'Submit for approval',
        icon: Send,
        permission: 'edit-stock-adjustment-request',
        visible: isDraftOwn,
    },
    {
        label: 'Edit',
        icon: Pencil,
        permission: 'edit-stock-adjustment-request',
        visible: isDraftOwn,
    },
    {
        label: 'Delete',
        icon: Trash2,
        permission: 'delete-stock-adjustment-request',
        visible: isDraftOwn,
    },
    {
        label: 'Approve',
        icon: CheckCircle2,
        permission: 'approve-stock-adjustment-request',
        visible: (row) => row.status === 'pending_approval',
    },
    {
        label: 'Reject',
        icon: XCircle,
        permission: 'approve-stock-adjustment-request',
        visible: (row) => row.status === 'pending_approval',
    },
    {
        label: 'Export PDF',
        icon: FileText,
        permission: 'export-pdf-stock-adjustment-request',
        visible: (row) => row.status === 'approved',
    },
    {
        label: 'Export Excel',
        icon: FileSpreadsheet,
        permission: 'export-excel-stock-adjustment-request',
        visible: (row) => row.status === 'approved',
    },
];

export const StockAdjustmentRequestsTableConfig = {
    columns,
    actions,
};
