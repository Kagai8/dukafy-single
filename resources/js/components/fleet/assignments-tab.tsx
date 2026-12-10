import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { EmptyState } from '@/components/fleet/fleet-ui';
import {
    type AssignmentRow,
    type DriverOption,
    type FleetCan,
    type VehicleOption,
} from '@/components/fleet/types';
import { BulkBar } from '@/components/module/bulk-bar';
import { RowActions } from '@/components/module/row-actions';
import { RecordSheet } from '@/components/record-sheet';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    CalendarClock,
    Eye,
    Plus,
    Trash2,
    Truck,
    UserRound,
} from 'lucide-react';
import { useState } from 'react';

const todayString = () => new Date().toLocaleDateString('en-CA');

interface AssignmentEditor {
    vehicleId: string;
    driverId: string;
    date: string;
    notes: string;
}

export function AssignmentsTab({
    assignments,
    vehicleOptions,
    driverOptions,
    can,
}: {
    assignments: AssignmentRow[];
    vehicleOptions: VehicleOption[];
    driverOptions: DriverOption[];
    can: FleetCan;
}) {
    const [editor, setEditor] = useState<AssignmentEditor | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState<AssignmentRow | null>(null);
    const [viewing, setViewing] = useState<AssignmentRow | null>(null);
    const [processingDelete, setProcessingDelete] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [bulkProcessing, setBulkProcessing] = useState(false);

    const today = todayString();
    const todayRows = assignments.filter((row) => row.is_today);
    const upcoming = assignments.filter(
        (row) => !row.is_today && row.date > today,
    );
    const recent = assignments
        .filter((row) => !row.is_today && row.date < today)
        .slice()
        .reverse();

    const openEditor = () =>
        setEditor({
            vehicleId: '',
            driverId: '',
            date: today,
            notes: '',
        });

    const submit = () => {
        if (!editor) return;

        router.post(
            '/fleet/assignments',
            {
                vehicle_id: Number(editor.vehicleId),
                driver_id: Number(editor.driverId),
                assignment_date: editor.date,
                notes: editor.notes.trim() || null,
            },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
                onSuccess: () => setEditor(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not assign the driver.',
                    ),
            },
        );
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(`/fleet/assignments/${deleting.id}`, {
            preserveScroll: true,
            onStart: () => setProcessingDelete(true),
            onFinish: () => setProcessingDelete(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not remove the assignment.',
                ),
        });
    };

    const canAssign =
        can.manageFleet &&
        vehicleOptions.length > 0 &&
        driverOptions.length > 0;

    const toggleRow = (id: number, checked: boolean) =>
        setSelected((previous) =>
            checked
                ? Array.from(new Set([...previous, id]))
                : previous.filter((value) => value !== id),
        );

    const confirmBulkDelete = () => {
        if (selected.length === 0) return;

        router.post(
            '/fleet/bulk-delete',
            { type: 'assignments', ids: selected },
            {
                preserveScroll: true,
                onStart: () => setBulkProcessing(true),
                onFinish: () => setBulkProcessing(false),
                onSuccess: () => {
                    setBulkConfirm(false);
                    setSelected([]);
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not remove the selected assignments.',
                    ),
            },
        );
    };

    return (
        <section className="overflow-hidden card-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Assignments
                    </h2>
                    <p className="text-[11.5px] text-muted-foreground">
                        One driver per vehicle per day. Today and upcoming
                        assignments show first.
                    </p>
                </div>
                {can.manageFleet && (
                    <Button
                        size="sm"
                        className="h-8 gap-1"
                        onClick={openEditor}
                        disabled={!canAssign}
                        title={
                            canAssign
                                ? undefined
                                : 'Add an active vehicle and driver first'
                        }
                    >
                        <Plus className="h-3.5 w-3.5" /> Assign driver
                    </Button>
                )}
            </div>

            {can.manageFleet && selected.length > 0 && (
                <BulkBar
                    count={selected.length}
                    onClear={() => setSelected([])}
                >
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-[12px] text-destructive hover:text-destructive"
                        onClick={() => setBulkConfirm(true)}
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove selected
                    </Button>
                </BulkBar>
            )}

            {assignments.length === 0 ? (
                <div className="p-4">
                    <EmptyState
                        title="Nothing on the road"
                        description="Assign a driver to a vehicle for a date; the vehicle and driver then appear on today's board."
                        actionLabel={
                            can.manageFleet && canAssign
                                ? 'Assign first driver'
                                : undefined
                        }
                        onAction={
                            can.manageFleet && canAssign
                                ? openEditor
                                : undefined
                        }
                    />
                </div>
            ) : (
                <div className="divide-y divide-border/60">
                    <AssignmentGroup
                        title="Today"
                        rows={todayRows}
                        can={can}
                        selected={selected}
                        onToggle={toggleRow}
                        onView={setViewing}
                        onDelete={setDeleting}
                        emptyLabel="No vehicle assigned today."
                    />
                    <AssignmentGroup
                        title="Upcoming"
                        rows={upcoming}
                        can={can}
                        selected={selected}
                        onToggle={toggleRow}
                        onView={setViewing}
                        onDelete={setDeleting}
                        emptyLabel="No upcoming assignments."
                    />
                    <AssignmentGroup
                        title="Recent (last 30 days)"
                        rows={recent}
                        can={can}
                        selected={selected}
                        onToggle={toggleRow}
                        onView={setViewing}
                        onDelete={setDeleting}
                        emptyLabel="No past assignments in the last 30 days."
                    />
                </div>
            )}

            <Dialog
                open={editor !== null}
                onOpenChange={(open) => !open && setEditor(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[480px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <CalendarClock className="h-4 w-4 text-primary" />
                            Assign driver
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            The dispatcher records the day's pairing on the
                            driver's behalf.
                        </DialogDescription>
                    </DialogHeader>

                    {editor && (
                        <div className="grid gap-3 px-5 py-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label>Vehicle</Label>
                                    <Select
                                        value={editor.vehicleId}
                                        onValueChange={(value) =>
                                            setEditor({
                                                ...editor,
                                                vehicleId: value,
                                            })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Pick a vehicle" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {vehicleOptions.map((vehicle) => (
                                                <SelectItem
                                                    key={vehicle.id}
                                                    value={String(vehicle.id)}
                                                >
                                                    {vehicle.name} ·{' '}
                                                    {vehicle.plate_number}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label>Driver</Label>
                                    <Select
                                        value={editor.driverId}
                                        onValueChange={(value) =>
                                            setEditor({
                                                ...editor,
                                                driverId: value,
                                            })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Pick a driver" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {driverOptions.map((driver) => (
                                                <SelectItem
                                                    key={driver.id}
                                                    value={String(driver.id)}
                                                >
                                                    {driver.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="assignment-date">Date</Label>
                                <Input
                                    id="assignment-date"
                                    type="date"
                                    value={editor.date}
                                    onChange={(event) =>
                                        setEditor({
                                            ...editor,
                                            date: event.target.value,
                                        })
                                    }
                                />
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="assignment-notes">
                                    Notes (optional)
                                </Label>
                                <Input
                                    id="assignment-notes"
                                    value={editor.notes}
                                    onChange={(event) =>
                                        setEditor({
                                            ...editor,
                                            notes: event.target.value,
                                        })
                                    }
                                    placeholder="Route, cargo, anything useful"
                                    maxLength={500}
                                />
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button
                            variant="outline"
                            onClick={() => setEditor(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={submit}
                            disabled={
                                saving ||
                                !editor?.vehicleId ||
                                !editor?.driverId ||
                                !editor?.date
                            }
                        >
                            {saving ? 'Assigning…' : 'Assign driver'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Remove this assignment?"
                description={
                    deleting
                        ? `${deleting.driver} on ${deleting.vehicle} (${formatDate(deleting.date)}).`
                        : undefined
                }
                confirmLabel="Remove assignment"
                processing={processingDelete}
                onConfirm={confirmDelete}
            />

            <Dialog
                open={viewing !== null}
                onOpenChange={(open) => !open && setViewing(null)}
            >
                <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <CalendarClock className="h-4 w-4 text-primary" />
                            Assignment details
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Who was paired with which vehicle, and when.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        {viewing && (
                            <RecordSheet
                                reference={`Assignment #${viewing.id}`}
                                status={
                                    viewing.is_today
                                        ? 'Today'
                                        : viewing.date > today
                                          ? 'Scheduled'
                                          : 'Past'
                                }
                                tone={viewing.is_today ? 'info' : 'neutral'}
                                partyLabel="Driver"
                                partyName={viewing.driver}
                                partyIcon={UserRound}
                                contextLabel="Vehicle"
                                contextValue={
                                    viewing.plate_number
                                        ? `${viewing.vehicle} · ${viewing.plate_number}`
                                        : viewing.vehicle
                                }
                                contextIcon={Truck}
                                meta={[
                                    {
                                        icon: CalendarClock,
                                        label: 'Date',
                                        value: formatDate(viewing.date),
                                    },
                                    {
                                        icon: Truck,
                                        label: 'Plate',
                                        value: viewing.plate_number ?? '—',
                                    },
                                    {
                                        icon: CalendarClock,
                                        label: 'Timing',
                                        value: viewing.is_today
                                            ? 'On the road today'
                                            : viewing.date > today
                                              ? 'Upcoming'
                                              : 'Completed',
                                    },
                                ]}
                                note={viewing.notes}
                            />
                        )}
                    </div>

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button
                            variant="outline"
                            onClick={() => setViewing(null)}
                        >
                            Close
                        </Button>
                        {viewing && can.manageFleet && (
                            <Button
                                variant="outline"
                                className="text-destructive hover:text-destructive"
                                onClick={() => {
                                    const assignment = viewing;
                                    setViewing(null);
                                    setDeleting(assignment);
                                }}
                            >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
                                assignment
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={bulkConfirm}
                onOpenChange={setBulkConfirm}
                title={`Remove ${selected.length} assignment${selected.length === 1 ? '' : 's'}?`}
                description="This clears the pairing for the selected days. Vehicles and drivers themselves stay in the fleet."
                confirmLabel="Remove selected"
                processing={bulkProcessing}
                onConfirm={confirmBulkDelete}
            />
        </section>
    );
}

function AssignmentGroup({
    title,
    rows,
    can,
    selected,
    onToggle,
    onView,
    onDelete,
    emptyLabel,
}: {
    title: string;
    rows: AssignmentRow[];
    can: FleetCan;
    selected: number[];
    onToggle: (id: number, checked: boolean) => void;
    onView: (row: AssignmentRow) => void;
    onDelete: (row: AssignmentRow) => void;
    emptyLabel: string;
}) {
    return (
        <div className="px-4 py-3">
            <p className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                {title}
            </p>

            {rows.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-muted-foreground">
                    {emptyLabel}
                </p>
            ) : (
                <ul className="mt-2 space-y-1.5">
                    {rows.map((row) => (
                        <li
                            key={row.id}
                            onClick={() => onView(row)}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 transition-colors hover:bg-secondary/30"
                        >
                            {can.manageFleet && (
                                <span
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    <Checkbox
                                        checked={selected.includes(row.id)}
                                        onCheckedChange={(value) =>
                                            onToggle(row.id, value === true)
                                        }
                                        aria-label={`Select ${row.driver} on ${formatDate(row.date)}`}
                                    />
                                </span>
                            )}
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="w-[92px] shrink-0 text-[11.5px] font-medium text-foreground tabular-nums">
                                    {formatDate(row.date)}
                                </span>
                                {row.is_today && (
                                    <Badge className="text-[10px]">Today</Badge>
                                )}
                                <span className="truncate text-[12px] text-foreground">
                                    {row.driver}
                                </span>
                                <span className="truncate text-[11.5px] text-muted-foreground">
                                    {row.vehicle}
                                    {row.plate_number
                                        ? ` · ${row.plate_number}`
                                        : ''}
                                    {row.notes ? ` · ${row.notes}` : ''}
                                </span>
                            </div>
                            <div
                                className="shrink-0"
                                onClick={(event) => event.stopPropagation()}
                            >
                                <RowActions
                                    label={`Actions for ${row.driver} on ${formatDate(row.date)}`}
                                    actions={[
                                        {
                                            key: 'view',
                                            label: 'View details',
                                            icon: Eye,
                                            onSelect: () => onView(row),
                                        },
                                        ...(can.manageFleet
                                            ? [
                                                  {
                                                      key: 'remove',
                                                      label: 'Remove assignment',
                                                      icon: Trash2,
                                                      destructive: true,
                                                      onSelect: () =>
                                                          onDelete(row),
                                                  },
                                              ]
                                            : []),
                                    ]}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
