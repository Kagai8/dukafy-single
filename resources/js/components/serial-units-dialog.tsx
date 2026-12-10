import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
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
import axios from 'axios';
import { Loader2, ScanLine, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

interface SerialUnit {
    id: number;
    serial_no: string;
    status: string;
    sold_at: string | null;
    warranty_type: string | null;
    warranty_months: number | null;
    warranty_expires_at: string | null;
}

interface BranchOption {
    id: number;
    name: string;
}

interface SerialPayload {
    branch_id: number | null;
    stock_on_hand: number;
    registered_in_stock: number;
    available_to_register: number;
    status_counts: Record<string, number>;
    units: SerialUnit[];
    branches: BranchOption[];
}

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    product: { id: number; name: string; sku: string | null } | null;
}

const statusTone: Record<string, string> = {
    in_stock:
        'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    sold: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
    returned:
        'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    in_repair:
        'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
    replaced:
        'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
};

const parseSerials = (value: string) =>
    value
        .split(/[\s,;]+/)
        .map((serial) => serial.trim().toUpperCase())
        .filter(Boolean);

export function SerialUnitsDialog({ open, onOpenChange, product }: Props) {
    const [data, setData] = useState<SerialPayload | null>(null);
    const [branchId, setBranchId] = useState('');
    const [loading, setLoading] = useState(false);
    const [scan, setScan] = useState('');
    const [pending, setPending] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const load = async (branch?: string) => {
        if (!product) return;

        setLoading(true);
        setError(null);

        try {
            const response = await axios.get(
                route('products.serials.index', product.id),
                { params: { branch_id: branch || undefined } },
            );
            const payload = response.data as SerialPayload;
            setData(payload);
            setBranchId(
                String(payload.branch_id ?? payload.branches[0]?.id ?? ''),
            );
        } catch {
            setError('Could not load the serial register for this product.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (open && product) {
            setPending([]);
            setScan('');
            setError(null);
            setFieldErrors({});
            void load();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, product?.id]);

    const available = data?.available_to_register ?? 0;

    const add = (raw: string) => {
        const tokens = parseSerials(raw);
        if (tokens.length === 0) return;

        setError(null);
        const next = [...pending];

        for (const token of tokens) {
            if (next.includes(token)) {
                setError(`${token} is already in the list.`);
                continue;
            }
            if (next.length >= available) {
                setError(
                    `Only ${available} on-hand unit(s) can still be registered at this branch.`,
                );
                break;
            }
            next.push(token);
        }

        setPending(next);
        setScan('');
    };

    const submit = async () => {
        if (!product || pending.length === 0) return;

        setSaving(true);
        setError(null);
        setFieldErrors({});

        try {
            await axios.post(route('products.serials.store', product.id), {
                branch_id: Number(branchId),
                serials: pending,
            });
            setPending([]);
            setScan('');
            await load(branchId);
        } catch (err: unknown) {
            if (axios.isAxiosError(err)) {
                const errors = err.response?.data?.errors as
                    | Record<string, string[]>
                    | undefined;
                if (errors) {
                    setFieldErrors(
                        Object.fromEntries(
                            Object.entries(errors).map(([key, value]) => [
                                key,
                                value[0],
                            ]),
                        ),
                    );
                }
                setError(
                    (err.response?.data?.message as string) ??
                        'Could not register those serials.',
                );
            } else {
                setError('Could not register those serials.');
            }
        } finally {
            setSaving(false);
        }
    };

    const counts = useMemo(() => {
        if (!data) return [];

        return Object.entries(data.status_counts).map(([status, count]) => ({
            status,
            count,
        }));
    }, [data]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] gap-0 overflow-hidden p-0 sm:max-w-[760px]">
                <DialogHeader className="border-b border-border px-5 py-4 pr-11 text-left">
                    <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold">
                        <ScanLine size={17} className="text-primary" />
                        Serial units
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-[12px] text-muted-foreground">
                        {product?.name}
                        {product?.sku ? ` · ${product.sku}` : ''} — register the
                        IMEIs physically on hand. Only registered, in-stock
                        units can be sold at the POS.
                    </DialogDescription>
                </DialogHeader>

                <div className="max-h-[calc(90vh-8rem)] space-y-4 overflow-y-auto px-5 py-4">
                    {loading ? (
                        <div className="flex items-center justify-center py-16 text-muted-foreground">
                            <Loader2 size={20} className="animate-spin" />
                        </div>
                    ) : data ? (
                        <>
                            <div className="grid gap-3 sm:grid-cols-4">
                                {[
                                    {
                                        label: 'On hand',
                                        value: data.stock_on_hand,
                                    },
                                    {
                                        label: 'Registered',
                                        value: data.registered_in_stock,
                                    },
                                    {
                                        label: 'Ready to register',
                                        value: data.available_to_register,
                                    },
                                    {
                                        label: 'Sold',
                                        value: data.status_counts.sold ?? 0,
                                    },
                                ].map((card) => (
                                    <div
                                        key={card.label}
                                        className="rounded-lg border border-border bg-muted/20 px-3 py-2"
                                    >
                                        <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            {card.label}
                                        </p>
                                        <p className="text-[18px] font-semibold text-foreground tabular">
                                            {card.value}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                                <div>
                                    <Label className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        Branch
                                    </Label>
                                    <Select
                                        value={branchId}
                                        onValueChange={(value) => {
                                            setBranchId(value);
                                            setPending([]);
                                            void load(value);
                                        }}
                                    >
                                        <SelectTrigger className="mt-1 h-[38px] w-full text-[12px]">
                                            <SelectValue placeholder="Choose a branch" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {data.branches.map((branch) => (
                                                <SelectItem
                                                    key={branch.id}
                                                    value={String(branch.id)}
                                                >
                                                    {branch.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div>
                                    <Label className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                        Scan units
                                    </Label>
                                    <div className="mt-1 flex gap-2">
                                        <Input
                                            value={scan}
                                            onChange={(event) =>
                                                setScan(event.target.value)
                                            }
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault();
                                                    add(scan);
                                                }
                                            }}
                                            placeholder="Scan or type an IMEI, then Enter"
                                            className="h-[38px] font-mono text-[12px]"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="h-[38px] px-3"
                                            onClick={() => add(scan)}
                                        >
                                            Add
                                        </Button>
                                    </div>
                                    <InputError message={fieldErrors.serials} />
                                </div>
                            </div>

                            {pending.length > 0 && (
                                <div className="rounded-lg border border-primary/25 bg-secondary/30 p-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-semibold text-foreground">
                                            {pending.length} serial(s) ready
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-[32px]"
                                            onClick={submit}
                                            disabled={saving}
                                        >
                                            {saving && (
                                                <Loader2
                                                    size={14}
                                                    className="animate-spin"
                                                />
                                            )}
                                            Register units
                                        </Button>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {pending.map((serial) => (
                                            <button
                                                key={serial}
                                                type="button"
                                                onClick={() =>
                                                    setPending((previous) =>
                                                        previous.filter(
                                                            (value) =>
                                                                value !==
                                                                serial,
                                                        ),
                                                    )
                                                }
                                                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-foreground hover:border-destructive/40 hover:text-destructive"
                                            >
                                                {serial}
                                                <X size={10} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {error && (
                                <p className="text-[12px] text-rose-600">
                                    {error}
                                </p>
                            )}

                            <div className="overflow-hidden rounded-lg border border-border">
                                <div className="grid grid-cols-[minmax(0,1fr)_100px_130px] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                    <span>Serial</span>
                                    <span>Status</span>
                                    <span className="text-right">
                                        Warranty to
                                    </span>
                                </div>
                                <div className="max-h-[260px] overflow-y-auto">
                                    {data.units.length === 0 && (
                                        <p className="px-3 py-8 text-center text-[12px] text-muted-foreground">
                                            No serials registered at this branch
                                            yet.
                                        </p>
                                    )}
                                    {data.units.map((unit) => (
                                        <div
                                            key={unit.id}
                                            className="grid grid-cols-[minmax(0,1fr)_100px_130px] items-center gap-2 border-b border-border/60 px-3 py-2 last:border-b-0"
                                        >
                                            <span className="truncate font-mono text-[11.5px] text-foreground">
                                                {unit.serial_no}
                                            </span>
                                            <span
                                                className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${statusTone[unit.status] ?? 'bg-muted text-muted-foreground'}`}
                                            >
                                                {unit.status.replace('_', ' ')}
                                            </span>
                                            <span className="text-right text-[11px] text-muted-foreground tabular">
                                                {unit.warranty_expires_at ??
                                                    '—'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {counts.length > 0 && (
                                <p className="text-[11px] text-muted-foreground">
                                    {counts
                                        .map(
                                            (entry) =>
                                                `${entry.count} ${entry.status.replace('_', ' ')}`,
                                        )
                                        .join(' · ')}
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="py-10 text-center text-[12px] text-rose-600">
                            {error ?? 'Could not load serial units.'}
                        </p>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
