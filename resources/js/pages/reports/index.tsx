/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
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
import { formatCurrency, formatDate } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Download,
    FileSpreadsheet,
    FileText,
    Landmark,
    Plus,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

const breadcrumbs: BreadcrumbItem[] = [{ title: 'Reports', href: '/reports' }];

interface Section {
    id: string;
    label: string;
}

interface Branch {
    id: number;
    name: string;
}

interface CardPayload {
    label: string;
    value: any;
    format: 'money' | 'number' | 'percent' | 'text';
    hint?: string;
}

interface TableColumn {
    key: string;
    label: string;
    format?: string;
}

interface TablePayload {
    key: string;
    title: string;
    columns: TableColumn[];
    rows: any[];
}

interface Payload {
    section: string;
    title: string;
    from: string;
    to: string;
    period_label: string;
    cards: CardPayload[];
    tables: TablePayload[];
    notes: string[];
}

interface ReportsProps {
    sections: Section[];
    section: string;
    payload: Payload;
    filters: { from: string; to: string; branch: string | number };
    branches: Branch[];
    lookups: {
        expense_categories: { id: number; name: string }[];
        suppliers: { id: number; name: string }[];
    };
    can: { export: boolean; budgets: boolean; bills: boolean };
    flash?: { success?: string; error?: string; warning?: string };
}

const formatValue = (value: any, format?: string) => {
    if (format === 'text') {
        return value === null || value === undefined || value === ''
            ? '—'
            : String(value);
    }

    if (value === null || value === undefined || value === '') {
        return '—';
    }

    const numeric = Number(value);

    if (Number.isNaN(numeric)) {
        return String(value);
    }

    if (format === 'money') {
        return formatCurrency(numeric);
    }

    if (format === 'percent') {
        return `${numeric.toFixed(1)}%`;
    }

    if (format === 'date') {
        return formatDate(String(value));
    }

    return numeric.toLocaleString('en-KE', {
        maximumFractionDigits: Number.isInteger(numeric) ? 0 : 2,
    });
};

const today = new Date().toISOString().slice(0, 10);

const isoDate = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
};

const periodPresets = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    return [
        {
            label: 'This month',
            from: isoDate(new Date(year, month, 1)),
            to: isoDate(new Date(year, month + 1, 0)),
        },
        {
            label: 'Last month',
            from: isoDate(new Date(year, month - 1, 1)),
            to: isoDate(new Date(year, month, 0)),
        },
        {
            label: 'This year',
            from: isoDate(new Date(year, 0, 1)),
            to: isoDate(new Date(year, 11, 31)),
        },
        {
            label: 'Last year',
            from: isoDate(new Date(year - 1, 0, 1)),
            to: isoDate(new Date(year - 1, 11, 31)),
        },
    ];
};

export default function ReportsIndex({
    sections,
    section,
    payload,
    filters,
    branches,
    lookups,
    can,
}: ReportsProps) {
    const { flash } = usePage<any>().props;
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);
    const [budgetOpen, setBudgetOpen] = useState(false);
    const [billOpen, setBillOpen] = useState(false);
    const [payingBill, setPayingBill] = useState<any | null>(null);

    const defaultBranch =
        filters.branch === 'all' || filters.branch === ''
            ? ''
            : String(filters.branch);

    const budgetForm = useForm({
        branch_id: defaultBranch || (branches[0] ? String(branches[0].id) : ''),
        period: filters.to.slice(0, 7),
        revenue_target: '',
        notes: '',
        lines: [] as {
            expense_category_id: string;
            label: string;
            amount: string;
        }[],
    });

    const billForm = useForm({
        branch_id: defaultBranch || (branches[0] ? String(branches[0].id) : ''),
        supplier_id: '',
        reference: '',
        bill_date: today,
        due_date: '',
        amount: '',
        notes: '',
    });

    const paymentForm = useForm({
        amount: '',
        paid_on: today,
        method: 'bank_transfer',
        reference: '',
    });

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
        if (flash?.warning) toast.warning(flash.warning);
    }, [flash?.success, flash?.error, flash?.warning]);

    const navigate = (overrides: Record<string, string>) =>
        router.get(
            '/reports',
            { section, from, to, branch: String(filters.branch), ...overrides },
            { preserveState: true, preserveScroll: true, replace: true },
        );

    const changeSection = (next: string) =>
        navigate({ section: next, from, to });

    const applyPeriod = (nextFrom: string, nextTo: string) => {
        setFrom(nextFrom);
        setTo(nextTo);

        if (nextFrom && nextTo) {
            navigate({ from: nextFrom, to: nextTo });
        }
    };

    const changeFrom = (value: string) => {
        if (value && to && value > to) {
            applyPeriod(value, value);
            return;
        }
        applyPeriod(value, to);
    };

    const changeTo = (value: string) => {
        if (value && from && value < from) {
            applyPeriod(value, value);
            return;
        }
        applyPeriod(from, value);
    };

    const exportUrl = (format: 'pdf' | 'excel') => {
        const params = new URLSearchParams({
            section,
            from: filters.from,
            to: filters.to,
            branch: String(filters.branch),
            format,
        });

        return `/reports/export?${params.toString()}`;
    };

    const openBudget = () => {
        budgetForm.setData({
            branch_id:
                defaultBranch || (branches[0] ? String(branches[0].id) : ''),
            period: filters.to.slice(0, 7),
            revenue_target: '',
            notes: '',
            lines: [],
        });
        budgetForm.clearErrors();
        setBudgetOpen(true);
    };

    const openBill = () => {
        billForm.reset();
        billForm.clearErrors();
        billForm.setData('bill_date', today);
        setBillOpen(true);
    };

    const openPayment = (bill: any) => {
        paymentForm.reset();
        paymentForm.clearErrors();
        paymentForm.setData('paid_on', today);
        paymentForm.setData('amount', String(bill.balance ?? ''));
        setPayingBill(bill);
    };

    const submitBudget = (event: React.FormEvent) => {
        event.preventDefault();
        budgetForm.post('/reports/budgets', {
            preserveScroll: true,
            onSuccess: () => {
                setBudgetOpen(false);
                toast.success('Budget saved.');
            },
            onError: (errors) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save the budget.',
                ),
        });
    };

    const submitBill = (event: React.FormEvent) => {
        event.preventDefault();
        billForm.post('/reports/supplier-bills', {
            preserveScroll: true,
            onSuccess: () => {
                setBillOpen(false);
                toast.success('Supplier bill recorded.');
            },
            onError: (errors) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not record the bill.',
                ),
        });
    };

    const submitPayment = (event: React.FormEvent) => {
        event.preventDefault();
        if (!payingBill) return;

        paymentForm.post(`/reports/supplier-bills/${payingBill.id}/payments`, {
            preserveScroll: true,
            onSuccess: () => {
                setPayingBill(null);
                toast.success('Payment recorded.');
            },
            onError: (errors) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not record the payment.',
                ),
        });
    };

    const addBudgetLine = () =>
        budgetForm.setData('lines', [
            ...budgetForm.data.lines,
            { expense_category_id: '', label: '', amount: '' },
        ]);

    const updateBudgetLine = (index: number, patch: Record<string, string>) => {
        const lines = budgetForm.data.lines.map((line, position) =>
            position === index ? { ...line, ...patch } : line,
        );
        budgetForm.setData('lines', lines);
    };

    const removeBudgetLine = (index: number) =>
        budgetForm.setData(
            'lines',
            budgetForm.data.lines.filter((_, position) => position !== index),
        );

    const allBranches = useMemo(() => branches.length > 1, [branches.length]);

    const presets = useMemo(periodPresets, []);

    const actions = (
        <div className="flex flex-wrap items-center gap-2">
            {can.budgets && (
                <Button variant="outline" onClick={openBudget}>
                    <Landmark className="mr-2 h-4 w-4" />
                    Set budget
                </Button>
            )}
            {can.bills && (
                <Button variant="outline" onClick={openBill}>
                    <Wallet className="mr-2 h-4 w-4" />
                    Record bill
                </Button>
            )}
            {can.export && (
                <>
                    <Button
                        variant="outline"
                        onClick={() =>
                            window.open(exportUrl('pdf'), '_blank', 'noopener')
                        }
                    >
                        <FileText className="mr-2 h-4 w-4" />
                        PDF
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() =>
                            window.open(
                                exportUrl('excel'),
                                '_blank',
                                'noopener',
                            )
                        }
                    >
                        <FileSpreadsheet className="mr-2 h-4 w-4" />
                        Excel
                    </Button>
                </>
            )}
        </div>
    );

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`Reports — ${payload.title}`} />

            <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Reports workspace"
                    description="Management statements, cash, sales, purchasing, inventory and controls — one pack per branch for any period."
                    eyebrow={payload.period_label}
                    actions={actions}
                />

                <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 lg:flex-row lg:items-end lg:justify-between">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="grid gap-1.5">
                            <Label
                                htmlFor="report-from"
                                className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
                            >
                                From
                            </Label>
                            <Input
                                id="report-from"
                                type="date"
                                value={from}
                                max={to || undefined}
                                onChange={(event) =>
                                    changeFrom(event.target.value)
                                }
                                className="w-[160px]"
                            />
                        </div>

                        <div className="grid gap-1.5">
                            <Label
                                htmlFor="report-to"
                                className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
                            >
                                To
                            </Label>
                            <Input
                                id="report-to"
                                type="date"
                                value={to}
                                min={from || undefined}
                                onChange={(event) =>
                                    changeTo(event.target.value)
                                }
                                className="w-[160px]"
                            />
                        </div>

                        <div className="grid gap-1.5">
                            <Label className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Branch
                            </Label>
                            <Select
                                value={String(filters.branch)}
                                onValueChange={(value) =>
                                    navigate({ branch: value })
                                }
                            >
                                <SelectTrigger className="w-[200px]">
                                    <SelectValue placeholder="Select branch" />
                                </SelectTrigger>
                                <SelectContent>
                                    {allBranches && (
                                        <SelectItem value="all">
                                            All branches
                                        </SelectItem>
                                    )}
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
                        </div>
                    </div>

                    <div className="flex flex-col gap-2 lg:items-end">
                        <div className="flex flex-wrap gap-1.5">
                            {presets.map((preset) => (
                                <Button
                                    key={preset.label}
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                    onClick={() =>
                                        applyPeriod(preset.from, preset.to)
                                    }
                                >
                                    {preset.label}
                                </Button>
                            ))}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <Download className="h-3.5 w-3.5" />
                            Exports follow the selected period and branch.
                        </div>
                    </div>
                </div>

                <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
                    {sections.map((item) => {
                        const active = item.id === section;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => changeSection(item.id)}
                                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                                    active
                                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                        : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                }`}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                </div>

                {payload.cards.length > 0 && (
                    <StatStrip columns={4}>
                        {payload.cards.map((card, index) => (
                            <StatCard
                                key={`${card.label}-${index}`}
                                label={card.label}
                                value={formatValue(card.value, card.format)}
                                hint={card.hint}
                                tone={
                                    card.format === 'money' &&
                                    Number(card.value) < 0
                                        ? 'danger'
                                        : 'primary'
                                }
                                icon={index % 2 === 0 ? Landmark : Wallet}
                            />
                        ))}
                    </StatStrip>
                )}

                <div className="grid grid-cols-1 gap-4">
                    {payload.tables.map((table) => (
                        <div
                            key={table.key}
                            className="overflow-hidden rounded-xl border border-border bg-card"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                                <h2 className="text-[13px] font-semibold text-foreground">
                                    {table.title}
                                </h2>
                                <span className="text-[11px] text-muted-foreground">
                                    {table.rows.length} row
                                    {table.rows.length === 1 ? '' : 's'}
                                </span>
                            </div>

                            {table.rows.length === 0 ? (
                                <div className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                                    No records for this period.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[640px] text-[12.5px]">
                                        <thead className="bg-muted/40 text-[10px] tracking-wide text-muted-foreground uppercase">
                                            <tr>
                                                {table.columns.map((column) => (
                                                    <th
                                                        key={column.key}
                                                        className={`px-3 py-2 font-semibold ${
                                                            [
                                                                'money',
                                                                'number',
                                                                'percent',
                                                            ].includes(
                                                                column.format ??
                                                                    '',
                                                            )
                                                                ? 'text-right'
                                                                : 'text-left'
                                                        }`}
                                                    >
                                                        {column.label}
                                                    </th>
                                                ))}
                                                {can.bills &&
                                                    table.key ===
                                                        'open_bills' && (
                                                        <th className="px-3 py-2 text-right font-semibold">
                                                            Action
                                                        </th>
                                                    )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {table.rows.map((row, rowIndex) => (
                                                <tr
                                                    key={rowIndex}
                                                    className="border-t border-border/60"
                                                >
                                                    {table.columns.map(
                                                        (column) => (
                                                            <td
                                                                key={column.key}
                                                                className={`px-3 py-2 ${
                                                                    [
                                                                        'money',
                                                                        'number',
                                                                        'percent',
                                                                    ].includes(
                                                                        column.format ??
                                                                            '',
                                                                    )
                                                                        ? 'text-right tabular-nums'
                                                                        : 'text-left'
                                                                }`}
                                                            >
                                                                {formatValue(
                                                                    row[
                                                                        column
                                                                            .key
                                                                    ],
                                                                    column.format,
                                                                )}
                                                            </td>
                                                        ),
                                                    )}
                                                    {can.bills &&
                                                        table.key ===
                                                            'open_bills' && (
                                                            <td className="px-3 py-2 text-right">
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() =>
                                                                        openPayment(
                                                                            row,
                                                                        )
                                                                    }
                                                                >
                                                                    Pay
                                                                </Button>
                                                            </td>
                                                        )}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                {payload.notes.length > 0 && (
                    <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4">
                        <p className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                            How to read this pack
                        </p>
                        <ul className="list-disc space-y-1 pl-4 text-[12px] text-muted-foreground">
                            {payload.notes.map((note, index) => (
                                <li key={index}>{note}</li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>

            <Dialog open={budgetOpen} onOpenChange={setBudgetOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
                    <DialogHeader>
                        <DialogTitle>Set monthly budget</DialogTitle>
                        <DialogDescription>
                            Revenue target and expense budget for one branch and
                            month. Saving replaces the existing budget lines.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitBudget} className="grid gap-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Branch</Label>
                                <Select
                                    value={budgetForm.data.branch_id}
                                    onValueChange={(value) =>
                                        budgetForm.setData('branch_id', value)
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Branch" />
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
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Period</Label>
                                <Input
                                    type="month"
                                    value={budgetForm.data.period}
                                    onChange={(event) =>
                                        budgetForm.setData(
                                            'period',
                                            event.target.value,
                                        )
                                    }
                                />
                            </div>
                        </div>

                        <div className="grid gap-1.5">
                            <Label>Revenue target</Label>
                            <Input
                                type="number"
                                min="0"
                                step="0.01"
                                value={budgetForm.data.revenue_target}
                                onChange={(event) =>
                                    budgetForm.setData(
                                        'revenue_target',
                                        event.target.value,
                                    )
                                }
                                placeholder="0.00"
                            />
                        </div>

                        <div className="grid gap-2">
                            <div className="flex items-center justify-between">
                                <Label>Expense budget lines</Label>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={addBudgetLine}
                                >
                                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                                    Add line
                                </Button>
                            </div>

                            {budgetForm.data.lines.length === 0 && (
                                <p className="rounded-lg border border-dashed border-border px-3 py-3 text-[12px] text-muted-foreground">
                                    Add a line per expense category you want to
                                    track against budget.
                                </p>
                            )}

                            {budgetForm.data.lines.map((line, index) => (
                                <div
                                    key={index}
                                    className="grid grid-cols-[1fr_130px_auto] items-center gap-2"
                                >
                                    <Select
                                        value={line.expense_category_id}
                                        onValueChange={(value) => {
                                            const category =
                                                lookups.expense_categories.find(
                                                    (item) =>
                                                        String(item.id) ===
                                                        value,
                                                );
                                            updateBudgetLine(index, {
                                                expense_category_id: value,
                                                label: category?.name ?? '',
                                            });
                                        }}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Category" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {lookups.expense_categories.map(
                                                (category) => (
                                                    <SelectItem
                                                        key={category.id}
                                                        value={String(
                                                            category.id,
                                                        )}
                                                    >
                                                        {category.name}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                    <Input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={line.amount}
                                        onChange={(event) =>
                                            updateBudgetLine(index, {
                                                amount: event.target.value,
                                            })
                                        }
                                        placeholder="0.00"
                                    />
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        onClick={() => removeBudgetLine(index)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                        </div>

                        <div className="grid gap-1.5">
                            <Label>Notes</Label>
                            <Textarea
                                value={budgetForm.data.notes}
                                onChange={(event) =>
                                    budgetForm.setData(
                                        'notes',
                                        event.target.value,
                                    )
                                }
                                placeholder="Optional context for this budget"
                                rows={2}
                            />
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setBudgetOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={budgetForm.processing}
                            >
                                Save budget
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={billOpen} onOpenChange={setBillOpen}>
                <DialogContent className="sm:max-w-[520px]">
                    <DialogHeader>
                        <DialogTitle>Record supplier bill</DialogTitle>
                        <DialogDescription>
                            Bills feed payables, aging and the cash-out side of
                            the finance pack.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitBill} className="grid gap-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Branch</Label>
                                <Select
                                    value={billForm.data.branch_id}
                                    onValueChange={(value) =>
                                        billForm.setData('branch_id', value)
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Branch" />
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
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Supplier</Label>
                                <Select
                                    value={billForm.data.supplier_id}
                                    onValueChange={(value) =>
                                        billForm.setData('supplier_id', value)
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Supplier" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {lookups.suppliers.map((supplier) => (
                                            <SelectItem
                                                key={supplier.id}
                                                value={String(supplier.id)}
                                            >
                                                {supplier.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid gap-1.5">
                            <Label>Reference</Label>
                            <Input
                                value={billForm.data.reference}
                                onChange={(event) =>
                                    billForm.setData(
                                        'reference',
                                        event.target.value,
                                    )
                                }
                                placeholder="Invoice or delivery note number"
                            />
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Bill date</Label>
                                <Input
                                    type="date"
                                    value={billForm.data.bill_date}
                                    onChange={(event) =>
                                        billForm.setData(
                                            'bill_date',
                                            event.target.value,
                                        )
                                    }
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Due date</Label>
                                <Input
                                    type="date"
                                    value={billForm.data.due_date}
                                    onChange={(event) =>
                                        billForm.setData(
                                            'due_date',
                                            event.target.value,
                                        )
                                    }
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Amount</Label>
                                <Input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={billForm.data.amount}
                                    onChange={(event) =>
                                        billForm.setData(
                                            'amount',
                                            event.target.value,
                                        )
                                    }
                                    placeholder="0.00"
                                />
                            </div>
                        </div>

                        <div className="grid gap-1.5">
                            <Label>Notes</Label>
                            <Textarea
                                value={billForm.data.notes}
                                onChange={(event) =>
                                    billForm.setData(
                                        'notes',
                                        event.target.value,
                                    )
                                }
                                rows={2}
                            />
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setBillOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={billForm.processing}
                            >
                                Record bill
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={payingBill !== null}
                onOpenChange={(open) => !open && setPayingBill(null)}
            >
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle>Pay supplier bill</DialogTitle>
                        <DialogDescription>
                            {payingBill
                                ? `${payingBill.supplier} · ${payingBill.reference} · balance ${formatCurrency(Number(payingBill.balance))}`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitPayment} className="grid gap-3">
                        <div className="grid gap-1.5">
                            <Label>Amount</Label>
                            <Input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={paymentForm.data.amount}
                                onChange={(event) =>
                                    paymentForm.setData(
                                        'amount',
                                        event.target.value,
                                    )
                                }
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Paid on</Label>
                                <Input
                                    type="date"
                                    value={paymentForm.data.paid_on}
                                    onChange={(event) =>
                                        paymentForm.setData(
                                            'paid_on',
                                            event.target.value,
                                        )
                                    }
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Method</Label>
                                <Select
                                    value={paymentForm.data.method}
                                    onValueChange={(value) =>
                                        paymentForm.setData('method', value)
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="bank_transfer">
                                            Bank transfer
                                        </SelectItem>
                                        <SelectItem value="cash">
                                            Cash
                                        </SelectItem>
                                        <SelectItem value="mpesa">
                                            M-PESA
                                        </SelectItem>
                                        <SelectItem value="card">
                                            Card
                                        </SelectItem>
                                        <SelectItem value="cheque">
                                            Cheque
                                        </SelectItem>
                                        <SelectItem value="other">
                                            Other
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Reference</Label>
                            <Input
                                value={paymentForm.data.reference}
                                onChange={(event) =>
                                    paymentForm.setData(
                                        'reference',
                                        event.target.value,
                                    )
                                }
                                placeholder="Optional payment reference"
                            />
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setPayingBill(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={paymentForm.processing}
                            >
                                Record payment
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
