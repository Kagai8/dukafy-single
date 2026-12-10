/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { route } from 'ziggy-js';

import { StockTransferDeliveryFormConfig } from '@/components/config/forms/stock-transfer-delivery-modal-form';
import { StockTransferFormConfig } from '@/components/config/forms/stocktransfer-modal-form';
import { StockTransferTableConfig } from '@/components/config/tables/stocktransfer-table';
import { TransferItemEditor } from './TransferItemEditor';
import { TransferSummary } from './TransferSummary';
import type { StockTransfer } from './types';

import ComplexModalForm from '@/components/complex-modal-form';
import ComplexTable from '@/components/complex-table';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { SavedViews } from '@/components/module/saved-views';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
// 🟢 ADDED ICONS: Truck, Clock, CheckCircle
import Pagination from '@/components/ui/pagination';
import { type BreadcrumbItem } from '@/types';
import { CheckCircle, Clock, Truck } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Stock Transfers', href: '/stock-transfers' },
];

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface UserContext {
    branch_id: number | null;
    is_global_user: boolean;
}

interface PagePropsWithConfig extends IndexProps {
    inventoryConfig: {
        userContext: UserContext | null;
    };
}

interface StockTransferForm {
    source_branch_id: string;
    destination_branch_id: string;
    transfer_date: string;
    reference: string;
    notes: string;
    items: Array<{ product_id: number; quantity: number }>;
}

interface StockTransferDeliveryForm {
    delivery_type: 'internal' | 'external';
    vehicle_id: string;
    assigned_to_user_id: string;
    carrier_name: string;
    contact_number: string;
    tracking_reference: string;
    delivery_time: string;
    delivery_cost: string;
    delivery_cost_paid: boolean;
    delivery_payment_timing: string;
}

interface StockTransferPagination {
    data: StockTransfer[];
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
}

type LookupData = {
    branches: Array<{ id: number; name: string }>;
    products: Array<{
        id: number;
        name: string;
        sku: string;
        unit?: { name: string; code: string; sold_by: string } | null;
    }>;
    deliveryUsers: Array<{ id: number; name: string }>;
    deliveryTypes: Array<{ id: string; name: string }>;
    deliveryVehicles: Array<{ id: number; name: string }>;
    deliveryPaymentTimings: Array<{ id: string; name: string }>;
    productStocksArray: Record<string, Record<string, number>>;
};

// 🟢 NEW: Stats Interface
interface TransferStats {
    pending_approval: number;
    in_transit: number;
    completed: number;
}

interface IndexProps {
    transfers: StockTransferPagination;
    filters: FilterProps;
    totalCount: number;
    filteredCount: number;
    lookupData: LookupData;
    stats: TransferStats; // 🟢 Receive Stats
    [key: string]: any;
}

// 🟢 NEW: StatCard Component
export default function Index({
    transfers,
    filters,
    totalCount,
    filteredCount,
    lookupData,
    stats,
}: IndexProps) {
    const { inventoryConfig } = usePage<PagePropsWithConfig>().props;
    const currentUserContext = inventoryConfig?.userContext || null;

    const defaultSourceBranchId =
        currentUserContext && !currentUserContext.is_global_user
            ? String(currentUserContext.branch_id)
            : '';

    const initialTransferData: StockTransferForm = {
        source_branch_id: defaultSourceBranchId,
        destination_branch_id: '',
        transfer_date: new Date().toISOString().split('T')[0],
        reference: '',
        notes: '',
        items: [],
    };

    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedTransfer, setSelectedTransfer] =
        useState<StockTransfer | null>(null);

    const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
    const [transferToDeliver, setTransferToDeliver] =
        useState<StockTransfer | null>(null);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [transferToDelete, setTransferToDelete] =
        useState<StockTransfer | null>(null);

    const transferForm = useForm<StockTransferForm>(initialTransferData);
    const deliveryForm = useForm<StockTransferDeliveryForm>({
        delivery_type: 'internal',
        vehicle_id: '',
        assigned_to_user_id: '',
        carrier_name: '',
        contact_number: '',
        tracking_reference: '',
        delivery_time: '',
        delivery_cost: '',
        delivery_cost_paid: false,
        delivery_payment_timing: '',
    });
    const filterForm = useForm({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    const restockPrefillDone = useRef(false);
    useEffect(() => {
        if (restockPrefillDone.current) return;
        restockPrefillDone.current = true;

        const params = new URLSearchParams(window.location.search);
        if (params.get('restock') !== '1') return;

        const productId = Number(params.get('product_id'));
        if (!productId) return;

        setMode('create');
        setSelectedTransfer(null);
        transferForm.setData({
            ...transferForm.data,
            destination_branch_id: params.get('branch_id') || '',
            items: [{ product_id: productId, quantity: 1 }],
        });
        setModalOpen(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleSetData = (key: string, value: any) => {
        transferForm.setData(
            key as Parameters<typeof transferForm.setData>[0],
            value,
        );
    };

    const handleItemUpdate = useCallback(
        (newItems: Array<{ product_id: number; quantity: number }>) => {
            transferForm.setData('items', newItems);
        },
        [transferForm],
    );

    const handleOpenEditViewModal = (
        m: 'view' | 'edit',
        transfer: StockTransfer,
    ) => {
        setMode(m);
        setSelectedTransfer(transfer);
        transferForm.setData({
            ...transfer,
            items: transfer.items,
        } as any);
        setModalOpen(true);
    };

    const closeModal = () => {
        setMode('create');
        setSelectedTransfer(null);
        transferForm.reset();
        setModalOpen(false);
    };

    const closeDeliveryModal = () => {
        setDeliveryModalOpen(false);
        setTransferToDeliver(null);
        deliveryForm.reset();
    };

    const checkStockAvailability = (): boolean => {
        const sourceBranchId = transferForm.data.source_branch_id;
        if (!sourceBranchId) return true;

        const stockData = lookupData.productStocksArray;
        const needed = new Map<string, number>();

        for (const item of transferForm.data.items) {
            const productId = String(item.product_id);
            needed.set(
                productId,
                (needed.get(productId) ?? 0) + Number(item.quantity || 0),
            );
        }

        for (const [productId, quantity] of needed) {
            const currentStock = stockData[productId]?.[sourceBranchId] ?? 0;
            const product = lookupData.products.find(
                (p) => String(p.id) === productId,
            );
            const productName = product?.name ?? `Product #${productId}`;

            if (currentStock <= 0) {
                toast.error(
                    `Cannot transfer item below 0! (${productName} has 0 stock)`,
                );
                return false;
            }

            if (quantity > currentStock) {
                toast.error(
                    `Insufficient stock for ${productName}. Available: ${currentStock}, Requested: ${quantity}`,
                );
                return false;
            }
        }
        return true;
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (transferForm.data.items.length === 0) {
            return toast.error('Transfer must contain at least one item.');
        }
        if (
            transferForm.data.source_branch_id ===
            transferForm.data.destination_branch_id
        ) {
            return toast.error(
                'Source and Destination branches cannot be the same.',
            );
        }
        if (!checkStockAvailability()) {
            return;
        }

        if (mode === 'edit' && selectedTransfer) {
            transferForm.put(
                route('stock-transfers.update', selectedTransfer.id),
                {
                    onSuccess: () => {
                        toast.success('Stock Transfer updated');
                        closeModal();
                    },
                    onError: () => {
                        toast.error('Failed to update Stock Transfer');
                    },
                },
            );
        } else {
            transferForm.post(route('stock-transfers.store'), {
                forceFormData: true,
                onSuccess: () => {
                    toast.success('Stock Transfer created as draft');
                    closeModal();
                },
                onError: () => {
                    toast.error('Failed to create Stock Transfer');
                },
            });
        }
    };

    const handleSendTransfer = (transfer: StockTransfer) => {
        setTransferToDeliver(transfer);
        deliveryForm.setData({
            delivery_type: 'internal',
            vehicle_id: '',
            assigned_to_user_id: '',
            carrier_name: '',
            contact_number: '',
            tracking_reference: '',
            delivery_time: '',
            delivery_cost: '',
            delivery_cost_paid: false,
            delivery_payment_timing: '',
        });
        setDeliveryModalOpen(true);
    };

    const handleDeliverySubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (
            deliveryForm.data.delivery_type === 'internal' &&
            !deliveryForm.data.assigned_to_user_id
        ) {
            return toast.error('Please assign a delivery staff member.');
        }
        if (
            deliveryForm.data.delivery_type === 'external' &&
            !deliveryForm.data.carrier_name
        ) {
            return toast.error('Please enter carrier name.');
        }
        if (
            deliveryForm.data.delivery_type === 'external' &&
            Number(deliveryForm.data.delivery_cost) > 0 &&
            !deliveryForm.data.delivery_payment_timing
        ) {
            return toast.error(
                'Choose when the carrier is paid: before departure or on arrival.',
            );
        }

        deliveryForm.post(
            route('stock-transfers.send', transferToDeliver!.id),
            {
                forceFormData: true,
                onSuccess: () => {
                    toast.success(
                        `Transfer ${transferToDeliver!.reference} sent successfully!`,
                    );
                    closeDeliveryModal();
                    router.reload();
                },
                onError: (errors) => {
                    const errorMsg =
                        errors?.message ||
                        'Failed to send transfer. Check delivery details.';
                    toast.error(errorMsg);
                },
            },
        );
    };

    const handleCustomAction = (label: string, transfer: StockTransfer) => {
        switch (label) {
            case 'Submit for Review':
                router.post(
                    route('stock-transfers.initiate', transfer.id),
                    {},
                    {
                        onSuccess: () => {
                            toast.success(
                                `Transfer ${transfer.reference} submitted for review (Status: INITIATED).`,
                            );
                            router.reload();
                        },
                        onError: (e: any) =>
                            toast.error(
                                e.message ||
                                    'Failed to submit transfer for review. Check permissions/status.',
                            ),
                    },
                );
                break;
            case 'Send Transfer':
                handleSendTransfer(transfer);
                break;
            case 'Approve Transfer':
                router.post(
                    route('stock-transfers.approve', transfer.id),
                    {},
                    {
                        onSuccess: () => {
                            toast.success(
                                `Transfer ${transfer.reference} approved!`,
                            );
                            router.reload();
                        },
                        onError: (e: any) =>
                            toast.error(
                                e.message ||
                                    'Failed to approve transfer. Check permissions/status.',
                            ),
                    },
                );
                break;
            case 'Reject Transfer':
                router.post(
                    route('stock-transfers.reject', transfer.id),
                    {},
                    {
                        onSuccess: () => {
                            toast.success(
                                `Transfer ${transfer.reference} rejected and moved to Draft!`,
                            );
                            router.reload();
                        },
                        onError: (e: any) =>
                            toast.error(
                                e.message ||
                                    'Failed to reject transfer. Check permissions/status.',
                            ),
                    },
                );
                break;
            case 'Receive Transfer':
                router.post(
                    route('stock-transfers.receive', transfer.id),
                    {},
                    {
                        onSuccess: () => {
                            toast.success(
                                `Transfer ${transfer.reference} received and stock updated!`,
                            );
                            router.reload();
                        },
                        onError: (e: any) =>
                            toast.error(
                                e.message ||
                                    'Failed to receive transfer. Check approval/status.',
                            ),
                    },
                );
                break;
            default:
                toast.error(`Action "${label}" not configured.`);
        }
    };

    const handleDelete = (transfer: StockTransfer) => {
        if (transfer.status !== 'draft') {
            return toast.error('Only Draft transfers can be deleted.');
        }
        setTransferToDelete(transfer);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!transferToDelete) return;
        router.delete(route('stock-transfers.destroy', transferToDelete.id), {
            onSuccess: (resp: any) => {
                const msg =
                    resp?.props?.flash?.success ||
                    'Transfer deleted successfully';
                toast.success(msg);
                setShowDeleteModal(false);
                setTransferToDelete(null);
            },
            onError: () => toast.error('Failed to delete transfer'),
        });
    };

    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (overrides: Partial<FilterProps> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (['search', 'perPage', 'dateFrom', 'dateTo'] as const).forEach(
            (key) => {
                const value = merged[key];
                if (value !== null && value !== undefined && value !== '') {
                    query[key] = String(value);
                }
            },
        );
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'date-range',
            label: 'Transfer date',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0;

    const drawerValues: FilterValues = {
        dateFrom: filterForm.data.dateFrom || '',
        dateTo: filterForm.data.dateTo || '',
    };

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(
            route('stock-transfers.index'),
            buildQuery({ search: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('stock-transfers.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(
            route('stock-transfers.index'),
            buildQuery({ perPage: value }),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterForm.data.search,
            perPage: filterForm.data.perPage,
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('stock-transfers.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('stock-transfers.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleExportPDF = (transfer: StockTransfer) => {
        window.open(
            route('stock-transfers.export.pdf.single', transfer.id),
            '_blank',
        );
    };

    const handleExportExcel = (transfer: StockTransfer) => {
        window.open(
            route('stock-transfers.export.excel.single', transfer.id),
            '_blank',
        );
    };

    const handleBulkExportPDF = (ids: number[]) => {
        if (!ids.length) return toast.error('No stock records selected');
        const url = route('stock-transfers.bulk-export.pdf', {
            ids: ids.join(','),
        });
        window.open(url, '_blank');
    };

    const handleBulkExportExcel = (ids: number[]) => {
        if (!ids.length) return toast.error('No stock records selected');
        const url = route('stock-transfers.bulk-export.excel', {
            ids: ids.join(','),
        });
        window.open(url, '_blank');
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Stock Transfers" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Stock transfers"
                    count={totalCount}
                    description="Move stock between branches with a record of who sent it, who approved it and who received it."
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Pending approval"
                        value={(stats?.pending_approval || 0).toLocaleString()}
                        hint="Awaiting authorisation"
                        icon={Clock}
                        tone="warning"
                    />
                    <StatCard
                        label="In transit"
                        value={(stats?.in_transit || 0).toLocaleString()}
                        hint="Dispatched to destination"
                        icon={Truck}
                        tone="primary"
                    />
                    <StatCard
                        label="Completed"
                        value={(stats?.completed || 0).toLocaleString()}
                        hint="Successfully received"
                        icon={CheckCircle}
                        tone="success"
                    />
                </StatStrip>

                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Transfers
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Search by reference, branch or status, then click a row
                        to open it — or use the actions on the right.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search transfer by reference, branch or status…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                    actions={
                        <div className="ml-auto">
                            <ComplexModalForm
                                key={
                                    selectedTransfer
                                        ? `transfer-edit-${selectedTransfer.id}`
                                        : 'transfer-create'
                                }
                                title={
                                    mode === 'view' && selectedTransfer
                                        ? `Stock transfer ${selectedTransfer.reference}`
                                        : mode === 'edit'
                                          ? 'Update stock transfer'
                                          : StockTransferFormConfig.title
                                }
                                description={
                                    mode === 'view'
                                        ? 'Route, items and the full workflow trail for this transfer.'
                                        : StockTransferFormConfig.description
                                }
                                fields={
                                    mode === 'view'
                                        ? []
                                        : StockTransferFormConfig.fields
                                }
                                buttons={
                                    mode === 'view'
                                        ? [
                                              {
                                                  key: 'cancel',
                                                  type: 'button',
                                                  label: 'Close',
                                                  variant: 'ghost',
                                                  className: 'cursor-pointer',
                                              },
                                          ]
                                        : StockTransferFormConfig.buttons
                                }
                                data={transferForm.data}
                                setData={handleSetData}
                                processing={transferForm.processing}
                                handleSubmit={handleSubmit}
                                errors={transferForm.errors}
                                open={modalOpen}
                                onOpenChange={(open: boolean) => {
                                    if (
                                        open &&
                                        mode !== 'edit' &&
                                        mode !== 'view'
                                    ) {
                                        setMode('create');
                                        transferForm.reset();
                                    }
                                    if (!open) closeModal();
                                    else setModalOpen(open);
                                }}
                                mode={mode}
                                extraData={lookupData}
                                currentUserContext={currentUserContext}
                                addButton={StockTransferFormConfig.addButton}
                            >
                                <div className="border-t border-border/70 pt-5">
                                    {mode === 'view' && selectedTransfer ? (
                                        <TransferSummary
                                            transfer={selectedTransfer}
                                        />
                                    ) : (
                                        <TransferItemEditor
                                            data={
                                                transferForm.data.items as any
                                            }
                                            onUpdate={handleItemUpdate}
                                            products={lookupData.products}
                                            sourceBranchId={
                                                transferForm.data
                                                    .source_branch_id
                                            }
                                            mode={mode}
                                            productStocks={
                                                lookupData.productStocksArray
                                            }
                                        />
                                    )}
                                </div>
                            </ComplexModalForm>
                        </div>
                    }
                >
                    <SavedViews
                        moduleKey="stock-transfers"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                    />
                </ModuleToolbar>

                <ComplexModalForm
                    key={transferToDeliver?.id || 'delivery-modal'}
                    title="Confirm Dispatch & Add Delivery Info"
                    description="Provide delivery details before dispatching this transfer."
                    fields={StockTransferDeliveryFormConfig.fields}
                    buttons={StockTransferDeliveryFormConfig.buttons}
                    data={deliveryForm.data}
                    setData={(key, value) => {
                        deliveryForm.setData((prev) => ({
                            ...prev,
                            [key]: value,
                        }));
                    }}
                    processing={deliveryForm.processing}
                    handleSubmit={handleDeliverySubmit}
                    errors={deliveryForm.errors}
                    open={deliveryModalOpen}
                    onOpenChange={setDeliveryModalOpen}
                    mode="create"
                    extraData={lookupData}
                    currentUserContext={currentUserContext}
                />

                <ComplexTable
                    moduleName={StockTransferTableConfig.moduleName}
                    columns={StockTransferTableConfig.columns}
                    actions={StockTransferTableConfig.actions}
                    data={transfers.data}
                    from={transfers.from}
                    onView={(t: any) => handleOpenEditViewModal('view', t)}
                    onRowClick={(t: any) => handleOpenEditViewModal('view', t)}
                    onEdit={(t: any) => handleOpenEditViewModal('edit', t)}
                    onDelete={handleDelete}
                    onExportPDF={(t: any) => handleExportPDF(t)}
                    onExportExcel={(t: any) => handleExportExcel(t)}
                    onCustomAction={handleCustomAction}
                    isModal
                    onBulkExportPDF={handleBulkExportPDF}
                    onBulkExportExcel={handleBulkExportExcel}
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                {transfers.data && transfers.data.length > 0 && (
                    <Pagination
                        products={transfers}
                        perPage={filterForm.data.perPage}
                        onPerPageChange={handlePerPageChange}
                        totalCount={totalCount}
                        filteredCount={filteredCount}
                        search={filterForm.data.search}
                    />
                )}

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter stock transfers"
                    description="Narrow the list by transfer date."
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
                    if (!open) setTransferToDelete(null);
                }}
                title="Delete transfer?"
                confirmLabel="Delete transfer"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Transfer{' '}
                            <span className="font-semibold text-foreground">
                                {transferToDelete?.reference}
                            </span>{' '}
                            will be removed permanently.
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />
        </AppLayout>
    );
}
