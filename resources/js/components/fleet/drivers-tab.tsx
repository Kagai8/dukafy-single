import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { EmptyState } from '@/components/fleet/fleet-ui';
import { type DriverRow, type FleetCan } from '@/components/fleet/types';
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
import { Switch } from '@/components/ui/switch';
import { router } from '@inertiajs/react';
import {
    CalendarClock,
    Eye,
    IdCard,
    Pencil,
    Phone,
    Plus,
    Trash2,
    Truck,
    UserRound,
    Users,
} from 'lucide-react';
import { useState } from 'react';

interface DriverEditor {
    id?: number;
    name: string;
    phone: string;
    license: string;
    isActive: boolean;
    notes: string;
}

export function DriversTab({
    drivers,
    can,
}: {
    drivers: DriverRow[];
    can: FleetCan;
}) {
    const [editor, setEditor] = useState<DriverEditor | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState<DriverRow | null>(null);
    const [viewing, setViewing] = useState<DriverRow | null>(null);
    const [processingDelete, setProcessingDelete] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [bulkProcessing, setBulkProcessing] = useState(false);

    const openEditor = (driver?: DriverRow) =>
        setEditor({
            id: driver?.id,
            name: driver?.name ?? '',
            phone: driver?.phone ?? '',
            license: driver?.license_number ?? '',
            isActive: driver?.is_active ?? true,
            notes: driver?.notes ?? '',
        });

    const submit = () => {
        if (!editor) return;

        const payload = {
            name: editor.name.trim(),
            phone: editor.phone.trim() || null,
            license_number: editor.license.trim() || null,
            is_active: editor.isActive,
            notes: editor.notes.trim() || null,
        };

        const options = {
            preserveScroll: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
            onSuccess: () => setEditor(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save the driver.',
                ),
        };

        if (editor.id) {
            router.put(`/fleet/drivers/${editor.id}`, payload, options);
        } else {
            router.post('/fleet/drivers', payload, options);
        }
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(`/fleet/drivers/${deleting.id}`, {
            preserveScroll: true,
            onStart: () => setProcessingDelete(true),
            onFinish: () => setProcessingDelete(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not delete the driver.',
                ),
        });
    };

    const selectableIds = can.manageFleet
        ? drivers.map((driver) => driver.id)
        : [];
    const allSelected =
        selectableIds.length > 0 &&
        selectableIds.every((id) => selected.includes(id));

    const toggleRow = (id: number, checked: boolean) =>
        setSelected((previous) =>
            checked
                ? Array.from(new Set([...previous, id]))
                : previous.filter((value) => value !== id),
        );

    const toggleAll = (checked: boolean) =>
        setSelected(checked ? selectableIds : []);

    const confirmBulkDelete = () => {
        if (selected.length === 0) return;

        router.post(
            '/fleet/bulk-delete',
            { type: 'drivers', ids: selected },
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
                            'Could not delete the selected drivers.',
                    ),
            },
        );
    };

    return (
        <section className="overflow-hidden card-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Drivers
                    </h2>
                    <p className="text-[11.5px] text-muted-foreground">
                        Drivers have no login — the dispatcher records
                        assignments and fuel on their behalf.
                    </p>
                </div>
                {can.manageFleet && (
                    <Button
                        size="sm"
                        className="h-8 gap-1"
                        onClick={() => openEditor()}
                    >
                        <Plus className="h-3.5 w-3.5" /> Add driver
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
                        Delete selected
                    </Button>
                </BulkBar>
            )}

            {drivers.length === 0 ? (
                <div className="p-4">
                    <EmptyState
                        title="No drivers yet"
                        description="Add the people who drive the fleet, then assign each of them to a vehicle per day."
                        actionLabel={
                            can.manageFleet ? 'Add first driver' : undefined
                        }
                        onAction={
                            can.manageFleet ? () => openEditor() : undefined
                        }
                    />
                </div>
            ) : (
                <>
                    <table className="hidden w-full text-[12.5px] md:table">
                        <thead>
                            <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                {can.manageFleet && (
                                    <th className="w-10 px-4 py-2">
                                        <Checkbox
                                            checked={allSelected}
                                            onCheckedChange={(value) =>
                                                toggleAll(value === true)
                                            }
                                            aria-label="Select all drivers"
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-2 font-semibold">
                                    Driver
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Licence
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Today
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Upcoming
                                </th>
                                <th className="px-4 py-2 text-right font-semibold">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {drivers.map((driver) => (
                                <tr
                                    key={driver.id}
                                    onClick={() => setViewing(driver)}
                                    className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/30"
                                >
                                    {can.manageFleet && (
                                        <td
                                            className="w-10 px-4 py-2.5"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <Checkbox
                                                checked={selected.includes(
                                                    driver.id,
                                                )}
                                                onCheckedChange={(value) =>
                                                    toggleRow(
                                                        driver.id,
                                                        value === true,
                                                    )
                                                }
                                                aria-label={`Select ${driver.name}`}
                                            />
                                        </td>
                                    )}
                                    <td className="px-4 py-2.5">
                                        <p className="flex items-center gap-1.5 font-medium text-foreground">
                                            {driver.name}
                                            {!driver.is_active && (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[10px]"
                                                >
                                                    Inactive
                                                </Badge>
                                            )}
                                        </p>
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {driver.phone ?? 'No phone'}
                                        </p>
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                                        {driver.license_number ?? '—'}
                                    </td>
                                    <td className="px-3 py-2.5 text-muted-foreground">
                                        {driver.vehicle_today ?? (
                                            <span className="text-muted-foreground/70">
                                                Unassigned
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                        {driver.upcoming_assignments}
                                    </td>
                                    <td
                                        className="px-4 py-2.5"
                                        onClick={(event) =>
                                            event.stopPropagation()
                                        }
                                    >
                                        <div className="flex items-center justify-end">
                                            <RowActions
                                                label={`Actions for ${driver.name}`}
                                                actions={[
                                                    {
                                                        key: 'view',
                                                        label: 'View details',
                                                        icon: Eye,
                                                        onSelect: () =>
                                                            setViewing(driver),
                                                    },
                                                    ...(can.manageFleet
                                                        ? [
                                                              {
                                                                  key: 'edit',
                                                                  label: 'Edit driver',
                                                                  icon: Pencil,
                                                                  onSelect:
                                                                      () =>
                                                                          openEditor(
                                                                              driver,
                                                                          ),
                                                              },
                                                              {
                                                                  key: 'delete',
                                                                  label: 'Delete driver',
                                                                  icon: Trash2,
                                                                  destructive: true,
                                                                  onSelect:
                                                                      () =>
                                                                          setDeleting(
                                                                              driver,
                                                                          ),
                                                              },
                                                          ]
                                                        : []),
                                                ]}
                                            />
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="divide-y divide-border/60 md:hidden">
                        {drivers.map((driver) => (
                            <div
                                key={driver.id}
                                onClick={() => setViewing(driver)}
                                className="flex cursor-pointer items-start justify-between gap-2 px-4 py-3 transition-colors hover:bg-secondary/30"
                            >
                                {can.manageFleet && (
                                    <span
                                        className="pt-0.5"
                                        onClick={(event) =>
                                            event.stopPropagation()
                                        }
                                    >
                                        <Checkbox
                                            checked={selected.includes(
                                                driver.id,
                                            )}
                                            onCheckedChange={(value) =>
                                                toggleRow(
                                                    driver.id,
                                                    value === true,
                                                )
                                            }
                                            aria-label={`Select ${driver.name}`}
                                        />
                                    </span>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                        {driver.name}
                                        {!driver.is_active && (
                                            <Badge
                                                variant="secondary"
                                                className="text-[10px]"
                                            >
                                                Inactive
                                            </Badge>
                                        )}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                                        {driver.phone ?? 'No phone'} ·{' '}
                                        {driver.vehicle_today
                                            ? `${driver.vehicle_today} today`
                                            : 'unassigned'}
                                        {driver.upcoming_assignments > 0 &&
                                            ` · ${driver.upcoming_assignments} upcoming`}
                                    </p>
                                </div>
                                <div
                                    className="shrink-0"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    <RowActions
                                        label={`Actions for ${driver.name}`}
                                        actions={[
                                            {
                                                key: 'view',
                                                label: 'View details',
                                                icon: Eye,
                                                onSelect: () =>
                                                    setViewing(driver),
                                            },
                                            ...(can.manageFleet
                                                ? [
                                                      {
                                                          key: 'edit',
                                                          label: 'Edit driver',
                                                          icon: Pencil,
                                                          onSelect: () =>
                                                              openEditor(
                                                                  driver,
                                                              ),
                                                      },
                                                      {
                                                          key: 'delete',
                                                          label: 'Delete driver',
                                                          icon: Trash2,
                                                          destructive: true,
                                                          onSelect: () =>
                                                              setDeleting(
                                                                  driver,
                                                              ),
                                                      },
                                                  ]
                                                : []),
                                        ]}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            <Dialog
                open={editor !== null}
                onOpenChange={(open) => !open && setEditor(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[480px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <Users className="h-4 w-4 text-primary" />
                            {editor?.id ? 'Edit driver' : 'Add driver'}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Drivers are recorded by the dispatcher; they do not
                            get system logins.
                        </DialogDescription>
                    </DialogHeader>

                    {editor && (
                        <div className="grid gap-3 px-5 py-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="driver-name">Name</Label>
                                <Input
                                    id="driver-name"
                                    value={editor.name}
                                    onChange={(event) =>
                                        setEditor({
                                            ...editor,
                                            name: event.target.value,
                                        })
                                    }
                                    placeholder="John Kamau"
                                    maxLength={120}
                                />
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="driver-phone">
                                        Phone (optional)
                                    </Label>
                                    <Input
                                        id="driver-phone"
                                        value={editor.phone}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                phone: event.target.value,
                                            })
                                        }
                                        placeholder="0712 345 678"
                                        maxLength={30}
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="driver-license">
                                        Licence number (optional)
                                    </Label>
                                    <Input
                                        id="driver-license"
                                        value={editor.license}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                license: event.target.value,
                                            })
                                        }
                                        placeholder="DL-123456"
                                        maxLength={50}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="driver-notes">
                                    Notes (optional)
                                </Label>
                                <Input
                                    id="driver-notes"
                                    value={editor.notes}
                                    onChange={(event) =>
                                        setEditor({
                                            ...editor,
                                            notes: event.target.value,
                                        })
                                    }
                                    placeholder="Routes, shifts, anything useful"
                                    maxLength={1000}
                                />
                            </div>

                            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                                <div>
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        Active
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Inactive drivers keep their history but
                                        cannot be assigned.
                                    </p>
                                </div>
                                <Switch
                                    checked={editor.isActive}
                                    onCheckedChange={(checked) =>
                                        setEditor({
                                            ...editor,
                                            isActive: checked,
                                        })
                                    }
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
                            disabled={saving || !editor?.name.trim()}
                        >
                            {saving
                                ? 'Saving…'
                                : editor?.id
                                  ? 'Save changes'
                                  : 'Add driver'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete ${deleting?.name ?? 'this driver'}?`}
                description="Drivers with assignments on record cannot be deleted; mark them inactive instead."
                confirmLabel="Delete driver"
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
                            <Users className="h-4 w-4 text-primary" />
                            Driver details
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Contact record, today's assignment and dispatch
                            history for this driver.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        {viewing && (
                            <RecordSheet
                                reference={
                                    viewing.license_number ??
                                    `Driver #${viewing.id}`
                                }
                                status={
                                    viewing.is_active ? 'Active' : 'Inactive'
                                }
                                tone={viewing.is_active ? 'success' : 'neutral'}
                                partyLabel="Driver"
                                partyName={viewing.name}
                                partyIcon={UserRound}
                                contextLabel="Assigned today"
                                contextValue={
                                    viewing.vehicle_today ?? undefined
                                }
                                contextIcon={Truck}
                                meta={[
                                    {
                                        icon: Phone,
                                        label: 'Phone',
                                        value: viewing.phone ?? 'Not recorded',
                                    },
                                    {
                                        icon: IdCard,
                                        label: 'Licence',
                                        value:
                                            viewing.license_number ??
                                            'Not recorded',
                                    },
                                    {
                                        icon: CalendarClock,
                                        label: 'Upcoming assignments',
                                        value: String(
                                            viewing.upcoming_assignments,
                                        ),
                                    },
                                ]}
                                facts={[
                                    {
                                        label: 'Dispatches (30d)',
                                        value: String(viewing.dispatches_30d),
                                    },
                                    {
                                        label: 'Status',
                                        value: viewing.is_active
                                            ? 'Active'
                                            : 'Inactive',
                                        tone: viewing.is_active
                                            ? 'success'
                                            : 'default',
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
                                onClick={() => {
                                    const driver = viewing;
                                    setViewing(null);
                                    openEditor(driver);
                                }}
                            >
                                <Pencil className="h-3.5 w-3.5" /> Edit driver
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={bulkConfirm}
                onOpenChange={setBulkConfirm}
                title={`Delete ${selected.length} driver${selected.length === 1 ? '' : 's'}?`}
                description="Drivers with assignments on record are skipped automatically; mark those inactive instead."
                confirmLabel="Delete selected"
                processing={bulkProcessing}
                onConfirm={confirmBulkDelete}
            />
        </section>
    );
}
