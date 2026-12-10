import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Badge } from '@/components/ui/badge';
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
    ArrowDownToLine,
    Boxes,
    ChevronRight,
    Layers,
    MapPin,
    PackageOpen,
    Pencil,
    Plus,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

interface LocationAllocation {
    id: number;
    product_id: number;
    name: string;
    sku: string | null;
    quantity: number;
}

export interface BinNode {
    id: number;
    code: string;
    name: string | null;
    capacity: number | null;
    used: number;
    lines: number;
    free: number | null;
    percent: number | null;
    is_active: boolean;
    is_quarantine: boolean;
    quarantine_units: number;
    parent_id: number | null;
    allocations: LocationAllocation[];
}

export interface RackNode {
    id: number;
    code: string;
    name: string | null;
    is_active: boolean;
    bins: BinNode[];
    bins_count: number;
    used: number;
}

export interface ZoneNode {
    id: number;
    code: string;
    name: string | null;
    is_active: boolean;
    bins: BinNode[];
    racks: RackNode[];
    bins_count: number;
    used: number;
    capacity: number | null;
}

export interface BinOption extends BinNode {
    path: string;
}

export interface ProductLine {
    product_id: number;
    name: string;
    sku: string | null;
    on_hand: number;
    placed: number;
    unassigned: number;
    unassigned_value: number;
    age_days: number;
    received: string | null;
}

export interface LocationsPayload {
    zones: ZoneNode[];
    bins: BinOption[];
    orphan_bins: BinNode[];
    products: ProductLine[];
    summary: {
        zones: number;
        bins: number;
        unassigned_lines: number;
        unassigned_units: number;
        unassigned_value: number;
    };
}

export interface WarehouseCan {
    viewPurchaseOrders: boolean;
    viewTransfers: boolean;
    manageLocations: boolean;
    putaway: boolean;
    updateDispatchCost: boolean;
    sendTransfers: boolean;
    pickPack: boolean;
    receiveTransfers: boolean;
    printTransfers: boolean;
    viewCounts: boolean;
    performCounts: boolean;
    postCounts: boolean;
    manageDocks: boolean;
    bookDocks: boolean;
    manageTasks: boolean;
    performTasks: boolean;
    viewEveryoneTasks: boolean;
}

type EditorKind = 'zone' | 'rack' | 'bin';

interface EditorState {
    kind: EditorKind;
    id?: number;
    parentId: string;
    code: string;
    name: string;
    capacity: string;
    isActive: boolean;
    quarantine: boolean;
}

interface ReleaseState {
    allocation: LocationAllocation;
    binCode: string;
}

const kindLabels: Record<EditorKind, string> = {
    zone: 'Zone',
    rack: 'Rack',
    bin: 'Bin',
};

const barTone = (percent: number) =>
    percent >= 95
        ? 'bg-destructive'
        : percent >= 70
          ? 'bg-warning'
          : 'bg-primary';

export function LocationsTab({
    branchId,
    locations,
    can,
}: {
    branchId: number;
    locations: LocationsPayload;
    can: WarehouseCan;
}) {
    const [editor, setEditor] = useState<EditorState | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState<{
        id: number;
        label: string;
    } | null>(null);
    const [processingDelete, setProcessingDelete] = useState(false);
    const [putaway, setPutaway] = useState<{
        productId: string;
        binId: string;
        quantity: string;
    } | null>(null);
    const [releasing, setReleasing] = useState<ReleaseState | null>(null);
    const [releaseQuantity, setReleaseQuantity] = useState('');
    const [moving, setMoving] = useState<{
        allocation: LocationAllocation;
        binCode: string;
        fromBinId: number;
    } | null>(null);
    const [moveTarget, setMoveTarget] = useState('');
    const [moveQuantity, setMoveQuantity] = useState('');
    const [movingBusy, setMovingBusy] = useState(false);

    const zoneOptions = locations.zones.filter((zone) => zone.is_active);
    const binOptions = locations.bins.filter(
        (bin) => bin.is_active && !bin.is_quarantine && bin.free !== 0,
    );
    const unassignedProducts = locations.products.filter(
        (product) => product.unassigned > 0,
    );

    const [query, setQuery] = useState('');
    const q = query.trim().toLowerCase();
    const searchActive = q.length > 0;

    const [detail, setDetail] = useState<{
        kind: 'zone' | 'rack' | 'bin';
        id: number;
    } | null>(null);

    const detailNode = useMemo(() => {
        if (!detail) return null;

        if (detail.kind === 'zone') {
            const zone = locations.zones.find((row) => row.id === detail.id);

            return zone ? { kind: 'zone' as const, zone } : null;
        }

        if (detail.kind === 'rack') {
            for (const zone of locations.zones) {
                const rack = zone.racks.find((row) => row.id === detail.id);

                if (rack) return { kind: 'rack' as const, zone, rack };
            }

            return null;
        }

        const bin =
            locations.bins.find((row) => row.id === detail.id) ??
            locations.orphan_bins.find((row) => row.id === detail.id);

        return bin ? { kind: 'bin' as const, bin } : null;
    }, [detail, locations]);

    const openDetail = (kind: 'zone' | 'rack' | 'bin', id: number) =>
        setDetail({ kind, id });

    const openRelease = (
        bin: { id: number; code: string },
        allocation: LocationAllocation,
    ) => {
        setDetail(null);
        setReleasing({ allocation, binCode: bin.code });
        setReleaseQuantity(String(allocation.quantity));
    };

    const openMove = (
        bin: { id: number; code: string },
        allocation: LocationAllocation,
    ) => {
        setDetail(null);
        setMoving({ allocation, binCode: bin.code, fromBinId: bin.id });
        setMoveTarget('');
        setMoveQuantity(String(allocation.quantity));
    };

    const flatBins = useMemo(() => {
        const rows: { bin: BinNode; path: string }[] = [];

        for (const zone of locations.zones) {
            for (const bin of zone.bins) {
                rows.push({ bin, path: `${zone.code} / ${bin.code}` });
            }

            for (const rack of zone.racks) {
                for (const bin of rack.bins) {
                    rows.push({
                        bin,
                        path: `${zone.code} / ${rack.code} / ${bin.code}`,
                    });
                }
            }
        }

        return rows;
    }, [locations.zones]);

    const productMatches = useMemo(() => {
        if (!searchActive) return [];

        return flatBins
            .flatMap(({ bin, path }) =>
                bin.allocations
                    .filter(
                        (allocation) =>
                            allocation.name.toLowerCase().includes(q) ||
                            (allocation.sku ?? '').toLowerCase().includes(q),
                    )
                    .map((allocation) => ({
                        id: allocation.id,
                        name: allocation.name,
                        sku: allocation.sku,
                        quantity: allocation.quantity,
                        path,
                        binId: bin.id,
                    })),
            )
            .slice(0, 12);
    }, [flatBins, q, searchActive]);

    const visibleZones = useMemo(() => {
        if (!searchActive) return locations.zones;

        const nodeHit = (node: { code: string; name: string | null }) =>
            node.code.toLowerCase().includes(q) ||
            (node.name ?? '').toLowerCase().includes(q);

        const binHit = (bin: BinNode) =>
            nodeHit(bin) ||
            bin.allocations.some(
                (allocation) =>
                    allocation.name.toLowerCase().includes(q) ||
                    (allocation.sku ?? '').toLowerCase().includes(q),
            );

        return locations.zones
            .map((zone) => {
                const bins = zone.bins.filter(binHit);
                const racks = zone.racks
                    .map((rack) => ({
                        ...rack,
                        bins: rack.bins.filter(binHit),
                    }))
                    .filter((rack) => rack.bins.length > 0 || nodeHit(rack));

                return { ...zone, bins, racks };
            })
            .filter(
                (zone) =>
                    zone.bins.length > 0 ||
                    zone.racks.length > 0 ||
                    nodeHit(zone),
            );
    }, [locations.zones, q, searchActive]);

    const openEditor = (
        kind: EditorKind,
        options: {
            parentId?: number;
            edit?: BinNode | RackNode | ZoneNode;
        } = {},
    ) => {
        const edit = options.edit;
        const ownParent =
            edit && 'parent_id' in edit
                ? (edit.parent_id ?? undefined)
                : undefined;
        const parentId = options.parentId ?? ownParent;

        setEditor({
            kind,
            id: edit?.id,
            parentId: parentId ? String(parentId) : '',
            code: edit?.code ?? '',
            name: edit?.name ?? '',
            capacity:
                edit && 'capacity' in edit && edit.capacity !== null
                    ? String(edit.capacity)
                    : '',
            isActive: edit?.is_active ?? true,
            quarantine:
                edit && 'is_quarantine' in edit ? edit.is_quarantine : false,
        });
    };

    const submitEditor = () => {
        if (!editor) return;

        const payload = {
            branch_id: branchId,
            kind: editor.kind,
            parent_id: editor.parentId ? Number(editor.parentId) : null,
            code: editor.code.trim(),
            name: editor.name.trim() || null,
            capacity:
                editor.kind === 'bin' && editor.capacity !== ''
                    ? Number(editor.capacity)
                    : null,
            is_active: editor.isActive,
            is_quarantine: editor.kind === 'bin' && editor.quarantine,
        };

        const options = {
            preserveScroll: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
            onSuccess: () => setEditor(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save the location.',
                ),
        };

        if (editor.id) {
            router.put(`/warehousing/locations/${editor.id}`, payload, options);
        } else {
            router.post('/warehousing/locations', payload, options);
        }
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(`/warehousing/locations/${deleting.id}`, {
            preserveScroll: true,
            onStart: () => setProcessingDelete(true),
            onFinish: () => setProcessingDelete(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not delete the location.',
                ),
        });
    };

    const openPutaway = (productId?: number) =>
        setPutaway({
            productId: productId ? String(productId) : '',
            binId: '',
            quantity: '',
        });

    const submitPutaway = () => {
        if (!putaway) return;

        router.post(
            '/warehousing/putaway',
            {
                branch_id: branchId,
                product_id: Number(putaway.productId),
                warehouse_location_id: Number(putaway.binId),
                quantity: Number(putaway.quantity),
            },
            {
                preserveScroll: true,
                onSuccess: () => setPutaway(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ?? 'Could not put stock away.',
                    ),
            },
        );
    };

    const submitRelease = () => {
        if (!releasing) return;

        router.post(
            '/warehousing/putaway/release',
            {
                branch_id: branchId,
                allocation_id: releasing.allocation.id,
                quantity: Number(releaseQuantity),
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setReleasing(null);
                    setReleaseQuantity('');
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ?? 'Could not release stock.',
                    ),
            },
        );
    };

    const closeMove = () => {
        setMoving(null);
        setMoveTarget('');
        setMoveQuantity('');
    };

    const submitMove = () => {
        if (!moving) return;

        router.post(
            '/warehousing/putaway/move',
            {
                branch_id: branchId,
                allocation_id: moving.allocation.id,
                warehouse_location_id: Number(moveTarget),
                quantity: Number(moveQuantity),
            },
            {
                preserveScroll: true,
                onStart: () => setMovingBusy(true),
                onFinish: () => setMovingBusy(false),
                onSuccess: closeMove,
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ?? 'Could not move the stock.',
                    ),
            },
        );
    };

    const moveTargets = moving
        ? locations.bins.filter(
              (bin) =>
                  bin.is_active &&
                  !bin.is_quarantine &&
                  bin.id !== moving.fromBinId &&
                  bin.free !== 0,
          )
        : [];

    const moveDestination = moving
        ? locations.bins.find((bin) => bin.id === Number(moveTarget))
        : undefined;

    const selectedProduct = putaway
        ? locations.products.find(
              (item) => item.product_id === Number(putaway.productId),
          )
        : undefined;
    const selectedBin = putaway
        ? locations.bins.find((item) => item.id === Number(putaway.binId))
        : undefined;
    const putawayLimit = (() => {
        if (!selectedProduct) return 0;

        const byProduct = selectedProduct.unassigned;
        const byBin =
            selectedBin && selectedBin.free !== null
                ? selectedBin.free
                : Number.POSITIVE_INFINITY;

        return Math.min(byProduct, byBin);
    })();

    return (
        <div className="flex flex-col gap-4">
            <StatStrip>
                <StatCard
                    label="Zones"
                    value={locations.summary.zones}
                    hint="Top-level areas"
                    icon={MapPin}
                    tone="primary"
                />
                <StatCard
                    label="Bins"
                    value={locations.summary.bins}
                    hint="Active storage positions"
                    icon={Boxes}
                    tone="info"
                />
                <StatCard
                    label="Unassigned lines"
                    value={locations.summary.unassigned_lines}
                    hint="Products not yet put away"
                    icon={PackageOpen}
                    tone={
                        locations.summary.unassigned_lines > 0
                            ? 'warning'
                            : 'success'
                    }
                />
                <StatCard
                    label="Unassigned units"
                    value={locations.summary.unassigned_units}
                    hint={`${formatCurrency(locations.summary.unassigned_value)} retail value`}
                    icon={ArrowDownToLine}
                    tone="neutral"
                />
            </StatStrip>

            <section className="card-surface p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-sm font-semibold text-foreground">
                            Storage map
                        </h2>
                        <p className="text-[11.5px] text-muted-foreground">
                            Zones hold racks, racks hold bins. Floor bins can
                            sit directly in a zone.
                        </p>
                    </div>
                    {can.manageLocations && (
                        <div className="flex flex-wrap gap-2">
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1"
                                onClick={() => openEditor('zone')}
                            >
                                <Plus className="h-3.5 w-3.5" /> Zone
                            </Button>
                            <Button
                                size="sm"
                                className="h-8 gap-1"
                                onClick={() => openEditor('bin')}
                                disabled={zoneOptions.length === 0}
                            >
                                <Plus className="h-3.5 w-3.5" /> Bin
                            </Button>
                        </div>
                    )}
                </div>

                {locations.zones.length > 0 && (
                    <div className="mb-3 grid gap-2">
                        <div className="relative">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={query}
                                onChange={(event) =>
                                    setQuery(event.target.value)
                                }
                                placeholder="Search a reference or a product inside bins…"
                                className="h-9 pr-8 pl-8"
                                aria-label="Search locations and contents"
                            />
                            {query !== '' && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => setQuery('')}
                                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>

                        {searchActive && productMatches.length > 0 && (
                            <div className="rounded-lg border border-border/60 bg-background/40 p-2">
                                <p className="px-1 pb-1 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                                    Products found · tap to open the bin
                                </p>
                                <ul className="divide-y divide-border/50">
                                    {productMatches.map((row) => (
                                        <li key={`${row.path}-${row.id}`}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openDetail('bin', row.binId)
                                                }
                                                className="flex w-full items-center justify-between gap-3 rounded-md px-1 py-1.5 text-left text-[11.5px] hover:bg-muted/60"
                                            >
                                                <span className="min-w-0 truncate text-foreground">
                                                    {row.name}
                                                    {row.sku && (
                                                        <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                                                            {row.sku}
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="flex shrink-0 items-center gap-2">
                                                    <span className="font-mono text-[10.5px] text-muted-foreground">
                                                        {row.path}
                                                    </span>
                                                    <span className="font-medium tabular-nums">
                                                        {row.quantity}
                                                    </span>
                                                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )}

                {locations.zones.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border px-3 py-10 text-center">
                        <p className="text-[13px] font-medium text-foreground">
                            No storage locations yet
                        </p>
                        <p className="mt-1 text-[11.5px] text-muted-foreground">
                            Start with a zone, then add racks and bins inside
                            it.
                        </p>
                        {can.manageLocations && (
                            <Button
                                size="sm"
                                className="mt-3 gap-1"
                                onClick={() => openEditor('zone')}
                            >
                                <Plus className="h-3.5 w-3.5" /> Create first
                                zone
                            </Button>
                        )}
                    </div>
                ) : visibleZones.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border px-3 py-10 text-center">
                        <p className="text-[13px] font-medium text-foreground">
                            No location or product matches
                        </p>
                        <p className="mt-1 text-[11.5px] text-muted-foreground">
                            Nothing matches “{query.trim()}” by reference, name
                            or contents.
                        </p>
                        <Button
                            size="sm"
                            variant="outline"
                            className="mt-3"
                            onClick={() => setQuery('')}
                        >
                            Clear search
                        </Button>
                    </div>
                ) : (
                    <div className="grid gap-3 xl:grid-cols-2">
                        {visibleZones.map((zone) => (
                            <div
                                key={zone.id}
                                className="rounded-xl border border-border bg-background/40 p-3"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            openDetail('zone', zone.id)
                                        }
                                        className="group min-w-0 text-left"
                                        title={`Open zone ${zone.code}`}
                                    >
                                        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                            <MapPin className="h-3.5 w-3.5 text-primary" />
                                            <span className="font-mono group-hover:underline">
                                                {zone.code}
                                            </span>
                                            {zone.name && (
                                                <span className="truncate font-normal text-muted-foreground">
                                                    · {zone.name}
                                                </span>
                                            )}
                                            {!zone.is_active && (
                                                <Badge variant="secondary">
                                                    Inactive
                                                </Badge>
                                            )}
                                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            {zone.bins_count} bin
                                            {zone.bins_count === 1
                                                ? ''
                                                : 's'} · {zone.used} units
                                            {zone.capacity !== null &&
                                                ` · ${zone.capacity} capacity`}
                                        </p>
                                    </button>
                                    {can.manageLocations && (
                                        <div className="flex items-center gap-1">
                                            <IconButton
                                                label="Add rack"
                                                onClick={() =>
                                                    openEditor('rack', {
                                                        parentId: zone.id,
                                                    })
                                                }
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                            </IconButton>
                                            <IconButton
                                                label="Add floor bin"
                                                onClick={() =>
                                                    openEditor('bin', {
                                                        parentId: zone.id,
                                                    })
                                                }
                                            >
                                                <Boxes className="h-3.5 w-3.5" />
                                            </IconButton>
                                            <IconButton
                                                label="Edit zone"
                                                onClick={() =>
                                                    openEditor('zone', {
                                                        edit: zone,
                                                    })
                                                }
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                            </IconButton>
                                            <IconButton
                                                label="Delete zone"
                                                onClick={() =>
                                                    setDeleting({
                                                        id: zone.id,
                                                        label: `zone ${zone.code}`,
                                                    })
                                                }
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </IconButton>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-3 flex flex-col gap-2">
                                    {zone.bins.length > 0 && (
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            {zone.bins.map((bin) => (
                                                <BinCard
                                                    key={bin.id}
                                                    bin={bin}
                                                    canManage={
                                                        can.manageLocations
                                                    }
                                                    canPutaway={can.putaway}
                                                    onOpen={(target) =>
                                                        openDetail(
                                                            'bin',
                                                            target.id,
                                                        )
                                                    }
                                                    onEdit={(target) =>
                                                        openEditor('bin', {
                                                            edit: target,
                                                        })
                                                    }
                                                    onDelete={(target) =>
                                                        setDeleting({
                                                            id: target.id,
                                                            label: `bin ${target.code}`,
                                                        })
                                                    }
                                                    onRelease={(allocation) => {
                                                        setReleasing({
                                                            allocation,
                                                            binCode: bin.code,
                                                        });
                                                        setReleaseQuantity(
                                                            String(
                                                                allocation.quantity,
                                                            ),
                                                        );
                                                    }}
                                                    onMove={(allocation) => {
                                                        setMoving({
                                                            allocation,
                                                            binCode: bin.code,
                                                            fromBinId: bin.id,
                                                        });
                                                        setMoveTarget('');
                                                        setMoveQuantity(
                                                            String(
                                                                allocation.quantity,
                                                            ),
                                                        );
                                                    }}
                                                />
                                            ))}
                                        </div>
                                    )}

                                    {zone.racks.map((rack) => (
                                        <div
                                            key={rack.id}
                                            className="rounded-lg border border-border/70 px-2.5 py-2"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openDetail(
                                                            'rack',
                                                            rack.id,
                                                        )
                                                    }
                                                    className="group flex items-center gap-1 text-left text-[12px] font-medium text-foreground"
                                                    title={`Open rack ${rack.code}`}
                                                >
                                                    <span className="font-mono group-hover:underline">
                                                        {rack.code}
                                                    </span>
                                                    {rack.name && (
                                                        <span className="text-muted-foreground">
                                                            {' '}
                                                            · {rack.name}
                                                        </span>
                                                    )}
                                                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                                        {rack.bins_count} bin
                                                        {rack.bins_count === 1
                                                            ? ''
                                                            : 's'}{' '}
                                                        · {rack.used} units
                                                    </span>
                                                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
                                                </button>
                                                {can.manageLocations && (
                                                    <div className="flex items-center gap-1">
                                                        <IconButton
                                                            label="Add bin"
                                                            onClick={() =>
                                                                openEditor(
                                                                    'bin',
                                                                    {
                                                                        parentId:
                                                                            rack.id,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            <Plus className="h-3.5 w-3.5" />
                                                        </IconButton>
                                                        <IconButton
                                                            label="Edit rack"
                                                            onClick={() =>
                                                                openEditor(
                                                                    'rack',
                                                                    {
                                                                        edit: rack,
                                                                        parentId:
                                                                            zone.id,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" />
                                                        </IconButton>
                                                        <IconButton
                                                            label="Delete rack"
                                                            onClick={() =>
                                                                setDeleting({
                                                                    id: rack.id,
                                                                    label: `rack ${rack.code}`,
                                                                })
                                                            }
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </IconButton>
                                                    </div>
                                                )}
                                            </div>

                                            {rack.bins.length === 0 ? (
                                                <p className="mt-1.5 text-[11px] text-muted-foreground">
                                                    No bins on this rack yet.
                                                </p>
                                            ) : (
                                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                    {rack.bins.map((bin) => (
                                                        <BinCard
                                                            key={bin.id}
                                                            bin={bin}
                                                            canManage={
                                                                can.manageLocations
                                                            }
                                                            canPutaway={
                                                                can.putaway
                                                            }
                                                            onOpen={(target) =>
                                                                openDetail(
                                                                    'bin',
                                                                    target.id,
                                                                )
                                                            }
                                                            onEdit={(target) =>
                                                                openEditor(
                                                                    'bin',
                                                                    {
                                                                        edit: target,
                                                                    },
                                                                )
                                                            }
                                                            onDelete={(
                                                                target,
                                                            ) =>
                                                                setDeleting({
                                                                    id: target.id,
                                                                    label: `bin ${target.code}`,
                                                                })
                                                            }
                                                            onRelease={(
                                                                allocation,
                                                            ) => {
                                                                setReleasing({
                                                                    allocation,
                                                                    binCode:
                                                                        bin.code,
                                                                });
                                                                setReleaseQuantity(
                                                                    String(
                                                                        allocation.quantity,
                                                                    ),
                                                                );
                                                            }}
                                                            onMove={(
                                                                allocation,
                                                            ) => {
                                                                setMoving({
                                                                    allocation,
                                                                    binCode:
                                                                        bin.code,
                                                                    fromBinId:
                                                                        bin.id,
                                                                });
                                                                setMoveTarget(
                                                                    '',
                                                                );
                                                                setMoveQuantity(
                                                                    String(
                                                                        allocation.quantity,
                                                                    ),
                                                                );
                                                            }}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))}

                                    {zone.bins.length === 0 &&
                                        zone.racks.length === 0 && (
                                            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                                                Add a rack or a floor bin to
                                                this zone.
                                            </p>
                                        )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {locations.orphan_bins.length > 0 && (
                    <div className="mt-3 rounded-xl border border-warning/40 bg-warning/5 p-3">
                        <p className="text-[12.5px] font-semibold text-foreground">
                            Bins without a position
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                            These bins still count their stock but are not
                            attached to a zone or rack. Edit one to give it a
                            place on the map.
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {locations.orphan_bins.map((bin) => (
                                <BinCard
                                    key={bin.id}
                                    bin={bin}
                                    canManage={can.manageLocations}
                                    canPutaway={can.putaway}
                                    onOpen={(target) =>
                                        openDetail('bin', target.id)
                                    }
                                    onEdit={(target) =>
                                        openEditor('bin', { edit: target })
                                    }
                                    onDelete={(target) =>
                                        setDeleting({
                                            id: target.id,
                                            label: `bin ${target.code}`,
                                        })
                                    }
                                    onRelease={(allocation) => {
                                        setReleasing({
                                            allocation,
                                            binCode: bin.code,
                                        });
                                        setReleaseQuantity(
                                            String(allocation.quantity),
                                        );
                                    }}
                                    onMove={(allocation) => {
                                        setMoving({
                                            allocation,
                                            binCode: bin.code,
                                            fromBinId: bin.id,
                                        });
                                        setMoveTarget('');
                                        setMoveQuantity(
                                            String(allocation.quantity),
                                        );
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </section>

            <section className="overflow-hidden card-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div>
                        <h2 className="text-sm font-semibold text-foreground">
                            Unassigned stock
                        </h2>
                        <p className="text-[11.5px] text-muted-foreground">
                            Stock on hand that has not been put away into a bin.
                        </p>
                    </div>
                    {can.putaway && unassignedProducts.length > 0 && (
                        <Button
                            size="sm"
                            className="h-8 gap-1"
                            onClick={() => openPutaway()}
                        >
                            <ArrowDownToLine className="h-3.5 w-3.5" /> Put away
                            stock
                        </Button>
                    )}
                </div>

                {unassignedProducts.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                        Every stocked product is placed in a bin.
                    </p>
                ) : (
                    <>
                        <table className="hidden w-full text-[12.5px] md:table">
                            <thead>
                                <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                    <th className="px-4 py-2 font-semibold">
                                        Product
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        On hand
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Placed
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Unassigned
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Value
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Age
                                    </th>
                                    <th className="px-4 py-2 text-right font-semibold">
                                        Action
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {unassignedProducts.map((product) => (
                                    <tr
                                        key={product.product_id}
                                        className="border-b border-border/60 last:border-0"
                                    >
                                        <td className="px-4 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {product.name}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {product.sku ?? '—'}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            {product.on_hand}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {product.placed}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-medium text-warning tabular-nums">
                                            {product.unassigned}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {formatCurrency(
                                                product.unassigned_value,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {product.received ? (
                                                <span
                                                    title={`Oldest lot received ${formatDate(product.received)}`}
                                                >
                                                    {product.age_days}d
                                                </span>
                                            ) : (
                                                '—'
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5 text-right">
                                            {can.putaway && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 text-[11.5px]"
                                                    onClick={() =>
                                                        openPutaway(
                                                            product.product_id,
                                                        )
                                                    }
                                                    disabled={
                                                        binOptions.length === 0
                                                    }
                                                >
                                                    Put away
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        <ul className="divide-y divide-border md:hidden">
                            {unassignedProducts.map((product) => (
                                <li
                                    key={product.product_id}
                                    className="px-4 py-2.5"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {product.name}
                                            </p>
                                            <p className="font-mono text-[10.5px] text-muted-foreground">
                                                {product.sku ?? '—'}
                                            </p>
                                        </div>
                                        <span className="shrink-0 text-[12px] font-semibold text-warning tabular-nums">
                                            {product.unassigned}
                                        </span>
                                    </div>
                                    <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                                        <span>
                                            {product.on_hand} on hand ·{' '}
                                            {product.placed} placed ·{' '}
                                            {formatCurrency(
                                                product.unassigned_value,
                                            )}{' '}
                                            unplaced
                                        </span>
                                        {can.putaway && (
                                            <button
                                                type="button"
                                                className="font-medium text-primary hover:underline"
                                                onClick={() =>
                                                    openPutaway(
                                                        product.product_id,
                                                    )
                                                }
                                                disabled={
                                                    binOptions.length === 0
                                                }
                                            >
                                                Put away
                                            </button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>

            <Dialog
                open={detailNode !== null}
                onOpenChange={(open) => !open && setDetail(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[480px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            {detailNode?.kind === 'bin' ? (
                                <Boxes className="h-4 w-4 text-primary" />
                            ) : detailNode?.kind === 'rack' ? (
                                <Layers className="h-4 w-4 text-primary" />
                            ) : (
                                <MapPin className="h-4 w-4 text-primary" />
                            )}
                            {detailNode?.kind === 'bin' &&
                                `Bin ${detailNode.bin.code}`}
                            {detailNode?.kind === 'rack' &&
                                `Rack ${detailNode.rack.code}`}
                            {detailNode?.kind === 'zone' &&
                                `Zone ${detailNode.zone.code}`}
                            {detailNode &&
                                (detailNode.kind === 'bin'
                                    ? detailNode.bin.name
                                    : detailNode.kind === 'rack'
                                      ? detailNode.rack.name
                                      : detailNode.zone.name) && (
                                    <span className="text-[12px] font-normal text-muted-foreground">
                                        ·{' '}
                                        {detailNode.kind === 'bin'
                                            ? detailNode.bin.name
                                            : detailNode.kind === 'rack'
                                              ? detailNode.rack.name
                                              : detailNode.zone.name}
                                    </span>
                                )}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {detailNode?.kind === 'bin' &&
                                `${detailNode.bin.used} units · ${detailNode.bin.lines} line${detailNode.bin.lines === 1 ? '' : 's'}${detailNode.bin.capacity !== null ? ` · ${detailNode.bin.free ?? 0} free of ${detailNode.bin.capacity}` : ''}`}
                            {detailNode?.kind === 'rack' &&
                                `${detailNode.rack.bins_count} bin${detailNode.rack.bins_count === 1 ? '' : 's'} · ${detailNode.rack.used} units`}
                            {detailNode?.kind === 'zone' &&
                                `${detailNode.zone.bins_count} bin${detailNode.zone.bins_count === 1 ? '' : 's'} · ${detailNode.zone.used} units${detailNode.zone.capacity !== null ? ` · ${detailNode.zone.capacity} capacity` : ''}`}
                        </DialogDescription>
                    </DialogHeader>

                    {detailNode && (
                        <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto px-5 py-4">
                            {detailNode.kind === 'bin' && (
                                <>
                                    {detailNode.bin.capacity !== null &&
                                        detailNode.bin.percent !== null && (
                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className={`h-full rounded-full ${barTone(detailNode.bin.percent)}`}
                                                    style={{
                                                        width: `${detailNode.bin.percent}%`,
                                                    }}
                                                />
                                            </div>
                                        )}

                                    {detailNode.bin.allocations.length === 0 ? (
                                        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                            No stock in this bin yet.
                                        </p>
                                    ) : (
                                        <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
                                            {detailNode.bin.allocations.map(
                                                (allocation) => (
                                                    <li
                                                        key={allocation.id}
                                                        className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
                                                    >
                                                        <span className="min-w-0 truncate text-foreground">
                                                            {allocation.name}
                                                            {allocation.sku && (
                                                                <span className="ml-1 font-mono text-[10.5px] text-muted-foreground">
                                                                    {
                                                                        allocation.sku
                                                                    }
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="flex shrink-0 items-center gap-2">
                                                            <span className="font-semibold tabular-nums">
                                                                {
                                                                    allocation.quantity
                                                                }
                                                            </span>
                                                            {can.putaway && (
                                                                <button
                                                                    type="button"
                                                                    className="rounded-md px-2.5 py-1 text-[11.5px] font-medium text-primary hover:bg-primary/10"
                                                                    onClick={() =>
                                                                        openMove(
                                                                            detailNode.bin,
                                                                            allocation,
                                                                        )
                                                                    }
                                                                >
                                                                    Move
                                                                </button>
                                                            )}
                                                            {can.putaway && (
                                                                <button
                                                                    type="button"
                                                                    className="rounded-md px-2.5 py-1 text-[11.5px] font-medium text-primary hover:bg-primary/10"
                                                                    onClick={() =>
                                                                        openRelease(
                                                                            detailNode.bin,
                                                                            allocation,
                                                                        )
                                                                    }
                                                                >
                                                                    Release
                                                                </button>
                                                            )}
                                                        </span>
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    )}
                                </>
                            )}

                            {detailNode.kind === 'rack' && (
                                <>
                                    {detailNode.rack.bins.length === 0 ? (
                                        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                            No bins on this rack yet.
                                        </p>
                                    ) : (
                                        <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
                                            {detailNode.rack.bins.map((bin) => (
                                                <li key={bin.id}>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openDetail(
                                                                'bin',
                                                                bin.id,
                                                            )
                                                        }
                                                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] hover:bg-muted/50"
                                                    >
                                                        <span className="min-w-0 truncate">
                                                            <span className="font-mono">
                                                                {bin.code}
                                                            </span>
                                                            {bin.name && (
                                                                <span className="text-muted-foreground">
                                                                    {' '}
                                                                    · {bin.name}
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                                                            {bin.used} units
                                                            <ChevronRight className="h-3.5 w-3.5" />
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </>
                            )}

                            {detailNode.kind === 'zone' && (
                                <>
                                    {detailNode.zone.bins.length === 0 &&
                                    detailNode.zone.racks.length === 0 ? (
                                        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                            Add a rack or a floor bin to this
                                            zone.
                                        </p>
                                    ) : (
                                        <>
                                            {detailNode.zone.bins.length >
                                                0 && (
                                                <div className="grid gap-1.5">
                                                    <p className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                                                        Floor bins
                                                    </p>
                                                    <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
                                                        {detailNode.zone.bins.map(
                                                            (bin) => (
                                                                <li
                                                                    key={bin.id}
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            openDetail(
                                                                                'bin',
                                                                                bin.id,
                                                                            )
                                                                        }
                                                                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] hover:bg-muted/50"
                                                                    >
                                                                        <span className="min-w-0 truncate">
                                                                            <span className="font-mono">
                                                                                {
                                                                                    bin.code
                                                                                }
                                                                            </span>
                                                                            {bin.name && (
                                                                                <span className="text-muted-foreground">
                                                                                    {' '}
                                                                                    ·{' '}
                                                                                    {
                                                                                        bin.name
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                                                                            {
                                                                                bin.used
                                                                            }{' '}
                                                                            units
                                                                            <ChevronRight className="h-3.5 w-3.5" />
                                                                        </span>
                                                                    </button>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </div>
                                            )}

                                            {detailNode.zone.racks.length >
                                                0 && (
                                                <div className="grid gap-1.5">
                                                    <p className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                                                        Racks
                                                    </p>
                                                    <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
                                                        {detailNode.zone.racks.map(
                                                            (rack) => (
                                                                <li
                                                                    key={
                                                                        rack.id
                                                                    }
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            openDetail(
                                                                                'rack',
                                                                                rack.id,
                                                                            )
                                                                        }
                                                                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] hover:bg-muted/50"
                                                                    >
                                                                        <span className="min-w-0 truncate">
                                                                            <span className="font-mono">
                                                                                {
                                                                                    rack.code
                                                                                }
                                                                            </span>
                                                                            {rack.name && (
                                                                                <span className="text-muted-foreground">
                                                                                    {' '}
                                                                                    ·{' '}
                                                                                    {
                                                                                        rack.name
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                                                                            {
                                                                                rack.bins_count
                                                                            }{' '}
                                                                            bins
                                                                            ·{' '}
                                                                            {
                                                                                rack.used
                                                                            }{' '}
                                                                            units
                                                                            <ChevronRight className="h-3.5 w-3.5" />
                                                                        </span>
                                                                    </button>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    )}

                    <DialogFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
                        {can.manageLocations && detailNode?.kind === 'rack' && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="mr-auto h-8 gap-1"
                                onClick={() => {
                                    const rackId = detailNode.rack.id;
                                    setDetail(null);
                                    openEditor('bin', { parentId: rackId });
                                }}
                            >
                                <Plus className="h-3.5 w-3.5" /> Bin
                            </Button>
                        )}
                        {can.manageLocations && detailNode?.kind === 'zone' && (
                            <div className="mr-auto flex gap-2">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={() => {
                                        const zoneId = detailNode.zone.id;
                                        setDetail(null);
                                        openEditor('rack', {
                                            parentId: zoneId,
                                        });
                                    }}
                                >
                                    <Plus className="h-3.5 w-3.5" /> Rack
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={() => {
                                        const zoneId = detailNode.zone.id;
                                        setDetail(null);
                                        openEditor('bin', {
                                            parentId: zoneId,
                                        });
                                    }}
                                >
                                    <Plus className="h-3.5 w-3.5" /> Bin
                                </Button>
                            </div>
                        )}
                        {can.manageLocations &&
                            detailNode &&
                            detailNode.kind !== 'bin' && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={() => {
                                        if (detailNode.kind === 'rack') {
                                            openEditor('rack', {
                                                edit: detailNode.rack,
                                                parentId: detailNode.zone.id,
                                            });
                                        } else {
                                            openEditor('zone', {
                                                edit: detailNode.zone,
                                            });
                                        }
                                        setDetail(null);
                                    }}
                                >
                                    <Pencil className="h-3.5 w-3.5" /> Edit
                                </Button>
                            )}
                        {can.manageLocations &&
                            detailNode &&
                            detailNode.kind !== 'bin' && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1 text-destructive hover:text-destructive"
                                    onClick={() => {
                                        const target = detailNode;
                                        setDetail(null);
                                        setDeleting(
                                            target.kind === 'rack'
                                                ? {
                                                      id: target.rack.id,
                                                      label: `rack ${target.rack.code}`,
                                                  }
                                                : {
                                                      id: target.zone.id,
                                                      label: `zone ${target.zone.code}`,
                                                  },
                                        );
                                    }}
                                >
                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                </Button>
                            )}
                        {can.manageLocations && detailNode?.kind === 'bin' && (
                            <>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="mr-auto h-8 gap-1"
                                    onClick={() => {
                                        const bin = detailNode.bin;
                                        setDetail(null);
                                        openEditor('bin', { edit: bin });
                                    }}
                                >
                                    <Pencil className="h-3.5 w-3.5" /> Edit
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1 text-destructive hover:text-destructive"
                                    onClick={() => {
                                        const bin = detailNode.bin;
                                        setDetail(null);
                                        setDeleting({
                                            id: bin.id,
                                            label: `bin ${bin.code}`,
                                        });
                                    }}
                                >
                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                </Button>
                            </>
                        )}
                        <Button
                            size="sm"
                            variant="ghost"
                            className="h-8"
                            onClick={() => setDetail(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={editor !== null}
                onOpenChange={(open) => !open && setEditor(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[460px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            {editor?.id ? 'Edit' : 'Add'}{' '}
                            {editor
                                ? kindLabels[editor.kind].toLowerCase()
                                : ''}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {editor?.kind === 'zone'
                                ? 'Zones are the top level of the storage map.'
                                : editor?.kind === 'rack'
                                  ? 'A rack sits inside a zone and holds bins.'
                                  : 'Bins hold stock. Capacity is measured in units.'}
                        </DialogDescription>
                    </DialogHeader>

                    {editor && (
                        <div className="grid gap-3 px-5 py-4">
                            {editor.kind !== 'zone' && (
                                <div className="grid gap-1.5">
                                    <Label htmlFor="loc-parent">
                                        {editor.kind === 'rack'
                                            ? 'Zone'
                                            : 'Zone or rack'}
                                    </Label>
                                    <Select
                                        value={editor.parentId || 'none'}
                                        onValueChange={(value) =>
                                            setEditor({
                                                ...editor,
                                                parentId:
                                                    value === 'none'
                                                        ? ''
                                                        : value,
                                            })
                                        }
                                    >
                                        <SelectTrigger id="loc-parent">
                                            <SelectValue placeholder="Pick a zone or rack" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {locations.zones.map((zone) => (
                                                <SelectItem
                                                    key={`zone-${zone.id}`}
                                                    value={String(zone.id)}
                                                >
                                                    Zone {zone.code}
                                                    {zone.name
                                                        ? ` · ${zone.name}`
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                            {editor.kind === 'bin' &&
                                                locations.zones.flatMap(
                                                    (zone) =>
                                                        zone.racks.map(
                                                            (rack) => (
                                                                <SelectItem
                                                                    key={`rack-${rack.id}`}
                                                                    value={String(
                                                                        rack.id,
                                                                    )}
                                                                >
                                                                    Zone{' '}
                                                                    {zone.code}{' '}
                                                                    · Rack{' '}
                                                                    {rack.code}
                                                                </SelectItem>
                                                            ),
                                                        ),
                                                )}
                                        </SelectContent>
                                    </Select>
                                    {editor.kind === 'bin' && (
                                        <p className="text-[11px] text-muted-foreground">
                                            Bins sit inside a zone (floor
                                            position) or on a rack.
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="loc-code">Reference</Label>
                                    <Input
                                        id="loc-code"
                                        value={editor.code}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                code: event.target.value.toUpperCase(),
                                            })
                                        }
                                        placeholder={
                                            editor.kind === 'zone'
                                                ? 'A'
                                                : editor.kind === 'rack'
                                                  ? 'R1'
                                                  : 'B-01'
                                        }
                                        maxLength={40}
                                        className="font-mono uppercase"
                                    />
                                    <p className="text-[10.5px] text-muted-foreground">
                                        Short code, unique in this branch. Used
                                        to search locations and printed in
                                        paths.
                                    </p>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="loc-name">
                                        Name (optional)
                                    </Label>
                                    <Input
                                        id="loc-name"
                                        value={editor.name}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                name: event.target.value,
                                            })
                                        }
                                        placeholder="Aisle A"
                                    />
                                </div>
                            </div>

                            {editor.kind === 'bin' && (
                                <div className="grid gap-1.5">
                                    <Label htmlFor="loc-capacity">
                                        Capacity in units (optional)
                                    </Label>
                                    <Input
                                        id="loc-capacity"
                                        type="number"
                                        min={1}
                                        value={editor.capacity}
                                        onChange={(event) =>
                                            setEditor({
                                                ...editor,
                                                capacity: event.target.value,
                                            })
                                        }
                                        placeholder="Leave blank for unlimited"
                                    />
                                </div>
                            )}

                            {editor.kind === 'bin' && (
                                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                                    <div>
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            Quarantine bin
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            Damaged customer returns are
                                            recorded here. It never takes
                                            putaway or sellable stock.
                                        </p>
                                    </div>
                                    <Switch
                                        checked={editor.quarantine}
                                        onCheckedChange={(checked) =>
                                            setEditor({
                                                ...editor,
                                                quarantine: checked,
                                            })
                                        }
                                    />
                                </div>
                            )}

                            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                                <div>
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        Active
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Inactive locations stay in the map but
                                        accept no putaway.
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
                            onClick={submitEditor}
                            disabled={
                                saving ||
                                !editor?.code.trim() ||
                                (editor?.kind !== 'zone' && !editor?.parentId)
                            }
                        >
                            {saving
                                ? 'Saving…'
                                : editor?.id
                                  ? 'Save changes'
                                  : `Add ${editor ? kindLabels[editor.kind].toLowerCase() : 'location'}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={putaway !== null}
                onOpenChange={(open) => !open && setPutaway(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[500px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Put stock away
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Move unassigned stock into a bin. Bin quantities
                            roll up into the branch stock total.
                        </DialogDescription>
                    </DialogHeader>

                    {putaway && (
                        <div className="grid gap-3 px-5 py-4">
                            <div className="grid gap-1.5">
                                <Label>Product</Label>
                                <Select
                                    value={putaway.productId}
                                    onValueChange={(value) =>
                                        setPutaway({
                                            ...putaway,
                                            productId: value,
                                        })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Pick a product" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {unassignedProducts.map((product) => (
                                            <SelectItem
                                                key={product.product_id}
                                                value={String(
                                                    product.product_id,
                                                )}
                                            >
                                                {product.name} ·{' '}
                                                {product.unassigned} unassigned
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid gap-1.5">
                                <Label>Bin</Label>
                                <Select
                                    value={putaway.binId}
                                    onValueChange={(value) =>
                                        setPutaway({ ...putaway, binId: value })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Pick a bin" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {binOptions.map((bin) => (
                                            <SelectItem
                                                key={bin.id}
                                                value={String(bin.id)}
                                            >
                                                {bin.path}
                                                {bin.free !== null
                                                    ? ` · ${bin.free} free`
                                                    : ' · unlimited'}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {binOptions.length === 0 && (
                                    <p className="text-[11px] text-destructive">
                                        Create an active bin with free space
                                        first.
                                    </p>
                                )}
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="putaway-qty">Quantity</Label>
                                <Input
                                    id="putaway-qty"
                                    type="number"
                                    min={QUANTITY_STEP}
                                    step={QUANTITY_STEP}
                                    value={putaway.quantity}
                                    onChange={(event) =>
                                        setPutaway({
                                            ...putaway,
                                            quantity: event.target.value,
                                        })
                                    }
                                    placeholder={
                                        selectedProduct
                                            ? `Up to ${putawayLimit}`
                                            : 'Units to place'
                                    }
                                />
                                {selectedProduct && (
                                    <p className="text-[11px] text-muted-foreground">
                                        {selectedProduct.unassigned} unassigned
                                        {selectedBin &&
                                        selectedBin.free !== null
                                            ? ` · ${selectedBin.free} free in this bin`
                                            : ''}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button
                            variant="outline"
                            onClick={() => setPutaway(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={submitPutaway}
                            disabled={
                                !putaway?.productId ||
                                !putaway?.binId ||
                                !putaway?.quantity ||
                                Number(putaway.quantity) < 1 ||
                                Number(putaway.quantity) > putawayLimit
                            }
                        >
                            Put away
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={releasing !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setReleasing(null);
                        setReleaseQuantity('');
                    }
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Release out of bin {releasing?.binCode}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {releasing?.allocation.name} currently sits in this
                            bin with {releasing?.allocation.quantity} unit(s).
                            Releasing returns the stock to unassigned — it stays
                            on hand.
                        </DialogDescription>
                    </DialogHeader>

                    {releasing && (
                        <div className="grid gap-1.5 px-5 py-4">
                            <Label htmlFor="release-qty">Quantity</Label>
                            <Input
                                id="release-qty"
                                type="number"
                                min={QUANTITY_STEP}
                                step={QUANTITY_STEP}
                                max={releasing.allocation.quantity}
                                value={releaseQuantity}
                                onChange={(event) =>
                                    setReleaseQuantity(event.target.value)
                                }
                            />
                        </div>
                    )}

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button
                            variant="outline"
                            onClick={() => {
                                setReleasing(null);
                                setReleaseQuantity('');
                            }}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={submitRelease}
                            disabled={
                                !releaseQuantity ||
                                Number(releaseQuantity) < 1 ||
                                (releasing !== null &&
                                    Number(releaseQuantity) >
                                        releasing.allocation.quantity)
                            }
                        >
                            Release stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={moving !== null}
                onOpenChange={(open) => {
                    if (!open) closeMove();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[480px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Move stock out of bin {moving?.binCode}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {moving?.allocation.name} sits in this bin with{' '}
                            {moving?.allocation.quantity} unit(s). Moving keeps
                            the branch total unchanged — only the bin changes,
                            and the move is recorded in stock history.
                        </DialogDescription>
                    </DialogHeader>

                    {moving && (
                        <div className="grid gap-3 px-5 py-4">
                            <div className="grid gap-1.5">
                                <Label>Destination bin</Label>
                                <Select
                                    value={moveTarget}
                                    onValueChange={setMoveTarget}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Pick a bin" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {moveTargets.map((bin) => (
                                            <SelectItem
                                                key={bin.id}
                                                value={String(bin.id)}
                                            >
                                                {bin.path}
                                                {bin.free !== null
                                                    ? ` · ${bin.free} free`
                                                    : ' · unlimited'}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {moveTargets.length === 0 && (
                                    <p className="text-[11px] text-destructive">
                                        No other active bin has room right now.
                                    </p>
                                )}
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="move-qty">Quantity</Label>
                                <Input
                                    id="move-qty"
                                    type="number"
                                    min={QUANTITY_STEP}
                                    step={QUANTITY_STEP}
                                    max={moving.allocation.quantity}
                                    value={moveQuantity}
                                    onChange={(event) =>
                                        setMoveQuantity(event.target.value)
                                    }
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    {moving.allocation.quantity} unit(s) in this
                                    bin
                                    {moveDestination &&
                                    moveDestination.free !== null
                                        ? ` · ${moveDestination.free} free in ${moveDestination.code}`
                                        : ''}
                                </p>
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button variant="outline" onClick={closeMove}>
                            Cancel
                        </Button>
                        <Button
                            onClick={submitMove}
                            disabled={
                                movingBusy ||
                                !moveTarget ||
                                !moveQuantity ||
                                Number(moveQuantity) < 1 ||
                                (moving !== null &&
                                    Number(moveQuantity) >
                                        moving.allocation.quantity) ||
                                (moveDestination?.free !== null &&
                                    moveDestination?.free !== undefined &&
                                    Number(moveQuantity) > moveDestination.free)
                            }
                        >
                            Move stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete this ${deleting?.label ?? 'location'}?`}
                description="Locations can only be deleted when they hold no stock and no child racks or bins remain."
                confirmLabel="Delete location"
                processing={processingDelete}
                onConfirm={confirmDelete}
            />
        </div>
    );
}

function IconButton({
    label,
    children,
    onClick,
}: {
    label: string;
    children: React.ReactNode;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            onClick={onClick}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
            {children}
        </button>
    );
}

function BinCard({
    bin,
    canManage,
    canPutaway,
    onOpen,
    onEdit,
    onDelete,
    onRelease,
    onMove,
}: {
    bin: BinNode;
    canManage: boolean;
    canPutaway: boolean;
    onOpen: (bin: BinNode) => void;
    onEdit: (bin: BinNode) => void;
    onDelete: (bin: BinNode) => void;
    onRelease: (allocation: LocationAllocation) => void;
    onMove: (allocation: LocationAllocation) => void;
}) {
    return (
        <div
            role="button"
            tabIndex={0}
            title={`Open bin ${bin.code}`}
            onClick={() => onOpen(bin)}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpen(bin);
                }
            }}
            className="cursor-pointer rounded-lg border border-border/60 bg-card px-3 py-2 transition hover:border-primary/40 hover:bg-muted/20 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none"
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-foreground">
                        <span className="font-mono">{bin.code}</span>
                        {bin.name && (
                            <span className="truncate font-normal text-muted-foreground">
                                · {bin.name}
                            </span>
                        )}
                        {!bin.is_active && (
                            <Badge variant="secondary" className="text-[10px]">
                                Inactive
                            </Badge>
                        )}
                        {bin.is_quarantine && (
                            <Badge
                                variant="outline"
                                className="text-[10px] text-warning"
                            >
                                Quarantine
                            </Badge>
                        )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {bin.used} units · {bin.lines} line
                        {bin.lines === 1 ? '' : 's'}
                        {bin.capacity !== null && ` / ${bin.capacity}`}
                    </p>
                    {bin.is_quarantine && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {bin.quarantine_units} damaged unit
                            {bin.quarantine_units === 1 ? '' : 's'} held from
                            returns
                        </p>
                    )}
                </div>
                {canManage && (
                    <div className="flex items-center gap-0.5">
                        <button
                            type="button"
                            title="Edit bin"
                            aria-label="Edit bin"
                            onClick={(event) => {
                                event.stopPropagation();
                                onEdit(bin);
                            }}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                            <Pencil className="h-3 w-3" />
                        </button>
                        <button
                            type="button"
                            title="Delete bin"
                            aria-label="Delete bin"
                            onClick={(event) => {
                                event.stopPropagation();
                                onDelete(bin);
                            }}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                        >
                            <Trash2 className="h-3 w-3" />
                        </button>
                    </div>
                )}
            </div>

            {bin.capacity !== null && bin.percent !== null && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                        className={`h-full rounded-full ${barTone(bin.percent)}`}
                        style={{ width: `${bin.percent}%` }}
                    />
                </div>
            )}

            {bin.allocations.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-border/60 pt-2">
                    {bin.allocations.map((allocation) => (
                        <li
                            key={allocation.id}
                            className="flex items-center justify-between gap-2 text-[11px]"
                        >
                            <span className="min-w-0 truncate text-foreground">
                                {allocation.name}
                                {allocation.sku && (
                                    <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                                        {allocation.sku}
                                    </span>
                                )}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                                <span className="font-medium tabular-nums">
                                    {allocation.quantity}
                                </span>
                                {canPutaway && (
                                    <button
                                        type="button"
                                        className="rounded-md px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onMove(allocation);
                                        }}
                                    >
                                        Move
                                    </button>
                                )}
                                {canPutaway && (
                                    <button
                                        type="button"
                                        className="rounded-md px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onRelease(allocation);
                                        }}
                                    >
                                        Release
                                    </button>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
