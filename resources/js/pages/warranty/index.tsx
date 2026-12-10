import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import axios from 'axios';
import {
    BadgeCheck,
    Loader2,
    RefreshCcw,
    Search,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Sales', href: '/sales' },
    { title: 'Warranty', href: '/warranty' },
];

interface ClaimRow {
    id: number;
    claim_number: string;
    type: 'repair' | 'replacement';
    status: 'in_repair' | 'resolved' | 'rejected';
    branch: string | null;
    branch_code: string | null;
    customer: string | null;
    product: string | null;
    sku: string | null;
    serial_no: string | null;
    replacement_serial: string | null;
    warranty_expires_at: string | null;
    opened_at: string | null;
    closed_at: string | null;
    opened_by: string | null;
    notes: string | null;
}

interface BranchOption {
    id: number;
    name: string;
    code: string | null;
}

interface UnitInfo {
    id: number;
    serial_no: string;
    status: string;
    product: string | null;
    sku: string | null;
    branch: string | null;
    customer: string | null;
    receipt_number: string | null;
    sold_at: string | null;
    warranty_type: string | null;
    warranty_months: number | null;
    warranty_expires_at: string | null;
    claimed_count: number;
    open_claim: ClaimRow | null;
}

interface LookupResult {
    unit: UnitInfo;
    eligible: boolean;
    reason: string | null;
    replacements: Array<{ id: number; serial_no: string }>;
}

interface Props {
    claims: ClaimRow[];
    stats: { in_repair: number; resolved: number; replaced: number };
    branches: BranchOption[];
    filters: {
        search: string | null;
        status: string | null;
        branch_id: number | null;
    };
}

const statusLabel: Record<ClaimRow['status'], string> = {
    in_repair: 'In repair',
    resolved: 'Resolved',
    rejected: 'Rejected',
};

const statusTone: Record<ClaimRow['status'], string> = {
    in_repair:
        'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    resolved:
        'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    rejected:
        'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
};

export default function WarrantyIndex({
    claims,
    stats,
    branches,
    filters,
}: Props) {
    const { props } = usePage<{
        auth: {
            user?: { branch_id?: number | null; is_global_user?: boolean };
        };
    }>();
    const isGlobal = Boolean(props.auth?.user?.is_global_user);

    const [branchId, setBranchId] = useState(
        filters.branch_id
            ? String(filters.branch_id)
            : isGlobal
              ? ''
              : String(props.auth?.user?.branch_id ?? ''),
    );
    const [search, setSearch] = useState('');
    const [serial, setSerial] = useState('');
    const [lookup, setLookup] = useState<LookupResult | null>(null);
    const [looking, setLooking] = useState(false);
    const [lookupError, setLookupError] = useState<string | null>(null);
    const [claimType, setClaimType] = useState<'repair' | 'replacement'>(
        'repair',
    );
    const [replacementId, setReplacementId] = useState('');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const runLookup = async (event?: FormEvent) => {
        event?.preventDefault();

        if (!serial.trim()) {
            setLookupError('Enter a serial number to look up.');
            return;
        }

        setLooking(true);
        setLookupError(null);
        setLookup(null);

        try {
            const response = await axios.get(route('warranty.lookup'), {
                params: {
                    serial: serial.trim(),
                    branch_id: branchId || undefined,
                },
            });
            setLookup(response.data as LookupResult);
            setClaimType('repair');
            setReplacementId('');
            setNotes('');
        } catch (error: unknown) {
            const message =
                axios.isAxiosError(error) &&
                typeof error.response?.data?.errors?.serial?.[0] === 'string'
                    ? error.response.data.errors.serial[0]
                    : 'Could not look up that serial.';
            setLookupError(message);
        } finally {
            setLooking(false);
        }
    };

    const submitClaim = () => {
        if (!lookup) return;

        if (claimType === 'replacement' && !replacementId) {
            setFormError(
                'Choose the in-stock unit going out as the replacement.',
            );
            return;
        }

        setSaving(true);
        setFormError(null);

        router.post(
            route('warranty.store'),
            {
                serial: lookup.unit.serial_no,
                type: claimType,
                replacement_serial_id:
                    claimType === 'replacement' ? Number(replacementId) : null,
                notes: notes || null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setLookup(null);
                    setSerial('');
                },
                onError: (errors) =>
                    setFormError(
                        (errors.replacement_serial_id ??
                            errors.serial ??
                            errors.type ??
                            'Could not save the claim.') as string,
                    ),
                onFinish: () => setSaving(false),
            },
        );
    };

    const act = (claim: ClaimRow, action: 'resolve' | 'reject') => {
        const verb = action === 'resolve' ? 'resolve' : 'reject';

        if (
            !window.confirm(
                `${verb === 'resolve' ? 'Resolve' : 'Reject'} claim ${claim.claim_number}?`,
            )
        ) {
            return;
        }

        router.post(
            action === 'resolve'
                ? route('warranty.resolve', claim.id)
                : route('warranty.reject', claim.id),
            {},
            { preserveScroll: true },
        );
    };

    const applyFilters = (next: {
        branch_id?: string;
        status?: string;
        search?: string;
    }) => {
        router.get(
            route('warranty.index'),
            {
                branch_id: next.branch_id ?? (branchId || undefined),
                status: next.status ?? filters.status ?? undefined,
                search: next.search ?? filters.search ?? undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Warranty" />

            <div className="flex h-full flex-1 flex-col gap-4 p-4">
                <PageHeader
                    title="Warranty desk"
                    description="Look up a sold IMEI, open repair or replacement claims, and keep the unit's original warranty window."
                />

                <div className="grid gap-3 sm:grid-cols-3">
                    {[
                        {
                            label: 'Units in repair',
                            value: stats.in_repair,
                            icon: Wrench,
                        },
                        {
                            label: 'Claims resolved',
                            value: stats.resolved,
                            icon: BadgeCheck,
                        },
                        {
                            label: 'Replacements issued',
                            value: stats.replaced,
                            icon: RefreshCcw,
                        },
                    ].map((card) => (
                        <div
                            key={card.label}
                            className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"
                        >
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <card.icon size={17} />
                            </span>
                            <div>
                                <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                    {card.label}
                                </p>
                                <p className="text-[20px] font-semibold text-foreground tabular">
                                    {card.value}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                    <div className="rounded-xl border border-border bg-card p-4">
                        <div className="flex items-center gap-2">
                            <ShieldCheck size={16} className="text-primary" />
                            <h2 className="text-[13px] font-semibold text-foreground">
                                Find the sold unit
                            </h2>
                        </div>

                        <div className="mt-3 grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
                            {isGlobal && (
                                <Select
                                    value={branchId}
                                    onValueChange={(value) => {
                                        setBranchId(value);
                                        setLookup(null);
                                    }}
                                >
                                    <SelectTrigger className="h-[38px] w-full text-[12px]">
                                        <SelectValue placeholder="All branches" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {branches.map((branch) => (
                                            <SelectItem
                                                key={branch.id}
                                                value={String(branch.id)}
                                            >
                                                {branch.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                            <Input
                                value={serial}
                                onChange={(event) =>
                                    setSerial(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        void runLookup();
                                    }
                                }}
                                placeholder="Scan or type the IMEI / serial"
                                className="h-[38px] font-mono text-[12.5px] sm:col-span-1"
                            />
                            <Button
                                type="button"
                                onClick={() => void runLookup()}
                                disabled={looking}
                                className="h-[38px] px-4"
                            >
                                {looking ? (
                                    <Loader2
                                        size={15}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Search size={15} />
                                )}
                                Look up
                            </Button>
                        </div>
                        {lookupError && (
                            <p className="mt-2 text-[12px] text-rose-600">
                                {lookupError}
                            </p>
                        )}

                        {lookup && (
                            <div className="mt-4 rounded-lg border border-border bg-muted/20 p-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="font-mono text-[13px] font-semibold text-foreground">
                                            {lookup.unit.serial_no}
                                        </p>
                                        <p className="text-[12px] text-muted-foreground">
                                            {lookup.unit.product ?? 'Product'}
                                            {lookup.unit.sku
                                                ? ` · ${lookup.unit.sku}`
                                                : ''}
                                        </p>
                                    </div>
                                    <span
                                        className={
                                            lookup.eligible
                                                ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                : 'rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-semibold text-rose-800 dark:bg-rose-500/15 dark:text-rose-300'
                                        }
                                    >
                                        {lookup.eligible
                                            ? 'In warranty'
                                            : lookup.reason}
                                    </span>
                                </div>

                                <dl className="mt-3 grid gap-2 text-[11.5px] sm:grid-cols-2">
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Customer
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {lookup.unit.customer ?? 'Walk-in'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Receipt
                                        </dt>
                                        <dd className="font-mono font-medium text-foreground">
                                            {lookup.unit.receipt_number ?? '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Warranty
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {lookup.unit.warranty_type ===
                                                'none' ||
                                            !lookup.unit.warranty_type
                                                ? 'No warranty'
                                                : `${lookup.unit.warranty_type} · ${lookup.unit.warranty_months} month(s)`}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Expires
                                        </dt>
                                        <dd className="font-medium text-foreground tabular">
                                            {lookup.unit.warranty_expires_at ??
                                                '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Earlier claims
                                        </dt>
                                        <dd className="font-medium text-foreground tabular">
                                            {lookup.unit.claimed_count}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Status
                                        </dt>
                                        <dd className="font-medium text-foreground capitalize">
                                            {lookup.unit.status.replace(
                                                '_',
                                                ' ',
                                            )}
                                        </dd>
                                    </div>
                                </dl>

                                {lookup.eligible && (
                                    <div className="mt-4 border-t border-border/70 pt-3">
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div>
                                                <Label className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                    Resolution
                                                </Label>
                                                <Select
                                                    value={claimType}
                                                    onValueChange={(value) =>
                                                        setClaimType(
                                                            value as
                                                                | 'repair'
                                                                | 'replacement',
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger className="mt-1 h-[36px] w-full text-[12px]">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="repair">
                                                            Repair — unit comes
                                                            back
                                                        </SelectItem>
                                                        <SelectItem value="replacement">
                                                            Replace — issue a
                                                            stock unit now
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {claimType === 'replacement' && (
                                                <div>
                                                    <Label className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                        Replacement unit
                                                    </Label>
                                                    <Select
                                                        value={replacementId}
                                                        onValueChange={
                                                            setReplacementId
                                                        }
                                                    >
                                                        <SelectTrigger className="mt-1 h-[36px] w-full font-mono text-[12px]">
                                                            <SelectValue placeholder="Choose an in-stock serial" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {lookup.replacements.map(
                                                                (unit) => (
                                                                    <SelectItem
                                                                        key={
                                                                            unit.id
                                                                        }
                                                                        value={String(
                                                                            unit.id,
                                                                        )}
                                                                    >
                                                                        {
                                                                            unit.serial_no
                                                                        }
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                    {lookup.replacements
                                                        .length === 0 && (
                                                        <p className="mt-1 text-[11px] text-rose-600">
                                                            No in-stock units of
                                                            this product at the
                                                            branch.
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        <div className="mt-3">
                                            <Label className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                Notes
                                            </Label>
                                            <Textarea
                                                value={notes}
                                                onChange={(event) =>
                                                    setNotes(event.target.value)
                                                }
                                                placeholder="Fault reported, technician, supplier reference..."
                                                className="mt-1 min-h-[64px] text-[12px]"
                                            />
                                        </div>

                                        {formError && (
                                            <p className="mt-2 text-[12px] text-rose-600">
                                                {formError}
                                            </p>
                                        )}

                                        <Button
                                            type="button"
                                            className="mt-3 h-[36px] w-full sm:w-auto"
                                            onClick={submitClaim}
                                            disabled={
                                                saving ||
                                                (claimType === 'replacement' &&
                                                    lookup.replacements
                                                        .length === 0)
                                            }
                                        >
                                            {saving ? (
                                                <Loader2
                                                    size={15}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <ShieldCheck size={15} />
                                            )}
                                            {claimType === 'repair'
                                                ? 'Open repair claim'
                                                : 'Issue replacement'}
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="rounded-xl border border-border bg-card p-4">
                        <h2 className="text-[13px] font-semibold text-foreground">
                            Claim history
                        </h2>
                        <div className="mt-3 flex gap-2">
                            <Input
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        applyFilters({ search: search.trim() });
                                    }
                                }}
                                placeholder="Claim, serial or customer"
                                className="h-[34px] text-[12px]"
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-[34px]"
                                onClick={() =>
                                    applyFilters({ search: search.trim() })
                                }
                            >
                                <Search size={14} />
                            </Button>
                        </div>
                        <Select
                            value={filters.status ?? 'all'}
                            onValueChange={(value) =>
                                applyFilters({
                                    status: value === 'all' ? '' : value,
                                })
                            }
                        >
                            <SelectTrigger className="mt-2 h-[34px] w-full text-[12px]">
                                <SelectValue placeholder="All statuses" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    All statuses
                                </SelectItem>
                                <SelectItem value="in_repair">
                                    In repair
                                </SelectItem>
                                <SelectItem value="resolved">
                                    Resolved
                                </SelectItem>
                                <SelectItem value="rejected">
                                    Rejected
                                </SelectItem>
                            </SelectContent>
                        </Select>

                        <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                            {claims.length === 0 && (
                                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                                    No warranty claims yet.
                                </p>
                            )}
                            {claims.map((claim) => (
                                <div
                                    key={claim.id}
                                    className="rounded-lg border border-border/80 bg-muted/20 p-3"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="font-mono text-[11.5px] font-semibold text-foreground">
                                                {claim.claim_number}
                                            </p>
                                            <p className="text-[12px] font-medium text-foreground">
                                                {claim.product}
                                            </p>
                                            <p className="font-mono text-[11px] text-muted-foreground">
                                                {claim.serial_no}
                                                {claim.replacement_serial
                                                    ? ` → ${claim.replacement_serial}`
                                                    : ''}
                                            </p>
                                        </div>
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusTone[claim.status]}`}
                                        >
                                            {statusLabel[claim.status]}
                                        </span>
                                    </div>
                                    <p className="mt-2 text-[11px] text-muted-foreground">
                                        {claim.type === 'repair'
                                            ? 'Repair'
                                            : 'Replacement'}
                                        {claim.customer
                                            ? ` · ${claim.customer}`
                                            : ''}
                                        {claim.warranty_expires_at
                                            ? ` · cover to ${claim.warranty_expires_at}`
                                            : ''}
                                    </p>
                                    {claim.status === 'in_repair' && (
                                        <div className="mt-2 flex gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-[30px] px-2 text-[11px]"
                                                onClick={() =>
                                                    act(claim, 'resolve')
                                                }
                                            >
                                                <BadgeCheck size={13} /> Resolve
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-[30px] px-2 text-[11px] text-rose-600"
                                                onClick={() =>
                                                    act(claim, 'reject')
                                                }
                                            >
                                                Reject
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}
