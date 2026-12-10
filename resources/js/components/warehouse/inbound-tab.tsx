import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { SuccessSheet } from '@/components/success-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { RichCombobox } from '@/components/ui/rich-combobox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { QUANTITY_STEP } from '@/lib/format';
import { formatCurrency, formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    ArrowLeftRight,
    CalendarClock,
    CheckCircle2,
    ClipboardList,
    Mail,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    ScrollText,
    SkipForward,
    Trash2,
    Truck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { route } from 'ziggy-js';
import { SearchField } from './search-field';
import type { Paginated } from './types';

export interface InboundItem {
    id: number;
    product_id: number;
    product: string;
    sku: string | null;
    tracks_batch: boolean;
    ordered: number;
    received: number;
    remaining: number;
    unit_cost: number;
    line_total: number;
}

export interface InboundReceipt {
    id: number;
    at: string | null;
    by: string | null;
    good: number;
    damaged: number;
    missing: number;
    delivery_cost: number | null;
    paid: boolean;
    notes: string | null;
}

export interface InboundEmail {
    id: number;
    sent_to: string;
    sent_by: string | null;
    status: string;
    error: string | null;
    sent_at: string | null;
}

export interface InboundRow {
    id: number;
    number: string;
    supplier: string;
    supplier_phone: string | null;
    supplier_email: string | null;
    emails: InboundEmail[];
    status: string;
    expected: string | null;
    overdue: boolean;
    days: number;
    total: number;
    schedule: {
        id: number;
        label: string;
        next_expected: string | null;
    } | null;
    items_count: number;
    units_outstanding: number;
    shortage_units: number;
    damaged_units: number;
    items: InboundItem[];
    receipts: InboundReceipt[];
    received_at: string | null;
    notes: string | null;
}

export interface InboundTransferRow {
    id: number;
    reference: string;
    status: string;
    bucket: 'expected' | 'inbound' | 'received' | 'denied';
    source: string;
    source_code: string | null;
    scheduled: string | null;
    overdue: boolean;
    days: number;
    transfer_date: string | null;
    approved_at: string | null;
    received_at: string | null;
    received_by: string | null;
    items_count: number;
    units: number;
    delivery_type: string | null;
    vehicle: string | null;
    driver: string | null;
    carrier: string | null;
    tracking: string | null;
    items: {
        id: number;
        product: string;
        sku: string | null;
        quantity: number;
    }[];
    notes: string | null;
}

export interface InboundTransferCounts {
    all: number;
    expected: number;
    inbound: number;
    received: number;
    denied: number;
}

export interface InboundTransferStats {
    expected: number;
    inbound: number;
    received: number;
    denied: number;
    units: number;
    overdue: number;
}

export interface InboundLogRow {
    id: string;
    kind: string;
    group: 'orders' | 'receipts' | 'transfers';
    at: string | null;
    date: string;
    document: string;
    document_type: 'po' | 'transfer';
    document_id: number;
    party: string;
    status: string;
    expected: string | null;
    notes: string | null;
    amount: number | null;
    units: number | null;
    damaged: number;
    missing: number;
    actor: string | null;
    date_only: boolean;
}

export interface InboundLogCounts {
    all: number;
    orders: number;
    receipts: number;
    transfers: number;
}

export interface ScheduleRow {
    id: number;
    supplier_id: number;
    supplier: string;
    supplier_phone: string | null;
    cadence_type: 'interval' | 'weekly';
    interval_days: number | null;
    weekday: number | null;
    cadence_label: string;
    next_expected: string;
    overdue: boolean;
    days_late: number;
    due_in: number;
    is_active: boolean;
    notes: string | null;
    items_count: number;
    items: {
        product_id: number;
        product: string;
        sku: string | null;
        quantity: number;
        unit_cost: number | null;
    }[];
    open_po: { id: number; number: string; status: string } | null;
}

export interface InboundOperator {
    pack: 'none' | 'standard' | 'advanced';
    receivesDeliveries: boolean;
    suppliers: { id: number; name: string; phone: string | null }[];
    products: {
        id: number;
        name: string;
        sku: string | null;
        on_hand: number;
        cost: number | null;
    }[];
    can: {
        create: boolean;
        confirm: boolean;
        receive: boolean;
        cancel: boolean;
        manageSchedules: boolean;
        generate: boolean;
        print: boolean;
        email: boolean;
        receiveTransfer: boolean;
        printTransfers: boolean;
    };
}

export interface InboundCounts {
    all: number;
    awaiting: number;
    confirmed: number;
    partial: number;
    received: number;
    cancelled: number;
}

export interface InboundPoStats {
    awaiting: number;
    confirmed: number;
    overdue: number;
    partial: number;
    received: number;
    value: number;
}

export type InboundSub = 'po' | 'transfers' | 'log';

interface InboundTabProps {
    branchId: number;
    branchName: string;
    sub: InboundSub;
    status: string | null;
    inbound: Paginated<InboundRow>;
    transfers: Paginated<InboundTransferRow> | null;
    logEvents: Paginated<InboundLogRow> | null;
    logCounts: InboundLogCounts | null;
    counts: InboundCounts | InboundTransferCounts;
    stats: InboundPoStats | InboundTransferStats;
    schedules: ScheduleRow[];
    operator: InboundOperator;
    dateFrom: string | null;
    dateTo: string | null;
    printPurchaseOrder: number | null;
}

const todayIso = () => new Date().toLocaleDateString('en-CA');

const weekdays = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
];

interface ReceiveLine {
    good: string;
    damaged: string;
    missing: string;
    batch_no: string;
    expiry_date: string;
}

interface ScheduleDraftLine {
    productId: string;
    quantity: string;
    unitCost: string;
}

interface ScheduleDraft {
    supplierId: string;
    cadenceType: 'interval' | 'weekly';
    intervalDays: string;
    weekday: string;
    nextExpected: string;
    isActive: boolean;
    notes: string;
    items: ScheduleDraftLine[];
}

interface PurchaseDraftLine {
    productId: string;
    quantity: string;
    cost: string;
}

export function InboundTab({
    branchId,
    branchName,
    sub,
    status,
    inbound,
    transfers,
    logEvents,
    logCounts,
    counts,
    stats,
    schedules,
    operator,
    dateFrom,
    dateTo,
    printPurchaseOrder,
}: InboundTabProps) {
    const [search, setSearch] = useState('');
    const [detail, setDetail] = useState<InboundRow | null>(null);
    const [fromDate, setFromDate] = useState(dateFrom ?? '');
    const [toDate, setToDate] = useState(dateTo ?? '');
    const [selected, setSelected] = useState<number[]>([]);
    const printedPo = useRef<number | null>(null);

    const [receiveTarget, setReceiveTarget] = useState<InboundRow | null>(null);
    const [receiveLines, setReceiveLines] = useState<
        Record<number, ReceiveLine>
    >({});
    const [receiveCost, setReceiveCost] = useState('');
    const [receivePaid, setReceivePaid] = useState(false);
    const [receiveNotes, setReceiveNotes] = useState('');
    const [receiving, setReceiving] = useState(false);

    const [closeShortTarget, setCloseShortTarget] = useState<InboundRow | null>(
        null,
    );
    const [closing, setClosing] = useState(false);

    const [cancelTarget, setCancelTarget] = useState<InboundRow | null>(null);
    const [cancelling, setCancelling] = useState(false);

    const [emailTarget, setEmailTarget] = useState<InboundRow | null>(null);
    const [emailResend, setEmailResend] = useState(false);
    const [emailSending, setEmailSending] = useState(false);
    const [emailSuccess, setEmailSuccess] = useState<{
        number: string;
        to: string;
        at: string;
    } | null>(null);

    const [purchaseOpen, setPurchaseOpen] = useState(false);
    const [purchaseStep, setPurchaseStep] = useState<'details' | 'preview'>(
        'details',
    );
    const [purchaseBusy, setPurchaseBusy] = useState(false);
    const [purchase, setPurchase] = useState<{
        supplierId: string;
        scheduleId: string;
        orderDate: string;
        expectedDate: string;
        notes: string;
        printAfter: boolean;
        items: PurchaseDraftLine[];
    }>({
        supplierId: '',
        scheduleId: '',
        orderDate: todayIso(),
        expectedDate: '',
        notes: '',
        printAfter: false,
        items: [{ productId: '', quantity: '', cost: '' }],
    });

    const [scheduleOpen, setScheduleOpen] = useState(false);
    const [scheduleBusy, setScheduleBusy] = useState(false);
    const [scheduleEditing, setScheduleEditing] = useState<ScheduleRow | null>(
        null,
    );
    const [deleteSchedule, setDeleteSchedule] = useState<ScheduleRow | null>(
        null,
    );
    const [deletingSchedule, setDeletingSchedule] = useState(false);
    const [draft, setDraft] = useState<ScheduleDraft>({
        supplierId: '',
        cadenceType: 'interval',
        intervalDays: '7',
        weekday: '1',
        nextExpected: todayIso(),
        isActive: true,
        notes: '',
        items: [{ productId: '', quantity: '', unitCost: '' }],
    });

    const general = operator.pack !== 'advanced';

    const rows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return inbound.data.filter((row) => {
            if (term === '') return true;

            return `${row.number} ${row.supplier} ${row.schedule?.label ?? ''}`
                .toLowerCase()
                .includes(term);
        });
    }, [inbound.data, search]);

    useEffect(() => {
        const id = Number(printPurchaseOrder);

        if (!id || printedPo.current === id) return;

        printedPo.current = id;
        window.open(route('purchase-orders.export.pdf.single', id), '_blank');
    }, [printPurchaseOrder]);

    useEffect(() => {
        setSelected([]);
    }, [inbound.current_page, status]);

    useEffect(() => {
        setFromDate(dateFrom ?? '');
        setToDate(dateTo ?? '');
    }, [dateFrom, dateTo]);

    const dated = Boolean(fromDate || toDate);

    const visit = (
        next: {
            from?: string;
            to?: string;
            status?: string | null;
        } = {},
    ) => {
        const nextStatus = next.status !== undefined ? next.status : status;

        router.get(
            '/warehousing',
            {
                tab: 'inbound',
                sub,
                branch: branchId,
                date_from: next.from ?? fromDate,
                date_to: next.to ?? toDate,
                status: nextStatus || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const clearDates = () => {
        setFromDate('');
        setToDate('');
        visit({ from: '', to: '' });
    };

    const visibleIds = rows.map((row) => row.id);
    const allSelected =
        visibleIds.length > 0 &&
        visibleIds.every((id) => selected.includes(id));

    const toggleSelected = (id: number) =>
        setSelected((current) =>
            current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
        );

    const toggleAll = () =>
        setSelected(allSelected ? [] : [...new Set(visibleIds)]);

    const printPurchase = (id: number) =>
        window.open(route('purchase-orders.export.pdf.single', id), '_blank');

    const printSelected = () => {
        if (selected.length === 0) return;

        window.open(
            route('purchase-orders.bulk-export.pdf', {
                ids: selected.join(','),
            }),
            '_blank',
        );
    };

    const columnCount = operator.can.print ? 9 : 8;

    const openEmail = (row: InboundRow) => {
        setDetail(null);
        setEmailTarget(row);
        setEmailResend(false);
    };

    const closeEmail = () => {
        setEmailTarget(null);
        setEmailResend(false);
    };

    const emailHistory: InboundEmail[] = emailTarget?.emails ?? [];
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
                        number: target.number,
                        to: target.supplier_email ?? '',
                        at: new Date().toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                    });
                    closeEmail();
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ||
                            'Could not email this purchase order.',
                    ),
                onFinish: () => setEmailSending(false),
            },
        );
    };

    const confirmOrder = (row: InboundRow) =>
        router.post(
            `/purchase-orders/${row.id}/mark-ordered`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    setDetail(null);
                    toast.success(
                        `${row.number} confirmed — awaiting delivery.`,
                    );
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not confirm this order.',
                    ),
            },
        );

    const openReceive = (row: InboundRow) => {
        const lines: Record<number, ReceiveLine> = {};

        row.items.forEach((item) => {
            if (item.remaining > 0) {
                lines[item.id] = {
                    good: String(item.remaining),
                    damaged: '0',
                    missing: '0',
                    batch_no: '',
                    expiry_date: '',
                };
            }
        });

        setReceiveLines(lines);
        setReceiveCost('');
        setReceivePaid(false);
        setReceiveNotes('');
        setReceiveTarget(row);
    };

    const patchReceiveLine = (id: number, patch: Partial<ReceiveLine>) =>
        setReceiveLines((lines) => {
            const next = { ...lines, [id]: { ...lines[id], ...patch } };

            if (general) {
                const item = receiveTarget?.items.find(
                    (entry) => entry.id === id,
                );
                const good = Number(next[id].good) || 0;
                const damaged = Number(next[id].damaged) || 0;
                const missing = Math.max(
                    0,
                    (item?.remaining ?? 0) - good - damaged,
                );
                next[id].missing = String(missing);
            }

            return next;
        });

    const submitReceive = () => {
        if (!receiveTarget) return;

        const items = receiveTarget.items
            .filter((item) => item.remaining > 0)
            .map((item) => {
                const line = receiveLines[item.id] ?? {
                    good: '0',
                    damaged: '0',
                    missing: '0',
                    batch_no: '',
                    expiry_date: '',
                };
                const good = Number(line.good) || 0;
                const damaged = Number(line.damaged) || 0;
                const missing = Number(line.missing) || 0;

                if (good + damaged + missing > item.remaining) {
                    toast.error(
                        `${item.product}: more units entered than the ${item.remaining} outstanding.`,
                    );
                    return null;
                }

                if (general && good + damaged + missing !== item.remaining) {
                    toast.error(
                        `${item.product}: account for all ${item.remaining} outstanding units.`,
                    );
                    return null;
                }

                if (
                    item.tracks_batch &&
                    good > 0 &&
                    line.expiry_date.trim() === ''
                ) {
                    toast.error(
                        `${item.product}: enter the batch expiry date before receiving.`,
                    );
                    return null;
                }

                return {
                    id: item.id,
                    good,
                    damaged,
                    missing,
                    batch_no: line.batch_no.trim() || null,
                    expiry_date: line.expiry_date.trim() || null,
                };
            });

        if (items.some((item) => item === null)) return;

        router.post(
            `/purchase-orders/${receiveTarget.id}/receive`,
            {
                items,
                delivery_cost:
                    receiveCost.trim() === '' ? null : Number(receiveCost),
                delivery_cost_paid: receivePaid,
                notes: receiveNotes.trim() || null,
            },
            {
                preserveScroll: true,
                onStart: () => setReceiving(true),
                onFinish: () => setReceiving(false),
                onSuccess: () => {
                    setReceiveTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not receive this delivery.',
                    ),
            },
        );
    };

    const submitCloseShort = () => {
        if (!closeShortTarget) return;

        router.post(
            `/purchase-orders/${closeShortTarget.id}/close-short`,
            {},
            {
                preserveScroll: true,
                onStart: () => setClosing(true),
                onFinish: () => setClosing(false),
                onSuccess: () => {
                    setCloseShortTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not close this delivery.',
                    ),
            },
        );
    };

    const submitCancel = () => {
        if (!cancelTarget) return;

        router.post(
            `/purchase-orders/${cancelTarget.id}/cancel`,
            {},
            {
                preserveScroll: true,
                onStart: () => setCancelling(true),
                onFinish: () => setCancelling(false),
                onSuccess: () => {
                    setCancelTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not cancel this order.',
                    ),
            },
        );
    };

    const purchaseSchedules = schedules.filter(
        (schedule) =>
            !purchase.supplierId ||
            schedule.supplier_id === Number(purchase.supplierId),
    );

    const applyPurchaseSchedule = (value: string) => {
        const schedule = schedules.find((entry) => String(entry.id) === value);

        if (!schedule) {
            setPurchase((current) => ({ ...current, scheduleId: '' }));
            return;
        }

        setPurchase((current) => ({
            ...current,
            scheduleId: value,
            expectedDate: schedule.next_expected,
            items:
                schedule.items.length === 0
                    ? current.items
                    : schedule.items.map((item) => {
                          const product = operator.products.find(
                              (entry) => entry.id === item.product_id,
                          );
                          const fallback =
                              item.unit_cost ?? product?.cost ?? null;

                          return {
                              productId: String(item.product_id),
                              quantity: String(item.quantity),
                              cost: fallback === null ? '' : String(fallback),
                          };
                      }),
        }));
    };

    const patchPurchaseLine = (
        index: number,
        patch: Partial<PurchaseDraftLine>,
    ) =>
        setPurchase((current) => ({
            ...current,
            items: current.items.map((line, position) =>
                position === index ? { ...line, ...patch } : line,
            ),
        }));

    const purchaseTotal = purchase.items.reduce(
        (sum, line) =>
            sum + (Number(line.quantity) || 0) * (Number(line.cost) || 0),
        0,
    );

    const purchasePreviewLines = purchase.items
        .filter((line) => line.productId && Number(line.quantity) > 0)
        .map((line) => {
            const product = operator.products.find(
                (entry) => String(entry.id) === line.productId,
            );

            return {
                product: product?.name ?? 'Product',
                sku: product?.sku ?? null,
                quantity: Number(line.quantity) || 0,
                cost: Number(line.cost) || 0,
                total: (Number(line.quantity) || 0) * (Number(line.cost) || 0),
            };
        });

    const purchaseSupplierName =
        operator.suppliers.find(
            (supplier) => String(supplier.id) === purchase.supplierId,
        )?.name ?? 'Supplier not chosen';

    const purchaseScheduleLabel = schedules.find(
        (schedule) => String(schedule.id) === purchase.scheduleId,
    )?.cadence_label;

    const openPurchasePreview = () => {
        if (!purchase.supplierId) {
            toast.error('Pick the supplier this order goes to.');
            return;
        }

        if (purchasePreviewLines.length === 0) {
            toast.error('Add at least one product and quantity.');
            return;
        }

        setPurchaseStep('preview');
    };

    const submitPurchase = () => {
        if (!purchase.supplierId) {
            toast.error('Pick the supplier this order goes to.');
            return;
        }

        const items = purchase.items
            .filter((line) => line.productId && Number(line.quantity) > 0)
            .map((line) => ({
                product_id: Number(line.productId),
                quantity: Number(line.quantity),
                cost: Number(line.cost) || 0,
            }));

        if (items.length === 0) {
            toast.error('Add at least one product and quantity.');
            return;
        }

        router.post(
            '/purchase-orders',
            {
                supplier_id: Number(purchase.supplierId),
                branch_id: branchId,
                supplier_delivery_schedule_id: purchase.scheduleId
                    ? Number(purchase.scheduleId)
                    : null,
                order_date: purchase.orderDate,
                expected_delivery_date: purchase.expectedDate || null,
                notes: purchase.notes.trim() || null,
                from_inbound: true,
                print_after: purchase.printAfter,
                items,
            },
            {
                preserveScroll: true,
                onStart: () => setPurchaseBusy(true),
                onFinish: () => setPurchaseBusy(false),
                onSuccess: () => setPurchaseOpen(false),
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not create the purchase order.',
                    ),
            },
        );
    };

    const openScheduleEditor = (schedule: ScheduleRow | null) => {
        setScheduleEditing(schedule);

        if (schedule) {
            setDraft({
                supplierId: String(schedule.supplier_id),
                cadenceType: schedule.cadence_type,
                intervalDays: schedule.interval_days
                    ? String(schedule.interval_days)
                    : '7',
                weekday:
                    schedule.weekday === null ? '1' : String(schedule.weekday),
                nextExpected: schedule.next_expected,
                isActive: schedule.is_active,
                notes: schedule.notes ?? '',
                items:
                    schedule.items.length === 0
                        ? [{ productId: '', quantity: '', unitCost: '' }]
                        : schedule.items.map((item) => ({
                              productId: String(item.product_id),
                              quantity: String(item.quantity),
                              unitCost:
                                  item.unit_cost === null
                                      ? ''
                                      : String(item.unit_cost),
                          })),
            });
        } else {
            setDraft({
                supplierId: '',
                cadenceType: 'interval',
                intervalDays: '7',
                weekday: '1',
                nextExpected: todayIso(),
                isActive: true,
                notes: '',
                items: [{ productId: '', quantity: '', unitCost: '' }],
            });
        }

        setScheduleOpen(true);
    };

    const patchDraftLine = (index: number, patch: Partial<ScheduleDraftLine>) =>
        setDraft((current) => ({
            ...current,
            items: current.items.map((line, position) =>
                position === index ? { ...line, ...patch } : line,
            ),
        }));

    const submitSchedule = () => {
        if (!draft.supplierId) {
            toast.error('Pick the supplier for this schedule.');
            return;
        }

        const items = draft.items
            .filter((line) => line.productId && Number(line.quantity) > 0)
            .map((line) => ({
                product_id: Number(line.productId),
                quantity: Number(line.quantity),
                unit_cost:
                    line.unitCost.trim() === '' ? null : Number(line.unitCost),
            }));

        const payload = {
            branch_id: branchId,
            supplier_id: Number(draft.supplierId),
            cadence_type: draft.cadenceType,
            interval_days:
                draft.cadenceType === 'interval'
                    ? Number(draft.intervalDays) || 1
                    : null,
            weekday:
                draft.cadenceType === 'weekly' ? Number(draft.weekday) : null,
            next_expected_date: draft.nextExpected,
            is_active: draft.isActive,
            notes: draft.notes.trim() || null,
            items,
        };

        const options = {
            preserveScroll: true,
            onStart: () => setScheduleBusy(true),
            onFinish: () => setScheduleBusy(false),
            onSuccess: () => setScheduleOpen(false),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not save the delivery schedule.',
                ),
        };

        if (scheduleEditing) {
            router.put(
                `/supplier-delivery-schedules/${scheduleEditing.id}`,
                payload,
                options,
            );
        } else {
            router.post('/supplier-delivery-schedules', payload, options);
        }
    };

    const confirmDeleteSchedule = () => {
        if (!deleteSchedule) return;

        router.delete(`/supplier-delivery-schedules/${deleteSchedule.id}`, {
            preserveScroll: true,
            onStart: () => setDeletingSchedule(true),
            onFinish: () => setDeletingSchedule(false),
            onSuccess: () => setDeleteSchedule(null),
            onError: (errors) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not remove this schedule.',
                ),
        });
    };

    const generate = (schedule: ScheduleRow) =>
        router.post(
            `/supplier-delivery-schedules/${schedule.id}/generate`,
            {},
            {
                preserveScroll: true,
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not generate the purchase order.',
                    ),
            },
        );

    const skip = (schedule: ScheduleRow) =>
        router.post(
            `/supplier-delivery-schedules/${schedule.id}/skip`,
            {},
            { preserveScroll: true },
        );

    const poCounts = counts as InboundCounts;
    const poStats = stats as InboundPoStats;

    const statusChips: { id: string; label: string; count: number }[] = [
        { id: '', label: 'All', count: poCounts.all },
        {
            id: 'draft',
            label: 'Awaiting confirmation',
            count: poCounts.awaiting,
        },
        { id: 'ordered', label: 'Confirmed', count: poCounts.confirmed },
        { id: 'partial', label: 'Part received', count: poCounts.partial },
        { id: 'received', label: 'Received', count: poCounts.received },
        { id: 'cancelled', label: 'Cancelled', count: poCounts.cancelled },
    ];

    const subTabs: {
        id: InboundSub;
        label: string;
        icon: typeof ClipboardList;
        pending?: boolean;
    }[] = [
        { id: 'po', label: 'PO & Deliveries', icon: ClipboardList },
        {
            id: 'transfers',
            label: 'Transfers',
            icon: ArrowLeftRight,
        },
        { id: 'log', label: 'Inbound Log', icon: ScrollText },
    ];

    const poStatusMeta = (row: InboundRow) => {
        switch (row.status) {
            case 'draft':
                return {
                    label: 'Awaiting confirmation',
                    variant: 'outline' as const,
                    className: 'border-warning/50 text-warning',
                };
            case 'partial':
                return {
                    label: 'Part received',
                    variant: 'secondary' as const,
                    className: undefined,
                };
            case 'received':
                return {
                    label: 'Received',
                    variant: 'default' as const,
                    className: undefined,
                };
            case 'cancelled':
                return {
                    label: 'Cancelled',
                    variant: 'outline' as const,
                    className: 'text-muted-foreground',
                };
            default:
                return {
                    label: 'Confirmed',
                    variant: 'outline' as const,
                    className: undefined,
                };
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {subTabs.map((entry) => {
                    const Icon = entry.icon;
                    const active = entry.id === sub;

                    return (
                        <button
                            key={entry.id}
                            type="button"
                            disabled={entry.pending}
                            title={
                                entry.pending
                                    ? `${entry.label} arrives in the next step`
                                    : undefined
                            }
                            onClick={() =>
                                !entry.pending &&
                                !active &&
                                router.get(
                                    '/warehousing',
                                    {
                                        tab: 'inbound',
                                        sub: entry.id,
                                        branch: branchId,
                                        date_from: fromDate || undefined,
                                        date_to: toDate || undefined,
                                    },
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                )
                            }
                            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all ${
                                active
                                    ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                    : entry.pending
                                      ? 'cursor-not-allowed text-muted-foreground/40'
                                      : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                            }`}
                        >
                            <Icon
                                size={15}
                                className={active ? 'text-primary' : ''}
                            />
                            {entry.label}
                            {entry.pending && (
                                <span className="rounded-full border border-border px-1.5 py-px text-[9px] font-medium tracking-[0.06em] text-muted-foreground/70 uppercase">
                                    Next
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {sub === 'po' ? (
                <>
                    <StatStrip columns={4}>
                        <StatCard
                            label="Awaiting confirmation"
                            value={poStats.awaiting}
                            hint={
                                poStats.awaiting > 0
                                    ? 'Supplier has not acknowledged yet'
                                    : 'Nothing pending'
                            }
                            icon={Mail}
                            tone={poStats.awaiting > 0 ? 'warning' : 'neutral'}
                        />
                        <StatCard
                            label="Confirmed"
                            value={poStats.confirmed}
                            hint={
                                poStats.overdue > 0
                                    ? `${poStats.overdue} overdue`
                                    : 'All on schedule'
                            }
                            icon={Truck}
                            tone={poStats.overdue > 0 ? 'danger' : 'primary'}
                        />
                        <StatCard
                            label="Part received"
                            value={poStats.partial}
                            hint="Deliveries still in progress"
                            icon={ClipboardList}
                            tone="info"
                        />
                        <StatCard
                            label="Received"
                            value={poStats.received}
                            hint="Completed in this window"
                            icon={CheckCircle2}
                            tone="success"
                        />
                    </StatStrip>

                    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
                            <div>
                                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                    <CalendarClock className="h-4 w-4 text-primary" />
                                    Delivery schedules
                                </h2>
                                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                    Recurring supplier cycles into {branchName}.
                                    Generate an order in one click when a
                                    delivery is due, or keep one-off orders
                                    alongside them.
                                </p>
                            </div>
                            {operator.can.manageSchedules && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={() => openScheduleEditor(null)}
                                >
                                    <Plus className="h-3.5 w-3.5" /> New
                                    schedule
                                </Button>
                            )}
                        </div>

                        {schedules.length === 0 ? (
                            <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
                                <p className="text-[12.5px] font-medium text-foreground">
                                    No recurring deliveries set up.
                                </p>
                                <p className="max-w-md text-[11.5px] text-muted-foreground">
                                    Add a schedule for suppliers that deliver on
                                    a rhythm — every 4, 7 or 10 days, or a fixed
                                    weekday. You can still raise one-off
                                    purchase orders any time.
                                </p>
                            </div>
                        ) : (
                            <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
                                {schedules.map((schedule) => {
                                    const canGenerate =
                                        operator.can.generate &&
                                        schedule.is_active &&
                                        schedule.items_count > 0 &&
                                        !schedule.open_po;

                                    return (
                                        <div
                                            key={schedule.id}
                                            className="flex flex-col rounded-xl border border-border bg-background p-3.5 transition-colors hover:border-primary/30"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-[13px] font-semibold text-foreground">
                                                        {schedule.supplier}
                                                    </p>
                                                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                                        {schedule.cadence_label}{' '}
                                                        · {schedule.items_count}{' '}
                                                        product
                                                        {schedule.items_count ===
                                                        1
                                                            ? ''
                                                            : 's'}
                                                    </p>
                                                </div>
                                                {schedule.is_active ? (
                                                    schedule.overdue ? (
                                                        <Badge variant="destructive">
                                                            {schedule.days_late}
                                                            d late
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="outline"
                                                            className="whitespace-nowrap"
                                                        >
                                                            in {schedule.due_in}
                                                            d
                                                        </Badge>
                                                    )
                                                ) : (
                                                    <Badge variant="secondary">
                                                        Paused
                                                    </Badge>
                                                )}
                                            </div>

                                            <div className="mt-3 flex items-baseline gap-2">
                                                <span
                                                    className={`text-[15px] font-semibold tabular-nums ${
                                                        schedule.overdue &&
                                                        schedule.is_active
                                                            ? 'text-destructive'
                                                            : 'text-foreground'
                                                    }`}
                                                >
                                                    {formatDate(
                                                        schedule.next_expected,
                                                    )}
                                                </span>
                                                <span className="text-[10.5px] text-muted-foreground">
                                                    next expected
                                                </span>
                                            </div>

                                            {schedule.items.length > 0 && (
                                                <p className="mt-1 truncate text-[11px] text-muted-foreground">
                                                    {schedule.items
                                                        .map(
                                                            (item) =>
                                                                `${item.product} ×${item.quantity}`,
                                                        )
                                                        .join(' · ')}
                                                </p>
                                            )}

                                            {schedule.open_po ? (
                                                <p className="mt-2 inline-flex w-fit items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[10.5px] font-medium text-secondary-foreground">
                                                    <ClipboardList className="h-3 w-3" />
                                                    {schedule.open_po.number} ·{' '}
                                                    {schedule.open_po.status}
                                                </p>
                                            ) : null}

                                            <div className="mt-auto flex items-center gap-1 pt-3">
                                                {operator.can.generate && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="h-7 gap-1 text-[11.5px]"
                                                        disabled={!canGenerate}
                                                        title={
                                                            canGenerate
                                                                ? undefined
                                                                : !schedule.is_active
                                                                  ? 'Resume the schedule first'
                                                                  : schedule.open_po
                                                                    ? 'An open PO already exists for this cycle'
                                                                    : 'Add products to the schedule first'
                                                        }
                                                        onClick={() =>
                                                            generate(schedule)
                                                        }
                                                    >
                                                        <RefreshCw className="h-3 w-3" />
                                                        Generate PO
                                                    </Button>
                                                )}
                                                {operator.can
                                                    .manageSchedules && (
                                                    <>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-7 w-7"
                                                            title="Edit schedule"
                                                            onClick={() =>
                                                                openScheduleEditor(
                                                                    schedule,
                                                                )
                                                            }
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-7 w-7"
                                                            title="Skip this cycle"
                                                            onClick={() =>
                                                                skip(schedule)
                                                            }
                                                        >
                                                            <SkipForward className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="ml-auto h-7 w-7 text-muted-foreground hover:text-destructive"
                                                            title="Remove schedule"
                                                            onClick={() =>
                                                                setDeleteSchedule(
                                                                    schedule,
                                                                )
                                                            }
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                        <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                        <Truck className="h-4 w-4 text-primary" />
                                        Purchase orders
                                    </h2>
                                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                        Every order for this branch stays on the
                                        register — awaiting confirmation,
                                        confirmed, part received, closed or
                                        cancelled. Window defaults to this
                                        month.
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                                        Open commitment{' '}
                                        <span className="font-medium text-foreground tabular-nums">
                                            {formatCurrency(poStats.value)}
                                        </span>{' '}
                                        (KSh)
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <p className="text-[11.5px] text-muted-foreground">
                                        {inbound.total === 0
                                            ? 'No rows'
                                            : `Showing ${inbound.from}–${inbound.to} of ${inbound.total}`}
                                    </p>
                                    {operator.can.create && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-8 gap-1"
                                            onClick={() => {
                                                setPurchase({
                                                    supplierId: '',
                                                    scheduleId: '',
                                                    orderDate: todayIso(),
                                                    expectedDate: '',
                                                    notes: '',
                                                    printAfter: false,
                                                    items: [
                                                        {
                                                            productId: '',
                                                            quantity: '',
                                                            cost: '',
                                                        },
                                                    ],
                                                });
                                                setPurchaseStep('details');
                                                setPurchaseOpen(true);
                                            }}
                                        >
                                            <Plus className="h-3.5 w-3.5" /> New
                                            purchase order
                                        </Button>
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <SearchField
                                    value={search}
                                    onChange={setSearch}
                                    placeholder="Search PO, supplier or schedule"
                                />
                                <div className="-mx-1 flex items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                    {statusChips.map((entry) => (
                                        <button
                                            key={entry.id || 'all'}
                                            type="button"
                                            onClick={() =>
                                                visit({ status: entry.id })
                                            }
                                            className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                                                (status ?? '') === entry.id
                                                    ? 'bg-card text-primary shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {entry.label}
                                            <span className="tabular-nums opacity-60">
                                                {entry.count}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                        <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            Expected from
                                        </span>
                                        <input
                                            type="date"
                                            value={fromDate}
                                            max={toDate || undefined}
                                            onChange={(event) => {
                                                setFromDate(event.target.value);
                                                visit({
                                                    from: event.target.value,
                                                });
                                            }}
                                            className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                            aria-label="Show orders expected from this date"
                                        />
                                    </label>
                                    <span className="text-[11px] text-muted-foreground/70">
                                        →
                                    </span>
                                    <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                        <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            To
                                        </span>
                                        <input
                                            type="date"
                                            value={toDate}
                                            min={fromDate || undefined}
                                            onChange={(event) => {
                                                setToDate(event.target.value);
                                                visit({
                                                    to: event.target.value,
                                                });
                                            }}
                                            className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                            aria-label="Show orders expected up to this date"
                                        />
                                    </label>
                                    {dated && (
                                        <button
                                            type="button"
                                            onClick={clearDates}
                                            className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                {operator.can.print && selected.length > 0 && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-8 gap-1"
                                        onClick={printSelected}
                                    >
                                        <Printer className="h-3.5 w-3.5" />{' '}
                                        Print selected ({selected.length})
                                    </Button>
                                )}
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="hidden w-full text-[12.5px] md:table">
                                <thead>
                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                        {operator.can.print && (
                                            <th className="w-8 px-3 py-2">
                                                <Checkbox
                                                    checked={allSelected}
                                                    onCheckedChange={toggleAll}
                                                    aria-label="Select every purchase order on this page"
                                                />
                                            </th>
                                        )}
                                        <th className="px-4 py-2 font-semibold">
                                            Order
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Supplier
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Cycle
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Expected
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Outstanding
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Value
                                        </th>
                                        <th className="px-4 py-2 text-right font-semibold">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={columnCount}
                                                className="px-4 py-10 text-center text-muted-foreground"
                                            >
                                                {inbound.total === 0
                                                    ? 'No purchase orders in this window.'
                                                    : 'Nothing matches this search or status.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        rows.map((row) => (
                                            <tr
                                                key={row.id}
                                                className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/30"
                                                onClick={() => setDetail(row)}
                                            >
                                                {operator.can.print && (
                                                    <td
                                                        className="px-3 py-2.5"
                                                        onClick={(event) =>
                                                            event.stopPropagation()
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={selected.includes(
                                                                row.id,
                                                            )}
                                                            onCheckedChange={() =>
                                                                toggleSelected(
                                                                    row.id,
                                                                )
                                                            }
                                                            aria-label={`Select ${row.number}`}
                                                        />
                                                    </td>
                                                )}
                                                <td className="px-4 py-2.5">
                                                    <p className="font-medium text-foreground">
                                                        {row.number}
                                                    </p>
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        {row.schedule
                                                            ? `${row.schedule.label} cycle`
                                                            : 'One-off order'}
                                                    </p>
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <p className="text-foreground">
                                                        {row.supplier}
                                                    </p>
                                                    {row.supplier_phone && (
                                                        <p className="text-[10.5px] text-muted-foreground">
                                                            {row.supplier_phone}
                                                        </p>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    {row.schedule ? (
                                                        <Badge
                                                            variant="outline"
                                                            className="font-normal"
                                                        >
                                                            {row.schedule.label}
                                                        </Badge>
                                                    ) : (
                                                        <span className="text-[11px] text-muted-foreground">
                                                            One-off
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <Badge
                                                        variant={
                                                            poStatusMeta(row)
                                                                .variant
                                                        }
                                                        className={
                                                            poStatusMeta(row)
                                                                .className
                                                        }
                                                    >
                                                        {
                                                            poStatusMeta(row)
                                                                .label
                                                        }
                                                    </Badge>
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <span
                                                        className={
                                                            row.overdue
                                                                ? 'font-medium text-destructive'
                                                                : 'text-foreground'
                                                        }
                                                    >
                                                        {formatDate(
                                                            row.expected,
                                                        )}
                                                    </span>
                                                    {row.overdue && (
                                                        <span className="ml-1.5 text-[10.5px] text-destructive">
                                                            {row.days}d late
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">
                                                    <span className="font-medium text-foreground">
                                                        {row.units_outstanding}
                                                    </span>
                                                    <span className="text-[10.5px] text-muted-foreground">
                                                        {' '}
                                                        / {row.items_count} line
                                                        {row.items_count === 1
                                                            ? ''
                                                            : 's'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 text-right text-foreground tabular-nums">
                                                    {formatCurrency(row.total)}
                                                </td>
                                                <td className="px-4 py-2.5">
                                                    <div className="flex items-center justify-end gap-2">
                                                        {operator.can.confirm &&
                                                            row.status ===
                                                                'draft' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    className="h-7 text-[11.5px]"
                                                                    onClick={(
                                                                        event,
                                                                    ) => {
                                                                        event.stopPropagation();
                                                                        confirmOrder(
                                                                            row,
                                                                        );
                                                                    }}
                                                                >
                                                                    Confirm
                                                                    order
                                                                </Button>
                                                            )}
                                                        {operator.can.receive &&
                                                            (row.status ===
                                                                'ordered' ||
                                                                row.status ===
                                                                    'partial') &&
                                                            row.units_outstanding >
                                                                0 && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="h-7 text-[11.5px]"
                                                                    onClick={(
                                                                        event,
                                                                    ) => {
                                                                        event.stopPropagation();
                                                                        openReceive(
                                                                            row,
                                                                        );
                                                                    }}
                                                                >
                                                                    Receive
                                                                </Button>
                                                            )}
                                                        {operator.can.print && (
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7"
                                                                title={`Print ${row.number}`}
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    event.stopPropagation();
                                                                    printPurchase(
                                                                        row.id,
                                                                    );
                                                                }}
                                                            >
                                                                <Printer className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                        {operator.can.email &&
                                                            (row.status ===
                                                                'draft' ||
                                                                row.status ===
                                                                    'ordered') && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7"
                                                                    title={`Email ${row.number} to ${row.supplier}`}
                                                                    onClick={(
                                                                        event,
                                                                    ) => {
                                                                        event.stopPropagation();
                                                                        openEmail(
                                                                            row,
                                                                        );
                                                                    }}
                                                                >
                                                                    <Mail className="h-3.5 w-3.5" />
                                                                </Button>
                                                            )}
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            className="h-7 text-[11.5px]"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                setDetail(row);
                                                            }}
                                                        >
                                                            Open
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>

                            <ul className="divide-y divide-border md:hidden">
                                {rows.length === 0 ? (
                                    <li className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                        {inbound.total === 0
                                            ? 'No purchase orders in this window.'
                                            : 'Nothing matches this search or status.'}
                                    </li>
                                ) : (
                                    rows.map((row) => (
                                        <li
                                            key={row.id}
                                            className="px-4 py-3"
                                            onClick={() => setDetail(row)}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-[12.5px] font-medium text-foreground">
                                                        {row.number}
                                                    </p>
                                                    <p className="truncate text-[11px] text-muted-foreground">
                                                        {row.supplier} ·{' '}
                                                        {row.schedule
                                                            ? row.schedule.label
                                                            : 'one-off'}
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    {operator.can.print && (
                                                        <span
                                                            onClick={(event) =>
                                                                event.stopPropagation()
                                                            }
                                                        >
                                                            <Checkbox
                                                                checked={selected.includes(
                                                                    row.id,
                                                                )}
                                                                onCheckedChange={() =>
                                                                    toggleSelected(
                                                                        row.id,
                                                                    )
                                                                }
                                                                aria-label={`Select ${row.number}`}
                                                            />
                                                        </span>
                                                    )}
                                                    {row.overdue &&
                                                    (row.status === 'ordered' ||
                                                        row.status ===
                                                            'partial') ? (
                                                        <Badge variant="destructive">
                                                            {row.days}d late
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant={
                                                                poStatusMeta(
                                                                    row,
                                                                ).variant
                                                            }
                                                            className={
                                                                poStatusMeta(
                                                                    row,
                                                                ).className
                                                            }
                                                        >
                                                            {
                                                                poStatusMeta(
                                                                    row,
                                                                ).label
                                                            }
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                                                <span className="text-muted-foreground">
                                                    {formatDate(row.expected)} ·{' '}
                                                    {row.units_outstanding}{' '}
                                                    outstanding
                                                </span>
                                                <span className="text-foreground tabular-nums">
                                                    {formatCurrency(row.total)}
                                                </span>
                                            </div>
                                            <div className="mt-1.5 flex items-center gap-2">
                                                {operator.can.confirm &&
                                                    row.status === 'draft' && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                confirmOrder(
                                                                    row,
                                                                );
                                                            }}
                                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            <CheckCircle2 className="h-3 w-3" />
                                                            Confirm order
                                                        </button>
                                                    )}
                                                {operator.can.receive &&
                                                    (row.status === 'ordered' ||
                                                        row.status ===
                                                            'partial') &&
                                                    row.units_outstanding >
                                                        0 && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openReceive(
                                                                    row,
                                                                );
                                                            }}
                                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            <Truck className="h-3 w-3" />
                                                            Receive
                                                        </button>
                                                    )}
                                                {operator.can.print && (
                                                    <button
                                                        type="button"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            printPurchase(
                                                                row.id,
                                                            );
                                                        }}
                                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                                    >
                                                        <Printer className="h-3 w-3" />
                                                        Print order
                                                    </button>
                                                )}
                                                {operator.can.email &&
                                                    (row.status === 'draft' ||
                                                        row.status ===
                                                            'ordered') && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                openEmail(row);
                                                            }}
                                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                                        >
                                                            <Mail className="h-3 w-3" />
                                                            Email order
                                                        </button>
                                                    )}
                                            </div>
                                        </li>
                                    ))
                                )}
                            </ul>
                        </div>

                        {inbound.last_page > 1 && (
                            <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                                <PagerLink
                                    link={inbound.links[0]}
                                    label="Previous"
                                />
                                <p className="text-[11.5px] text-muted-foreground">
                                    Page {inbound.current_page} of{' '}
                                    {inbound.last_page}
                                </p>
                                <PagerLink
                                    link={
                                        inbound.links[inbound.links.length - 1]
                                    }
                                    label="Next"
                                />
                            </div>
                        )}
                    </section>
                </>
            ) : sub === 'transfers' ? (
                <TransferRegister
                    branchId={branchId}
                    branchName={branchName}
                    transfers={transfers}
                    counts={counts as InboundTransferCounts}
                    stats={stats as InboundTransferStats}
                    status={status}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    canReceive={operator.can.receiveTransfer}
                    canPrint={operator.can.printTransfers}
                />
            ) : (
                <InboundLogPane
                    branchId={branchId}
                    branchName={branchName}
                    events={logEvents}
                    counts={logCounts}
                    status={status}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    canPrintPo={operator.can.print}
                    canPrintTransfers={operator.can.printTransfers}
                />
            )}

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[720px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2 pr-8">
                            <DialogTitle className="text-[15px]">
                                {detail?.number}
                            </DialogTitle>
                            {detail && (
                                <Badge
                                    variant={poStatusMeta(detail).variant}
                                    className={poStatusMeta(detail).className}
                                >
                                    {poStatusMeta(detail).label}
                                </Badge>
                            )}
                            {detail?.overdue &&
                                (detail.status === 'ordered' ||
                                    detail.status === 'partial') && (
                                    <Badge variant="destructive">
                                        {detail.days}d late
                                    </Badge>
                                )}
                            {detail?.schedule && (
                                <Badge variant="outline">
                                    {detail.schedule.label}
                                </Badge>
                            )}
                        </div>
                        <DialogDescription className="text-[12px]">
                            {detail?.supplier}
                            {detail?.supplier_phone
                                ? ` · ${detail.supplier_phone}`
                                : ''}{' '}
                            — expected {formatDate(detail?.expected ?? null)}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <MetaTile
                                label="Order value"
                                value={formatCurrency(detail?.total ?? 0)}
                            />
                            <MetaTile
                                label="Outstanding"
                                value={`${detail?.units_outstanding ?? 0} units`}
                            />
                            <MetaTile
                                label="Damaged"
                                value={`${detail?.damaged_units ?? 0} units`}
                                tone={
                                    (detail?.damaged_units ?? 0) > 0
                                        ? 'warning'
                                        : undefined
                                }
                            />
                            <MetaTile
                                label="Missing"
                                value={`${detail?.shortage_units ?? 0} units`}
                                tone={
                                    (detail?.shortage_units ?? 0) > 0
                                        ? 'danger'
                                        : undefined
                                }
                            />
                        </div>

                        <div>
                            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                Order lines
                            </h3>
                            <div className="overflow-hidden rounded-lg border border-border">
                                <table className="w-full text-[12px]">
                                    <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                        <tr>
                                            <th className="px-3 py-1.5 font-semibold">
                                                Product
                                            </th>
                                            <th className="px-2 py-1.5 text-right font-semibold">
                                                Ordered
                                            </th>
                                            <th className="px-2 py-1.5 text-right font-semibold">
                                                Received
                                            </th>
                                            <th className="px-2 py-1.5 text-right font-semibold">
                                                Left
                                            </th>
                                            <th className="px-3 py-1.5 text-right font-semibold">
                                                Cost
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {detail?.items.map((item) => (
                                            <tr
                                                key={item.id}
                                                className="border-t border-border/60"
                                            >
                                                <td className="px-3 py-1.5">
                                                    <p className="font-medium text-foreground">
                                                        {item.product}
                                                    </p>
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        {item.sku ?? '—'}
                                                    </p>
                                                </td>
                                                <td className="px-2 py-1.5 text-right tabular-nums">
                                                    {item.ordered}
                                                </td>
                                                <td className="px-2 py-1.5 text-right tabular-nums">
                                                    {item.received}
                                                </td>
                                                <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                                                    {item.remaining}
                                                </td>
                                                <td className="px-3 py-1.5 text-right tabular-nums">
                                                    {formatCurrency(
                                                        item.line_total,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Receipt history
                            </h3>
                            {detail && detail.receipts.length > 0 ? (
                                <ul className="space-y-2">
                                    {detail.receipts.map((receipt) => (
                                        <li
                                            key={receipt.id}
                                            className="rounded-lg border border-border px-3 py-2.5"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <p className="text-[12px] font-medium text-foreground">
                                                    {formatDate(receipt.at)}
                                                    {receipt.by
                                                        ? ` · ${receipt.by}`
                                                        : ''}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                                    <span className="rounded bg-success/10 px-1.5 py-0.5 font-medium text-success">
                                                        {receipt.good} good
                                                    </span>
                                                    {receipt.damaged > 0 && (
                                                        <span className="rounded bg-warning/10 px-1.5 py-0.5 font-medium text-warning">
                                                            {receipt.damaged}{' '}
                                                            damaged
                                                        </span>
                                                    )}
                                                    {receipt.missing > 0 && (
                                                        <span className="rounded bg-destructive/10 px-1.5 py-0.5 font-medium text-destructive">
                                                            {receipt.missing}{' '}
                                                            missing
                                                        </span>
                                                    )}
                                                    {receipt.delivery_cost !==
                                                        null && (
                                                        <span className="rounded bg-secondary px-1.5 py-0.5 font-medium text-secondary-foreground">
                                                            {formatCurrency(
                                                                receipt.delivery_cost,
                                                            )}{' '}
                                                            {receipt.paid
                                                                ? 'paid'
                                                                : 'unpaid'}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            {receipt.notes && (
                                                <p className="mt-1 text-[11px] text-muted-foreground">
                                                    {receipt.notes}
                                                </p>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                                    Nothing received against this order yet.
                                </p>
                            )}
                        </div>

                        {detail?.notes && (
                            <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                                {detail.notes}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="flex-wrap gap-2 border-t border-border px-5 py-3">
                        {operator.can.cancel &&
                            detail !== null &&
                            detail.schedule === null &&
                            detail.status !== 'received' &&
                            detail.status !== 'cancelled' && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="mr-auto text-destructive hover:text-destructive"
                                    onClick={() =>
                                        detail && setCancelTarget(detail)
                                    }
                                >
                                    Cancel order
                                </Button>
                            )}
                        {operator.can.receive &&
                            !general &&
                            detail?.status === 'partial' &&
                            (detail?.units_outstanding ?? 0) > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="gap-1"
                                    onClick={() =>
                                        detail && setCloseShortTarget(detail)
                                    }
                                >
                                    Close balance as short
                                </Button>
                            )}
                        {operator.can.email &&
                            detail &&
                            (detail.status === 'draft' ||
                                detail.status === 'ordered') && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="gap-1"
                                    onClick={() => openEmail(detail)}
                                >
                                    <Mail className="h-3.5 w-3.5" />
                                    Email supplier
                                </Button>
                            )}
                        {operator.can.print && detail && (
                            <Button
                                type="button"
                                variant="outline"
                                className="gap-1"
                                onClick={() => printPurchase(detail.id)}
                            >
                                <Printer className="h-3.5 w-3.5" />
                                Print
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                        {operator.can.confirm && detail?.status === 'draft' && (
                            <Button
                                type="button"
                                onClick={() => confirmOrder(detail)}
                            >
                                Confirm order
                            </Button>
                        )}
                        {operator.can.receive &&
                            (detail?.status === 'ordered' ||
                                detail?.status === 'partial') &&
                            (detail?.units_outstanding ?? 0) > 0 && (
                                <Button
                                    type="button"
                                    onClick={() =>
                                        detail && openReceive(detail)
                                    }
                                >
                                    Receive goods
                                </Button>
                            )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={emailTarget !== null}
                onOpenChange={(open) => !open && closeEmail()}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Email {emailTarget?.number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Sends the printable order PDF to the supplier's
                            email on file. Every send is logged on the order.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 px-5 py-4">
                        <div className="rounded-lg border border-border px-3 py-2.5">
                            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                Recipient
                            </p>
                            {emailTarget?.supplier_email ? (
                                <>
                                    <p className="mt-1 truncate text-[12.5px] font-medium text-foreground">
                                        {emailTarget.supplier}
                                    </p>
                                    <p className="truncate text-[11.5px] text-muted-foreground">
                                        {emailTarget.supplier_email}
                                    </p>
                                </>
                            ) : (
                                <p className="mt-1 text-[12px] text-destructive">
                                    This supplier has no email address on file.
                                    Add one on the Suppliers screen first.
                                </p>
                            )}
                        </div>

                        {emailHistory.length > 0 && (
                            <div className="grid gap-2">
                                <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    Email history
                                </p>
                                <div className="grid max-h-[150px] gap-1.5 overflow-y-auto">
                                    {emailHistory.map((entry) => (
                                        <div
                                            key={entry.id}
                                            className="flex items-start justify-between gap-3 rounded-md border border-border px-3 py-2"
                                        >
                                            <div className="min-w-0">
                                                <p className="truncate text-[12px] text-foreground">
                                                    {entry.sent_to}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {entry.sent_at} ·{' '}
                                                    {entry.sent_by ?? 'Unknown'}
                                                </p>
                                                {entry.status === 'failed' &&
                                                    entry.error && (
                                                        <p className="mt-0.5 line-clamp-2 text-[10.5px] text-destructive">
                                                            {entry.error}
                                                        </p>
                                                    )}
                                            </div>
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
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
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        Send again
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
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
                action={
                    emailSuccess
                        ? {
                              label: 'View in inbound log',
                              onClick: () => {
                                  setEmailSuccess(null);
                                  router.get(
                                      '/warehousing',
                                      {
                                          tab: 'inbound',
                                          sub: 'log',
                                          branch: branchId,
                                          status: 'orders',
                                      },
                                      { preserveScroll: true },
                                  );
                              },
                          }
                        : undefined
                }
            />

            <Dialog
                open={receiveTarget !== null}
                onOpenChange={(open) => !open && setReceiveTarget(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Receive {receiveTarget?.number}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {receiveTarget?.supplier} — count what arrived.
                            {general
                                ? ' Every outstanding unit must be accounted for; anything short is recorded as missing.'
                                : ' Leave units unentered to keep the order partial, or close the balance as short later.'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[60vh] space-y-3 overflow-y-auto px-5 py-4">
                        {receiveTarget?.items
                            .filter((item) => item.remaining > 0)
                            .map((item) => {
                                const line = receiveLines[item.id] ?? {
                                    good: '0',
                                    damaged: '0',
                                    missing: '0',
                                    batch_no: '',
                                    expiry_date: '',
                                };

                                return (
                                    <div
                                        key={item.id}
                                        className="rounded-lg border border-border p-3"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-[12.5px] font-medium text-foreground">
                                                    {item.product}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {item.sku ?? '—'} ·{' '}
                                                    {item.remaining} of{' '}
                                                    {item.ordered} outstanding
                                                </p>
                                            </div>
                                            <Badge variant="outline">
                                                {item.remaining} left
                                            </Badge>
                                        </div>
                                        <div className="mt-2.5 grid grid-cols-3 gap-2">
                                            <div>
                                                <Label className="text-[10.5px] text-muted-foreground">
                                                    Good
                                                </Label>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={item.remaining}
                                                    step={QUANTITY_STEP}
                                                    className="mt-1 h-8 text-[12px]"
                                                    value={line.good}
                                                    onChange={(event) =>
                                                        patchReceiveLine(
                                                            item.id,
                                                            {
                                                                good: event
                                                                    .target
                                                                    .value,
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div>
                                                <Label className="text-[10.5px] text-muted-foreground">
                                                    Damaged
                                                </Label>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={item.remaining}
                                                    step={QUANTITY_STEP}
                                                    className="mt-1 h-8 text-[12px]"
                                                    value={line.damaged}
                                                    onChange={(event) =>
                                                        patchReceiveLine(
                                                            item.id,
                                                            {
                                                                damaged:
                                                                    event.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div>
                                                <Label className="text-[10.5px] text-muted-foreground">
                                                    Missing
                                                    {general && ' (auto)'}
                                                </Label>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={item.remaining}
                                                    step={QUANTITY_STEP}
                                                    className="mt-1 h-8 text-[12px]"
                                                    value={line.missing}
                                                    disabled={general}
                                                    onChange={(event) =>
                                                        patchReceiveLine(
                                                            item.id,
                                                            {
                                                                missing:
                                                                    event.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>
                                        {item.tracks_batch && (
                                            <div className="mt-2 grid grid-cols-2 gap-2">
                                                <div>
                                                    <Label className="text-[10.5px] text-muted-foreground">
                                                        Batch / lot no
                                                    </Label>
                                                    <Input
                                                        className="mt-1 h-8 text-[12px]"
                                                        placeholder="Optional"
                                                        value={line.batch_no}
                                                        onChange={(event) =>
                                                            patchReceiveLine(
                                                                item.id,
                                                                {
                                                                    batch_no:
                                                                        event
                                                                            .target
                                                                            .value,
                                                                },
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <div>
                                                    <Label className="text-[10.5px] text-muted-foreground">
                                                        Expiry date
                                                    </Label>
                                                    <Input
                                                        type="date"
                                                        className="mt-1 h-8 text-[12px]"
                                                        value={line.expiry_date}
                                                        onChange={(event) =>
                                                            patchReceiveLine(
                                                                item.id,
                                                                {
                                                                    expiry_date:
                                                                        event
                                                                            .target
                                                                            .value,
                                                                },
                                                            )
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                            <div>
                                <Label className="text-[11.5px]">
                                    Delivery cost (KES)
                                </Label>
                                <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    className="mt-1 h-9 text-[12px]"
                                    placeholder="Leave blank when the supplier delivers free"
                                    value={receiveCost}
                                    onChange={(event) =>
                                        setReceiveCost(event.target.value)
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                                <div>
                                    <p className="text-[12px] font-medium text-foreground">
                                        Cost paid
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        Settled with the supplier?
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

                        <div>
                            <Label className="text-[11.5px]">
                                Notes (optional)
                            </Label>
                            <Input
                                className="mt-1 h-9 text-[12px]"
                                placeholder="Anything unusual about this delivery"
                                value={receiveNotes}
                                onChange={(event) =>
                                    setReceiveNotes(event.target.value)
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setReceiveTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitReceive}
                            disabled={receiving}
                        >
                            {receiving ? 'Receiving…' : 'Post receipt'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={closeShortTarget !== null}
                onOpenChange={(open) => !open && setCloseShortTarget(null)}
                title="Close the remaining balance as short?"
                description={`${closeShortTarget?.units_outstanding ?? 0} outstanding units on ${closeShortTarget?.number} will be recorded as missing and the order marked received.`}
                confirmLabel="Close as short"
                tone="destructive"
                processing={closing}
                onConfirm={submitCloseShort}
            />

            <ConfirmDialog
                open={cancelTarget !== null}
                onOpenChange={(open) => !open && setCancelTarget(null)}
                title={`Cancel ${cancelTarget?.number}?`}
                description="The supplier will no longer be expected to deliver this one-off order. Received lines stay in stock."
                confirmLabel="Cancel order"
                cancelLabel="Keep order"
                tone="destructive"
                processing={cancelling}
                onConfirm={submitCancel}
            />

            <Dialog
                open={purchaseOpen}
                onOpenChange={(open) => !open && setPurchaseOpen(false)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[680px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            New purchase order
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {purchaseStep === 'details'
                                ? 'Fill in the order — the next step shows a preview and the delivery options before anything is saved.'
                                : 'Check the preview and the delivery options, then create it. It is saved as Awaiting confirmation.'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="flex items-center gap-2">
                            <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                    purchaseStep === 'details'
                                        ? 'bg-secondary text-primary'
                                        : 'bg-muted text-muted-foreground'
                                }`}
                            >
                                1 · Details
                            </span>
                            <span className="h-px w-5 bg-border" />
                            <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                    purchaseStep === 'preview'
                                        ? 'bg-secondary text-primary'
                                        : 'bg-muted text-muted-foreground'
                                }`}
                            >
                                2 · Preview
                            </span>
                        </div>

                        {purchaseStep === 'details' ? (
                            <>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Supplier
                                        </Label>
                                        <div className="mt-1">
                                            <RichCombobox
                                                options={operator.suppliers.map(
                                                    (supplier) => ({
                                                        value: supplier.id,
                                                        label: supplier.name,
                                                        subtitle:
                                                            supplier.phone ??
                                                            undefined,
                                                    }),
                                                )}
                                                value={purchase.supplierId}
                                                onChange={(value) =>
                                                    setPurchase((current) => ({
                                                        ...current,
                                                        supplierId: value,
                                                        scheduleId: '',
                                                    }))
                                                }
                                                placeholder="Search suppliers"
                                                searchPlaceholder="Type a supplier name…"
                                                icon={
                                                    <Truck className="h-4 w-4" />
                                                }
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Schedule cycle
                                        </Label>
                                        <Select
                                            value={
                                                purchase.scheduleId || 'none'
                                            }
                                            onValueChange={(value) =>
                                                value === 'none'
                                                    ? setPurchase(
                                                          (current) => ({
                                                              ...current,
                                                              scheduleId: '',
                                                          }),
                                                      )
                                                    : applyPurchaseSchedule(
                                                          value,
                                                      )
                                            }
                                            disabled={
                                                purchaseSchedules.length === 0
                                            }
                                        >
                                            <SelectTrigger className="mt-1 h-[42px] rounded-xl">
                                                <SelectValue placeholder="One-off order" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="none">
                                                    One-off — no schedule
                                                </SelectItem>
                                                {purchaseSchedules.map(
                                                    (schedule) => (
                                                        <SelectItem
                                                            key={schedule.id}
                                                            value={String(
                                                                schedule.id,
                                                            )}
                                                        >
                                                            {
                                                                schedule.cadence_label
                                                            }{' '}
                                                            · due{' '}
                                                            {formatDate(
                                                                schedule.next_expected,
                                                            )}
                                                        </SelectItem>
                                                    ),
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Order date
                                        </Label>
                                        <Input
                                            type="date"
                                            className="mt-1 h-9 text-[12px]"
                                            value={purchase.orderDate}
                                            onChange={(event) =>
                                                setPurchase((current) => ({
                                                    ...current,
                                                    orderDate:
                                                        event.target.value,
                                                }))
                                            }
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[11.5px]">
                                            Expected delivery
                                        </Label>
                                        <Input
                                            type="date"
                                            className="mt-1 h-9 text-[12px]"
                                            value={purchase.expectedDate}
                                            min={purchase.orderDate}
                                            onChange={(event) =>
                                                setPurchase((current) => ({
                                                    ...current,
                                                    expectedDate:
                                                        event.target.value,
                                                }))
                                            }
                                        />
                                    </div>
                                </div>

                                <div>
                                    <div className="mb-2 flex items-center justify-between">
                                        <Label className="text-[11.5px]">
                                            Items
                                        </Label>
                                        <span className="text-[11px] text-muted-foreground">
                                            Total{' '}
                                            <span className="font-semibold text-foreground tabular-nums">
                                                {formatCurrency(purchaseTotal)}
                                            </span>
                                        </span>
                                    </div>
                                    <div className="space-y-2">
                                        {purchase.items.map((line, index) => (
                                            <div
                                                key={index}
                                                className="grid grid-cols-[1fr_76px_104px_32px] gap-2"
                                            >
                                                <RichCombobox
                                                    options={operator.products.map(
                                                        (product) => ({
                                                            value: product.id,
                                                            label: product.name,
                                                            subtitle: `${product.sku ?? 'No SKU'} · ${product.on_hand} on hand`,
                                                            meta:
                                                                product.cost ===
                                                                null
                                                                    ? undefined
                                                                    : formatCurrency(
                                                                          product.cost,
                                                                      ),
                                                        }),
                                                    )}
                                                    value={line.productId}
                                                    onChange={(value) => {
                                                        const product =
                                                            operator.products.find(
                                                                (entry) =>
                                                                    String(
                                                                        entry.id,
                                                                    ) === value,
                                                            );
                                                        patchPurchaseLine(
                                                            index,
                                                            {
                                                                productId:
                                                                    value,
                                                                cost:
                                                                    product?.cost ===
                                                                        null ||
                                                                    product?.cost ===
                                                                        undefined
                                                                        ? line.cost
                                                                        : String(
                                                                              product.cost,
                                                                          ),
                                                            },
                                                        );
                                                    }}
                                                    placeholder="Product"
                                                    searchPlaceholder="Search products…"
                                                    className="py-2"
                                                />
                                                <Input
                                                    type="number"
                                                    min={QUANTITY_STEP}
                                                    step={QUANTITY_STEP}
                                                    className="h-[42px] text-[12px]"
                                                    placeholder="Qty"
                                                    value={line.quantity}
                                                    onChange={(event) =>
                                                        patchPurchaseLine(
                                                            index,
                                                            {
                                                                quantity:
                                                                    event.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                />
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    className="h-[42px] text-[12px]"
                                                    placeholder="Unit cost"
                                                    value={line.cost}
                                                    onChange={(event) =>
                                                        patchPurchaseLine(
                                                            index,
                                                            {
                                                                cost: event
                                                                    .target
                                                                    .value,
                                                            },
                                                        )
                                                    }
                                                />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-[42px] w-8"
                                                    disabled={
                                                        purchase.items
                                                            .length === 1
                                                    }
                                                    onClick={() =>
                                                        setPurchase(
                                                            (current) => ({
                                                                ...current,
                                                                items: current.items.filter(
                                                                    (
                                                                        _,
                                                                        position,
                                                                    ) =>
                                                                        position !==
                                                                        index,
                                                                ),
                                                            }),
                                                        )
                                                    }
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="mt-2 w-fit gap-1"
                                        onClick={() =>
                                            setPurchase((current) => ({
                                                ...current,
                                                items: [
                                                    ...current.items,
                                                    {
                                                        productId: '',
                                                        quantity: '',
                                                        cost: '',
                                                    },
                                                ],
                                            }))
                                        }
                                    >
                                        <Plus className="h-3.5 w-3.5" /> Add
                                        line
                                    </Button>
                                </div>

                                <div>
                                    <Label className="text-[11.5px]">
                                        Notes (optional)
                                    </Label>
                                    <Input
                                        className="mt-1 h-9 text-[12px]"
                                        placeholder="Delivery instructions, packaging, references…"
                                        value={purchase.notes}
                                        onChange={(event) =>
                                            setPurchase((current) => ({
                                                ...current,
                                                notes: event.target.value,
                                            }))
                                        }
                                    />
                                </div>
                            </>
                        ) : (
                            <div className="space-y-3">
                                <div className="overflow-hidden rounded-xl border border-border">
                                    <div className="flex items-center justify-between gap-2 border-b border-border bg-secondary/40 px-3 py-2">
                                        <p className="text-[10px] font-semibold tracking-[0.14em] text-primary uppercase">
                                            Purchase order
                                        </p>
                                        <Badge
                                            variant="outline"
                                            className="border-warning/50 text-[10px] text-warning"
                                        >
                                            Awaiting confirmation
                                        </Badge>
                                    </div>

                                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-border px-3 py-2.5 sm:grid-cols-4">
                                        <div className="min-w-0">
                                            <p className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                                Supplier
                                            </p>
                                            <p className="truncate text-[12px] font-medium text-foreground">
                                                {purchaseSupplierName}
                                            </p>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                                Ship to
                                            </p>
                                            <p className="truncate text-[12px] text-foreground">
                                                {branchName}
                                            </p>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                                Order date
                                            </p>
                                            <p className="text-[12px] text-foreground">
                                                {formatDate(purchase.orderDate)}
                                            </p>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                                Expected
                                            </p>
                                            <p className="text-[12px] text-foreground">
                                                {purchase.expectedDate
                                                    ? formatDate(
                                                          purchase.expectedDate,
                                                      )
                                                    : 'Not set'}
                                            </p>
                                        </div>
                                    </div>

                                    <table className="w-full text-[12px]">
                                        <thead className="bg-muted/40 text-left text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                                            <tr>
                                                <th className="px-3 py-1.5 font-semibold">
                                                    Product
                                                </th>
                                                <th className="px-2 py-1.5 text-right font-semibold">
                                                    Qty
                                                </th>
                                                <th className="px-3 py-1.5 text-right font-semibold">
                                                    Unit cost
                                                </th>
                                                <th className="px-3 py-1.5 text-right font-semibold">
                                                    Line total
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {purchasePreviewLines.map(
                                                (line, index) => (
                                                    <tr
                                                        key={index}
                                                        className="border-t border-border/60"
                                                    >
                                                        <td className="px-3 py-1.5">
                                                            <p className="font-medium text-foreground">
                                                                {line.product}
                                                            </p>
                                                            <p className="text-[10.5px] text-muted-foreground">
                                                                {line.sku ??
                                                                    '—'}
                                                            </p>
                                                        </td>
                                                        <td className="px-2 py-1.5 text-right tabular-nums">
                                                            {line.quantity}
                                                        </td>
                                                        <td className="px-3 py-1.5 text-right tabular-nums">
                                                            {formatCurrency(
                                                                line.cost,
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                                                            {formatCurrency(
                                                                line.total,
                                                            )}
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                        <tfoot>
                                            <tr className="border-t border-border bg-secondary/40">
                                                <td
                                                    colSpan={3}
                                                    className="px-3 py-1.5 text-right text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
                                                >
                                                    Grand total
                                                </td>
                                                <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                                                    {formatCurrency(
                                                        purchaseTotal,
                                                    )}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <span>
                                        Cycle:{' '}
                                        {purchaseScheduleLabel ??
                                            'One-off order'}
                                    </span>
                                    {purchase.notes.trim() && (
                                        <>
                                            <span>·</span>
                                            <span className="truncate">
                                                {purchase.notes.trim()}
                                            </span>
                                        </>
                                    )}
                                </div>

                                <div className="grid gap-2">
                                    <label
                                        htmlFor="po-print-after"
                                        className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5"
                                    >
                                        <Checkbox
                                            id="po-print-after"
                                            className="mt-0.5"
                                            checked={purchase.printAfter}
                                            onCheckedChange={(checked) =>
                                                setPurchase((current) => ({
                                                    ...current,
                                                    printAfter:
                                                        checked === true,
                                                }))
                                            }
                                        />
                                        <span className="min-w-0">
                                            <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-foreground">
                                                <Printer className="h-3.5 w-3.5 text-primary" />
                                                Print after creating
                                            </span>
                                            <span className="mt-0.5 block text-[10.5px] text-muted-foreground">
                                                Opens the supplier PDF in a new
                                                tab once the order is saved.
                                            </span>
                                        </span>
                                    </label>
                                </div>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        {purchaseStep === 'details' ? (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setPurchaseOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    onClick={openPurchasePreview}
                                >
                                    Next · Preview
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={purchaseBusy}
                                    onClick={() => setPurchaseStep('details')}
                                >
                                    Back
                                </Button>
                                <Button
                                    type="button"
                                    onClick={submitPurchase}
                                    disabled={purchaseBusy}
                                >
                                    {purchaseBusy
                                        ? 'Creating…'
                                        : purchase.printAfter
                                          ? 'Create & print'
                                          : 'Create order'}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={scheduleOpen}
                onOpenChange={(open) => !open && setScheduleOpen(false)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            {scheduleEditing
                                ? 'Edit delivery schedule'
                                : 'New delivery schedule'}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            The cycle advances to the next planned date once a
                            generated order is fully received.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div>
                            <Label className="text-[11.5px]">Supplier</Label>
                            <div className="mt-1">
                                <RichCombobox
                                    options={operator.suppliers.map(
                                        (supplier) => ({
                                            value: supplier.id,
                                            label: supplier.name,
                                            subtitle:
                                                supplier.phone ?? undefined,
                                        }),
                                    )}
                                    value={draft.supplierId}
                                    onChange={(value) =>
                                        setDraft((current) => ({
                                            ...current,
                                            supplierId: value,
                                        }))
                                    }
                                    placeholder="Search suppliers"
                                    searchPlaceholder="Type a supplier name…"
                                    icon={<Truck className="h-4 w-4" />}
                                />
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <Label className="text-[11.5px]">Cadence</Label>
                                <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
                                    {(
                                        [
                                            {
                                                value: 'interval',
                                                label: 'Every N days',
                                            },
                                            {
                                                value: 'weekly',
                                                label: 'Weekly',
                                            },
                                        ] as const
                                    ).map((option) => (
                                        <button
                                            key={option.value}
                                            type="button"
                                            onClick={() =>
                                                setDraft((current) => ({
                                                    ...current,
                                                    cadenceType: option.value,
                                                }))
                                            }
                                            className={`rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
                                                draft.cadenceType ===
                                                option.value
                                                    ? 'bg-card text-primary shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <Label className="text-[11.5px]">
                                    {draft.cadenceType === 'interval'
                                        ? 'Days between deliveries'
                                        : 'Delivery day'}
                                </Label>
                                {draft.cadenceType === 'interval' ? (
                                    <Input
                                        type="number"
                                        min={1}
                                        max={60}
                                        className="mt-1 h-[42px] text-[12px]"
                                        value={draft.intervalDays}
                                        onChange={(event) =>
                                            setDraft((current) => ({
                                                ...current,
                                                intervalDays:
                                                    event.target.value,
                                            }))
                                        }
                                    />
                                ) : (
                                    <Select
                                        value={draft.weekday}
                                        onValueChange={(value) =>
                                            setDraft((current) => ({
                                                ...current,
                                                weekday: value,
                                            }))
                                        }
                                    >
                                        <SelectTrigger className="mt-1 h-[42px] rounded-xl">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {weekdays.map((day, index) => (
                                                <SelectItem
                                                    key={day}
                                                    value={String(index)}
                                                >
                                                    {day}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                            <div>
                                <Label className="text-[11.5px]">
                                    Next expected delivery
                                </Label>
                                <Input
                                    type="date"
                                    className="mt-1 h-9 text-[12px]"
                                    value={draft.nextExpected}
                                    onChange={(event) =>
                                        setDraft((current) => ({
                                            ...current,
                                            nextExpected: event.target.value,
                                        }))
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                                <div>
                                    <p className="text-[12px] font-medium text-foreground">
                                        Active
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        Paused cycles still show in the list
                                    </p>
                                </div>
                                <Switch
                                    checked={draft.isActive}
                                    onCheckedChange={(checked) =>
                                        setDraft((current) => ({
                                            ...current,
                                            isActive: checked,
                                        }))
                                    }
                                />
                            </div>
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Pre-filled products
                            </Label>
                            <p className="mb-2 text-[10.5px] text-muted-foreground">
                                Generating an order copies these lines with the
                                quantities and costs below.
                            </p>
                            <div className="space-y-2">
                                {draft.items.map((line, index) => (
                                    <div
                                        key={index}
                                        className="grid grid-cols-[1fr_76px_104px_32px] gap-2"
                                    >
                                        <RichCombobox
                                            options={operator.products.map(
                                                (product) => ({
                                                    value: product.id,
                                                    label: product.name,
                                                    subtitle: `${product.sku ?? 'No SKU'} · ${product.on_hand} on hand`,
                                                }),
                                            )}
                                            value={line.productId}
                                            onChange={(value) => {
                                                const product =
                                                    operator.products.find(
                                                        (entry) =>
                                                            String(entry.id) ===
                                                            value,
                                                    );
                                                patchDraftLine(index, {
                                                    productId: value,
                                                    unitCost:
                                                        product?.cost ===
                                                            null ||
                                                        product?.cost ===
                                                            undefined
                                                            ? line.unitCost
                                                            : String(
                                                                  product.cost,
                                                              ),
                                                });
                                            }}
                                            placeholder="Product"
                                            searchPlaceholder="Search products…"
                                            className="py-2"
                                        />
                                        <Input
                                            type="number"
                                            min={QUANTITY_STEP}
                                            step={QUANTITY_STEP}
                                            className="h-[42px] text-[12px]"
                                            placeholder="Qty"
                                            value={line.quantity}
                                            onChange={(event) =>
                                                patchDraftLine(index, {
                                                    quantity:
                                                        event.target.value,
                                                })
                                            }
                                        />
                                        <Input
                                            type="number"
                                            min={0}
                                            step="0.01"
                                            className="h-[42px] text-[12px]"
                                            placeholder="Unit cost"
                                            value={line.unitCost}
                                            onChange={(event) =>
                                                patchDraftLine(index, {
                                                    unitCost:
                                                        event.target.value,
                                                })
                                            }
                                        />
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-[42px] w-8"
                                            disabled={draft.items.length === 1}
                                            onClick={() =>
                                                setDraft((current) => ({
                                                    ...current,
                                                    items: current.items.filter(
                                                        (_, position) =>
                                                            position !== index,
                                                    ),
                                                }))
                                            }
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-2 w-fit gap-1"
                                onClick={() =>
                                    setDraft((current) => ({
                                        ...current,
                                        items: [
                                            ...current.items,
                                            {
                                                productId: '',
                                                quantity: '',
                                                unitCost: '',
                                            },
                                        ],
                                    }))
                                }
                            >
                                <Plus className="h-3.5 w-3.5" /> Add product
                            </Button>
                        </div>

                        <div>
                            <Label className="text-[11.5px]">
                                Notes (optional)
                            </Label>
                            <Input
                                className="mt-1 h-9 text-[12px]"
                                value={draft.notes}
                                onChange={(event) =>
                                    setDraft((current) => ({
                                        ...current,
                                        notes: event.target.value,
                                    }))
                                }
                                placeholder="e.g. call the driver before loading"
                            />
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setScheduleOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitSchedule}
                            disabled={scheduleBusy}
                        >
                            {scheduleBusy
                                ? 'Saving…'
                                : scheduleEditing
                                  ? 'Save schedule'
                                  : 'Create schedule'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleteSchedule !== null}
                onOpenChange={(open) => !open && setDeleteSchedule(null)}
                title={`Remove the ${deleteSchedule?.supplier ?? ''} schedule?`}
                description="Purchase orders already generated from it stay untouched. The recurring cycle simply stops."
                confirmLabel="Remove schedule"
                tone="destructive"
                processing={deletingSchedule}
                onConfirm={confirmDeleteSchedule}
            />
        </div>
    );
}

function InboundLogPane({
    branchId,
    branchName,
    events,
    counts,
    status,
    dateFrom,
    dateTo,
    canPrintPo,
    canPrintTransfers,
}: {
    branchId: number;
    branchName: string;
    events: Paginated<InboundLogRow> | null;
    counts: InboundLogCounts | null;
    status: string | null;
    dateFrom: string | null;
    dateTo: string | null;
    canPrintPo: boolean;
    canPrintTransfers: boolean;
}) {
    const list = events ?? {
        data: [],
        links: [],
        current_page: 1,
        last_page: 1,
        from: null,
        to: null,
        total: 0,
    };

    const totals = counts ?? { all: 0, orders: 0, receipts: 0, transfers: 0 };

    const [search, setSearch] = useState('');
    const [fromDate, setFromDate] = useState(dateFrom ?? '');
    const [toDate, setToDate] = useState(dateTo ?? '');
    const [detail, setDetail] = useState<InboundLogRow | null>(null);

    useEffect(() => setFromDate(dateFrom ?? ''), [dateFrom]);
    useEffect(() => setToDate(dateTo ?? ''), [dateTo]);

    const dated = Boolean(fromDate || toDate);

    const visit = (
        next: { from?: string; to?: string; status?: string | null } = {},
    ) => {
        const nextStatus = next.status !== undefined ? next.status : status;

        router.get(
            '/warehousing',
            {
                tab: 'inbound',
                sub: 'log',
                branch: branchId,
                date_from: next.from ?? fromDate,
                date_to: next.to ?? toDate,
                status: nextStatus || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const chips = [
        { id: '', label: 'All', count: totals.all },
        { id: 'orders', label: 'Purchase orders', count: totals.orders },
        { id: 'receipts', label: 'Receipts', count: totals.receipts },
        { id: 'transfers', label: 'Transfers', count: totals.transfers },
    ];

    const kindMeta = (row: InboundLogRow) => {
        switch (row.kind) {
            case 'po_created':
                return {
                    label: 'Generated',
                    variant: 'outline' as const,
                    className: 'text-muted-foreground',
                };
            case 'po_confirmed':
                return {
                    label: 'Confirmed',
                    variant: 'outline' as const,
                    className: 'border-primary/40 text-primary',
                };
            case 'po_cancelled':
                return {
                    label: 'Cancelled',
                    variant: 'outline' as const,
                    className: 'text-destructive',
                };
            case 'po_received':
                return {
                    label: 'Received',
                    variant: 'default' as const,
                    className: undefined,
                };
            case 'po_short':
                return {
                    label: 'Short-closed',
                    variant: 'outline' as const,
                    className: 'border-warning/50 text-warning',
                };
            case 'po_emailed':
                return {
                    label: 'Emailed',
                    variant: 'outline' as const,
                    className: 'border-success/50 text-success',
                };
            case 'po_email_failed':
                return {
                    label: 'Email failed',
                    variant: 'outline' as const,
                    className: 'text-destructive',
                };
            case 'tr_approved':
                return {
                    label: 'Transfer approved',
                    variant: 'outline' as const,
                    className: 'border-primary/40 text-primary',
                };
            case 'tr_dispatched':
                return {
                    label: 'In transit',
                    variant: 'outline' as const,
                    className: 'border-warning/50 text-warning',
                };
            case 'tr_received':
                return {
                    label: 'Transfer received',
                    variant: 'default' as const,
                    className: undefined,
                };
            case 'tr_denied':
                return {
                    label: 'Transfer denied',
                    variant: 'outline' as const,
                    className: 'text-destructive',
                };
            case 'tr_cancelled':
                return {
                    label: 'Transfer cancelled',
                    variant: 'outline' as const,
                    className: 'text-destructive',
                };
            default:
                return {
                    label: row.kind,
                    variant: 'outline' as const,
                    className: undefined,
                };
        }
    };

    const when = (row: InboundLogRow) =>
        row.date_only || !row.at
            ? formatDate(row.date)
            : `${formatDate(row.date)} · ${row.at.slice(11, 16)}`;

    const canPrint = (row: InboundLogRow) =>
        row.document_type === 'po' ? canPrintPo : canPrintTransfers;

    const printDocument = (row: InboundLogRow) =>
        window.open(
            row.document_type === 'po'
                ? route('purchase-orders.export.pdf.single', row.document_id)
                : route('stock-transfers.export.pdf.single', row.document_id),
            '_blank',
        );

    const rows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return list.data.filter((row) => {
            if (term === '') return true;

            return `${row.document} ${row.party} ${row.actor ?? ''} ${kindMeta(row).label}`
                .toLowerCase()
                .includes(term);
        });
    }, [list.data, search]);

    return (
        <>
            <StatStrip columns={4}>
                <StatCard
                    label="Events"
                    value={totals.all}
                    hint={`In ${branchName} this window`}
                    icon={ScrollText}
                    tone="neutral"
                />
                <StatCard
                    label="Purchase orders"
                    value={totals.orders}
                    hint="Generated, confirmed, emailed or cancelled"
                    icon={ClipboardList}
                    tone="primary"
                />
                <StatCard
                    label="Receipts"
                    value={totals.receipts}
                    hint="Deliveries landed or short-closed"
                    icon={CheckCircle2}
                    tone="success"
                />
                <StatCard
                    label="Transfers"
                    value={totals.transfers}
                    hint="Approved, in transit or received"
                    icon={ArrowLeftRight}
                    tone="info"
                />
            </StatStrip>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <ScrollText className="h-4 w-4 text-primary" />
                                Inbound log
                            </h2>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Read-only trail of every inbound event for{' '}
                                {branchName} — orders generated, confirmed or
                                emailed to the supplier, each receipt including
                                short-closes, and the incoming transfer
                                lifecycle. Window defaults to this month.
                            </p>
                        </div>
                        <p className="text-[11.5px] text-muted-foreground">
                            {list.total === 0
                                ? 'No events'
                                : `Showing ${list.from}–${list.to} of ${list.total}`}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <SearchField
                            value={search}
                            onChange={setSearch}
                            placeholder="Search document, party or user"
                        />
                        <div className="-mx-1 flex items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {chips.map((entry) => (
                                <button
                                    key={entry.id || 'all'}
                                    type="button"
                                    onClick={() => visit({ status: entry.id })}
                                    className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                                        (status ?? '') === entry.id
                                            ? 'bg-card text-primary shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {entry.label}
                                    <span className="tabular-nums opacity-60">
                                        {entry.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    From
                                </span>
                                <input
                                    type="date"
                                    value={fromDate}
                                    max={toDate || undefined}
                                    onChange={(event) => {
                                        setFromDate(event.target.value);
                                        visit({ from: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show events from this date"
                                />
                            </label>
                            <span className="text-[11px] text-muted-foreground/70">
                                →
                            </span>
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    To
                                </span>
                                <input
                                    type="date"
                                    value={toDate}
                                    min={fromDate || undefined}
                                    onChange={(event) => {
                                        setToDate(event.target.value);
                                        visit({ to: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show events up to this date"
                                />
                            </label>
                            {dated && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFromDate('');
                                        setToDate('');
                                        visit({ from: '', to: '' });
                                    }}
                                    className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                <th className="px-4 py-2">When</th>
                                <th className="px-3 py-2">Event</th>
                                <th className="px-3 py-2">Document</th>
                                <th className="px-3 py-2">Party</th>
                                <th className="px-3 py-2 text-right">Units</th>
                                <th className="px-3 py-2">By</th>
                                <th className="px-4 py-2 text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {rows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-4 py-10 text-center text-[12px] text-muted-foreground"
                                    >
                                        {list.total === 0
                                            ? 'No inbound events in this window.'
                                            : 'Nothing matches this search or filter.'}
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => (
                                    <tr
                                        key={row.id}
                                        onClick={() => setDetail(row)}
                                        className="cursor-pointer transition-colors hover:bg-muted/40"
                                    >
                                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                                            {when(row)}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <Badge
                                                variant={kindMeta(row).variant}
                                                className={
                                                    kindMeta(row).className
                                                }
                                            >
                                                {kindMeta(row).label}
                                            </Badge>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {row.document}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {row.document_type === 'po'
                                                    ? 'Purchase order'
                                                    : 'Stock transfer'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-foreground">
                                            {row.party}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            {row.units ?? '—'}
                                        </td>
                                        <td className="px-3 py-2.5 text-muted-foreground">
                                            {row.actor ?? '—'}
                                        </td>
                                        <td className="px-4 py-2.5 text-right tabular-nums">
                                            {row.amount === null
                                                ? '—'
                                                : formatCurrency(row.amount)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>

                    <ul className="divide-y divide-border md:hidden">
                        {rows.length === 0 ? (
                            <li className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                {list.total === 0
                                    ? 'No inbound events in this window.'
                                    : 'Nothing matches this search or filter.'}
                            </li>
                        ) : (
                            rows.map((row) => (
                                <li
                                    key={row.id}
                                    className="px-4 py-3"
                                    onClick={() => setDetail(row)}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {row.document}
                                            </p>
                                            <p className="truncate text-[11px] text-muted-foreground">
                                                {row.party} ·{' '}
                                                {row.actor ?? 'System'}
                                            </p>
                                        </div>
                                        <Badge
                                            variant={kindMeta(row).variant}
                                            className={kindMeta(row).className}
                                        >
                                            {kindMeta(row).label}
                                        </Badge>
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                                        <span className="text-muted-foreground">
                                            {when(row)}
                                        </span>
                                        <span className="text-foreground tabular-nums">
                                            {row.units ?? 0} unit
                                            {row.units === 1 ? '' : 's'}
                                        </span>
                                    </div>
                                </li>
                            ))
                        )}
                    </ul>
                </div>

                {list.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                        <PagerLink link={list.links[0]} label="Previous" />
                        <p className="text-[11.5px] text-muted-foreground">
                            Page {list.current_page} of {list.last_page}
                        </p>
                        <PagerLink
                            link={list.links[list.links.length - 1]}
                            label="Next"
                        />
                    </div>
                )}
            </section>

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2 pr-8">
                            <DialogTitle className="text-[15px]">
                                {detail?.document}
                            </DialogTitle>
                            {detail && (
                                <Badge
                                    variant={kindMeta(detail).variant}
                                    className={kindMeta(detail).className}
                                >
                                    {kindMeta(detail).label}
                                </Badge>
                            )}
                        </div>
                        <DialogDescription className="text-[12px]">
                            {detail?.party} · {detail && when(detail)}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <MetaTile
                                label="Status"
                                value={detail?.status ?? '—'}
                            />
                            <MetaTile
                                label="Units"
                                value={String(detail?.units ?? 0)}
                            />
                            <MetaTile
                                label="Expected"
                                value={formatDate(detail?.expected ?? null)}
                            />
                            <MetaTile
                                label="Amount"
                                value={
                                    detail?.amount === null ||
                                    detail?.amount === undefined
                                        ? '—'
                                        : formatCurrency(detail.amount)
                                }
                            />
                        </div>

                        {((detail?.damaged ?? 0) > 0 ||
                            (detail?.missing ?? 0) > 0) && (
                            <p className="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[12px] text-foreground">
                                Damaged {detail?.damaged ?? 0} · Missing{' '}
                                {detail?.missing ?? 0}
                            </p>
                        )}

                        <p className="text-[11.5px] text-muted-foreground">
                            Recorded by{' '}
                            <span className="font-medium text-foreground">
                                {detail?.actor ?? 'System'}
                            </span>
                        </p>

                        {detail?.notes && (
                            <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-[12px] text-muted-foreground">
                                {detail.notes}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        {detail && canPrint(detail) && (
                            <Button
                                type="button"
                                variant="outline"
                                className="gap-1"
                                onClick={() => printDocument(detail)}
                            >
                                <Printer className="h-3.5 w-3.5" /> Print
                                document
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function TransferRegister({
    branchId,
    branchName,
    transfers,
    counts,
    stats,
    status,
    dateFrom,
    dateTo,
    canReceive,
    canPrint,
}: {
    branchId: number;
    branchName: string;
    transfers: Paginated<InboundTransferRow> | null;
    counts: InboundTransferCounts;
    stats: InboundTransferStats;
    status: string | null;
    dateFrom: string | null;
    dateTo: string | null;
    canReceive: boolean;
    canPrint: boolean;
}) {
    const list = transfers ?? {
        data: [],
        links: [],
        current_page: 1,
        last_page: 1,
        from: null,
        to: null,
        total: 0,
    };

    const [search, setSearch] = useState('');
    const [fromDate, setFromDate] = useState(dateFrom ?? '');
    const [toDate, setToDate] = useState(dateTo ?? '');
    const [selected, setSelected] = useState<number[]>([]);
    const [detail, setDetail] = useState<InboundTransferRow | null>(null);
    const [target, setTarget] = useState<InboundTransferRow | null>(null);
    const [receiving, setReceiving] = useState(false);

    useEffect(() => setFromDate(dateFrom ?? ''), [dateFrom]);
    useEffect(() => setToDate(dateTo ?? ''), [dateTo]);
    useEffect(() => {
        setSelected([]);
    }, [list.current_page, status]);

    const dated = Boolean(fromDate || toDate);

    const visit = (
        next: { from?: string; to?: string; status?: string | null } = {},
    ) => {
        const nextStatus = next.status !== undefined ? next.status : status;

        router.get(
            '/warehousing',
            {
                tab: 'inbound',
                sub: 'transfers',
                branch: branchId,
                date_from: next.from ?? fromDate,
                date_to: next.to ?? toDate,
                status: nextStatus || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const chips = [
        { id: '', label: 'All', count: counts.all },
        { id: 'expected', label: 'Expected', count: counts.expected },
        { id: 'inbound', label: 'Inbound', count: counts.inbound },
        { id: 'received', label: 'Received', count: counts.received },
        { id: 'denied', label: 'Denied / cancelled', count: counts.denied },
    ];

    const rows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return list.data.filter((row) => {
            if (term === '') return true;

            return `${row.reference} ${row.source} ${row.vehicle ?? ''} ${row.carrier ?? ''} ${row.driver ?? ''}`
                .toLowerCase()
                .includes(term);
        });
    }, [list.data, search]);

    const visibleIds = rows.map((row) => row.id);
    const allSelected =
        visibleIds.length > 0 &&
        visibleIds.every((id) => selected.includes(id));

    const toggleSelected = (id: number) =>
        setSelected((current) =>
            current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
        );

    const toggleAll = () =>
        setSelected(allSelected ? [] : [...new Set(visibleIds)]);

    const printOne = (id: number) =>
        window.open(route('stock-transfers.export.pdf.single', id), '_blank');

    const printSelected = () => {
        if (selected.length === 0) return;

        window.open(
            route('stock-transfers.bulk-export.pdf', {
                ids: selected.join(','),
            }),
            '_blank',
        );
    };

    const receive = () => {
        if (!target) return;

        router.post(
            `/warehousing/transfers/${target.id}/receive`,
            {},
            {
                preserveScroll: true,
                onStart: () => setReceiving(true),
                onFinish: () => setReceiving(false),
                onSuccess: () => {
                    toast.success(
                        `${target.reference} received — stock added to ${branchName}.`,
                    );
                    setTarget(null);
                    setDetail(null);
                },
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not receive this transfer.',
                    ),
            },
        );
    };

    const statusMeta = (row: InboundTransferRow) => {
        switch (row.status) {
            case 'accepted':
                return {
                    label: 'Expected',
                    variant: 'outline' as const,
                    className: 'border-primary/40 text-primary',
                };
            case 'sent':
                return {
                    label: 'Inbound',
                    variant: 'outline' as const,
                    className: 'border-warning/50 text-warning',
                };
            case 'received':
                return {
                    label: 'Received',
                    variant: 'default' as const,
                    className: undefined,
                };
            case 'rejected':
                return {
                    label: 'Rejected',
                    variant: 'outline' as const,
                    className: 'text-muted-foreground',
                };
            case 'cancelled':
                return {
                    label: 'Cancelled',
                    variant: 'outline' as const,
                    className: 'text-muted-foreground',
                };
            default:
                return {
                    label: 'Denied',
                    variant: 'outline' as const,
                    className: 'text-muted-foreground',
                };
        }
    };

    const transport = (row: InboundTransferRow) =>
        row.vehicle ?? row.carrier ?? '—';

    const columnCount = canPrint ? 8 : 7;

    return (
        <>
            <StatStrip columns={4}>
                <StatCard
                    label="Expected"
                    value={stats.expected}
                    hint="Approved, awaiting dispatch"
                    icon={ClipboardList}
                    tone="primary"
                />
                <StatCard
                    label="Inbound"
                    value={stats.inbound}
                    hint={
                        stats.overdue > 0
                            ? `${stats.units} units · ${stats.overdue} overdue`
                            : `${stats.units} units on the road`
                    }
                    icon={Truck}
                    tone={stats.overdue > 0 ? 'danger' : 'warning'}
                />
                <StatCard
                    label="Received"
                    value={stats.received}
                    hint="Landed in this window"
                    icon={CheckCircle2}
                    tone="success"
                />
                <StatCard
                    label="Denied / cancelled"
                    value={stats.denied}
                    hint="Never made it here"
                    icon={SkipForward}
                    tone={stats.denied > 0 ? 'danger' : 'neutral'}
                />
            </StatStrip>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <ArrowLeftRight className="h-4 w-4 text-primary" />
                                Incoming transfers
                            </h2>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Transfers other branches approved for{' '}
                                {branchName} stay on the register — expected,
                                inbound, received or denied. Window defaults to
                                this month.
                            </p>
                        </div>
                        <p className="text-[11.5px] text-muted-foreground">
                            {list.total === 0
                                ? 'No rows'
                                : `Showing ${list.from}–${list.to} of ${list.total}`}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <SearchField
                            value={search}
                            onChange={setSearch}
                            placeholder="Search reference, source or vehicle"
                        />
                        <div className="-mx-1 flex items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {chips.map((entry) => (
                                <button
                                    key={entry.id || 'all'}
                                    type="button"
                                    onClick={() => visit({ status: entry.id })}
                                    className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                                        (status ?? '') === entry.id
                                            ? 'bg-card text-primary shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {entry.label}
                                    <span className="tabular-nums opacity-60">
                                        {entry.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    From
                                </span>
                                <input
                                    type="date"
                                    value={fromDate}
                                    max={toDate || undefined}
                                    onChange={(event) => {
                                        setFromDate(event.target.value);
                                        visit({ from: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show transfers scheduled from this date"
                                />
                            </label>
                            <span className="text-[11px] text-muted-foreground/70">
                                →
                            </span>
                            <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-input bg-background px-2 sm:flex-none">
                                <span className="text-[9.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    To
                                </span>
                                <input
                                    type="date"
                                    value={toDate}
                                    min={fromDate || undefined}
                                    onChange={(event) => {
                                        setToDate(event.target.value);
                                        visit({ to: event.target.value });
                                    }}
                                    className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground [color-scheme:light] outline-none sm:w-[118px] sm:flex-none dark:[color-scheme:dark]"
                                    aria-label="Show transfers scheduled up to this date"
                                />
                            </label>
                            {dated && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFromDate('');
                                        setToDate('');
                                        visit({ from: '', to: '' });
                                    }}
                                    className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        {canPrint && selected.length > 0 && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1"
                                onClick={printSelected}
                            >
                                <Printer className="h-3.5 w-3.5" /> Print
                                selected ({selected.length})
                            </Button>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                {canPrint && (
                                    <th className="w-8 px-3 py-2">
                                        <Checkbox
                                            checked={allSelected}
                                            onCheckedChange={toggleAll}
                                            aria-label="Select all transfers"
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-2">Reference</th>
                                <th className="px-3 py-2">From</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2">Expected</th>
                                <th className="px-3 py-2 text-right">Units</th>
                                <th className="px-3 py-2">Transport</th>
                                <th className="px-4 py-2 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {rows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={columnCount}
                                        className="px-4 py-10 text-center text-[12px] text-muted-foreground"
                                    >
                                        {list.total === 0
                                            ? 'No incoming transfers in this window.'
                                            : 'Nothing matches this search or status.'}
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => (
                                    <tr
                                        key={row.id}
                                        onClick={() => setDetail(row)}
                                        className="cursor-pointer transition-colors hover:bg-muted/40"
                                    >
                                        {canPrint && (
                                            <td
                                                className="px-3 py-2.5"
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                <Checkbox
                                                    checked={selected.includes(
                                                        row.id,
                                                    )}
                                                    onCheckedChange={() =>
                                                        toggleSelected(row.id)
                                                    }
                                                    aria-label={`Select ${row.reference}`}
                                                />
                                            </td>
                                        )}
                                        <td className="px-4 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {row.reference}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {row.items_count} line
                                                {row.items_count === 1
                                                    ? ''
                                                    : 's'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="text-foreground">
                                                {row.source}
                                            </p>
                                            {row.source_code && (
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.source_code}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <Badge
                                                variant={
                                                    statusMeta(row).variant
                                                }
                                                className={
                                                    statusMeta(row).className
                                                }
                                            >
                                                {statusMeta(row).label}
                                            </Badge>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <span
                                                className={
                                                    row.overdue
                                                        ? 'font-medium text-destructive'
                                                        : 'text-foreground'
                                                }
                                            >
                                                {formatDate(row.scheduled)}
                                            </span>
                                            {row.overdue && (
                                                <span className="ml-1.5 text-[10.5px] text-destructive">
                                                    {row.days}d late
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            {row.units}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="text-foreground">
                                                {transport(row)}
                                            </p>
                                            {row.driver && (
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.driver}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <div className="flex items-center justify-end gap-2">
                                                {canReceive &&
                                                    row.status === 'sent' && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className="h-7 text-[11.5px]"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                setTarget(row);
                                                            }}
                                                        >
                                                            Receive
                                                        </Button>
                                                    )}
                                                {canPrint && (
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7"
                                                        title={`Print ${row.reference}`}
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            printOne(row.id);
                                                        }}
                                                    >
                                                        <Printer className="h-3.5 w-3.5" />
                                                    </Button>
                                                )}
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 text-[11.5px]"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setDetail(row);
                                                    }}
                                                >
                                                    Open
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>

                    <ul className="divide-y divide-border md:hidden">
                        {rows.length === 0 ? (
                            <li className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                {list.total === 0
                                    ? 'No incoming transfers in this window.'
                                    : 'Nothing matches this search or status.'}
                            </li>
                        ) : (
                            rows.map((row) => (
                                <li
                                    key={row.id}
                                    className="px-4 py-3"
                                    onClick={() => setDetail(row)}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {row.reference}
                                            </p>
                                            <p className="truncate text-[11px] text-muted-foreground">
                                                from {row.source} · {row.units}{' '}
                                                unit
                                                {row.units === 1 ? '' : 's'}
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            {row.overdue &&
                                            row.status === 'sent' ? (
                                                <Badge variant="destructive">
                                                    {row.days}d late
                                                </Badge>
                                            ) : (
                                                <Badge
                                                    variant={
                                                        statusMeta(row).variant
                                                    }
                                                    className={
                                                        statusMeta(row)
                                                            .className
                                                    }
                                                >
                                                    {statusMeta(row).label}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                                        <span className="text-muted-foreground">
                                            {formatDate(row.scheduled)} ·{' '}
                                            {transport(row)}
                                        </span>
                                        {canReceive &&
                                            row.status === 'sent' && (
                                                <button
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setTarget(row);
                                                    }}
                                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                                >
                                                    <Truck className="h-3 w-3" />
                                                    Receive
                                                </button>
                                            )}
                                    </div>
                                </li>
                            ))
                        )}
                    </ul>
                </div>

                {list.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
                        <PagerLink link={list.links[0]} label="Previous" />
                        <p className="text-[11.5px] text-muted-foreground">
                            Page {list.current_page} of {list.last_page}
                        </p>
                        <PagerLink
                            link={list.links[list.links.length - 1]}
                            label="Next"
                        />
                    </div>
                )}
            </section>

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[620px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2 pr-8">
                            <DialogTitle className="text-[15px]">
                                {detail?.reference}
                            </DialogTitle>
                            {detail && (
                                <Badge
                                    variant={statusMeta(detail).variant}
                                    className={statusMeta(detail).className}
                                >
                                    {statusMeta(detail).label}
                                </Badge>
                            )}
                            {detail?.overdue && detail.status === 'sent' && (
                                <Badge variant="destructive">
                                    {detail.days}d late
                                </Badge>
                            )}
                        </div>
                        <DialogDescription className="text-[12px]">
                            {detail?.source} → {branchName} — expected{' '}
                            {formatDate(detail?.scheduled ?? null)}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[64vh] space-y-4 overflow-y-auto px-5 py-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <MetaTile
                                label="Units"
                                value={String(detail?.units ?? 0)}
                            />
                            <MetaTile
                                label="Lines"
                                value={String(detail?.items_count ?? 0)}
                            />
                            <MetaTile
                                label="Approved"
                                value={formatDate(detail?.approved_at ?? null)}
                            />
                            <MetaTile
                                label="Received"
                                value={formatDate(detail?.received_at ?? null)}
                            />
                        </div>

                        <div className="rounded-lg border border-border">
                            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                <span>Transfer lines</span>
                                <span>
                                    {detail?.vehicle ??
                                        detail?.carrier ??
                                        'Transport TBD'}
                                </span>
                            </div>
                            <table className="w-full text-[12px]">
                                <tbody className="divide-y divide-border">
                                    {detail?.items.map((item) => (
                                        <tr key={item.id}>
                                            <td className="px-3 py-2 text-foreground">
                                                {item.product}
                                                {item.sku && (
                                                    <span className="ml-1.5 text-[10.5px] text-muted-foreground">
                                                        {item.sku}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                                                {item.quantity}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {detail?.received_by && (
                            <p className="text-[11.5px] text-muted-foreground">
                                Received by{' '}
                                <span className="font-medium text-foreground">
                                    {detail.received_by}
                                </span>
                            </p>
                        )}

                        {detail?.notes && (
                            <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-[12px] text-muted-foreground">
                                {detail.notes}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        {canPrint && detail && (
                            <Button
                                type="button"
                                variant="outline"
                                className="gap-1"
                                onClick={() => printOne(detail.id)}
                            >
                                <Printer className="h-3.5 w-3.5" /> Print note
                            </Button>
                        )}
                        {canReceive && detail?.status === 'sent' && (
                            <Button
                                type="button"
                                onClick={() => setTarget(detail)}
                            >
                                Receive transfer
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={target !== null}
                onOpenChange={(open) => !open && setTarget(null)}
                title={`Receive ${target?.reference ?? 'this transfer'}?`}
                description={`${target?.units ?? 0} unit(s) from ${target?.source ?? 'the source branch'} will be added to ${branchName} stock and the ledger. Putaway opens right after.`}
                confirmLabel="Receive transfer"
                processing={receiving}
                onConfirm={receive}
            />
        </>
    );
}

function MetaTile({
    label,
    value,
    tone,
}: {
    label: string;
    value: string;
    tone?: 'warning' | 'danger';
}) {
    return (
        <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {label}
            </p>
            <p
                className={`mt-0.5 text-[13px] font-semibold tabular-nums ${
                    tone === 'danger'
                        ? 'text-destructive'
                        : tone === 'warning'
                          ? 'text-warning'
                          : 'text-foreground'
                }`}
            >
                {value}
            </p>
        </div>
    );
}

function PagerLink({
    link,
    label,
}: {
    link: { url: string | null } | undefined;
    label: string;
}) {
    if (!link?.url) {
        return (
            <span className="cursor-not-allowed text-[11.5px] text-muted-foreground/50">
                {label}
            </span>
        );
    }

    return (
        <button
            type="button"
            onClick={() =>
                router.get(link.url as string, {}, { preserveScroll: true })
            }
            className="text-[11.5px] font-medium text-primary hover:underline"
        >
            {label}
        </button>
    );
}
