/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { route } from 'ziggy-js';

import { StockAdjustmentRequestFormConfig } from '@/components/config/forms/stock-adjustment-request-modal-form';
import { StockAdjustmentRequestsTableConfig } from '@/components/config/tables/stock-adjustment-request-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import CustomTable from '@/components/custom-table';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import SimpleModalForm from '@/components/simple-custom-modal-form';
import { Button } from '@/components/ui/button';
import Pagination from '@/components/ui/pagination';
import { type BreadcrumbItem } from '@/types';
import { hasPermission } from '@/utilis/authorization';
import { CheckCircle2, ClipboardCheck, Send, XCircle } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Adjustment Requests', href: '/stock-adjustment-requests' },
];

const STATUS_LABELS: Record<StockAdjustmentRequest['status'], string> = {
    draft: 'Draft',
    pending_approval: 'Pending approval',
    approved: 'Approved',
    rejected: 'Rejected',
};

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface StockAdjustmentRequest {
    id: number;
    status: 'draft' | 'pending_approval' | 'approved' | 'rejected';
    type: 'in' | 'out';
    quantity: number;
    notes: string | null;
    requested_at: string;
    approved_at: string | null;
    is_requester: boolean;

    product: { id: number; name: string; sku: string };
    branch: { id: number; name: string };
    requester: { name: string };
    approver: { name: string } | null;
    reason: { id: number; name: string };
}

interface TableAdjustmentRequest extends StockAdjustmentRequest {
    product_name: string;
    product_sku: string;
    branch_name: string;
    movement_label: string;
    status_label: string;
    quantity_label: string;
    requested_short: string;
}

interface UserContext {
    branch_id: number | null;
    is_global_user: boolean;
}

interface StockAdjustmentRequestForm {
    branch_id: string;
    product_id: string;
    adjustment_reason_id: string;
    quantity: number;
    notes: string;
    current_stock_display: string;
    name: string;
    _method?: 'PUT';
    [key: string]: any;
}

interface StockAdjustmentRequestPagination {
    data: StockAdjustmentRequest[];
    links: LinkProps[];
    from: number;
    to: number;
    total: number;
}

interface FilterProps {
    search: string;
    perPage: string;
    dateFrom?: string | null;
    dateTo?: string | null;
    status?: string;
    type?: string;
}

type LookupData = {
    branches: Array<{ id: number; name: string }>;
    products: Array<{ id: number; name: string; sku: string }>;
    adjustmentReasons: Array<{ id: number; name: string }>;
    productStocksArray: Record<string, Record<string, number>>;
};

interface IndexProps {
    requests: StockAdjustmentRequestPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    [key: string]: any;
}

type ConfirmKind = 'submit' | 'approve' | 'reject';

const formatQty = (value: number) =>
    Number(value ?? 0).toLocaleString('en-KE', {
        maximumFractionDigits: 3,
    });

const formatDateTime = (value: string | null) => {
    if (!value) return '—';
    const date = new Date(value.replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleString('en-KE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const shortDate = (value: string | null) => {
    if (!value) return '—';
    const date = new Date(value.replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleDateString('en-KE', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
    });
};

const movementOf = (type: 'in' | 'out') =>
    type === 'in' ? 'Stock in' : 'Stock out';

export default function Index({
    requests,
    filters,
    totalCount,
    filteredCount,
    lookupData,
}: IndexProps) {
    const { inventoryConfig, auth } = usePage<{
        inventoryConfig?: { userContext: UserContext | null };
        auth?: { permissions?: string[] };
    }>().props;
    const currentUserContext = inventoryConfig?.userContext || null;
    const permissions = auth?.permissions ?? [];
    const canApprove = hasPermission(permissions, [
        'approve-stock-adjustment-request',
    ]);

    const defaultBranchId =
        currentUserContext && !currentUserContext.is_global_user
            ? String(currentUserContext.branch_id)
            : '';

    const initialRequestData: StockAdjustmentRequestForm = {
        branch_id: defaultBranchId,
        product_id: '',
        adjustment_reason_id: '',
        quantity: 0,
        notes: '',
        current_stock_display: '---',
        name: '',
    };

    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedRequest, setSelectedRequest] =
        useState<StockAdjustmentRequest | null>(null);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [requestToDelete, setRequestToDelete] =
        useState<StockAdjustmentRequest | null>(null);

    const [confirmAction, setConfirmAction] = useState<{
        kind: ConfirmKind;
        request: StockAdjustmentRequest;
    } | null>(null);

    const { data, setData, reset, errors, processing, post, put } =
        useForm<StockAdjustmentRequestForm>(initialRequestData);

    const { data: filtersForm, setData: setFilterData } = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
        status: filters.status || '',
        type: filters.type || '',
    });

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const handleSetData = (key: string, value: any) => {
        setData((previousData) => {
            const newData = { ...previousData, [key]: value };

            if (key === 'branch_id' || key === 'product_id') {
                const branchId =
                    key === 'branch_id' ? value : newData.branch_id;
                const productId =
                    key === 'product_id' ? value : newData.product_id;

                if (branchId && productId) {
                    const stock =
                        lookupData.productStocksArray?.[productId]?.[
                            branchId
                        ] ?? 0;
                    newData.current_stock_display = String(stock);
                } else {
                    newData.current_stock_display = '---';
                }
            }

            return newData;
        });
    };

    const restockPrefillDone = useRef(false);
    useEffect(() => {
        if (restockPrefillDone.current) return;
        restockPrefillDone.current = true;

        const params = new URLSearchParams(window.location.search);
        if (params.get('restock') !== '1') return;

        const productId = params.get('product_id');
        if (!productId) return;

        const branchId = params.get('branch_id') || defaultBranchId;
        const stock = branchId
            ? (lookupData.productStocksArray?.[productId]?.[branchId] ?? 0)
            : null;

        setMode('create');
        setSelectedRequest(null);
        setData({
            ...initialRequestData,
            branch_id: branchId,
            product_id: productId,
            current_stock_display: stock === null ? '---' : String(stock),
        });
        setModalOpen(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const tableData: TableAdjustmentRequest[] = useMemo(
        () =>
            requests.data.map((request) => ({
                ...request,
                product_name: request.product.name,
                product_sku: request.product.sku,
                branch_name: request.branch.name,
                movement_label: movementOf(request.type),
                status_label: STATUS_LABELS[request.status],
                quantity_label: formatQty(request.quantity),
                requested_short: shortDate(request.requested_at),
            })),
        [requests.data],
    );

    const viewRecord = selectedRequest
        ? {
              ...selectedRequest,
              name: selectedRequest.product.name,
              branch_id: String(selectedRequest.branch.id),
              product_id: String(selectedRequest.product.id),
              adjustment_reason_id: String(selectedRequest.reason.id),
              current_stock_display: String(
                  lookupData.productStocksArray?.[selectedRequest.product.id]?.[
                      selectedRequest.branch.id
                  ] ?? 0,
              ),
              requester_name: selectedRequest.requester?.name ?? '—',
              requested_at: formatDateTime(selectedRequest.requested_at),
              status_label: STATUS_LABELS[selectedRequest.status],
              movement_label: movementOf(selectedRequest.type),
              approver_name: selectedRequest.approver?.name ?? '—',
              approved_at: formatDateTime(selectedRequest.approved_at),
              notes: selectedRequest.notes || '—',
          }
        : null;

    const openCreate = () => {
        setMode('create');
        setSelectedRequest(null);
        reset();
        setModalOpen(true);
    };

    const openView = (request: StockAdjustmentRequest) => {
        setMode('view');
        setSelectedRequest(request);
        setData({
            ...initialRequestData,
            branch_id: String(request.branch.id),
            product_id: String(request.product.id),
            adjustment_reason_id: String(request.reason.id),
            quantity: request.quantity,
            notes: request.notes || '',
            name: request.product.name,
        });
        setModalOpen(true);
    };

    const openEdit = (request: StockAdjustmentRequest) => {
        setMode('edit');
        setSelectedRequest(request);
        setData({
            ...initialRequestData,
            branch_id: String(request.branch.id),
            product_id: String(request.product.id),
            adjustment_reason_id: String(request.reason.id),
            quantity:
                request.type === 'out' ? -request.quantity : request.quantity,
            notes: request.notes || '',
            name: request.product.name,
            _method: 'PUT',
        });
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedRequest(null);
        reset();
        setModalOpen(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (
            !data.product_id ||
            !data.branch_id ||
            !data.adjustment_reason_id ||
            Number(data.quantity) === 0
        ) {
            return toast.error(
                'Pick a branch, product and reason, and enter a non-zero quantity.',
            );
        }

        if (mode === 'edit' && selectedRequest) {
            put(route('stock-adjustment-requests.update', selectedRequest.id), {
                forceFormData: true,
                onSuccess: () => closeModal(),
                onError: (validation) =>
                    toast.error(
                        (Object.values(validation)[0] as string) ||
                            'Could not update the draft.',
                    ),
            });
        } else {
            post(route('stock-adjustment-requests.store'), {
                forceFormData: true,
                onSuccess: () => closeModal(),
                onError: (validation) =>
                    toast.error(
                        (Object.values(validation)[0] as string) ||
                            'Could not save the draft.',
                    ),
            });
        }
    };

    const requestAction = (
        kind: ConfirmKind,
        request: StockAdjustmentRequest,
    ) => {
        setConfirmAction({ kind, request });
    };

    const confirmRequestAction = () => {
        if (!confirmAction) return;
        const { kind, request } = confirmAction;

        router.post(
            route(`stock-adjustment-requests.${kind}`, request.id),
            {},
            {
                onSuccess: () => {
                    setConfirmAction(null);
                    closeModal();
                },
                onError: (validation) =>
                    toast.error(
                        (Object.values(validation)[0] as string) ||
                            `Could not ${kind} request #${request.id}.`,
                    ),
            },
        );
    };

    const handleCustomAction = (
        label: string,
        request: StockAdjustmentRequest,
    ) => {
        switch (label) {
            case 'Submit for approval':
                requestAction('submit', request);
                break;
            case 'Approve':
                requestAction('approve', request);
                break;
            case 'Reject':
                requestAction('reject', request);
                break;
            default:
                toast.error(`Action "${label}" is not configured.`);
        }
    };

    const handleDelete = (request: StockAdjustmentRequest) => {
        if (request.status !== 'draft') {
            return toast.error('Only draft requests can be deleted.');
        }
        setRequestToDelete(request);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!requestToDelete) return;
        router.delete(
            route('stock-adjustment-requests.destroy', requestToDelete.id),
            {
                onSuccess: () => {
                    setShowDeleteModal(false);
                    setRequestToDelete(null);
                },
                onError: () => toast.error('Failed to delete request'),
            },
        );
    };

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filtersForm, ...overrides };
        const query: Record<string, string> = {};
        (
            [
                'search',
                'perPage',
                'dateFrom',
                'dateTo',
                'status',
                'type',
            ] as const
        ).forEach((key) => {
            const value = merged[key];
            if (value !== null && value !== undefined && value !== '') {
                query[key] = String(value);
            }
        });
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        setFilterData({
            search: query.search ?? '',
            perPage: query.perPage ?? filtersForm.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
            status: query.status ?? '',
            type: query.type ?? '',
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Approval status',
            placeholder: 'Any status',
            options: [
                { label: 'Any status', value: '' },
                { label: 'Draft', value: 'draft' },
                {
                    label: 'Pending approval',
                    value: 'pending_approval',
                },
                { label: 'Approved', value: 'approved' },
                { label: 'Rejected', value: 'rejected' },
            ],
        },
        {
            type: 'select',
            key: 'type',
            label: 'Movement type',
            placeholder: 'Any movement',
            options: [
                { label: 'Any movement', value: '' },
                { label: 'Stock in', value: 'in' },
                { label: 'Stock out', value: 'out' },
            ],
        },
        {
            type: 'date-range',
            label: 'Requested between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filtersForm.status ? 1 : 0) +
        (filtersForm.type ? 1 : 0) +
        (filtersForm.dateFrom || filtersForm.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filtersForm.status || '',
        type: filtersForm.type || '',
        dateFrom: filtersForm.dateFrom || '',
        dateTo: filtersForm.dateTo || '',
    };

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = new Date();
    monthStart.setDate(1);
    const requestPresets: { name: string; query: Record<string, string> }[] = [
        { name: 'Awaiting approval', query: { status: 'pending_approval' } },
        { name: 'Stock in', query: { type: 'in' } },
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleSearchChange = (value: string) => {
        setFilterData('search', value);
        router.get(
            route('stock-adjustment-requests.index'),
            buildQuery({ search: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('stock-adjustment-requests.index'),
            {},
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handlePerPageChange = (value: string) => {
        setFilterData('perPage', value);
        router.get(
            route('stock-adjustment-requests.index'),
            buildQuery({ perPage: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filtersForm.search,
            perPage: filtersForm.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
            status: values.status || '',
            type: values.type || '',
        });
        router.get(
            route('stock-adjustment-requests.index'),
            buildQuery(values),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('stock-adjustment-requests.index'),
            { ...query, perPage: query.perPage ?? filtersForm.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleExportPDF = (request: StockAdjustmentRequest) => {
        window.open(
            route('stock-adjustment-requests.export.pdf.single', request.id),
            '_blank',
        );
    };

    const handleExportExcel = (request: StockAdjustmentRequest) => {
        window.open(
            route('stock-adjustment-requests.export.excel.single', request.id),
            '_blank',
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No requests selected');
        window.open(
            route('stock-adjustment-requests.bulk-export.pdf', {
                ids: ids.join(','),
            }),
            '_blank',
        );
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No requests selected');
        window.open(
            route('stock-adjustment-requests.bulk-export.excel', {
                ids: ids.join(','),
            }),
            '_blank',
        );
    };

    const viewActions =
        mode === 'view' && selectedRequest ? (
            <>
                {selectedRequest.status === 'draft' &&
                    selectedRequest.is_requester &&
                    hasPermission(permissions, [
                        'edit-stock-adjustment-request',
                    ]) && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9 px-3 text-[12.5px]"
                            onClick={() =>
                                requestAction('submit', selectedRequest)
                            }
                        >
                            <Send className="h-3.5 w-3.5" />
                            Submit
                        </Button>
                    )}
                {selectedRequest.status === 'pending_approval' &&
                    canApprove && (
                        <>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 px-3 text-[12.5px] text-destructive hover:text-destructive"
                                onClick={() =>
                                    requestAction('reject', selectedRequest)
                                }
                            >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                className="h-9 px-3 text-[12.5px]"
                                onClick={() =>
                                    requestAction('approve', selectedRequest)
                                }
                            >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Approve
                            </Button>
                        </>
                    )}
            </>
        ) : null;

    const confirmCopy = confirmAction
        ? {
              submit: {
                  title: `Submit request #${confirmAction.request.id}?`,
                  description:
                      'The request moves to pending approval. Stock only changes after a decision.',
                  label: 'Submit request',
                  tone: 'default' as const,
              },
              approve: {
                  title: `Approve request #${confirmAction.request.id}?`,
                  description: `${formatQty(confirmAction.request.quantity)} units of ${confirmAction.request.product.name} will move ${confirmAction.request.type === 'in' ? 'into' : 'out of'} ${confirmAction.request.branch.name}. This cannot be undone.`,
                  label: 'Approve and update stock',
                  tone: 'default' as const,
              },
              reject: {
                  title: `Reject request #${confirmAction.request.id}?`,
                  description:
                      'Stock stays unchanged. The requester can raise a new request.',
                  label: 'Reject request',
                  tone: 'destructive' as const,
              },
          }[confirmAction.kind]
        : null;

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Stock Adjustment Requests" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Adjustment requests"
                    description="Propose a stock correction with a reason. Drafts stay editable until submitted; only an approver moves the stock."
                />

                <ModuleToolbar
                    search={filtersForm.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search product, branch, reason or status…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <div className="ml-auto">
                            <SimpleModalForm
                                title={
                                    mode === 'edit'
                                        ? StockAdjustmentRequestFormConfig.editTitle
                                        : StockAdjustmentRequestFormConfig.title
                                }
                                description={
                                    StockAdjustmentRequestFormConfig.description
                                }
                                fields={StockAdjustmentRequestFormConfig.fields}
                                buttons={
                                    StockAdjustmentRequestFormConfig.buttons
                                }
                                data={data}
                                setData={handleSetData}
                                processing={processing}
                                handleSubmit={handleSubmit}
                                errors={errors}
                                open={modalOpen}
                                onOpenChange={(open: boolean) => {
                                    if (open) {
                                        if (
                                            mode !== 'edit' &&
                                            mode !== 'view'
                                        ) {
                                            openCreate();
                                        }
                                    } else {
                                        closeModal();
                                    }
                                }}
                                mode={mode}
                                layout="split"
                                identityIcon={ClipboardCheck}
                                identityCaption={
                                    selectedRequest
                                        ? `${STATUS_LABELS[selectedRequest.status]} · ${formatQty(selectedRequest.quantity)} units ${selectedRequest.type === 'in' ? 'in' : 'out'}`
                                        : 'New draft request'
                                }
                                identityMeta={
                                    selectedRequest
                                        ? `${selectedRequest.branch.name} · #${selectedRequest.id}`
                                        : undefined
                                }
                                viewRecord={viewRecord}
                                viewActions={viewActions}
                                onEdit={
                                    selectedRequest &&
                                    selectedRequest.status === 'draft' &&
                                    selectedRequest.is_requester
                                        ? () => openEdit(selectedRequest)
                                        : undefined
                                }
                                onExport={
                                    selectedRequest &&
                                    selectedRequest.status === 'approved'
                                        ? () => handleExportPDF(selectedRequest)
                                        : undefined
                                }
                                entityLabel={
                                    StockAdjustmentRequestFormConfig.entityLabel
                                }
                                extraData={{
                                    branches: lookupData.branches,
                                    products: lookupData.products,
                                    adjustmentReasons:
                                        lookupData.adjustmentReasons,
                                }}
                                addButton={
                                    StockAdjustmentRequestFormConfig.addButton
                                }
                            />
                        </div>
                    }
                >
                    <SavedViews
                        moduleKey="stock-adjustment-requests"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={requestPresets}
                    />
                </ModuleToolbar>

                <CustomTable
                    moduleName="Stock Adjustment Requests"
                    columns={StockAdjustmentRequestsTableConfig.columns}
                    actions={StockAdjustmentRequestsTableConfig.actions}
                    data={tableData}
                    from={requests.from}
                    onView={(row: TableAdjustmentRequest) => openView(row)}
                    onEdit={(row: TableAdjustmentRequest) => openEdit(row)}
                    onDelete={(row: TableAdjustmentRequest) =>
                        handleDelete(row)
                    }
                    onExportPDF={(row: TableAdjustmentRequest) =>
                        handleExportPDF(row)
                    }
                    onExportExcel={(row: TableAdjustmentRequest) =>
                        handleExportExcel(row)
                    }
                    onCustomAction={handleCustomAction}
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    isModal
                    compact
                    tableFixed
                    showRowNumber={false}
                    tableMinWidth="min-w-0"
                />

                {requests.data && requests.data.length > 0 && (
                    <Pagination
                        products={requests}
                        perPage={filtersForm.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filtersForm.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter adjustment requests"
                    description="Narrow requests by approval status, movement type or request date."
                    fields={filterFields}
                    value={drawerValues}
                    onApply={handleApplyFilters}
                    onClear={handleReset}
                />
            </div>

            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    setShowDeleteModal(open);
                    if (!open) setRequestToDelete(null);
                }}
                title="Delete draft request?"
                confirmLabel="Delete draft"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Request{' '}
                            <span className="font-semibold text-foreground">
                                #{requestToDelete?.id}
                            </span>{' '}
                            for {requestToDelete?.product.name} will be removed
                            permanently.
                        </span>
                        <span className="block">
                            Drafts are the only requests that can be deleted.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />

            {confirmAction && confirmCopy && (
                <ConfirmDialog
                    open
                    onOpenChange={(open) => !open && setConfirmAction(null)}
                    title={confirmCopy.title}
                    confirmLabel={confirmCopy.label}
                    tone={confirmCopy.tone}
                    description={
                        <span className="block leading-relaxed">
                            {confirmCopy.description}
                        </span>
                    }
                    onConfirm={confirmRequestAction}
                />
            )}
        </AppLayout>
    );
}
