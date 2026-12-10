/* eslint-disable @typescript-eslint/no-explicit-any */
import AppLayout from '@/layouts/app-layout';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { route } from 'ziggy-js';

// Configs
import { PurchaseOrderFormConfig } from '@/components/config/forms/purchase-order-modal-form';
import { PurchaseOrderTableConfig } from '@/components/config/tables/purchase-order-table';

// Components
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
import { SuccessSheet } from '@/components/success-sheet';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Pagination from '@/components/ui/pagination';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatMoney, QUANTITY_STEP } from '@/lib/format';
import { type BreadcrumbItem } from '@/types';
import {
    CheckCircle,
    FileText,
    ShieldCheck,
    ShoppingCart,
    Truck,
} from 'lucide-react';
import { PurchaseOrderItemEditor } from './PurchaseOrderItemEditor';
import { PurchaseOrderSummary } from './PurchaseOrderSummary';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Inventory', href: '/inventory' },
    { title: 'Procurement', href: '/purchase-orders' },
];

type PutawayPrompt = {
    branch_id: number;
    branch_name: string;
    items: { product_id: number; name: string; quantity: number }[];
    bins: { id: number; path: string; free: number | null }[];
};

type PutawayLine = {
    warehouse_location_id: number;
    product_id: number;
    quantity: number;
};

export default function PurchaseOrderIndex({
    purchaseOrders,
    filters,
    totalCount,
    filteredCount,
    stats,
    canApprove,
    lookupData,
}: any) {
    const { flash } = usePage<{
        flash?: {
            success?: string;
            error?: string;
            putaway?: PutawayPrompt | null;
        };
    }>().props;

    // --- State ---
    const [modalOpen, setModalOpen] = useState(false);
    const [mode, setMode] = useState<'create' | 'view' | 'edit'>('create');
    const [selectedPO, setSelectedPO] = useState<any>(null);

    // 🟢 Modals State
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [poToDelete, setPoToDelete] = useState<any>(null);
    const [showCancelModal, setShowCancelModal] = useState(false); // New State
    const [poToCancel, setPoToCancel] = useState<any>(null); // New State

    // Receiving + delivery cost
    const [receiveTarget, setReceiveTarget] = useState<any>(null);
    const [receiveCost, setReceiveCost] = useState('');
    const [receivePaid, setReceivePaid] = useState(false);
    const [receiveBatches, setReceiveBatches] = useState<
        Record<number, { batch_no: string; expiry_date: string }>
    >({});
    const [receiving, setReceiving] = useState(false);

    const [costTarget, setCostTarget] = useState<any>(null);
    const [costAmount, setCostAmount] = useState('');
    const [costPaid, setCostPaid] = useState(false);
    const [savingCost, setSavingCost] = useState(false);

    // Email to supplier
    const [emailTarget, setEmailTarget] = useState<any>(null);
    const [emailResend, setEmailResend] = useState(false);
    const [emailSending, setEmailSending] = useState(false);
    const [emailSuccess, setEmailSuccess] = useState<{
        number: string;
        to: string;
        at: string;
    } | null>(null);

    // Approval
    const [rejectTarget, setRejectTarget] = useState<any>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejecting, setRejecting] = useState(false);

    const [putaway, setPutaway] = useState<PutawayPrompt | null>(null);
    const [putawayRows, setPutawayRows] = useState<
        { warehouse_location_id: string; quantity: string }[]
    >([]);
    const [putawaySaving, setPutawaySaving] = useState(false);

    // --- Forms ---
    const poForm = useForm({
        supplier_id: '',
        branch_id: '',
        order_date: new Date().toISOString().split('T')[0],
        expected_delivery_date: '',
        notes: '',
        // Mirrors POItem: `any[]` would make Inertia's FormDataKeys recurse infinitely.
        items: [] as {
            key: number;
            product_id: number | string;
            quantity: number | string;
            cost: number | string;
        }[],
        po_number: '',
        created_by: '',
        approved_by: '',
        received_by: '',
    });

    // Explicit shape so `any`-typed props don't make FormDataKeys recurse infinitely.
    const filterForm = useForm<{
        search: string;
        perPage: string;
        status: string;
        dateFrom: string | null;
        dateTo: string | null;
    }>({
        search: filters.search || '',
        perPage: filters.perPage || '10',
        status: filters.status || '',
        dateFrom: filters.dateFrom || null,
        dateTo: filters.dateTo || null,
    });

    // --- Effects ---
    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const restockPrefillDone = useRef(false);
    useEffect(() => {
        if (restockPrefillDone.current) return;
        restockPrefillDone.current = true;

        const params = new URLSearchParams(window.location.search);
        if (params.get('restock') !== '1') return;

        const productId = Number(params.get('product_id'));
        if (!productId) return;

        const product = (lookupData?.products ?? []).find(
            (candidate: any) => Number(candidate.id) === productId,
        );

        setMode('create');
        setSelectedPO(null);
        poForm.setData({
            ...poForm.data,
            branch_id: params.get('branch_id') || '',
            items: product
                ? [
                      {
                          key: 1,
                          product_id: productId,
                          quantity: 1,
                          cost: Number(product.buying_price ?? 0),
                      },
                  ]
                : [],
        });
        setModalOpen(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!flash?.putaway) return;

        setPutaway(flash.putaway);
        setPutawayRows(
            flash.putaway.items.map((item) => ({
                warehouse_location_id: '',
                quantity: String(item.quantity),
            })),
        );
    }, [flash?.putaway]);

    // --- Handlers ---
    const handleSetData = (key: string, value: any) => {
        poForm.setData(key as any, value);
    };

    const handleItemUpdate = useCallback(
        (newItems: any[]) => {
            poForm.setData('items', newItems);
        },
        [poForm],
    );

    const handleOpenModal = (m: 'create' | 'view' | 'edit', po?: any) => {
        setMode(m);
        if (po) {
            setSelectedPO(po);
            poForm.setData({
                supplier_id: po.supplier_id || '',
                branch_id: po.branch_id || '',
                order_date: po.order_date,
                expected_delivery_date:
                    po.expected_date === '-' ? '' : po.expected_date,
                notes: po.notes || '',
                items: po.items || [],
                po_number: po.po_number,
                created_by: po.created_by,
                approved_by: po.approved_by || '-',
                received_by: po.received_by || '-',
            } as any);
        } else {
            poForm.reset();
        }
        setModalOpen(true);
    };

    const closeModal = () => {
        setModalOpen(false);
        setMode('create');
        setSelectedPO(null);
        poForm.reset();
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (poForm.data.items.length === 0) {
            return toast.error('Please add at least one product.');
        }

        const options = {
            onSuccess: (page: any) => {
                const flashError = page.props.flash?.error;
                if (flashError) {
                    toast.error(flashError);
                    return;
                }
                toast.success(mode === 'edit' ? 'PO Updated' : 'PO Created');
                closeModal();
            },
            onError: (errors: any) => {
                const first = Object.values(errors)[0] as string;
                toast.error(first || 'Validation failed');
            },
        };

        if (mode === 'edit' && selectedPO) {
            poForm.put(route('purchase-orders.update', selectedPO.id), options);
        } else {
            poForm.post(route('purchase-orders.store'), options);
        }
    };

    // --- Workflow Actions ---
    const handleCustomAction = (label: string, po: any) => {
        switch (label) {
            case 'Mark Ordered':
                router.post(
                    route('purchase-orders.mark-ordered', po.id),
                    {},
                    {
                        onSuccess: () =>
                            toast.success(
                                `PO #${po.po_number} marked as Ordered`,
                            ),
                    },
                );
                break;
            case 'Receive Goods':
                setReceiveTarget(po);
                setReceiveCost('');
                setReceivePaid(false);
                setReceiveBatches(
                    Object.fromEntries(
                        (po.items ?? [])
                            .filter((item: any) => item.tracks_batch)
                            .map((item: any) => [
                                item.id,
                                { batch_no: '', expiry_date: '' },
                            ]),
                    ),
                );
                break;
            case 'Delivery Cost':
                setCostTarget(po);
                setCostAmount(
                    po.delivery_cost === null || po.delivery_cost === undefined
                        ? ''
                        : String(po.delivery_cost),
                );
                setCostPaid(!!po.delivery_cost_paid);
                break;
            case 'Cancel Order':
                // 🟢 FIX: Open Custom Modal instead of browser alert
                setPoToCancel(po);
                setShowCancelModal(true);
                break;
            case 'Email PO':
                openEmail(po);
                break;
            case 'Approve':
                router.post(
                    route('purchase-orders.mark-ordered', po.id),
                    {},
                    { preserveScroll: true },
                );
                break;
            case 'Return':
                setRejectTarget(po);
                setRejectReason('');
                break;
            case 'Export PDF':
                window.open(
                    route('purchase-orders.export.pdf.single', po.id),
                    '_blank',
                );
                break;
            case 'Export Excel':
                window.open(
                    route('purchase-orders.export.excel.single', po.id),
                    '_blank',
                );
                break;
            default:
                break;
        }
    };

    // --- Receiving / delivery cost handlers ---
    const closeReceive = () => {
        setReceiveTarget(null);
        setReceiveCost('');
        setReceivePaid(false);
        setReceiveBatches({});
    };

    const confirmReceive = () => {
        if (!receiveTarget) return;

        const cost = receiveCost === '' ? null : Number(receiveCost);

        if (cost !== null && (Number.isNaN(cost) || cost < 0)) {
            return toast.error(
                'Enter a valid delivery cost or leave it blank.',
            );
        }

        const lines: any[] = (receiveTarget.items ?? []).map((item: any) => ({
            id: item.id,
            good: Math.max(
                0,
                Number(item.qty) - Number(item.quantity_received ?? 0),
            ),
        }));

        const batchLines = (receiveTarget.items ?? []).filter(
            (item: any) => item.tracks_batch,
        );

        if (batchLines.length > 0) {
            for (const item of batchLines) {
                const line = lines.find((entry) => entry.id === item.id);
                const batch = receiveBatches[item.id];

                if ((line?.good ?? 0) > 0 && !batch?.expiry_date) {
                    return toast.error(
                        `${item.product_name}: enter the batch expiry date before receiving.`,
                    );
                }
            }

            for (const line of lines) {
                const batch = receiveBatches[line.id];

                if (batch) {
                    line.batch_no = batch.batch_no.trim() || null;
                    line.expiry_date = batch.expiry_date || null;
                }
            }
        }

        setReceiving(true);
        router.post(
            route('purchase-orders.receive', receiveTarget.id),
            {
                delivery_cost: cost && cost > 0 ? cost : null,
                delivery_cost_paid: cost && cost > 0 ? receivePaid : false,
                items: batchLines.length > 0 ? lines : undefined,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    toast.success(
                        `Stock received for PO #${receiveTarget.po_number}`,
                    );
                    closeReceive();
                },
                onError: (errors: any) =>
                    toast.error(
                        (Object.values(errors)[0] as string) ||
                            'Could not receive this order.',
                    ),
                onFinish: () => setReceiving(false),
            },
        );
    };

    const closeCost = () => {
        setCostTarget(null);
        setCostAmount('');
        setCostPaid(false);
    };

    const saveCost = () => {
        if (!costTarget) return;

        const cost = costAmount === '' ? null : Number(costAmount);

        if (cost !== null && (Number.isNaN(cost) || cost < 0)) {
            return toast.error(
                'Enter a valid delivery cost or leave it blank.',
            );
        }

        setSavingCost(true);
        router.post(
            route('purchase-orders.delivery-cost.update', costTarget.id),
            {
                delivery_cost: cost && cost > 0 ? cost : null,
                delivery_cost_paid: cost && cost > 0 ? costPaid : false,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    toast.success('Delivery cost saved.');
                    closeCost();
                },
                onError: (errors: any) =>
                    toast.error(
                        (Object.values(errors)[0] as string) ||
                            'Could not save the delivery cost.',
                    ),
                onFinish: () => setSavingCost(false),
            },
        );
    };

    const openEmail = (po: any) => {
        setEmailTarget(po);
        setEmailResend(false);
    };

    const closeEmail = () => {
        setEmailTarget(null);
        setEmailResend(false);
    };

    const emailHistory: any[] = emailTarget?.emails ?? [];
    const emailAlreadySent = emailHistory.some(
        (entry) => entry.status === 'sent',
    );

    const sendEmail = () => {
        if (!emailTarget) return;

        setEmailSending(true);
        router.post(
            route('purchase-orders.email', emailTarget.id),
            { resend: emailAlreadySent && emailResend },
            {
                preserveScroll: true,
                onSuccess: () => {
                    const target = emailTarget;

                    setEmailSuccess({
                        number: target.po_number,
                        to: target.supplier_email ?? '',
                        at: new Date().toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                    });
                    closeEmail();
                },
                onError: (errors: any) =>
                    toast.error(
                        (Object.values(errors)[0] as string) ||
                            'Could not email this purchase order.',
                    ),
                onFinish: () => setEmailSending(false),
            },
        );
    };

    const dismissPutaway = () => {
        setPutaway(null);
        setPutawayRows([]);
        router.reload({ only: ['flash'] });
    };

    const submitPutaway = () => {
        if (!putaway) return;

        const lines: PutawayLine[] = [];
        const missing: number[] = [];

        putaway.items.forEach((item, index) => {
            const row = putawayRows[index];
            if (!row) return;

            const quantity = Number(row.quantity);

            if (quantity > 0 && !row.warehouse_location_id) {
                missing.push(index);
                return;
            }

            if (quantity > 0) {
                lines.push({
                    warehouse_location_id: Number(row.warehouse_location_id),
                    product_id: item.product_id,
                    quantity,
                });
            }
        });

        if (missing.length > 0) {
            return toast.error(
                'Choose a bin for every item you want to place.',
            );
        }

        if (lines.length === 0) {
            return toast.error('Pick at least one bin to place goods into.');
        }

        setPutawaySaving(true);
        router.post(
            route('warehousing.putaway.batch'),
            { branch_id: putaway.branch_id, items: lines },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setPutaway(null);
                    setPutawayRows([]);
                },
                onError: (errors: any) =>
                    toast.error(
                        (Object.values(errors)[0] as string) ||
                            'Could not put the goods away.',
                    ),
                onFinish: () => setPutawaySaving(false),
            },
        );
    };

    // --- Deletion Handlers ---
    const handleDelete = (po: any) => {
        setPoToDelete(po);
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (!poToDelete) return;
        router.delete(route('purchase-orders.destroy', poToDelete.id), {
            onSuccess: () => {
                toast.success('Draft PO Deleted');
                setShowDeleteModal(false);
            },
            onError: () => toast.error('Failed to delete PO'),
        });
    };

    // 🟢 Cancellation Handler
    const confirmCancel = () => {
        if (!poToCancel) return;
        router.post(
            route('purchase-orders.cancel', poToCancel.id),
            {},
            {
                onSuccess: () => {
                    toast.success(`PO #${poToCancel.po_number} cancelled`);
                    setShowCancelModal(false);
                },
                onError: () => toast.error('Failed to cancel PO'),
            },
        );
    };

    // --- Approval handlers ---
    const closeReject = () => {
        setRejectTarget(null);
        setRejectReason('');
    };

    const confirmReject = () => {
        if (!rejectTarget) return;

        if (!rejectReason.trim()) {
            return toast.error(
                'Give a reason so the requester knows what to change.',
            );
        }

        setRejecting(true);
        router.post(
            route('purchase-orders.reject', rejectTarget.id),
            { reason: rejectReason.trim() },
            {
                preserveScroll: true,
                onSuccess: () => closeReject(),
                onError: (errors: any) =>
                    toast.error(
                        (Object.values(errors)[0] as string) ||
                            'Could not return this order.',
                    ),
                onFinish: () => setRejecting(false),
            },
        );
    };

    // --- Filters ---
    const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

    const buildQuery = (
        overrides: Partial<typeof filterForm.data> = {},
    ): Record<string, string> => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};
        (
            ['search', 'perPage', 'status', 'dateFrom', 'dateTo'] as const
        ).forEach((key) => {
            const value = merged[key];
            if (
                value !== null &&
                value !== undefined &&
                value !== '' &&
                value !== 'all'
            ) {
                query[key] = String(value);
            }
        });
        return query;
    };

    const syncFilters = (query: Record<string, string>) => {
        filterForm.setData({
            search: query.search ?? '',
            perPage: query.perPage ?? filterForm.data.perPage,
            status: query.status ?? '',
            dateFrom: query.dateFrom ?? null,
            dateTo: query.dateTo ?? null,
        });
    };

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'status',
            label: 'Status',
            placeholder: 'Any status',
            options: [
                { label: 'All statuses', value: 'all' },
                { label: 'Awaiting approval', value: 'pending_approval' },
                { label: 'Draft', value: 'draft' },
                { label: 'Ordered', value: 'ordered' },
                { label: 'Partially received', value: 'partial' },
                { label: 'Received', value: 'received' },
                { label: 'Cancelled', value: 'cancelled' },
            ],
        },
        {
            type: 'date-range',
            label: 'Order date',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const activeFilterCount =
        (filterForm.data.status ? 1 : 0) +
        (filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0);

    const drawerValues: FilterValues = {
        status: filterForm.data.status || '',
        dateFrom: filterForm.data.dateFrom || '',
        dateTo: filterForm.data.dateTo || '',
    };

    const today = new Date().toISOString().split('T')[0];
    const monthStart = new Date();
    monthStart.setDate(1);
    const poPresets: { name: string; query: Record<string, string> }[] = [
        {
            name: 'Awaiting approval',
            query: { status: 'pending_approval' },
        },
        {
            name: 'This month',
            query: {
                dateFrom: monthStart.toISOString().slice(0, 10),
                dateTo: today,
            },
        },
    ];

    const handleSearchChange = (value: string) => {
        filterForm.setData('search', value);
        router.get(
            route('purchase-orders.index'),
            buildQuery({ search: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleReset = () => {
        syncFilters({});
        router.get(
            route('purchase-orders.index'),
            {},
            { preserveState: true, preserveScroll: true },
        );
    };

    const handlePerPageChange = (value: string) => {
        filterForm.setData('perPage', value);
        router.get(
            route('purchase-orders.index'),
            buildQuery({ perPage: value }),
            { preserveState: true, preserveScroll: true },
        );
    };

    const handleApplyFilters = (values: FilterValues) => {
        syncFilters({
            search: filterForm.data.search,
            perPage: filterForm.data.perPage,
            status: values.status || '',
            dateFrom: values.dateFrom || '',
            dateTo: values.dateTo || '',
        });
        router.get(route('purchase-orders.index'), buildQuery(values), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleSavedView = (query: Record<string, string>) => {
        syncFilters(query);
        router.get(
            route('purchase-orders.index'),
            { ...query, perPage: query.perPage ?? filterForm.data.perPage },
            { preserveState: true, preserveScroll: true },
        );
    };

    const openApprovalQueue = () =>
        handleSavedView({ status: 'pending_approval' });

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Purchase Orders" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Purchase orders"
                    count={totalCount}
                    description="Raise orders to suppliers, track what is still in transit, and receive stock as it arrives."
                    actions={
                        <Button
                            onClick={() =>
                                router.get(route('purchase-orders.create'))
                            }
                            className="h-10 rounded-lg bg-primary px-4 font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
                        >
                            <ShoppingCart size={16} className="mr-1.5" />
                            New purchase order
                        </Button>
                    }
                />

                <StatStrip columns={3}>
                    <StatCard
                        label="Draft orders"
                        value={(stats?.draft_count || 0).toLocaleString()}
                        hint="Still being prepared"
                        icon={FileText}
                        tone="neutral"
                    />
                    <StatCard
                        label="Pending arrival"
                        value={`KSh ${formatMoney(stats?.pending_value || 0)}`}
                        hint="Value of stock on order"
                        icon={Truck}
                        tone="primary"
                    />
                    <StatCard
                        label="Completed orders"
                        value={(stats?.received_count || 0).toLocaleString()}
                        hint="Fully received"
                        icon={CheckCircle}
                        tone="success"
                    />
                </StatStrip>

                {canApprove && (stats?.pending_approval_count || 0) > 0 && (
                    <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-warning/10 text-warning">
                                <ShieldCheck className="h-[17px] w-[17px]" />
                            </span>
                            <div>
                                <p className="text-[13.5px] font-semibold text-foreground">
                                    {stats.pending_approval_count} shop{' '}
                                    {stats.pending_approval_count === 1
                                        ? 'order is'
                                        : 'orders are'}{' '}
                                    waiting for approval
                                </p>
                                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                    They stay off the supplier until someone
                                    with the approval ability signs off.
                                </p>
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            className="h-9 shrink-0 rounded-lg px-3 text-[12.5px]"
                            onClick={openApprovalQueue}
                        >
                            Review queue
                        </Button>
                    </div>
                )}

                <div>
                    <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                        Orders
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                        Search by order number, supplier or branch, then open an
                        order to review its lines.
                    </p>
                </div>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={handleSearchChange}
                    searchPlaceholder="Search order number, supplier or branch…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setFilterDrawerOpen(true)}
                >
                    <SavedViews
                        moduleKey="purchase-orders"
                        currentQuery={buildQuery()}
                        onApply={handleSavedView}
                        presets={poPresets}
                    />
                </ModuleToolbar>

                <div>
                    <ComplexModalForm
                        key={
                            selectedPO
                                ? `po-edit-${selectedPO.id}`
                                : 'po-create'
                        }
                        title={
                            mode === 'create'
                                ? 'Create Purchase Order'
                                : mode === 'edit'
                                  ? 'Edit Purchase Order'
                                  : `Purchase order ${selectedPO?.po_number ?? ''}`
                        }
                        description={
                            mode === 'view'
                                ? 'Supplier, order lines and approval trail for this order.'
                                : 'Manage your stock procurement.'
                        }
                        fields={
                            mode === 'view'
                                ? []
                                : PurchaseOrderFormConfig.fields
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
                                : PurchaseOrderFormConfig.buttons
                        }
                        data={poForm.data}
                        setData={handleSetData}
                        processing={poForm.processing}
                        handleSubmit={handleSubmit}
                        errors={poForm.errors}
                        open={modalOpen}
                        onOpenChange={(open) => {
                            if (open) {
                                setMode('create');
                                poForm.reset();
                                setModalOpen(true);
                            } else {
                                closeModal();
                            }
                        }}
                        mode={mode}
                        extraData={lookupData}
                        currentUserContext={null}
                    >
                        {mode === 'view' &&
                            selectedPO?.status === 'pending_approval' && (
                                <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2.5">
                                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                                    <p className="text-[12.5px] leading-relaxed text-foreground">
                                        Awaiting approval. This shop order only
                                        reaches the supplier once someone with
                                        the approval ability signs off.
                                    </p>
                                </div>
                            )}

                        {mode === 'view' && selectedPO?.approval_notes && (
                            <div className="mt-4 rounded-lg border border-orange-300/60 bg-orange-50 px-3 py-2.5 dark:bg-orange-500/10">
                                <p className="text-[10px] font-semibold tracking-[0.12em] text-orange-700 uppercase dark:text-orange-300">
                                    Returned by approver
                                </p>
                                <p className="mt-1 text-[12.5px] leading-relaxed text-foreground">
                                    {selectedPO.approval_notes}
                                </p>
                            </div>
                        )}

                        {mode === 'view' && selectedPO ? (
                            <div className="mt-5 border-t border-border/70 pt-5">
                                <PurchaseOrderSummary po={selectedPO} />
                            </div>
                        ) : (
                            <div className="mt-6 border-t pt-4">
                                <h3 className="mb-3 text-lg font-semibold text-foreground">
                                    Order Items
                                </h3>
                                <PurchaseOrderItemEditor
                                    data={poForm.data.items}
                                    onUpdate={handleItemUpdate}
                                    products={lookupData.products}
                                    mode={mode}
                                />
                            </div>
                        )}
                    </ComplexModalForm>
                </div>

                <ComplexTable
                    moduleName={PurchaseOrderTableConfig.moduleName}
                    columns={PurchaseOrderTableConfig.columns}
                    actions={PurchaseOrderTableConfig.actions}
                    data={purchaseOrders.data}
                    from={purchaseOrders.from}
                    onView={(row: any) => handleOpenModal('view', row)}
                    onRowClick={(row: any) => handleOpenModal('view', row)}
                    onEdit={(row: any) => handleOpenModal('edit', row)}
                    onDelete={handleDelete}
                    onCustomAction={handleCustomAction}
                    onExportPDF={(row: any) =>
                        window.open(
                            route('purchase-orders.export.pdf.single', row.id),
                        )
                    }
                    onExportExcel={(row: any) =>
                        window.open(
                            route(
                                'purchase-orders.export.excel.single',
                                row.id,
                            ),
                        )
                    }
                    onBulkExportPDF={(ids: number[]) =>
                        window.open(
                            route('purchase-orders.bulk-export.pdf', {
                                ids: ids.join(','),
                            }),
                        )
                    }
                    onBulkExportExcel={(ids: number[]) =>
                        window.open(
                            route('purchase-orders.bulk-export.excel', {
                                ids: ids.join(','),
                            }),
                        )
                    }
                    filtered={
                        !!filterForm.data.search ||
                        !!filterForm.data.status ||
                        !!filterForm.data.dateFrom ||
                        !!filterForm.data.dateTo
                    }
                    onClearFilters={handleReset}
                />

                <Pagination
                    products={purchaseOrders}
                    perPage={filterForm.data.perPage}
                    onPerPageChange={handlePerPageChange}
                    totalCount={totalCount}
                    filteredCount={filteredCount}
                    search={filterForm.data.search}
                />

                <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    title="Filter purchase orders"
                    description="Narrow orders by status or the date they were placed."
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
                    if (!open) setPoToDelete(null);
                }}
                title="Delete draft order?"
                confirmLabel="Delete draft"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Purchase order{' '}
                            <span className="font-semibold text-foreground">
                                {poToDelete?.po_number}
                            </span>{' '}
                            is still a draft and will be removed permanently.
                        </span>
                        <span className="block">
                            This action cannot be undone.
                        </span>
                    </span>
                }
                onConfirm={confirmDelete}
            />

            <ConfirmDialog
                open={showCancelModal}
                onOpenChange={(open) => {
                    setShowCancelModal(open);
                    if (!open) setPoToCancel(null);
                }}
                title="Cancel purchase order?"
                confirmLabel="Cancel order"
                cancelLabel="Keep order"
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            You are about to cancel purchase order{' '}
                            <span className="font-semibold text-foreground">
                                {poToCancel?.po_number}
                            </span>
                            .
                        </span>
                        <span className="block">
                            This cannot be undone if the supplier has already
                            processed the order.
                        </span>
                    </span>
                }
                onConfirm={confirmCancel}
            />

            <Dialog
                open={rejectTarget !== null}
                onOpenChange={(open) => {
                    if (!open) closeReject();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Return order · {rejectTarget?.po_number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            The order goes back to the requester as a draft with
                            your note attached. Add what needs to change before
                            it can be approved.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-1.5 px-5 py-4">
                        <Label htmlFor="reject-reason">Reason</Label>
                        <Textarea
                            id="reject-reason"
                            rows={3}
                            maxLength={500}
                            placeholder="E.g., Quantity looks too high for this week's sales."
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                        />
                        <p className="text-right text-[11px] text-muted-foreground tabular">
                            {rejectReason.length}/500
                        </p>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={closeReject}
                            disabled={rejecting}
                        >
                            Keep pending
                        </Button>
                        <Button
                            type="button"
                            onClick={confirmReject}
                            disabled={rejecting}
                        >
                            {rejecting ? 'Returning…' : 'Return to requester'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={receiveTarget !== null}
                onOpenChange={(open) => {
                    if (!open) closeReceive();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Receive goods · {receiveTarget?.po_number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Confirm the delivery arrived. Delivery cost is
                            optional — leave it blank when the supplier does not
                            charge for transport.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 px-5 py-4">
                        {(receiveTarget?.items ?? [])
                            .filter((item: any) => item.tracks_batch)
                            .map((item: any) => (
                                <div
                                    key={item.id}
                                    className="rounded-lg border border-border p-3"
                                >
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        {item.product_name}
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        Batch-tracked — capture the lot and
                                        expiry for this delivery.
                                    </p>
                                    <div className="mt-2 grid grid-cols-2 gap-2">
                                        <Input
                                            className="h-8 text-[12px]"
                                            placeholder="Batch / lot no (optional)"
                                            value={
                                                receiveBatches[item.id]
                                                    ?.batch_no ?? ''
                                            }
                                            onChange={(e) =>
                                                setReceiveBatches((prev) => ({
                                                    ...prev,
                                                    [item.id]: {
                                                        ...prev[item.id],
                                                        batch_no:
                                                            e.target.value,
                                                    },
                                                }))
                                            }
                                        />
                                        <Input
                                            type="date"
                                            aria-label={`${item.product_name} expiry date`}
                                            className="h-8 text-[12px]"
                                            value={
                                                receiveBatches[item.id]
                                                    ?.expiry_date ?? ''
                                            }
                                            onChange={(e) =>
                                                setReceiveBatches((prev) => ({
                                                    ...prev,
                                                    [item.id]: {
                                                        ...prev[item.id],
                                                        expiry_date:
                                                            e.target.value,
                                                    },
                                                }))
                                            }
                                        />
                                    </div>
                                </div>
                            ))}

                        <div className="grid gap-1.5">
                            <Label htmlFor="receive-cost">
                                Delivery cost (KSh)
                            </Label>
                            <Input
                                id="receive-cost"
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                placeholder="Leave blank when no charge"
                                value={receiveCost}
                                onChange={(e) => setReceiveCost(e.target.value)}
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <div>
                                <p className="text-[13px] font-medium text-foreground">
                                    Already paid
                                </p>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Tick if the supplier was settled on
                                    delivery.
                                </p>
                            </div>
                            <Switch
                                checked={receivePaid}
                                onCheckedChange={setReceivePaid}
                                disabled={
                                    !receiveCost || Number(receiveCost) <= 0
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={closeReceive}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={confirmReceive}
                            disabled={receiving}
                        >
                            {receiving ? 'Receiving…' : 'Receive goods'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={costTarget !== null}
                onOpenChange={(open) => {
                    if (!open) closeCost();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Delivery cost · {costTarget?.po_number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            What the supplier charged for delivering this order,
                            and whether it has been settled.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 px-5 py-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="po-cost">Delivery cost (KSh)</Label>
                            <Input
                                id="po-cost"
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                placeholder="Leave blank when no charge"
                                value={costAmount}
                                onChange={(e) => setCostAmount(e.target.value)}
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <div>
                                <p className="text-[13px] font-medium text-foreground">
                                    Paid
                                </p>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Tick once the supplier has been settled.
                                </p>
                            </div>
                            <Switch
                                checked={costPaid}
                                onCheckedChange={setCostPaid}
                                disabled={
                                    !costAmount || Number(costAmount) <= 0
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={closeCost}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={saveCost}
                            disabled={savingCost}
                        >
                            {savingCost ? 'Saving…' : 'Save cost'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={emailTarget !== null}
                onOpenChange={(open) => {
                    if (!open) closeEmail();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[480px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Email purchase order · {emailTarget?.po_number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Sends the same PDF you would print to the supplier's
                            email address on file.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 px-5 py-4">
                        <div className="rounded-lg border border-border px-3 py-2.5">
                            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Recipient
                            </p>
                            {emailTarget?.supplier_email ? (
                                <>
                                    <p className="mt-1 truncate text-[13px] font-medium text-foreground">
                                        {emailTarget.supplier_name}
                                    </p>
                                    <p className="truncate text-[12px] text-muted-foreground">
                                        {emailTarget.supplier_email}
                                    </p>
                                </>
                            ) : (
                                <p className="mt-1 text-[12.5px] text-destructive">
                                    This supplier has no email address on file.
                                    Add one on the Suppliers screen first.
                                </p>
                            )}
                        </div>

                        {emailHistory.length > 0 && (
                            <div className="grid gap-2">
                                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    Email history
                                </p>
                                <div className="grid max-h-[160px] gap-1.5 overflow-y-auto">
                                    {emailHistory.map((entry) => (
                                        <div
                                            key={entry.id}
                                            className="flex items-start justify-between gap-3 rounded-md border border-border px-3 py-2"
                                        >
                                            <div className="min-w-0">
                                                <p className="truncate text-[12.5px] text-foreground">
                                                    {entry.sent_to}
                                                </p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {entry.sent_at} ·{' '}
                                                    {entry.sent_by ?? 'Unknown'}
                                                </p>
                                                {entry.status === 'failed' &&
                                                    entry.error && (
                                                        <p className="mt-0.5 line-clamp-2 text-[11px] text-destructive">
                                                            {entry.error}
                                                        </p>
                                                    )}
                                            </div>
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                                                    entry.status === 'sent'
                                                        ? 'bg-success/10 text-success'
                                                        : 'bg-destructive/10 text-destructive'
                                                }`}
                                            >
                                                {entry.status === 'sent'
                                                    ? 'Sent'
                                                    : 'Failed'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {emailAlreadySent && (
                            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                                <div>
                                    <p className="text-[13px] font-medium text-foreground">
                                        Send again
                                    </p>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        This order was already emailed. Confirm
                                        to send a fresh copy.
                                    </p>
                                </div>
                                <Switch
                                    checked={emailResend}
                                    onCheckedChange={setEmailResend}
                                />
                            </div>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                                emailTarget &&
                                window.open(
                                    route(
                                        'purchase-orders.export.pdf.single',
                                        emailTarget.id,
                                    ),
                                    '_blank',
                                )
                            }
                            disabled={!emailTarget}
                        >
                            Preview PDF
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={closeEmail}
                            disabled={emailSending}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={sendEmail}
                            disabled={
                                emailSending ||
                                !emailTarget?.supplier_email ||
                                (emailAlreadySent && !emailResend)
                            }
                        >
                            {emailSending ? 'Sending…' : 'Send email'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <SuccessSheet
                open={emailSuccess !== null}
                onClose={() => setEmailSuccess(null)}
                title="Purchase order emailed"
                message={
                    emailSuccess
                        ? `${emailSuccess.number} sent to ${emailSuccess.to}`
                        : undefined
                }
                meta={emailSuccess ? `Sent ${emailSuccess.at}` : undefined}
            />

            <Dialog
                open={putaway !== null}
                onOpenChange={(open) => {
                    if (!open) dismissPutaway();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Put the goods away · {putaway?.branch_name}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Stock has landed in the branch. Pick a bin for each
                            item now, or skip and place it later from
                            Warehousing.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid max-h-[55vh] gap-3 overflow-y-auto px-5 py-4">
                        {putaway?.items.map((item, index) => {
                            const row = putawayRows[index];

                            return (
                                <div
                                    key={`${item.product_id}-${index}`}
                                    className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_150px_90px]"
                                >
                                    <div>
                                        <p className="truncate text-[13px] font-medium text-foreground">
                                            {item.name}
                                        </p>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            {item.quantity} unit(s) received
                                        </p>
                                    </div>
                                    <Select
                                        value={row?.warehouse_location_id ?? ''}
                                        onValueChange={(value) =>
                                            setPutawayRows((rows) =>
                                                rows.map((entry, i) =>
                                                    i === index
                                                        ? {
                                                              ...entry,
                                                              warehouse_location_id:
                                                                  value,
                                                          }
                                                        : entry,
                                                ),
                                            )
                                        }
                                    >
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Choose bin…" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {putaway.bins.map((bin) => (
                                                <SelectItem
                                                    key={bin.id}
                                                    value={String(bin.id)}
                                                >
                                                    {bin.path}
                                                    {bin.free !== null
                                                        ? ` (${bin.free} free)`
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Input
                                        type="number"
                                        min="0"
                                        max={item.quantity}
                                        step={QUANTITY_STEP}
                                        inputMode="decimal"
                                        value={row?.quantity ?? ''}
                                        onChange={(e) =>
                                            setPutawayRows((rows) =>
                                                rows.map((entry, i) =>
                                                    i === index
                                                        ? {
                                                              ...entry,
                                                              quantity:
                                                                  e.target
                                                                      .value,
                                                          }
                                                        : entry,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                            );
                        })}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={dismissPutaway}
                            disabled={putawaySaving}
                        >
                            Skip for now
                        </Button>
                        <Button
                            type="button"
                            onClick={submitPutaway}
                            disabled={putawaySaving}
                        >
                            {putawaySaving ? 'Placing…' : 'Put away'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
