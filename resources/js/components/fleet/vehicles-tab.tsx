import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { EmptyState } from '@/components/fleet/fleet-ui';
import {
    type BranchOption,
    type FleetCan,
    type VehicleRow,
    vehicleTypeOptions,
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
import { Switch } from '@/components/ui/switch';
import { formatCurrency } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    Building2,
    CalendarClock,
    Eye,
    Gauge,
    Pencil,
    Plus,
    Trash2,
    Truck,
} from 'lucide-react';
import { useState } from 'react';

interface VehicleEditor {
    id?: number;
    name: string;
    plate: string;
    type: string;
    branchId: string;
    capacity: string;
    isActive: boolean;
    notes: string;
}

export function VehiclesTab({
    vehicles,
    branches,
    can,
}: {
    vehicles: VehicleRow[];
    branches: BranchOption[];
    can: FleetCan;
}) {
    const [editor, setEditor] = useState<VehicleEditor | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState<VehicleRow | null>(null);
    const [viewing, setViewing] = useState<VehicleRow | null>(null);
    const [processingDelete, setProcessingDelete] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [bulkProcessing, setBulkProcessing] = useState(false);

    const defaultBranch = can.companyFleet
        ? 'company'
        : branches[0]
          ? String(branches[0].id)
          : 'company';

    const openEditor = (vehicle?: VehicleRow) =>
        setEditor({
            id: vehicle?.id,
            name: vehicle?.name ?? '',
            plate: vehicle?.plate_number ?? '',
            type: vehicle?.type ?? 'truck',
            branchId: vehicle?.branch_id
                ? String(vehicle.branch_id)
                : defaultBranch,
            capacity: vehicle?.capacity_units
                ? String(vehicle.capacity_units)
                : '',
            isActive: vehicle?.is_active ?? true,
            notes: vehicle?.notes ?? '',
        });

    const canManageVehicle = (vehicle: VehicleRow) =>
        can.manageFleet &&
        (vehicle.branch_id === null
            ? can.companyFleet
            : branches.some((branch) => branch.id === vehicle.branch_id));

    const submit = () => {
        if (!editor) return;

        const payload = {
            branch_id:
                editor.branchId === 'company' ? null : Number(editor.branchId),
            name: editor.name.trim(),
            plate_number: editor.plate.trim().toUpperCase(),
            type: editor.type,
            capacity_units: editor.capacity ? Number(editor.capacity) : null,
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
                    Object.values(errors)[0] ?? 'Could not save the vehicle.',
                ),
        };

        if (editor.id) {
            router.put(`/fleet/vehicles/${editor.id}`, payload, options);
        } else {
            router.post('/fleet/vehicles', payload, options);
        }
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(`/fleet/vehicles/${deleting.id}`, {
            preserveScroll: true,
            onStart: () => setProcessingDelete(true),
            onFinish: () => setProcessingDelete(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not delete the vehicle.',
                ),
        });
    };

    const selectableIds = vehicles
        .filter((vehicle) => canManageVehicle(vehicle))
        .map((vehicle) => vehicle.id);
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
            { type: 'vehicles', ids: selected },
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
                            'Could not delete the selected vehicles.',
                    ),
            },
        );
    };

    return (
        <section className="overflow-hidden card-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                    <h2 className="text-sm font-semibold text-foreground">
                        Vehicles
                    </h2>
                    <p className="text-[11.5px] text-muted-foreground">
                        Company fleet serves every branch; branch vehicles stay
                        at their branch.
                    </p>
                </div>
                {can.manageFleet && (
                    <Button
                        size="sm"
                        className="h-8 gap-1"
                        onClick={() => openEditor()}
                    >
                        <Plus className="h-3.5 w-3.5" /> Add vehicle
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

            {vehicles.length === 0 ? (
                <div className="p-4">
                    <EmptyState
                        title="No vehicles yet"
                        description="Add the trucks, vans and bikes this business uses, then assign a driver per day."
                        actionLabel={
                            can.manageFleet ? 'Add first vehicle' : undefined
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
                                            aria-label="Select all vehicles"
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-2 font-semibold">
                                    Vehicle
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Type
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Fleet
                                </th>
                                <th className="px-3 py-2 font-semibold">
                                    Driver today
                                </th>
                                <th className="px-3 py-2 text-right font-semibold">
                                    Fuel cost
                                </th>
                                <th className="px-4 py-2 text-right font-semibold">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {vehicles.map((vehicle) => (
                                <tr
                                    key={vehicle.id}
                                    onClick={() => setViewing(vehicle)}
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
                                                    vehicle.id,
                                                )}
                                                disabled={
                                                    !canManageVehicle(vehicle)
                                                }
                                                onCheckedChange={(value) =>
                                                    toggleRow(
                                                        vehicle.id,
                                                        value === true,
                                                    )
                                                }
                                                aria-label={`Select ${vehicle.name}`}
                                            />
                                        </td>
                                    )}
                                    <td className="px-4 py-2.5">
                                        <p className="flex items-center gap-1.5 font-medium text-foreground">
                                            {vehicle.name}
                                            {!vehicle.is_active && (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[10px]"
                                                >
                                                    Inactive
                                                </Badge>
                                            )}
                                        </p>
                                        <p className="font-mono text-[10.5px] text-muted-foreground">
                                            {vehicle.plate_number}
                                        </p>
                                    </td>
                                    <td className="px-3 py-2.5 text-muted-foreground">
                                        {vehicle.type_label}
                                    </td>
                                    <td className="px-3 py-2.5">
                                        {vehicle.branch_name ?? (
                                            <span className="text-muted-foreground">
                                                Company fleet
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2.5 text-muted-foreground">
                                        {vehicle.driver_today ?? '—'}
                                    </td>
                                    <td
                                        className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                                            vehicle.fuel_cost < 0
                                                ? 'text-destructive'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formatCurrency(vehicle.fuel_cost)}
                                    </td>
                                    <td
                                        className="px-4 py-2.5"
                                        onClick={(event) =>
                                            event.stopPropagation()
                                        }
                                    >
                                        <div className="flex items-center justify-end">
                                            <RowActions
                                                label={`Actions for ${vehicle.name}`}
                                                actions={[
                                                    {
                                                        key: 'view',
                                                        label: 'View details',
                                                        icon: Eye,
                                                        onSelect: () =>
                                                            setViewing(vehicle),
                                                    },
                                                    ...(canManageVehicle(
                                                        vehicle,
                                                    )
                                                        ? [
                                                              {
                                                                  key: 'edit',
                                                                  label: 'Edit vehicle',
                                                                  icon: Pencil,
                                                                  onSelect:
                                                                      () =>
                                                                          openEditor(
                                                                              vehicle,
                                                                          ),
                                                              },
                                                              {
                                                                  key: 'delete',
                                                                  label: 'Delete vehicle',
                                                                  icon: Trash2,
                                                                  destructive: true,
                                                                  onSelect:
                                                                      () =>
                                                                          setDeleting(
                                                                              vehicle,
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
                        {vehicles.map((vehicle) => (
                            <div
                                key={vehicle.id}
                                onClick={() => setViewing(vehicle)}
                                className="cursor-pointer px-4 py-3 transition-colors hover:bg-secondary/30"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    {can.manageFleet && (
                                        <span
                                            className="pt-0.5"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <Checkbox
                                                checked={selected.includes(
                                                    vehicle.id,
                                                )}
                                                disabled={
                                                    !canManageVehicle(vehicle)
                                                }
                                                onCheckedChange={(value) =>
                                                    toggleRow(
                                                        vehicle.id,
                                                        value === true,
                                                    )
                                                }
                                                aria-label={`Select ${vehicle.name}`}
                                            />
                                        </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                            {vehicle.name}
                                            <span className="font-mono text-[10.5px] font-normal text-muted-foreground">
                                                {vehicle.plate_number}
                                            </span>
                                            {!vehicle.is_active && (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[10px]"
                                                >
                                                    Inactive
                                                </Badge>
                                            )}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            {vehicle.type_label} ·{' '}
                                            {vehicle.branch_name ??
                                                'Company fleet'}
                                            {vehicle.driver_today &&
                                                ` · ${vehicle.driver_today} today`}
                                        </p>
                                    </div>
                                    <div
                                        className="shrink-0"
                                        onClick={(event) =>
                                            event.stopPropagation()
                                        }
                                    >
                                        <RowActions
                                            label={`Actions for ${vehicle.name}`}
                                            actions={[
                                                {
                                                    key: 'view',
                                                    label: 'View details',
                                                    icon: Eye,
                                                    onSelect: () =>
                                                        setViewing(vehicle),
                                                },
                                                ...(canManageVehicle(vehicle)
                                                    ? [
                                                          {
                                                              key: 'edit',
                                                              label: 'Edit vehicle',
                                                              icon: Pencil,
                                                              onSelect: () =>
                                                                  openEditor(
                                                                      vehicle,
                                                                  ),
                                                          },
                                                          {
                                                              key: 'delete',
                                                              label: 'Delete vehicle',
                                                              icon: Trash2,
                                                              destructive: true,
                                                              onSelect: () =>
                                                                  setDeleting(
                                                                      vehicle,
                                                                  ),
                                                          },
                                                      ]
                                                    : []),
                                            ]}
                                        />
                                    </div>
                                </div>
                                <p className="mt-1.5 flex items-center justify-between text-[11.5px]">
                                    <span className="text-muted-foreground">
                                        Fuel cost
                                    </span>
                                    <span
                                        className={`font-medium tabular-nums ${
                                            vehicle.fuel_cost < 0
                                                ? 'text-destructive'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formatCurrency(vehicle.fuel_cost)}
                                    </span>
                                </p>
                            </div>
                        ))}
                    </div>
                </>
            )}

            <Dialog
                open={editor !== null}
                onOpenChange={(open) => !open && setEditor(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[520px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <Truck className="h-4 w-4 text-primary" />
                            {editor?.id ? 'Edit vehicle' : 'Add vehicle'}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Vehicles can belong to the company fleet or to a
                            single branch.
                        </DialogDescription>
                    </DialogHeader>

                    {editor && (
                        <div className="grid gap-3 px-5 py-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="vehicle-name">Name</Label>
                                    <Input
                                        id="vehicle-name"
                                        value={editor.name}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                name: event.target.value,
                                            })
                                        }
                                        placeholder="Isuzu FRR"
                                        maxLength={120}
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="vehicle-plate">
                                        Plate number
                                    </Label>
                                    <Input
                                        id="vehicle-plate"
                                        value={editor.plate}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                plate: event.target.value,
                                            })
                                        }
                                        placeholder="KDA 123A"
                                        maxLength={30}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label>Type</Label>
                                    <Select
                                        value={editor.type}
                                        onValueChange={(value) =>
                                            setEditor({
                                                ...editor,
                                                type: value,
                                            })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Pick a type" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {vehicleTypeOptions.map(
                                                (option) => (
                                                    <SelectItem
                                                        key={option.value}
                                                        value={option.value}
                                                    >
                                                        {option.label}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label>Fleet</Label>
                                    <Select
                                        value={editor.branchId}
                                        onValueChange={(value) =>
                                            setEditor({
                                                ...editor,
                                                branchId: value,
                                            })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Company fleet" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {can.companyFleet && (
                                                <SelectItem value="company">
                                                    Company fleet
                                                </SelectItem>
                                            )}
                                            {branches.map((branch) => (
                                                <SelectItem
                                                    key={branch.id}
                                                    value={String(branch.id)}
                                                >
                                                    {branch.name}
                                                    {branch.code
                                                        ? ` · ${branch.code}`
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="vehicle-capacity">
                                        Capacity in units (optional)
                                    </Label>
                                    <Input
                                        id="vehicle-capacity"
                                        type="number"
                                        min={1}
                                        value={editor.capacity}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                capacity: event.target.value,
                                            })
                                        }
                                        placeholder="Leave blank if unknown"
                                    />
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="vehicle-notes">
                                        Notes (optional)
                                    </Label>
                                    <Input
                                        id="vehicle-notes"
                                        value={editor.notes}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                notes: event.target.value,
                                            })
                                        }
                                        placeholder="Body, insurance, anything useful"
                                        maxLength={1000}
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                                <div>
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        Active
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Inactive vehicles stay in history but
                                        cannot be assigned or fuelled.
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
                            disabled={
                                saving ||
                                !editor?.name.trim() ||
                                !editor?.plate.trim() ||
                                !editor?.branchId
                            }
                        >
                            {saving
                                ? 'Saving…'
                                : editor?.id
                                  ? 'Save changes'
                                  : 'Add vehicle'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete ${deleting?.name ?? 'this vehicle'}?`}
                description="Vehicles with assignment or fuel history cannot be deleted; mark them inactive instead."
                confirmLabel="Delete vehicle"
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
                            <Truck className="h-4 w-4 text-primary" />
                            Vehicle details
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Fleet profile, today's driver and fuel position for
                            this vehicle.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        {viewing && (
                            <RecordSheet
                                reference={viewing.plate_number}
                                status={
                                    viewing.is_active ? 'Active' : 'Inactive'
                                }
                                tone={viewing.is_active ? 'success' : 'neutral'}
                                amount={viewing.fuel_cost}
                                amountCaption="Fuel cost"
                                partyLabel="Vehicle"
                                partyName={viewing.name}
                                partyIcon={Truck}
                                contextLabel="Fleet"
                                contextValue={
                                    viewing.branch_name ?? 'Company fleet'
                                }
                                meta={[
                                    {
                                        icon: Gauge,
                                        label: 'Type',
                                        value: viewing.type_label,
                                    },
                                    {
                                        icon: CalendarClock,
                                        label: 'Driver today',
                                        value:
                                            viewing.driver_today ??
                                            'Unassigned',
                                    },
                                    {
                                        icon: Building2,
                                        label: 'Dispatches (30d)',
                                        value: String(viewing.dispatches_30d),
                                    },
                                ]}
                                facts={[
                                    {
                                        label: 'Capacity',
                                        value: viewing.capacity_units
                                            ? `${viewing.capacity_units} units`
                                            : 'Not set',
                                    },
                                    {
                                        label: 'Fuel out',
                                        value: formatCurrency(viewing.fuel_out),
                                    },
                                    {
                                        label: 'Fuel returned',
                                        value: formatCurrency(
                                            viewing.fuel_returned,
                                        ),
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
                        {viewing && canManageVehicle(viewing) && (
                            <Button
                                onClick={() => {
                                    const vehicle = viewing;
                                    setViewing(null);
                                    openEditor(vehicle);
                                }}
                            >
                                <Pencil className="h-3.5 w-3.5" /> Edit vehicle
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={bulkConfirm}
                onOpenChange={setBulkConfirm}
                title={`Delete ${selected.length} vehicle${selected.length === 1 ? '' : 's'}?`}
                description="Vehicles with assignment or fuel history are skipped automatically; mark those inactive instead."
                confirmLabel="Delete selected"
                processing={bulkProcessing}
                onConfirm={confirmBulkDelete}
            />
        </section>
    );
}
