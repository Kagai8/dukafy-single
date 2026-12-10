import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { router } from '@inertiajs/react';
import {
    ArrowDownToLine,
    ArrowUpFromLine,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Link2,
    Loader2,
    Pencil,
    Plus,
    ScrollText,
    Trash2,
    Truck,
} from 'lucide-react';
import { useMemo, useState } from 'react';

export interface DockRow {
    id: number;
    name: string;
    capacity: number;
    is_active: boolean;
    notes: string | null;
    bookings: number;
    next: string | null;
}

export interface DockBookingRow {
    id: number;
    dock_id: number;
    dock_name: string;
    direction: 'inbound' | 'outbound';
    status: 'booked' | 'checked_in' | 'completed' | 'cancelled';
    date: string | null;
    starts: string | null;
    ends: string | null;
    vehicle: string | null;
    vehicle_type: string | null;
    source: string | null;
    notes: string | null;
    created_by: string | null;
}

export interface DockClosedRow extends DockBookingRow {
    closed_at: string | null;
}

export interface DockHistory {
    rows: DockClosedRow[];
    counts: { all: number; completed: number; cancelled: number };
}

export interface DockAttachOption {
    value: string;
    label: string;
    direction: 'inbound' | 'outbound';
}

export interface DockAttachOptions {
    deliveries: DockAttachOption[];
    loads: DockAttachOption[];
}

export interface DockSummary {
    docks: number;
    bookings: number;
    on_site: number;
    completed: number;
}

export interface DockVehicleOption {
    id: number;
    plate: string;
    type: string;
}

const statusTone: Record<DockBookingRow['status'], string> = {
    booked: 'border-primary/30 bg-primary/10 text-primary',
    checked_in: 'border-warning/30 bg-warning/10 text-warning',
    completed: 'border-success/30 bg-success/10 text-success',
    cancelled: 'border-border bg-muted text-muted-foreground',
};

const statusLabel: Record<DockBookingRow['status'], string> = {
    booked: 'Booked',
    checked_in: 'On site',
    completed: 'Completed',
    cancelled: 'Cancelled',
};

const prettyDay = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });

const shiftDay = (date: string, days: number) => {
    const next = new Date(`${date}T00:00:00`);
    next.setDate(next.getDate() + days);

    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
};

export function DocksTab({
    branchId,
    branchName,
    sub,
    date,
    docks,
    bookings,
    summary,
    vehicles,
    history,
    attachOptions,
    can,
}: {
    branchId: number;
    branchName: string;
    sub: 'board' | 'history';
    date: string;
    docks: DockRow[];
    bookings: DockBookingRow[];
    summary: DockSummary;
    vehicles: DockVehicleOption[];
    history: DockHistory | null;
    attachOptions: DockAttachOptions | null;
    can: { manageDocks: boolean; bookDocks: boolean };
}) {
    const [bookingOpen, setBookingOpen] = useState(false);
    const [bookingSaving, setBookingSaving] = useState(false);
    const [dockId, setDockId] = useState('');
    const [direction, setDirection] = useState<'inbound' | 'outbound'>(
        'inbound',
    );
    const [bookingDate, setBookingDate] = useState(date);
    const [starts, setStarts] = useState('09:00');
    const [ends, setEnds] = useState('10:00');
    const [vehicleId, setVehicleId] = useState('');
    const [attach, setAttach] = useState('');
    const [bookingNotes, setBookingNotes] = useState('');

    const [dockDialog, setDockDialog] = useState(false);
    const [editingDock, setEditingDock] = useState<DockRow | null>(null);
    const [dockSaving, setDockSaving] = useState(false);
    const [dockName, setDockName] = useState('');
    const [dockCapacity, setDockCapacity] = useState('1');
    const [dockActive, setDockActive] = useState(true);
    const [dockNotes, setDockNotes] = useState('');

    const [cancelling, setCancelling] = useState<DockBookingRow | null>(null);
    const [cancelSaving, setCancelSaving] = useState(false);
    const [deletingDock, setDeletingDock] = useState<DockRow | null>(null);
    const [deleteSaving, setDeleteSaving] = useState(false);
    const [movingId, setMovingId] = useState<number | null>(null);

    const activeDocks = useMemo(
        () => docks.filter((dock) => dock.is_active),
        [docks],
    );

    const attachChoices = useMemo(
        () =>
            direction === 'inbound'
                ? (attachOptions?.deliveries ?? [])
                : (attachOptions?.loads ?? []),
        [attachOptions, direction],
    );

    const goSub = (next: 'board' | 'history') => {
        if (next === sub) return;

        router.get(
            '/warehousing',
            { branch: branchId, tab: 'docks', sub: next },
            { preserveScroll: true, preserveState: true },
        );
    };

    const goDate = (next: string) =>
        router.get(
            '/warehousing',
            { branch: branchId, tab: 'docks', sub: 'board', dock_date: next },
            { preserveScroll: true, preserveState: true },
        );

    const openBooking = (dock?: DockRow) => {
        setDockId(String(dock?.id ?? activeDocks[0]?.id ?? ''));
        setDirection('inbound');
        setBookingDate(date);
        setStarts('09:00');
        setEnds('10:00');
        setVehicleId('');
        setAttach('');
        setBookingNotes('');
        setBookingOpen(true);
    };

    const openDockDialog = (dock?: DockRow) => {
        setEditingDock(dock ?? null);
        setDockName(dock?.name ?? '');
        setDockCapacity(String(dock?.capacity ?? 1));
        setDockActive(dock?.is_active ?? true);
        setDockNotes(dock?.notes ?? '');
        setDockDialog(true);
    };

    const submitBooking = () => {
        if (!dockId) {
            return toast.error('Choose the dock to book.');
        }

        setBookingSaving(true);
        const [sourceType, sourceId] = attach
            ? attach.split(':')
            : [null, null];

        router.post(
            '/warehousing/docks/bookings',
            {
                branch_id: branchId,
                warehouse_dock_id: Number(dockId),
                direction,
                starts_at: `${bookingDate} ${starts}`,
                ends_at: `${bookingDate} ${ends}`,
                vehicle_id: vehicleId ? Number(vehicleId) : null,
                source_type: sourceType,
                source_id: sourceId ? Number(sourceId) : null,
                notes: bookingNotes.trim() || null,
            },
            {
                preserveScroll: true,
                onSuccess: () => setBookingOpen(false),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not book that dock slot.',
                    ),
                onFinish: () => setBookingSaving(false),
            },
        );
    };

    const submitDock = () => {
        setDockSaving(true);
        const payload = {
            branch_id: branchId,
            name: dockName.trim(),
            capacity: Number(dockCapacity || 1),
            is_active: dockActive,
            notes: dockNotes.trim() || null,
        };
        const options = {
            preserveScroll: true,
            onSuccess: () => setDockDialog(false),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save that dock.',
                ),
            onFinish: () => setDockSaving(false),
        };

        if (editingDock) {
            router.put(
                `/warehousing/docks/${editingDock.id}`,
                payload,
                options,
            );
        } else {
            router.post('/warehousing/docks', payload, options);
        }
    };

    const removeDock = () => {
        if (!deletingDock) return;

        setDeleteSaving(true);
        router.delete(`/warehousing/docks/${deletingDock.id}`, {
            preserveScroll: true,
            onSuccess: () => setDeletingDock(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not remove that dock.',
                ),
            onFinish: () => setDeleteSaving(false),
        });
    };

    const setStatus = (
        booking: DockBookingRow,
        status: 'checked_in' | 'completed' | 'cancelled',
    ) => {
        setMovingId(booking.id);
        router.post(
            `/warehousing/docks/bookings/${booking.id}/status`,
            { status },
            {
                preserveScroll: true,
                onSuccess: () => setCancelling(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not update that booking.',
                    ),
                onFinish: () => setMovingId(null),
            },
        );
    };

    const actionsFor = (booking: DockBookingRow) => {
        if (!can.bookDocks) return null;

        const busy = movingId === booking.id;

        if (booking.status === 'booked') {
            return (
                <>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={busy}
                        onClick={() => setStatus(booking, 'checked_in')}
                    >
                        Check in
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => setCancelling(booking)}
                    >
                        Cancel
                    </Button>
                </>
            );
        }

        if (booking.status === 'checked_in') {
            return (
                <>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={busy}
                        onClick={() => setStatus(booking, 'completed')}
                    >
                        Complete
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => setCancelling(booking)}
                    >
                        Cancel
                    </Button>
                </>
            );
        }

        return null;
    };

    const subTabs: {
        id: 'board' | 'history';
        label: string;
        hint: string;
        icon: typeof Truck;
    }[] = [
        {
            id: 'board',
            label: 'Day board',
            hint: 'Live',
            icon: CalendarDays,
        },
        {
            id: 'history',
            label: 'Booking history',
            hint: 'Read-only',
            icon: ScrollText,
        },
    ];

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
                            onClick={() => goSub(entry.id)}
                            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all ${
                                active
                                    ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                    : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                            }`}
                        >
                            <Icon
                                size={15}
                                className={active ? 'text-primary' : ''}
                            />
                            {entry.label}
                            <span className="text-[10.5px] font-normal text-muted-foreground/80">
                                {entry.hint}
                            </span>
                        </button>
                    );
                })}
            </div>

            {sub === 'history' ? (
                <DockHistoryView branchName={branchName} history={history} />
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <SummaryCard
                            label="Docks"
                            value={String(summary.docks)}
                            hint="Active loading bays"
                            icon={<Truck className="h-4 w-4" />}
                        />
                        <SummaryCard
                            label="Bookings"
                            value={String(summary.bookings)}
                            hint="On the selected day"
                        />
                        <SummaryCard
                            label="On site"
                            value={String(summary.on_site)}
                            hint="Vehicles checked in now"
                        />
                        <SummaryCard
                            label="Completed"
                            value={String(summary.completed)}
                            hint="Finished on this day"
                        />
                    </div>

                    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
                            <div>
                                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                    <Truck className="h-4 w-4 text-primary" />
                                    Docks at {branchName}
                                </h2>
                                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                    Bays and their load for the day — bookings
                                    only reserve the bay, stock still moves
                                    through receiving and putaway.
                                </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                                {can.manageDocks && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-8 gap-1.5 text-[11.5px]"
                                        onClick={() => openDockDialog()}
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Add dock
                                    </Button>
                                )}
                                {can.bookDocks && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="h-8 gap-1.5 text-[11.5px]"
                                        disabled={activeDocks.length === 0}
                                        title={
                                            activeDocks.length === 0
                                                ? 'Add an active dock first.'
                                                : undefined
                                        }
                                        onClick={() => openBooking()}
                                    >
                                        <CalendarDays className="h-3.5 w-3.5" />
                                        New booking
                                    </Button>
                                )}
                            </div>
                        </div>

                        {docks.length === 0 ? (
                            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                    <Truck className="h-5 w-5" />
                                </span>
                                <p className="text-sm font-medium text-foreground">
                                    No docks yet
                                </p>
                                <p className="max-w-[340px] text-[11.5px] text-muted-foreground">
                                    Add each loading bay at this branch — one
                                    card per bay — so vehicles can reserve it
                                    for a delivery or a dispatch.
                                </p>
                                {can.manageDocks && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="mt-1 h-8 text-[11.5px]"
                                        onClick={() => openDockDialog()}
                                    >
                                        Add the first dock
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-2.5 border-b border-border p-3 sm:grid-cols-2 xl:grid-cols-4">
                                {docks.map((dock) => (
                                    <div
                                        key={dock.id}
                                        className={`rounded-lg border p-3 ${dock.is_active ? 'border-border bg-card' : 'border-dashed border-border bg-muted/40'}`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-[12.5px] font-semibold text-foreground">
                                                    {dock.name}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {dock.capacity === 1
                                                        ? '1 vehicle at a time'
                                                        : `${dock.capacity} vehicles at a time`}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-1">
                                                {!dock.is_active && (
                                                    <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[9.5px] font-semibold text-muted-foreground uppercase">
                                                        Off
                                                    </span>
                                                )}
                                                {can.manageDocks && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                                            title={`Edit ${dock.name}`}
                                                            onClick={() =>
                                                                openDockDialog(
                                                                    dock,
                                                                )
                                                            }
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                                                            title={`Remove ${dock.name}`}
                                                            onClick={() =>
                                                                setDeletingDock(
                                                                    dock,
                                                                )
                                                            }
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div className="mt-2 flex items-center justify-between text-[11px]">
                                            <span className="text-muted-foreground">
                                                {dock.bookings === 1
                                                    ? '1 booking'
                                                    : `${dock.bookings} bookings`}
                                            </span>
                                            <span className="text-foreground tabular-nums">
                                                {dock.next
                                                    ? `Next ${dock.next}`
                                                    : 'Free all day'}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {docks.length > 0 && (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 w-7 p-0"
                                            title="Previous day"
                                            onClick={() =>
                                                goDate(shiftDay(date, -1))
                                            }
                                        >
                                            <ChevronLeft className="h-4 w-4" />
                                        </Button>
                                        <Input
                                            type="date"
                                            value={date}
                                            onChange={(event) =>
                                                event.target.value &&
                                                goDate(event.target.value)
                                            }
                                            className="h-8 w-[150px] text-[11.5px]"
                                            aria-label="Booking day"
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 w-7 p-0"
                                            title="Next day"
                                            onClick={() =>
                                                goDate(shiftDay(date, 1))
                                            }
                                        >
                                            <ChevronRight className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 px-2 text-[11px]"
                                            onClick={() =>
                                                goDate(
                                                    new Date()
                                                        .toISOString()
                                                        .slice(0, 10),
                                                )
                                            }
                                        >
                                            Today
                                        </Button>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                        {prettyDay(date)}
                                    </p>
                                </div>

                                {bookings.length === 0 ? (
                                    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
                                        <CalendarDays className="h-5 w-5 text-muted-foreground" />
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            Nothing booked on this day
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            Reserve a bay for a supplier
                                            delivery or a dispatch load.
                                        </p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="hidden overflow-x-auto md:block">
                                            <table className="w-full text-[12.5px]">
                                                <thead>
                                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                                        <th className="px-3 py-2 font-semibold">
                                                            Time
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Dock
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Direction
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Attached work
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Vehicle
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Status
                                                        </th>
                                                        <th className="px-3 py-2 font-semibold">
                                                            Notes
                                                        </th>
                                                        <th className="px-3 py-2 text-right font-semibold">
                                                            Actions
                                                        </th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {bookings.map((booking) => (
                                                        <tr
                                                            key={booking.id}
                                                            className="border-b border-border/60 last:border-0"
                                                        >
                                                            <td className="px-3 py-2.5 font-mono text-[11.5px] text-foreground tabular-nums">
                                                                {booking.starts}
                                                                –{booking.ends}
                                                            </td>
                                                            <td className="px-3 py-2.5 text-foreground">
                                                                {
                                                                    booking.dock_name
                                                                }
                                                            </td>
                                                            <td className="px-3 py-2.5">
                                                                <DirectionChip
                                                                    direction={
                                                                        booking.direction
                                                                    }
                                                                />
                                                            </td>
                                                            <td className="max-w-[190px] px-3 py-2.5">
                                                                <SourceChip
                                                                    source={
                                                                        booking.source
                                                                    }
                                                                />
                                                            </td>
                                                            <td className="px-3 py-2.5">
                                                                <p className="text-foreground">
                                                                    {booking.vehicle ??
                                                                        '—'}
                                                                </p>
                                                                {booking.vehicle_type && (
                                                                    <p className="text-[10.5px] text-muted-foreground">
                                                                        {
                                                                            booking.vehicle_type
                                                                        }
                                                                    </p>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5">
                                                                <StatusChip
                                                                    status={
                                                                        booking.status
                                                                    }
                                                                />
                                                            </td>
                                                            <td className="max-w-[200px] px-3 py-2.5">
                                                                <p className="truncate text-[11.5px] text-muted-foreground">
                                                                    {booking.notes ??
                                                                        '—'}
                                                                </p>
                                                            </td>
                                                            <td className="px-3 py-2.5">
                                                                <div className="flex items-center justify-end gap-1.5">
                                                                    {actionsFor(
                                                                        booking,
                                                                    ) ?? (
                                                                        <span className="text-[10.5px] text-muted-foreground">
                                                                            {booking.created_by
                                                                                ? `by ${booking.created_by}`
                                                                                : ''}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        <ul className="divide-y divide-border md:hidden">
                                            {bookings.map((booking) => (
                                                <li
                                                    key={booking.id}
                                                    className="px-3 py-3"
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <p className="font-mono text-[11.5px] font-semibold text-foreground tabular-nums">
                                                                {booking.starts}
                                                                –{booking.ends}{' '}
                                                                ·{' '}
                                                                {
                                                                    booking.dock_name
                                                                }
                                                            </p>
                                                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                                <DirectionChip
                                                                    direction={
                                                                        booking.direction
                                                                    }
                                                                />
                                                                <span>
                                                                    {booking.vehicle ??
                                                                        'No vehicle'}
                                                                </span>
                                                            </p>
                                                            {booking.source && (
                                                                <p className="mt-1 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                                                                    <Link2 className="h-3 w-3 shrink-0" />
                                                                    <span className="truncate">
                                                                        {
                                                                            booking.source
                                                                        }
                                                                    </span>
                                                                </p>
                                                            )}
                                                        </div>
                                                        <StatusChip
                                                            status={
                                                                booking.status
                                                            }
                                                        />
                                                    </div>
                                                    {booking.notes && (
                                                        <p className="mt-1 text-[10.5px] text-muted-foreground">
                                                            {booking.notes}
                                                        </p>
                                                    )}
                                                    <div className="mt-2 flex items-center justify-end gap-1.5">
                                                        {actionsFor(booking)}
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                )}

                                <p className="border-t border-border px-4 py-2 text-[10.5px] text-muted-foreground">
                                    {bookings.length === 1
                                        ? '1 booking on this day'
                                        : `${bookings.length} bookings on this day`}{' '}
                                    · bookings are scheduling evidence, not
                                    stock movements
                                </p>
                            </>
                        )}
                    </section>
                </>
            )}

            <Dialog open={bookingOpen} onOpenChange={setBookingOpen}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle>Book a dock</DialogTitle>
                        <DialogDescription>
                            Reserve a bay for a vehicle movement. The booking
                            keeps a bay free for that window; it does not move
                            stock.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Dock
                            <Select value={dockId} onValueChange={setDockId}>
                                <SelectTrigger className="h-9">
                                    <SelectValue placeholder="Choose a dock" />
                                </SelectTrigger>
                                <SelectContent>
                                    {activeDocks.map((dock) => (
                                        <SelectItem
                                            key={dock.id}
                                            value={String(dock.id)}
                                        >
                                            {dock.name}
                                            {dock.capacity > 1
                                                ? ` · ${dock.capacity} vehicles`
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </label>

                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Direction
                            <Select
                                value={direction}
                                onValueChange={(value) => {
                                    setDirection(
                                        value as 'inbound' | 'outbound',
                                    );
                                    setAttach('');
                                }}
                            >
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="inbound">
                                        Inbound · delivery arriving
                                    </SelectItem>
                                    <SelectItem value="outbound">
                                        Outbound · load leaving
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </label>

                        <div className="grid grid-cols-3 gap-2">
                            <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                                Day
                                <Input
                                    type="date"
                                    value={bookingDate}
                                    onChange={(event) =>
                                        setBookingDate(event.target.value)
                                    }
                                    className="h-9"
                                />
                            </label>
                            <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                                From
                                <Input
                                    type="time"
                                    step={1800}
                                    value={starts}
                                    onChange={(event) =>
                                        setStarts(event.target.value)
                                    }
                                    className="h-9"
                                />
                            </label>
                            <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                                To
                                <Input
                                    type="time"
                                    step={1800}
                                    value={ends}
                                    onChange={(event) =>
                                        setEnds(event.target.value)
                                    }
                                    className="h-9"
                                />
                            </label>
                        </div>

                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Vehicle{' '}
                            <span className="text-muted-foreground">
                                (optional)
                            </span>
                            <Select
                                value={vehicleId}
                                onValueChange={setVehicleId}
                            >
                                <SelectTrigger className="h-9">
                                    <SelectValue placeholder="No vehicle recorded" />
                                </SelectTrigger>
                                <SelectContent>
                                    {vehicles.map((vehicle) => (
                                        <SelectItem
                                            key={vehicle.id}
                                            value={String(vehicle.id)}
                                        >
                                            {vehicle.plate} · {vehicle.type}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </label>

                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Attach to work{' '}
                            <span className="text-muted-foreground">
                                (optional)
                            </span>
                            <Select value={attach} onValueChange={setAttach}>
                                <SelectTrigger className="h-9">
                                    <SelectValue placeholder="Not attached" />
                                </SelectTrigger>
                                <SelectContent>
                                    {attachChoices.map((option) => (
                                        <SelectItem
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <span className="text-[10.5px] font-normal text-muted-foreground">
                                {direction === 'inbound'
                                    ? 'Link the supplier delivery or purchase order this visit is for.'
                                    : 'Link the dispatch load leaving on this visit.'}
                            </span>
                        </label>

                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Notes{' '}
                            <span className="text-muted-foreground">
                                (optional)
                            </span>
                            <Textarea
                                value={bookingNotes}
                                onChange={(event) =>
                                    setBookingNotes(event.target.value)
                                }
                                rows={2}
                                maxLength={500}
                                placeholder="Supplier, load reference, anything the gate needs to know."
                            />
                        </label>

                        {vehicles.length === 0 && (
                            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
                                No fleet vehicles are visible to you — leave the
                                vehicle blank or add one in Fleet.
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setBookingOpen(false)}
                            disabled={bookingSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitBooking}
                            disabled={bookingSaving}
                            className="gap-1.5"
                        >
                            {bookingSaving && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            Book dock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={dockDialog} onOpenChange={setDockDialog}>
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle>
                            {editingDock
                                ? `Edit ${editingDock.name}`
                                : 'Add a dock'}
                        </DialogTitle>
                        <DialogDescription>
                            Name each physical loading bay once; bookings then
                            reserve it for a day and time.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Name
                            <Input
                                value={dockName}
                                onChange={(event) =>
                                    setDockName(event.target.value)
                                }
                                maxLength={60}
                                placeholder="Dock 1"
                                className="h-9"
                            />
                        </label>
                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Vehicles at a time
                            <Input
                                type="number"
                                min={1}
                                max={50}
                                value={dockCapacity}
                                onChange={(event) =>
                                    setDockCapacity(event.target.value)
                                }
                                className="h-9"
                            />
                        </label>
                        <label className="flex items-center gap-2 text-[11.5px] font-medium text-foreground">
                            <input
                                type="checkbox"
                                checked={dockActive}
                                onChange={(event) =>
                                    setDockActive(event.target.checked)
                                }
                                className="h-4 w-4 rounded border-border text-primary"
                            />
                            Active — available for new bookings
                        </label>
                        <label className="grid gap-1.5 text-[11.5px] font-medium text-foreground">
                            Notes{' '}
                            <span className="text-muted-foreground">
                                (optional)
                            </span>
                            <Textarea
                                value={dockNotes}
                                onChange={(event) =>
                                    setDockNotes(event.target.value)
                                }
                                rows={2}
                                maxLength={500}
                                placeholder="Where it is, what it handles."
                            />
                        </label>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDockDialog(false)}
                            disabled={dockSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitDock}
                            disabled={dockSaving || dockName.trim() === ''}
                            className="gap-1.5"
                        >
                            {dockSaving && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            {editingDock ? 'Save dock' : 'Add dock'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={cancelling !== null}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={`Cancel the ${cancelling?.starts ?? ''} booking at ${cancelling?.dock_name ?? 'the dock'}?`}
                description="The bay is freed for that window. The booking stays in the day's record as cancelled."
                confirmLabel="Cancel booking"
                cancelLabel="Keep booking"
                processing={cancelSaving}
                onConfirm={() => {
                    if (!cancelling) return;

                    setCancelSaving(true);
                    router.post(
                        `/warehousing/docks/bookings/${cancelling.id}/status`,
                        { status: 'cancelled' },
                        {
                            preserveScroll: true,
                            onSuccess: () => setCancelling(null),
                            onError: (errors: Record<string, string>) =>
                                toast.error(
                                    Object.values(errors)[0] ??
                                        'Could not cancel that booking.',
                                ),
                            onFinish: () => setCancelSaving(false),
                        },
                    );
                }}
            />

            <ConfirmDialog
                open={deletingDock !== null}
                onOpenChange={(open) => !open && setDeletingDock(null)}
                title={`Remove ${deletingDock?.name ?? 'this dock'}?`}
                description="Only docks with no booking history can be removed. Docks that have been used should be deactivated instead so their bookings stay on record."
                confirmLabel="Remove dock"
                cancelLabel="Keep dock"
                processing={deleteSaving}
                onConfirm={removeDock}
            />
        </div>
    );
}

function DockHistoryView({
    branchName,
    history,
}: {
    branchName: string;
    history: DockHistory | null;
}) {
    const rows = history?.rows ?? [];
    const counts = history?.counts ?? { all: 0, completed: 0, cancelled: 0 };

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <SummaryCard
                    label="Closed bookings"
                    value={String(counts.all)}
                    hint="Completed or cancelled"
                    icon={<ScrollText className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Completed"
                    value={String(counts.completed)}
                    hint="Visits that finished"
                />
                <SummaryCard
                    label="Cancelled"
                    value={String(counts.cancelled)}
                    hint="Slots that were released"
                />
                <SummaryCard
                    label="Record"
                    value="Evidence"
                    hint="Read-only — stock never moves here"
                />
            </div>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="border-b border-border px-4 py-3.5">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <ScrollText className="h-4 w-4 text-primary" />
                        Booking history at {branchName}
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                        Completed and cancelled visits, newest close first — the
                        evidence trail of who used each bay.
                    </p>
                </div>

                {rows.length === 0 ? (
                    <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
                        <ScrollText className="h-5 w-5 text-muted-foreground" />
                        <p className="text-[12.5px] font-medium text-foreground">
                            Nothing has closed yet
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            Bookings land here once they are completed or
                            cancelled.
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-[12.5px]">
                                <thead>
                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                        <th className="px-3 py-2 font-semibold">
                                            Closed
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Visit
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Dock
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Direction
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Attached work
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Vehicle
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Status
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="border-b border-border/60 last:border-0"
                                        >
                                            <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                                                {row.closed_at ?? '—'}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="font-mono text-[11.5px] text-foreground tabular-nums">
                                                    {row.starts}–{row.ends}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {row.date
                                                        ? prettyDay(row.date)
                                                        : '—'}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5 text-foreground">
                                                {row.dock_name}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <DirectionChip
                                                    direction={row.direction}
                                                />
                                            </td>
                                            <td className="max-w-[190px] px-3 py-2.5">
                                                <SourceChip
                                                    source={row.source}
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="text-foreground">
                                                    {row.vehicle ?? '—'}
                                                </p>
                                                {row.vehicle_type && (
                                                    <p className="text-[10.5px] text-muted-foreground">
                                                        {row.vehicle_type}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <StatusChip
                                                    status={row.status}
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <ul className="divide-y divide-border md:hidden">
                            {rows.map((row) => (
                                <li key={row.id} className="px-3 py-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-mono text-[11.5px] font-semibold text-foreground tabular-nums">
                                                {row.starts}–{row.ends} ·{' '}
                                                {row.dock_name}
                                            </p>
                                            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                                                {row.date
                                                    ? prettyDay(row.date)
                                                    : '—'}
                                                {row.closed_at
                                                    ? ` · closed ${row.closed_at}`
                                                    : ''}
                                            </p>
                                        </div>
                                        <StatusChip status={row.status} />
                                    </div>
                                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                        <DirectionChip
                                            direction={row.direction}
                                        />
                                        <span>
                                            {row.vehicle ?? 'No vehicle'}
                                        </span>
                                    </p>
                                    {row.source && (
                                        <p className="mt-1 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                                            <Link2 className="h-3 w-3 shrink-0" />
                                            <span className="truncate">
                                                {row.source}
                                            </span>
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </>
                )}

                <p className="border-t border-border px-4 py-2 text-[10.5px] text-muted-foreground">
                    Showing the latest {rows.length} of {counts.all} closed
                    booking{counts.all === 1 ? '' : 's'} · read-only
                </p>
            </section>
        </>
    );
}

function SourceChip({ source }: { source: string | null }) {
    if (!source) {
        return <span className="text-[11px] text-muted-foreground">—</span>;
    }

    return (
        <span
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-foreground"
            title={source}
        >
            <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{source}</span>
        </span>
    );
}

function DirectionChip({ direction }: { direction: 'inbound' | 'outbound' }) {
    const inbound = direction === 'inbound';
    const Icon = inbound ? ArrowDownToLine : ArrowUpFromLine;

    return (
        <span
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${inbound ? 'border-primary/30 bg-primary/10 text-primary' : 'border-chart-2/30 bg-chart-2/10 text-chart-2'}`}
        >
            <Icon className="h-3 w-3" />
            {inbound ? 'Inbound' : 'Outbound'}
        </span>
    );
}

function StatusChip({ status }: { status: DockBookingRow['status'] }) {
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[status]}`}
        >
            {statusLabel[status]}
        </span>
    );
}

function SummaryCard({
    label,
    value,
    hint,
    icon,
}: {
    label: string;
    value: string;
    hint: string;
    icon?: React.ReactNode;
}) {
    return (
        <div className="card-surface p-3.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {label}
                </p>
                {icon && <span className="text-primary">{icon}</span>}
            </div>
            <p className="mt-1.5 truncate text-lg font-semibold text-foreground tabular-nums">
                {value}
            </p>
            <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
    );
}
