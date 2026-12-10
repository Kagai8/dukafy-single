import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { EmptyState } from '@/components/fleet/fleet-ui';
import {
    type FleetCan,
    type FleetOption,
    type FuelFilters,
    type FuelRow,
    type VehicleOption,
    type VehicleRow,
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
import { formatCurrency, formatDate } from '@/lib/utils';
import { router } from '@inertiajs/react';
import {
    CalendarDays,
    Eye,
    Filter,
    Fuel,
    Plus,
    Trash2,
    Truck,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';

const todayString = () => new Date().toLocaleDateString('en-CA');

type FuelType = 'start_amount' | 'top_up' | 'change';

const typeLabels: Record<FuelType, string> = {
    start_amount: 'Start amount (money issued)',
    top_up: 'Top-up (money issued)',
    change: 'Change received (money back)',
};

const badgeVariant = (type: FuelType) =>
    type === 'change' ? 'secondary' : 'outline';

interface FuelEditor {
    vehicleId: string;
    entryType: FuelType;
    date: string;
    amount: string;
    paidVia: string;
    receipt: string;
    litres: string;
    odometer: string;
    notes: string;
}

export function FuelTab({
    vehicles,
    fuelEntries,
    vehicleOptions,
    fuelTypes,
    paymentMethods,
    filters,
    can,
}: {
    vehicles: VehicleRow[];
    fuelEntries: FuelRow[];
    vehicleOptions: VehicleOption[];
    fuelTypes: FleetOption[];
    paymentMethods: FleetOption[];
    filters: FuelFilters;
    can: FleetCan;
}) {
    const [editor, setEditor] = useState<FuelEditor | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState<FuelRow | null>(null);
    const [viewing, setViewing] = useState<FuelRow | null>(null);
    const [processingDelete, setProcessingDelete] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [bulkProcessing, setBulkProcessing] = useState(false);
    const [showFilters, setShowFilters] = useState(
        Boolean(
            filters.fuel_vehicle ||
                filters.fuel_type ||
                filters.fuel_from ||
                filters.fuel_to,
        ),
    );

    const openEditor = () =>
        setEditor({
            vehicleId: '',
            entryType: 'start_amount',
            date: todayString(),
            amount: '',
            paidVia: 'cash',
            receipt: '',
            litres: '',
            odometer: '',
            notes: '',
        });

    const submit = () => {
        if (!editor) return;

        const fills = editor.entryType !== 'change';

        router.post(
            '/fleet/fuel',
            {
                vehicle_id: Number(editor.vehicleId),
                entry_type: editor.entryType,
                entry_date: editor.date,
                amount: Number(editor.amount),
                paid_via: fills ? editor.paidVia : null,
                receipt_number: editor.receipt.trim() || null,
                litres:
                    fills && editor.litres !== ''
                        ? Number(editor.litres)
                        : null,
                odometer:
                    fills && editor.odometer !== ''
                        ? Number(editor.odometer)
                        : null,
                notes: editor.notes.trim() || null,
            },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
                onSuccess: () => setEditor(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not record the fuel entry.',
                    ),
            },
        );
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(`/fleet/fuel/${deleting.id}`, {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setProcessingDelete(true),
            onFinish: () => setProcessingDelete(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not remove the fuel entry.',
                ),
        });
    };

    const applyFilters = (next: Partial<FuelFilters>) => {
        const merged = {
            ...filters,
            ...next,
            tab: 'fuel',
        };

        router.get('/fleet', merged as Record<string, string | number>, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearFilters = () =>
        applyFilters({
            fuel_vehicle: null,
            fuel_type: null,
            fuel_from: null,
            fuel_to: null,
        });

    const wallets = vehicles.filter(
        (vehicle) => vehicle.is_active || vehicle.fuel_out > 0,
    );

    const hasFilters = Boolean(
        filters.fuel_vehicle ||
            filters.fuel_type ||
            filters.fuel_from ||
            filters.fuel_to,
    );

    const selectableIds = can.logFuel
        ? fuelEntries.map((entry) => entry.id)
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
            { type: 'fuel', ids: selected },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setBulkProcessing(true),
                onFinish: () => setBulkProcessing(false),
                onSuccess: () => {
                    setBulkConfirm(false);
                    setSelected([]);
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not remove the selected fuel entries.',
                    ),
            },
        );
    };

    return (
        <>
            <section className="overflow-hidden card-surface">
                <div className="border-b border-border px-4 py-3">
                    <h2 className="text-sm font-semibold text-foreground">
                        Fuel per vehicle
                    </h2>
                    <p className="text-[11.5px] text-muted-foreground">
                        Start amounts and top-ups are money issued; change
                        received flows back. Fuel cost = issued − returned.
                    </p>
                </div>

                {wallets.length === 0 ? (
                    <p className="px-4 py-6 text-center text-[12px] text-muted-foreground">
                        Add an active vehicle to start tracking its fuel spend.
                    </p>
                ) : (
                    <>
                        <table className="hidden w-full text-[12.5px] md:table">
                            <thead>
                                <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                    <th className="px-4 py-2 font-semibold">
                                        Vehicle
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Issued
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Returned
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Trips (30d)
                                    </th>
                                    <th className="px-4 py-2 text-right font-semibold">
                                        Fuel cost
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {wallets.map((vehicle) => (
                                    <tr
                                        key={vehicle.id}
                                        onClick={() =>
                                            applyFilters({
                                                fuel_vehicle: vehicle.id,
                                            })
                                        }
                                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/30"
                                        title="Show fuel entries for this vehicle"
                                    >
                                        <td className="px-4 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {vehicle.name}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {vehicle.plate_number}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {formatCurrency(vehicle.fuel_out)}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {formatCurrency(
                                                vehicle.fuel_returned,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {vehicle.dispatches_30d}
                                        </td>
                                        <td
                                            className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                                                vehicle.fuel_cost < 0
                                                    ? 'text-destructive'
                                                    : 'text-foreground'
                                            }`}
                                        >
                                            {formatCurrency(vehicle.fuel_cost)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        <div className="divide-y divide-border/60 md:hidden">
                            {wallets.map((vehicle) => (
                                <div
                                    key={vehicle.id}
                                    onClick={() =>
                                        applyFilters({
                                            fuel_vehicle: vehicle.id,
                                        })
                                    }
                                    className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 transition-colors hover:bg-secondary/30"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-[12.5px] font-medium text-foreground">
                                            {vehicle.name}
                                        </p>
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {formatCurrency(vehicle.fuel_out)}{' '}
                                            issued ·{' '}
                                            {formatCurrency(
                                                vehicle.fuel_returned,
                                            )}{' '}
                                            back · {vehicle.dispatches_30d}{' '}
                                            trips
                                        </p>
                                    </div>
                                    <span
                                        className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${
                                            vehicle.fuel_cost < 0
                                                ? 'text-destructive'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formatCurrency(vehicle.fuel_cost)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </section>

            <section className="overflow-hidden card-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div>
                        <h2 className="text-sm font-semibold text-foreground">
                            Fuel entries
                        </h2>
                        <p className="text-[11.5px] text-muted-foreground">
                            Every start amount, top-up and change, newest first.
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1"
                            onClick={() => setShowFilters((open) => !open)}
                        >
                            <Filter className="h-3.5 w-3.5" />
                            Filters
                            {hasFilters && (
                                <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-primary" />
                            )}
                        </Button>
                        {can.logFuel && (
                            <Button
                                size="sm"
                                className="h-8 gap-1"
                                onClick={openEditor}
                                disabled={vehicleOptions.length === 0}
                                title={
                                    vehicleOptions.length === 0
                                        ? 'Add an active vehicle first'
                                        : undefined
                                }
                            >
                                <Plus className="h-3.5 w-3.5" /> Log fuel
                            </Button>
                        )}
                    </div>
                </div>

                {can.logFuel && selected.length > 0 && (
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

                {showFilters && (
                    <div className="grid gap-2 border-b border-border bg-muted/30 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="grid gap-1.5">
                            <Label className="text-[11px]">Vehicle</Label>
                            <Select
                                value={
                                    filters.fuel_vehicle
                                        ? String(filters.fuel_vehicle)
                                        : 'all'
                                }
                                onValueChange={(value) =>
                                    applyFilters({
                                        fuel_vehicle:
                                            value === 'all'
                                                ? null
                                                : Number(value),
                                    })
                                }
                            >
                                <SelectTrigger className="h-8 text-[12px]">
                                    <SelectValue placeholder="All vehicles" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All vehicles
                                    </SelectItem>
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
                            <Label className="text-[11px]">Type</Label>
                            <Select
                                value={filters.fuel_type ?? 'all'}
                                onValueChange={(value) =>
                                    applyFilters({
                                        fuel_type:
                                            value === 'all' ? null : value,
                                    })
                                }
                            >
                                <SelectTrigger className="h-8 text-[12px]">
                                    <SelectValue placeholder="All types" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All types
                                    </SelectItem>
                                    {fuelTypes.map((type) => (
                                        <SelectItem
                                            key={type.id}
                                            value={String(type.id)}
                                        >
                                            {type.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label className="text-[11px]">From</Label>
                            <Input
                                type="date"
                                className="h-8 text-[12px]"
                                value={filters.fuel_from ?? ''}
                                onChange={(event) =>
                                    applyFilters({
                                        fuel_from: event.target.value || null,
                                    })
                                }
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label className="text-[11px]">To</Label>
                            <div className="flex gap-1.5">
                                <Input
                                    type="date"
                                    className="h-8 text-[12px]"
                                    value={filters.fuel_to ?? ''}
                                    onChange={(event) =>
                                        applyFilters({
                                            fuel_to: event.target.value || null,
                                        })
                                    }
                                />
                                {hasFilters && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-8 shrink-0 px-2 text-[11px]"
                                        onClick={clearFilters}
                                    >
                                        Clear
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {fuelEntries.length === 0 ? (
                    <div className="p-4">
                        <EmptyState
                            title={
                                hasFilters
                                    ? 'No entries match these filters'
                                    : 'No fuel entries yet'
                            }
                            description={
                                hasFilters
                                    ? 'Widen the date range or clear the filters to see more.'
                                    : 'Record the start amount issued for the day, then top-ups and any change brought back.'
                            }
                            actionLabel={
                                can.logFuel && vehicleOptions.length > 0
                                    ? hasFilters
                                        ? 'Clear filters'
                                        : 'Record first entry'
                                    : undefined
                            }
                            onAction={
                                can.logFuel && vehicleOptions.length > 0
                                    ? hasFilters
                                        ? clearFilters
                                        : openEditor
                                    : undefined
                            }
                        />
                    </div>
                ) : (
                    <>
                        <table className="hidden w-full text-[12.5px] md:table">
                            <thead>
                                <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                    {can.logFuel && (
                                        <th className="w-10 px-4 py-2">
                                            <Checkbox
                                                checked={allSelected}
                                                onCheckedChange={(value) =>
                                                    toggleAll(value === true)
                                                }
                                                aria-label="Select all fuel entries"
                                            />
                                        </th>
                                    )}
                                    <th className="px-4 py-2 font-semibold">
                                        Date
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                        Vehicle
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                        Type
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                        Paid via
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Amount
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Litres / km
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                        By
                                    </th>
                                    <th className="px-4 py-2 text-right font-semibold">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {fuelEntries.map((entry) => (
                                    <tr
                                        key={entry.id}
                                        onClick={() => setViewing(entry)}
                                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/30"
                                    >
                                        {can.logFuel && (
                                            <td
                                                className="w-10 px-4 py-2.5"
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                <Checkbox
                                                    checked={selected.includes(
                                                        entry.id,
                                                    )}
                                                    onCheckedChange={(value) =>
                                                        toggleRow(
                                                            entry.id,
                                                            value === true,
                                                        )
                                                    }
                                                    aria-label={`Select ${entry.entry_label} on ${formatDate(entry.date)}`}
                                                />
                                            </td>
                                        )}
                                        <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                                            {formatDate(entry.date)}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {entry.vehicle}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {entry.plate_number ?? '—'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <Badge
                                                variant={badgeVariant(
                                                    entry.entry_type,
                                                )}
                                                className="text-[10px]"
                                            >
                                                {entry.entry_label}
                                            </Badge>
                                            {entry.receipt_number && (
                                                <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                                                    Ref {entry.receipt_number}
                                                </p>
                                            )}
                                            {entry.notes && (
                                                <p className="mt-0.5 max-w-[220px] truncate text-[10.5px] text-muted-foreground">
                                                    {entry.notes}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-muted-foreground">
                                            {entry.paid_via_label ?? '—'}
                                        </td>
                                        <td
                                            className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                                                entry.entry_type === 'change'
                                                    ? 'text-success'
                                                    : 'text-foreground'
                                            }`}
                                        >
                                            {entry.entry_type === 'change'
                                                ? '+'
                                                : '−'}
                                            {formatCurrency(entry.amount)}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {entry.litres !== null
                                                ? `${entry.litres} L`
                                                : '—'}
                                            {entry.odometer !== null &&
                                                ` · ${entry.odometer.toLocaleString()} km`}
                                        </td>
                                        <td className="px-3 py-2.5 text-muted-foreground">
                                            {entry.by ?? '—'}
                                        </td>
                                        <td
                                            className="px-4 py-2.5"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <div className="flex justify-end">
                                                <RowActions
                                                    label={`Actions for ${entry.entry_label} on ${formatDate(entry.date)}`}
                                                    actions={[
                                                        {
                                                            key: 'view',
                                                            label: 'View details',
                                                            icon: Eye,
                                                            onSelect: () =>
                                                                setViewing(
                                                                    entry,
                                                                ),
                                                        },
                                                        ...(can.logFuel
                                                            ? [
                                                                  {
                                                                      key: 'remove',
                                                                      label: 'Remove entry',
                                                                      icon: Trash2,
                                                                      destructive: true,
                                                                      onSelect:
                                                                          () =>
                                                                              setDeleting(
                                                                                  entry,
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
                            {fuelEntries.map((entry) => (
                                <div
                                    key={entry.id}
                                    onClick={() => setViewing(entry)}
                                    className="flex cursor-pointer items-start justify-between gap-2 px-4 py-2.5 transition-colors hover:bg-secondary/30"
                                >
                                    {can.logFuel && (
                                        <span
                                            className="pt-0.5"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <Checkbox
                                                checked={selected.includes(
                                                    entry.id,
                                                )}
                                                onCheckedChange={(value) =>
                                                    toggleRow(
                                                        entry.id,
                                                        value === true,
                                                    )
                                                }
                                                aria-label={`Select ${entry.entry_label} on ${formatDate(entry.date)}`}
                                            />
                                        </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-foreground">
                                            {entry.vehicle}
                                            <Badge
                                                variant={badgeVariant(
                                                    entry.entry_type,
                                                )}
                                                className="text-[10px]"
                                            >
                                                {entry.entry_label}
                                            </Badge>
                                        </p>
                                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                                            {formatDate(entry.date)}
                                            {entry.paid_via_label &&
                                                ` · ${entry.paid_via_label}`}
                                            {entry.receipt_number &&
                                                ` · Ref ${entry.receipt_number}`}
                                            {entry.litres !== null &&
                                                ` · ${entry.litres} L`}
                                            {entry.odometer !== null &&
                                                ` · ${entry.odometer.toLocaleString()} km`}
                                            {entry.by && ` · ${entry.by}`}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                        <span
                                            className={`text-[12.5px] font-semibold tabular-nums ${
                                                entry.entry_type === 'change'
                                                    ? 'text-success'
                                                    : 'text-foreground'
                                            }`}
                                        >
                                            {entry.entry_type === 'change'
                                                ? '+'
                                                : '−'}
                                            {formatCurrency(entry.amount)}
                                        </span>
                                        <span
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <RowActions
                                                label={`Actions for ${entry.entry_label} on ${formatDate(entry.date)}`}
                                                actions={[
                                                    {
                                                        key: 'view',
                                                        label: 'View details',
                                                        icon: Eye,
                                                        onSelect: () =>
                                                            setViewing(entry),
                                                    },
                                                    ...(can.logFuel
                                                        ? [
                                                              {
                                                                  key: 'remove',
                                                                  label: 'Remove entry',
                                                                  icon: Trash2,
                                                                  destructive: true,
                                                                  onSelect:
                                                                      () =>
                                                                          setDeleting(
                                                                              entry,
                                                                          ),
                                                              },
                                                          ]
                                                        : []),
                                                ]}
                                            />
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </section>

            <Dialog
                open={editor !== null}
                onOpenChange={(open) => !open && setEditor(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[540px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <Fuel className="h-4 w-4 text-primary" />
                            Log fuel
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Money issued (start amount, top-ups) and money
                            brought back (change) for a vehicle on a day. The
                            vehicle must have a driver assigned that day.
                        </DialogDescription>
                    </DialogHeader>

                    {editor && (
                        <>
                            <div className="max-h-[62vh] overflow-y-auto px-5 py-4">
                                <div className="grid gap-3">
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
                                                    {vehicleOptions.map(
                                                        (vehicle) => (
                                                            <SelectItem
                                                                key={vehicle.id}
                                                                value={String(
                                                                    vehicle.id,
                                                                )}
                                                            >
                                                                {vehicle.name} ·{' '}
                                                                {
                                                                    vehicle.plate_number
                                                                }
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="grid gap-1.5">
                                            <Label>Entry type</Label>
                                            <Select
                                                value={editor.entryType}
                                                onValueChange={(value) =>
                                                    setEditor({
                                                        ...editor,
                                                        entryType:
                                                            value as FuelType,
                                                    })
                                                }
                                            >
                                                <SelectTrigger>
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {fuelTypes.map((type) => (
                                                        <SelectItem
                                                            key={type.id}
                                                            value={String(
                                                                type.id,
                                                            )}
                                                        >
                                                            {typeLabels[
                                                                type.id as FuelType
                                                            ] ?? type.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="fuel-date">
                                                Usage date
                                            </Label>
                                            <Input
                                                id="fuel-date"
                                                type="date"
                                                value={editor.date}
                                                onChange={(event) =>
                                                    setEditor({
                                                        ...editor,
                                                        date: event.target
                                                            .value,
                                                    })
                                                }
                                            />
                                        </div>
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="fuel-amount">
                                                Amount (KES)
                                            </Label>
                                            <Input
                                                id="fuel-amount"
                                                type="number"
                                                min={0.01}
                                                step="0.01"
                                                value={editor.amount}
                                                onChange={(event) =>
                                                    setEditor({
                                                        ...editor,
                                                        amount: event.target
                                                            .value,
                                                    })
                                                }
                                                placeholder={
                                                    editor.entryType ===
                                                    'change'
                                                        ? '500'
                                                        : '5,000'
                                                }
                                            />
                                        </div>
                                    </div>

                                    {editor.entryType !== 'change' && (
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="grid gap-1.5">
                                                <Label>Paid via</Label>
                                                <Select
                                                    value={editor.paidVia}
                                                    onValueChange={(value) =>
                                                        setEditor({
                                                            ...editor,
                                                            paidVia: value,
                                                        })
                                                    }
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {paymentMethods.map(
                                                            (method) => (
                                                                <SelectItem
                                                                    key={
                                                                        method.id
                                                                    }
                                                                    value={String(
                                                                        method.id,
                                                                    )}
                                                                >
                                                                    {
                                                                        method.name
                                                                    }
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="grid gap-1.5">
                                                <Label htmlFor="fuel-receipt">
                                                    Receipt no. (optional)
                                                </Label>
                                                <Input
                                                    id="fuel-receipt"
                                                    value={editor.receipt}
                                                    onChange={(event) =>
                                                        setEditor({
                                                            ...editor,
                                                            receipt:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    placeholder="For accountability"
                                                    maxLength={60}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {editor.entryType !== 'change' && (
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="grid gap-1.5">
                                                <Label htmlFor="fuel-litres">
                                                    Litres (optional)
                                                </Label>
                                                <Input
                                                    id="fuel-litres"
                                                    type="number"
                                                    min={0.01}
                                                    step="0.01"
                                                    value={editor.litres}
                                                    onChange={(event) =>
                                                        setEditor({
                                                            ...editor,
                                                            litres: event.target
                                                                .value,
                                                        })
                                                    }
                                                    placeholder="35"
                                                />
                                            </div>
                                            <div className="grid gap-1.5">
                                                <Label htmlFor="fuel-odometer">
                                                    Odometer km (optional)
                                                </Label>
                                                <Input
                                                    id="fuel-odometer"
                                                    type="number"
                                                    min={0}
                                                    value={editor.odometer}
                                                    onChange={(event) =>
                                                        setEditor({
                                                            ...editor,
                                                            odometer:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    placeholder="128450"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="grid gap-1.5">
                                        <Label htmlFor="fuel-notes">
                                            Notes (optional)
                                        </Label>
                                        <Input
                                            id="fuel-notes"
                                            value={editor.notes}
                                            onChange={(event) =>
                                                setEditor({
                                                    ...editor,
                                                    notes: event.target.value,
                                                })
                                            }
                                            placeholder="Station, voucher, anything useful"
                                            maxLength={500}
                                        />
                                    </div>
                                </div>
                            </div>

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
                                        !editor.vehicleId ||
                                        !editor.date ||
                                        !editor.amount ||
                                        Number(editor.amount) <= 0
                                    }
                                >
                                    {saving ? 'Saving…' : 'Record entry'}
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Remove this fuel entry?"
                description={
                    deleting
                        ? `${deleting.entry_label} of ${formatCurrency(deleting.amount)} for ${deleting.vehicle} on ${formatDate(deleting.date)}.`
                        : undefined
                }
                confirmLabel="Remove entry"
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
                            <Fuel className="h-4 w-4 text-primary" />
                            Fuel entry details
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Money issued or brought back for this vehicle,
                            including the linked expense.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        {viewing && (
                            <RecordSheet
                                reference={
                                    viewing.receipt_number ??
                                    `Fuel #${viewing.id}`
                                }
                                status={viewing.entry_label}
                                tone={
                                    viewing.entry_type === 'change'
                                        ? 'success'
                                        : viewing.entry_type === 'start_amount'
                                          ? 'info'
                                          : 'neutral'
                                }
                                amount={viewing.amount}
                                amountCaption={
                                    viewing.entry_type === 'change'
                                        ? 'Money back'
                                        : 'Money issued'
                                }
                                partyLabel="Vehicle"
                                partyName={viewing.vehicle}
                                partyIcon={Truck}
                                contextLabel="Plate"
                                contextValue={
                                    viewing.plate_number ?? 'Not recorded'
                                }
                                meta={[
                                    {
                                        icon: CalendarDays,
                                        label: 'Date',
                                        value: formatDate(viewing.date),
                                    },
                                    {
                                        icon: Wallet,
                                        label: 'Paid via',
                                        value:
                                            viewing.paid_via_label ??
                                            'Not recorded',
                                    },
                                    {
                                        icon: UserRound,
                                        label: 'Recorded by',
                                        value: viewing.by ?? '—',
                                    },
                                ]}
                                facts={[
                                    {
                                        label: 'Litres',
                                        value:
                                            viewing.litres !== null
                                                ? `${viewing.litres} L`
                                                : '—',
                                    },
                                    {
                                        label: 'Odometer',
                                        value:
                                            viewing.odometer !== null
                                                ? `${viewing.odometer.toLocaleString()} km`
                                                : '—',
                                    },
                                    {
                                        label: 'Receipt no.',
                                        value: viewing.receipt_number ?? '—',
                                    },
                                    {
                                        label: 'Type',
                                        value: viewing.entry_label,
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
                        {viewing && can.logFuel && (
                            <Button
                                variant="outline"
                                className="text-destructive hover:text-destructive"
                                onClick={() => {
                                    const entry = viewing;
                                    setViewing(null);
                                    setDeleting(entry);
                                }}
                            >
                                <Trash2 className="h-3.5 w-3.5" /> Remove entry
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={bulkConfirm}
                onOpenChange={setBulkConfirm}
                title={`Remove ${selected.length} fuel entr${selected.length === 1 ? 'y' : 'ies'}?`}
                description="Each entry's linked fuel expense is removed too, and vehicle fuel totals recalculate."
                confirmLabel="Remove selected"
                processing={bulkProcessing}
                onConfirm={confirmBulkDelete}
            />
        </>
    );
}
