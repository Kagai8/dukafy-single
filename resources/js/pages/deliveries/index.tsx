import { toast } from '@/components/custom-toast';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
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
import { Textarea } from '@/components/ui/textarea';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, usePage } from '@inertiajs/react';
import {
    CheckCircle2,
    ClipboardList,
    MapPin,
    Package,
    PackageCheck,
    Phone,
    Truck,
    User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Sales', href: '/invoices' },
    { title: 'Deliveries', href: '/deliveries' },
];

interface DeliveryLine {
    id: number;
    product_id: number;
    name: string;
    sku: string | null;
    quantity: number;
}

interface DeliveryPick {
    id: number;
    delivery_line_id: number;
    product_id: number;
    location: string | null;
    quantity: number;
    picked_quantity: number | null;
}

interface DeliveryRow {
    id: number;
    number: string;
    status: 'pending' | 'picked' | 'packed' | 'delivered';
    status_label: string;
    customer: { id: number | null; name: string | null; number: string | null };
    address: string | null;
    contact_name: string | null;
    contact_phone: string | null;
    scheduled_for: string | null;
    notes: string | null;
    created_at: string | null;
    invoice_id: number | null;
    invoice_number: string | null;
    sale_id: number | null;
    sale_reference: string | null;
    lines: DeliveryLine[];
    picks: DeliveryPick[];
    picked_at: string | null;
    picked_by: string | null;
    packed_at: string | null;
    packed_by: string | null;
    pack_boxes: number | null;
    pack_sealed: boolean;
    pack_notes: string | null;
    driver: { id: number; name: string; phone: string | null } | null;
    vehicle: { id: number; name: string; plate: string | null } | null;
    delivered_at: string | null;
    delivered_by: string | null;
}

interface DriverOption {
    id: number;
    name: string;
    phone: string | null;
}

interface VehicleOption {
    id: number;
    name: string;
    plate: string | null;
    type: string | null;
}

interface DeliveriesPageProps {
    board: DeliveryRow[];
    history: {
        data: DeliveryRow[];
        links: Array<{ active: boolean; label: string; url: string | null }>;
        from: number;
        to: number;
        total: number;
    };
    stats: {
        pending: number;
        picked: number;
        packed: number;
        delivered_today: number;
    };
    drivers: DriverOption[];
    vehicles: VehicleOption[];
    filters: { q: string };
    can: { pickPack: boolean; viewInvoices: boolean };
}

const statusTone: Record<string, string> = {
    pending: 'bg-warning/10 text-warning border-warning/30',
    picked: 'bg-chart-2/10 text-chart-2 border-chart-2/30',
    packed: 'bg-primary/10 text-primary border-primary/30',
    delivered: 'bg-success/10 text-success border-success/30',
};

function formatQuantity(value: number) {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export default function DeliveriesIndex({
    board,
    history,
    stats,
    drivers,
    vehicles,
    filters,
    can,
}: DeliveriesPageProps) {
    const { flash } = usePage<{
        flash?: { success?: string; error?: string };
    }>().props;

    const [search] = useState(filters.q ?? '');
    const [busy, setBusy] = useState(false);

    const [pickTarget, setPickTarget] = useState<DeliveryRow | null>(null);
    const [pickValues, setPickValues] = useState<Record<number, string>>({});

    const [packTarget, setPackTarget] = useState<DeliveryRow | null>(null);
    const [packBoxes, setPackBoxes] = useState('1');
    const [packSealed, setPackSealed] = useState(true);
    const [packNotes, setPackNotes] = useState('');

    const [assignTarget, setAssignTarget] = useState<DeliveryRow | null>(null);
    const [assignDriver, setAssignDriver] = useState('');
    const [assignVehicle, setAssignVehicle] = useState('');

    const [deliverTarget, setDeliverTarget] = useState<DeliveryRow | null>(
        null,
    );
    const [deliverNotes, setDeliverNotes] = useState('');

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    const query = (value: string) => ({
        q: value,
    });

    const onError = (errors: Record<string, string>) => {
        const first = Object.values(errors)[0];
        if (first) toast.error(String(first));
    };

    const generatePicks = (delivery: DeliveryRow) => {
        setBusy(true);
        router.post(
            route('deliveries.pick', delivery.id),
            {},
            {
                preserveScroll: true,
                onError,
                onFinish: () => setBusy(false),
            },
        );
    };

    const openPickDialog = (delivery: DeliveryRow) => {
        const values: Record<number, string> = {};
        delivery.picks.forEach((pick) => {
            values[pick.id] =
                pick.picked_quantity === null
                    ? String(pick.quantity)
                    : String(pick.picked_quantity);
        });
        setPickValues(values);
        setPickTarget(delivery);
    };

    const submitPicks = () => {
        if (!pickTarget) return;
        setBusy(true);
        router.post(
            route('deliveries.pick.confirm', pickTarget.id),
            {
                lines: pickTarget.picks.map((pick) => ({
                    id: pick.id,
                    picked_quantity: Number(pickValues[pick.id] ?? 0),
                })),
            },
            {
                preserveScroll: true,
                onSuccess: () => setPickTarget(null),
                onError,
                onFinish: () => setBusy(false),
            },
        );
    };

    const openPackDialog = (delivery: DeliveryRow) => {
        setPackBoxes('1');
        setPackSealed(true);
        setPackNotes('');
        setPackTarget(delivery);
    };

    const submitPack = () => {
        if (!packTarget) return;
        setBusy(true);
        router.post(
            route('deliveries.pack', packTarget.id),
            {
                boxes: Number(packBoxes || 1),
                sealed: packSealed,
                notes: packNotes,
            },
            {
                preserveScroll: true,
                onSuccess: () => setPackTarget(null),
                onError,
                onFinish: () => setBusy(false),
            },
        );
    };

    const openAssignDialog = (delivery: DeliveryRow) => {
        setAssignDriver(delivery.driver ? String(delivery.driver.id) : '');
        setAssignVehicle(delivery.vehicle ? String(delivery.vehicle.id) : '');
        setAssignTarget(delivery);
    };

    const submitAssign = () => {
        if (!assignTarget) return;
        setBusy(true);
        router.put(
            route('deliveries.assign', assignTarget.id),
            {
                driver_id: assignDriver ? Number(assignDriver) : null,
                vehicle_id: assignVehicle ? Number(assignVehicle) : null,
            },
            {
                preserveScroll: true,
                onSuccess: () => setAssignTarget(null),
                onError,
                onFinish: () => setBusy(false),
            },
        );
    };

    const openDeliverDialog = (delivery: DeliveryRow) => {
        setDeliverNotes('');
        setDeliverTarget(delivery);
    };

    const submitDeliver = () => {
        if (!deliverTarget) return;
        setBusy(true);
        router.post(
            route('deliveries.deliver', deliverTarget.id),
            { notes: deliverNotes },
            {
                preserveScroll: true,
                onSuccess: () => setDeliverTarget(null),
                onError,
                onFinish: () => setBusy(false),
            },
        );
    };

    const openInvoice = (delivery: DeliveryRow) => {
        if (delivery.invoice_id && can.viewInvoices) {
            router.get(route('invoices.show', delivery.invoice_id));
        }
    };

    const columns: Array<{
        status: 'pending' | 'picked' | 'packed';
        title: string;
        hint: string;
    }> = [
        {
            status: 'pending',
            title: 'Waiting to pick',
            hint: 'Collect the goods from the bins.',
        },
        {
            status: 'picked',
            title: 'Picked',
            hint: 'Pack and seal the load.',
        },
        {
            status: 'packed',
            title: 'Packed',
            hint: 'Assign the driver and send it out.',
        },
    ];

    const cardsFor = (status: 'pending' | 'picked' | 'packed') =>
        board.filter((delivery) => delivery.status === status);

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Deliveries" />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    eyebrow="Sales · Fulfilment"
                    title="Deliveries"
                    count={board.length}
                    countLabel="active loads"
                    description="Deliveries to customers. Stock already left the shelves at sale time — this board only picks from bins, packs the load, assigns a driver and records proof of delivery."
                />

                <StatStrip columns={4}>
                    <StatCard
                        label="Waiting pick"
                        value={stats.pending.toLocaleString()}
                        hint="Loads not yet picked from bins"
                        icon={ClipboardList}
                        tone="warning"
                    />
                    <StatCard
                        label="Picked"
                        value={stats.picked.toLocaleString()}
                        hint="Ready to pack"
                        icon={Package}
                        tone="info"
                    />
                    <StatCard
                        label="Packed"
                        value={stats.packed.toLocaleString()}
                        hint="Ready for the road"
                        icon={PackageCheck}
                        tone="primary"
                    />
                    <StatCard
                        label="Delivered today"
                        value={stats.delivered_today.toLocaleString()}
                        hint="Proof of delivery recorded"
                        icon={Truck}
                        tone="success"
                    />
                </StatStrip>

                <ModuleToolbar
                    search={search}
                    onSearchChange={(value) =>
                        router.get(route('deliveries.index'), query(value), {
                            preserveState: true,
                            preserveScroll: true,
                            replace: true,
                        })
                    }
                    searchPlaceholder="Search delivery, customer, phone or address…"
                    onClear={() =>
                        router.get(
                            route('deliveries.index'),
                            {},
                            { preserveState: true, preserveScroll: true },
                        )
                    }
                />

                <div className="grid gap-4 xl:grid-cols-3">
                    {columns.map((column) => {
                        const cards = cardsFor(column.status);
                        const columnStats =
                            stats[column.status as keyof typeof stats];

                        return (
                            <div
                                key={column.status}
                                className="flex min-w-0 flex-col gap-3"
                            >
                                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/30 px-3 py-2">
                                    <div className="min-w-0">
                                        <p className="text-[12px] font-semibold text-foreground">
                                            {column.title}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {column.hint}
                                        </p>
                                    </div>
                                    <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground tabular">
                                        {columnStats}
                                    </span>
                                </div>

                                {cards.length === 0 ? (
                                    <EmptyState
                                        icon={Truck}
                                        title="Nothing here"
                                        description="Loads move to this column as the team progresses them."
                                    />
                                ) : (
                                    cards.map((delivery) => (
                                        <article
                                            key={delivery.id}
                                            className="space-y-3 card-surface p-4"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openInvoice(
                                                                delivery,
                                                            )
                                                        }
                                                        className="text-left font-mono text-[13px] font-semibold text-foreground hover:text-primary"
                                                    >
                                                        {delivery.number}
                                                    </button>
                                                    <p className="truncate text-[12px] text-muted-foreground">
                                                        {delivery.customer
                                                            .name ?? 'Walk-in'}
                                                        {delivery.invoice_number
                                                            ? ` · ${delivery.invoice_number}`
                                                            : delivery.sale_reference
                                                              ? ` · ${delivery.sale_reference}`
                                                              : ''}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[delivery.status]}`}
                                                >
                                                    {delivery.status_label}
                                                </span>
                                            </div>

                                            <div className="space-y-1.5 text-[12px] text-muted-foreground">
                                                {delivery.address && (
                                                    <p className="flex items-start gap-1.5">
                                                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                        <span className="line-clamp-2">
                                                            {delivery.address}
                                                        </span>
                                                    </p>
                                                )}
                                                {(delivery.contact_name ||
                                                    delivery.contact_phone) && (
                                                    <p className="flex items-center gap-1.5">
                                                        <User className="h-3.5 w-3.5 shrink-0" />
                                                        <span className="truncate">
                                                            {delivery.contact_name ??
                                                                '—'}
                                                            {delivery.contact_phone
                                                                ? ` · ${delivery.contact_phone}`
                                                                : ''}
                                                        </span>
                                                    </p>
                                                )}
                                                {delivery.scheduled_for && (
                                                    <p className="flex items-center gap-1.5">
                                                        <Truck className="h-3.5 w-3.5 shrink-0" />
                                                        <span>
                                                            Scheduled{' '}
                                                            {
                                                                delivery.scheduled_for
                                                            }
                                                        </span>
                                                    </p>
                                                )}
                                            </div>

                                            <div className="space-y-1 border-t border-border/60 pt-2 text-[11px]">
                                                <p className="font-semibold text-foreground">
                                                    {delivery.lines.length} line
                                                    {delivery.lines.length === 1
                                                        ? ''
                                                        : 's'}
                                                    {' · '}
                                                    {formatQuantity(
                                                        delivery.lines.reduce(
                                                            (sum, line) =>
                                                                sum +
                                                                line.quantity,
                                                            0,
                                                        ),
                                                    )}{' '}
                                                    units
                                                </p>
                                                {delivery.picks.length > 0 ? (
                                                    <ul className="space-y-0.5 text-muted-foreground">
                                                        {delivery.picks.map(
                                                            (pick) => (
                                                                <li
                                                                    key={
                                                                        pick.id
                                                                    }
                                                                    className="flex justify-between gap-2"
                                                                >
                                                                    <span className="truncate">
                                                                        {pick.location ??
                                                                            'Unassigned stock'}
                                                                    </span>
                                                                    <span className="shrink-0 tabular">
                                                                        {pick.picked_quantity !==
                                                                        null
                                                                            ? `${formatQuantity(pick.picked_quantity)} / `
                                                                            : ''}
                                                                        {formatQuantity(
                                                                            pick.quantity,
                                                                        )}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                ) : (
                                                    <p className="text-muted-foreground">
                                                        Pick list not generated.
                                                    </p>
                                                )}
                                            </div>

                                            {delivery.driver ||
                                            delivery.vehicle ? (
                                                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                    <Truck className="h-3.5 w-3.5" />
                                                    {delivery.driver?.name ??
                                                        'No driver'}
                                                    {delivery.vehicle
                                                        ? ` · ${delivery.vehicle.name}${delivery.vehicle.plate ? ` (${delivery.vehicle.plate})` : ''}`
                                                        : ''}
                                                </p>
                                            ) : null}

                                            {can.pickPack && (
                                                <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                                                    {delivery.status ===
                                                        'pending' &&
                                                        (delivery.picks
                                                            .length === 0 ? (
                                                            <Button
                                                                size="sm"
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    generatePicks(
                                                                        delivery,
                                                                    )
                                                                }
                                                            >
                                                                Generate pick
                                                                list
                                                            </Button>
                                                        ) : (
                                                            <Button
                                                                size="sm"
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    openPickDialog(
                                                                        delivery,
                                                                    )
                                                                }
                                                            >
                                                                Confirm picks
                                                            </Button>
                                                        ))}
                                                    {delivery.status ===
                                                        'picked' && (
                                                        <Button
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={() =>
                                                                openPackDialog(
                                                                    delivery,
                                                                )
                                                            }
                                                        >
                                                            Pack load
                                                        </Button>
                                                    )}
                                                    {delivery.status !==
                                                        'pending' && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={busy}
                                                            onClick={() =>
                                                                openAssignDialog(
                                                                    delivery,
                                                                )
                                                            }
                                                        >
                                                            Assign driver
                                                        </Button>
                                                    )}
                                                    {delivery.status ===
                                                        'packed' && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={
                                                                busy ||
                                                                !delivery.driver ||
                                                                !delivery.vehicle
                                                            }
                                                            onClick={() =>
                                                                openDeliverDialog(
                                                                    delivery,
                                                                )
                                                            }
                                                        >
                                                            Mark delivered
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </article>
                                    ))
                                )}
                            </div>
                        );
                    })}
                </div>

                <section className="card-surface">
                    <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                        <div>
                            <h2 className="text-[13px] font-semibold text-foreground">
                                Delivered
                            </h2>
                            <p className="text-[11px] text-muted-foreground">
                                Proof of delivery history.
                            </p>
                        </div>
                        <span className="text-[11px] font-semibold text-muted-foreground tabular">
                            {history.total.toLocaleString()} record
                            {history.total === 1 ? '' : 's'}
                        </span>
                    </div>

                    {history.data.length === 0 ? (
                        <div className="p-6">
                            <EmptyState
                                icon={CheckCircle2}
                                title="No deliveries completed yet"
                                description="Completed loads with driver and vehicle appear here."
                            />
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-[12px]">
                                <thead className="bg-muted/30 text-[10px] tracking-wide text-muted-foreground uppercase">
                                    <tr>
                                        <th className="px-4 py-2 font-semibold">
                                            Load
                                        </th>
                                        <th className="px-4 py-2 font-semibold">
                                            Customer
                                        </th>
                                        <th className="px-4 py-2 font-semibold">
                                            Address
                                        </th>
                                        <th className="px-4 py-2 font-semibold">
                                            Driver
                                        </th>
                                        <th className="px-4 py-2 font-semibold">
                                            Vehicle
                                        </th>
                                        <th className="px-4 py-2 font-semibold">
                                            Delivered
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.data.map((delivery) => (
                                        <tr
                                            key={delivery.id}
                                            className="border-t border-border/60"
                                        >
                                            <td className="px-4 py-2">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openInvoice(delivery)
                                                    }
                                                    className="font-mono font-semibold text-foreground hover:text-primary"
                                                >
                                                    {delivery.number}
                                                </button>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {delivery.invoice_number ??
                                                        delivery.sale_reference ??
                                                        '—'}
                                                </p>
                                            </td>
                                            <td className="px-4 py-2">
                                                <p className="font-medium text-foreground">
                                                    {delivery.customer.name ??
                                                        'Walk-in'}
                                                </p>
                                                {delivery.contact_phone && (
                                                    <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                                        <Phone className="h-3 w-3" />
                                                        {delivery.contact_phone}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="max-w-[220px] px-4 py-2">
                                                <p className="line-clamp-2 text-muted-foreground">
                                                    {delivery.address ?? '—'}
                                                </p>
                                            </td>
                                            <td className="px-4 py-2 text-muted-foreground">
                                                {delivery.driver?.name ?? '—'}
                                            </td>
                                            <td className="px-4 py-2 text-muted-foreground">
                                                {delivery.vehicle
                                                    ? `${delivery.vehicle.name}${delivery.vehicle.plate ? ` · ${delivery.vehicle.plate}` : ''}`
                                                    : '—'}
                                            </td>
                                            <td className="px-4 py-2">
                                                <p className="text-muted-foreground">
                                                    {delivery.delivered_at ??
                                                        '—'}
                                                </p>
                                                {delivery.delivered_by && (
                                                    <p className="text-[11px] text-muted-foreground">
                                                        by{' '}
                                                        {delivery.delivered_by}
                                                    </p>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {history.data.length > 0 && (
                        <Pagination
                            products={history}
                            perPage="15"
                            onPerPageChange={() => undefined}
                            totalCount={history.total}
                            filteredCount={history.total}
                            search={search}
                            embedded
                        />
                    )}
                </section>
            </div>

            <Dialog
                open={!!pickTarget}
                onOpenChange={(open) => {
                    if (!open) setPickTarget(null);
                }}
            >
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            Confirm picks · {pickTarget?.number}
                        </DialogTitle>
                        <DialogDescription>
                            Count each bin line. Every unit must be picked
                            before the load can be packed. Stock is not deducted
                            here — it left at sale time.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
                        {pickTarget?.picks.map((pick) => {
                            const line = pickTarget.lines.find(
                                (item) => item.id === pick.delivery_line_id,
                            );
                            return (
                                <div
                                    key={pick.id}
                                    className="flex items-center gap-3 rounded-lg border border-border/70 px-3 py-2"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[12px] font-semibold text-foreground">
                                            {line?.name ?? 'Product'}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {pick.location ??
                                                'Unassigned stock'}{' '}
                                            · need{' '}
                                            {formatQuantity(pick.quantity)}
                                        </p>
                                    </div>
                                    <Input
                                        type="number"
                                        step="any"
                                        min="0"
                                        className="h-8 w-24 text-right"
                                        value={pickValues[pick.id] ?? ''}
                                        onChange={(e) =>
                                            setPickValues((prev) => ({
                                                ...prev,
                                                [pick.id]: e.target.value,
                                            }))
                                        }
                                    />
                                </div>
                            );
                        })}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPickTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={busy}
                            onClick={submitPicks}
                        >
                            Confirm picks
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={!!packTarget}
                onOpenChange={(open) => {
                    if (!open) setPackTarget(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Pack load · {packTarget?.number}
                        </DialogTitle>
                        <DialogDescription>
                            Box the picked goods and seal the packages before
                            dispatch.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="pack-boxes">Number of boxes</Label>
                            <Input
                                id="pack-boxes"
                                type="number"
                                min="1"
                                value={packBoxes}
                                onChange={(e) => setPackBoxes(e.target.value)}
                            />
                        </div>
                        <label className="flex items-center gap-2 text-[12px] text-foreground">
                            <input
                                type="checkbox"
                                checked={packSealed}
                                onChange={(e) =>
                                    setPackSealed(e.target.checked)
                                }
                                className="h-4 w-4 rounded border-border"
                            />
                            Packages are sealed
                        </label>
                        <div className="grid gap-1.5">
                            <Label htmlFor="pack-notes">Pack note</Label>
                            <Textarea
                                id="pack-notes"
                                rows={2}
                                value={packNotes}
                                onChange={(e) => setPackNotes(e.target.value)}
                                placeholder="Fragile, keep upright…"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPackTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={busy || !packSealed}
                            onClick={submitPack}
                        >
                            Mark packed
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={!!assignTarget}
                onOpenChange={(open) => {
                    if (!open) setAssignTarget(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Assign driver · {assignTarget?.number}
                        </DialogTitle>
                        <DialogDescription>
                            Choose who drives the load and the vehicle to
                            dispatch.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4">
                        <div className="grid gap-1.5">
                            <Label>Driver</Label>
                            <Select
                                value={assignDriver}
                                onValueChange={setAssignDriver}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select a driver" />
                                </SelectTrigger>
                                <SelectContent>
                                    {drivers.map((driver) => (
                                        <SelectItem
                                            key={driver.id}
                                            value={String(driver.id)}
                                        >
                                            {driver.name}
                                            {driver.phone
                                                ? ` · ${driver.phone}`
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Vehicle</Label>
                            <Select
                                value={assignVehicle}
                                onValueChange={setAssignVehicle}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select a vehicle" />
                                </SelectTrigger>
                                <SelectContent>
                                    {vehicles.map((vehicle) => (
                                        <SelectItem
                                            key={vehicle.id}
                                            value={String(vehicle.id)}
                                        >
                                            {vehicle.name}
                                            {vehicle.plate
                                                ? ` · ${vehicle.plate}`
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        {drivers.length === 0 || vehicles.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground">
                                Add drivers and vehicles under Fleet first.
                            </p>
                        ) : null}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAssignTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={busy || !assignDriver || !assignVehicle}
                            onClick={submitAssign}
                        >
                            Save assignment
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={!!deliverTarget}
                onOpenChange={(open) => {
                    if (!open) setDeliverTarget(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Mark delivered · {deliverTarget?.number}
                        </DialogTitle>
                        <DialogDescription>
                            Confirm the customer received the load. This records
                            proof of delivery.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-1.5">
                        <Label htmlFor="deliver-notes">
                            Proof note (optional)
                        </Label>
                        <Textarea
                            id="deliver-notes"
                            rows={2}
                            value={deliverNotes}
                            onChange={(e) => setDeliverNotes(e.target.value)}
                            placeholder="Received by, gate, time…"
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDeliverTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={busy}
                            onClick={submitDeliver}
                        >
                            Mark delivered
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
