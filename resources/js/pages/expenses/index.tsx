/* eslint-disable @typescript-eslint/no-explicit-any */
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { BulkBar } from '@/components/module/bulk-bar';
import {
    FilterDrawer,
    type FilterField,
    type FilterValues,
} from '@/components/module/filter-drawer';
import { ModuleToolbar } from '@/components/module/module-toolbar';
import { RowActions } from '@/components/module/row-actions';
import { PageHeader } from '@/components/page-header';
import { RecordSheet } from '@/components/record-sheet';
import SimpleModalForm, {
    type FieldProps,
} from '@/components/simple-custom-modal-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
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
import Pagination from '@/components/ui/pagination';
import { Switch } from '@/components/ui/switch';
import AppLayout from '@/layouts/app-layout';
import { formatCurrency, formatDate } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Building2,
    CalendarDays,
    Eye,
    Layers,
    Pencil,
    Plus,
    ReceiptText,
    Tags,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Expenses', href: '/expenses' },
];

interface ExpenseCategory {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    is_active: boolean;
    expenses_count: number;
}

interface ExpenseRow {
    id: number;
    reference: string;
    expense_date: string;
    payee: string | null;
    payment_method: string;
    payment_reference: string | null;
    amount: string | number;
    notes: string | null;
    is_auto: boolean;
    source_label: string | null;
    category: { id: number; name: string } | null;
    branch: { id: number; name: string; code: string } | null;
    user: { id: number; name: string } | null;
}

interface PaginationLink {
    active: boolean;
    label: string;
    url: string | null;
}

interface ExpensePagination {
    data: ExpenseRow[];
    links: PaginationLink[];
    from: number;
    to: number;
    total: number;
}

interface ExpenseIndexProps {
    expenses: ExpensePagination;
    categories: ExpenseCategory[];
    branches: { id: number; name: string; code: string }[];
    stats: {
        this_month: number;
        last_month: number;
        change_percent: number | null;
        today: number;
        this_month_entries: number;
        top_category: { name: string; total: number } | null;
    };
    filters: {
        search: string | null;
        category: number | null;
        branch: number | null;
        dateFrom: string | null;
        dateTo: string | null;
        perPage: number;
    };
    counts: { total: number; filtered: number };
    can: { manage: boolean };
    methods: string[];
}

interface PageProps {
    [key: string]: any;
    flash?: { success?: string; error?: string; warning?: string };
}

const methodLabels: Record<string, string> = {
    cash: 'Cash',
    mpesa: 'M-Pesa',
    card: 'Card',
    bank_transfer: 'Bank transfer',
    other: 'Other',
};

const todayString = () => new Date().toLocaleDateString('en-CA');

const dateOnly = (value: string | null | undefined) =>
    value ? String(value).slice(0, 10) : '';

export default function ExpensesIndex({
    expenses,
    categories,
    branches,
    stats,
    filters,
    counts,
    can,
    methods,
}: ExpenseIndexProps) {
    const { flash } = usePage<PageProps>().props;
    const isGlobalView = branches.length > 0;

    const [showFilters, setShowFilters] = useState(false);
    const [editing, setEditing] = useState<ExpenseRow | null>(null);
    const [viewing, setViewing] = useState<ExpenseRow | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [deleting, setDeleting] = useState<ExpenseRow | null>(null);
    const [deleteProcessing, setDeleteProcessing] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [bulkProcessing, setBulkProcessing] = useState(false);

    const [categoriesOpen, setCategoriesOpen] = useState(false);
    const [categoryEditing, setCategoryEditing] =
        useState<ExpenseCategory | null>(null);
    const [categorySaving, setCategorySaving] = useState(false);
    const [categoryErrors, setCategoryErrors] = useState<
        Record<string, string>
    >({});
    const [categoryToDelete, setCategoryToDelete] =
        useState<ExpenseCategory | null>(null);
    const [categoryDeleteProcessing, setCategoryDeleteProcessing] =
        useState(false);
    const [categoryDraft, setCategoryDraft] = useState({
        name: '',
        description: '',
        is_active: true,
    });

    const expenseForm = useForm({
        expense_category_id: '',
        branch_id: filters.branch ? String(filters.branch) : '',
        expense_date: todayString(),
        payee: '',
        payment_method: 'cash',
        payment_reference: '',
        amount: '',
        notes: '',
    });

    const filterForm = useForm({
        search: filters.search ?? '',
        perPage: String(filters.perPage || 10),
        category: filters.category ? String(filters.category) : '',
        branch: filters.branch ? String(filters.branch) : '',
        dateFrom: filters.dateFrom ?? '',
        dateTo: filters.dateTo ?? '',
    });

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
        if (flash?.warning) toast.warning(flash.warning);
    }, [flash?.success, flash?.error, flash?.warning]);

    const buildQuery = (overrides: Record<string, string> = {}) => {
        const merged = { ...filterForm.data, ...overrides };
        const query: Record<string, string> = {};

        (
            [
                'search',
                'perPage',
                'category',
                'branch',
                'dateFrom',
                'dateTo',
            ] as const
        ).forEach((key) => {
            if (merged[key]) query[key] = merged[key];
        });

        return query;
    };

    const navigate = (overrides: Record<string, string> = {}) => {
        setSelected([]);
        router.get(route('expenses.index'), buildQuery(overrides), {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const handleReset = () => {
        filterForm.setData({
            search: '',
            perPage: filterForm.data.perPage,
            category: '',
            branch: '',
            dateFrom: '',
            dateTo: '',
        });
        router.get(
            route('expenses.index'),
            {},
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const activeFilterCount =
        (filterForm.data.category ? 1 : 0) +
        (filterForm.data.branch ? 1 : 0) +
        (filterForm.data.dateFrom || filterForm.data.dateTo ? 1 : 0);

    const filterFields: FilterField[] = [
        {
            type: 'select',
            key: 'category',
            label: 'Category',
            placeholder: 'All categories',
            options: [
                { label: 'All categories', value: '' },
                ...categories.map((category) => ({
                    label: category.is_active
                        ? category.name
                        : `${category.name} (inactive)`,
                    value: String(category.id),
                })),
            ],
        },
        ...(isGlobalView
            ? ([
                  {
                      type: 'select',
                      key: 'branch',
                      label: 'Branch',
                      placeholder: 'All branches',
                      options: [
                          { label: 'All branches', value: '' },
                          ...branches.map((branch) => ({
                              label: `${branch.name} (${branch.code})`,
                              value: String(branch.id),
                          })),
                      ],
                  },
              ] as FilterField[])
            : []),
        {
            type: 'date-range',
            label: 'Spent between',
            fromKey: 'dateFrom',
            toKey: 'dateTo',
        },
    ];

    const filterValues: FilterValues = {
        category: filterForm.data.category,
        branch: filterForm.data.branch,
        dateFrom: filterForm.data.dateFrom,
        dateTo: filterForm.data.dateTo,
    };

    const applyFilters = (values: FilterValues) => {
        filterForm.setData({
            ...filterForm.data,
            category: values.category ?? '',
            branch: values.branch ?? '',
            dateFrom: values.dateFrom ?? '',
            dateTo: values.dateTo ?? '',
        });
        setShowFilters(false);
        navigate({
            category: values.category ?? '',
            branch: values.branch ?? '',
            dateFrom: values.dateFrom ?? '',
            dateTo: values.dateTo ?? '',
        });
    };

    const clearFilters = () => {
        filterForm.setData({
            ...filterForm.data,
            category: '',
            branch: '',
            dateFrom: '',
            dateTo: '',
        });
        navigate({ category: '', branch: '', dateFrom: '', dateTo: '' });
    };

    const openCreate = () => {
        setEditing(null);
        expenseForm.reset();
        expenseForm.clearErrors();
        expenseForm.setData('expense_date', todayString());
        expenseForm.setData(
            'branch_id',
            filters.branch ? String(filters.branch) : '',
        );
        expenseForm.setData('payment_method', 'cash');
        setFormOpen(true);
    };

    const openEdit = (expense: ExpenseRow) => {
        setEditing(expense);
        expenseForm.clearErrors();
        expenseForm.setData({
            expense_category_id: expense.category
                ? String(expense.category.id)
                : '',
            branch_id: expense.branch ? String(expense.branch.id) : '',
            expense_date: dateOnly(expense.expense_date),
            payee: expense.payee ?? '',
            payment_method: expense.payment_method,
            payment_reference: expense.payment_reference ?? '',
            amount: String(expense.amount),
            notes: expense.notes ?? '',
        });
        setFormOpen(true);
    };

    const closeForm = () => {
        setFormOpen(false);
        setEditing(null);
        expenseForm.reset();
        expenseForm.clearErrors();
    };

    const submitExpense = (event: React.FormEvent) => {
        event.preventDefault();

        const options = {
            preserveScroll: true,
            onSuccess: () => closeForm(),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save this expense.',
                ),
        };

        if (editing) {
            expenseForm.put(route('expenses.update', editing.id), options);
        } else {
            expenseForm.post(route('expenses.store'), options);
        }
    };

    const confirmDelete = () => {
        if (!deleting) return;

        router.delete(route('expenses.destroy', deleting.id), {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setDeleteProcessing(true),
            onFinish: () => setDeleteProcessing(false),
            onSuccess: () => setDeleting(null),
            onError: (errors: Record<string, string>) =>
                toast.error(
                    Object.values(errors)[0] ??
                        'Could not remove this expense.',
                ),
        });
    };

    const selectableIds = expenses.data
        .filter((expense) => !expense.is_auto)
        .map((expense) => expense.id);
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
            route('expenses.bulk-delete'),
            { ids: selected },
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
                            'Could not delete the selected expenses.',
                    ),
            },
        );
    };

    const selectableCategories = categories.filter(
        (category) =>
            category.is_active || editing?.category?.id === category.id,
    );

    const expenseFields: FieldProps[] = [
        {
            id: 'expense-category',
            key: 'expense-category',
            name: 'expense_category_id',
            label: 'Category',
            type: 'single-select',
            placeholder: 'Pick a category',
            options: selectableCategories.map((category) => ({
                value: String(category.id),
                label: category.is_active
                    ? category.name
                    : `${category.name} (inactive)`,
            })),
        },
        {
            id: 'expense-amount',
            key: 'expense-amount',
            name: 'amount',
            label: 'Amount (KES)',
            type: 'number',
            step: '0.01',
            min: 0.01,
            placeholder: '0.00',
        },
        {
            id: 'expense-date',
            key: 'expense-date',
            name: 'expense_date',
            label: 'Date spent',
            type: 'date',
            hint: 'Cannot be in the future.',
        },
        {
            id: 'expense-method',
            key: 'expense-method',
            name: 'payment_method',
            label: 'Paid via',
            type: 'single-select',
            options: methods.map((method) => ({
                value: method,
                label: methodLabels[method] ?? method,
            })),
        },
        {
            id: 'expense-payee',
            key: 'expense-payee',
            name: 'payee',
            label: 'Payee or vendor',
            type: 'text',
            placeholder: 'e.g. Shell, landlord, payroll',
            colSpan: 2,
        },
        ...(isGlobalView
            ? ([
                  {
                      id: 'expense-branch',
                      key: 'expense-branch',
                      name: 'branch_id',
                      label: 'Branch',
                      type: 'single-select',
                      options: branches.map((branch) => ({
                          value: String(branch.id),
                          label: `${branch.name} (${branch.code})`,
                      })),
                      colSpan: 2,
                  },
              ] as FieldProps[])
            : []),
        {
            id: 'expense-payment-reference',
            key: 'expense-payment-reference',
            name: 'payment_reference',
            label: 'Payment reference',
            type: 'text',
            placeholder: 'M-Pesa code, cheque or card slip',
            hint: 'Optional — useful when reconciling a bank or wallet line.',
            colSpan: 2,
        },
        {
            id: 'expense-notes',
            key: 'expense-notes',
            name: 'notes',
            label: 'Notes',
            type: 'textarea',
            placeholder: 'What was this money spent on?',
            colSpan: 2,
        },
    ];

    const resetCategoryDraft = () => {
        setCategoryEditing(null);
        setCategoryErrors({});
        setCategoryDraft({ name: '', description: '', is_active: true });
    };

    const editCategory = (category: ExpenseCategory) => {
        setCategoryEditing(category);
        setCategoryErrors({});
        setCategoryDraft({
            name: category.name,
            description: category.description ?? '',
            is_active: category.is_active,
        });
    };

    const saveCategory = () => {
        const payload = {
            name: categoryDraft.name.trim(),
            description: categoryDraft.description.trim() || null,
            is_active: categoryDraft.is_active,
        };

        const options = {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setCategorySaving(true),
            onFinish: () => setCategorySaving(false),
            onSuccess: () => resetCategoryDraft(),
            onError: (errors: Record<string, string>) => {
                setCategoryErrors(errors);
                toast.error(
                    Object.values(errors)[0] ?? 'Could not save this category.',
                );
            },
        };

        if (categoryEditing) {
            router.put(
                route('expenses.categories.update', categoryEditing.id),
                payload,
                options,
            );
        } else {
            router.post(route('expenses.categories.store'), payload, options);
        }
    };

    const toggleCategory = (category: ExpenseCategory) => {
        router.put(
            route('expenses.categories.update', category.id),
            {
                name: category.name,
                description: category.description,
                is_active: !category.is_active,
            },
            {
                preserveScroll: true,
                preserveState: true,
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not change this category.',
                    ),
            },
        );
    };

    const confirmCategoryDelete = () => {
        if (!categoryToDelete) return;

        router.delete(
            route('expenses.categories.destroy', categoryToDelete.id),
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setCategoryDeleteProcessing(true),
                onFinish: () => setCategoryDeleteProcessing(false),
                onSuccess: () => {
                    setCategoryToDelete(null);
                },
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not delete this category.',
                    ),
            },
        );
    };

    const changePercent = stats.change_percent;
    const changeHint =
        changePercent === null
            ? 'No spend last month to compare'
            : `${changePercent > 0 ? '+' : ''}${changePercent}% vs last month`;

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Expenses" />

            <div className="flex h-full min-w-0 flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Expenses"
                    eyebrow="Spending"
                    count={counts.total}
                    crumbs={breadcrumbs}
                    description="Fuel, rent, wages, repairs and other money that leaves the business — recorded once so reports can tell the whole story."
                    actions={
                        <>
                            {can.manage && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9 gap-1.5 rounded-[10px] px-3 text-[12.5px]"
                                    onClick={() => {
                                        resetCategoryDraft();
                                        setCategoriesOpen(true);
                                    }}
                                >
                                    <Tags className="h-3.5 w-3.5" />
                                    Categories
                                </Button>
                            )}
                            {can.manage && (
                                <Button
                                    type="button"
                                    className="h-9 gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-semibold"
                                    onClick={openCreate}
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Record expense
                                </Button>
                            )}
                        </>
                    }
                />

                <StatStrip>
                    <StatCard
                        label="This month"
                        value={formatCurrency(stats.this_month)}
                        hint={changeHint}
                        icon={Wallet}
                        tone={
                            changePercent !== null && changePercent > 0
                                ? 'danger'
                                : 'primary'
                        }
                    />
                    <StatCard
                        label="Today"
                        value={formatCurrency(stats.today)}
                        hint={`${stats.this_month_entries} entr${
                            stats.this_month_entries === 1 ? 'y' : 'ies'
                        } this month`}
                        icon={CalendarDays}
                        tone={stats.today > 0 ? 'warning' : 'neutral'}
                    />
                    <StatCard
                        label="Top category"
                        value={stats.top_category?.name ?? '—'}
                        hint={
                            stats.top_category
                                ? formatCurrency(stats.top_category.total)
                                : 'Nothing recorded this month'
                        }
                        icon={Layers}
                        tone="info"
                    />
                    <StatCard
                        label="Recorded"
                        value={counts.total.toLocaleString()}
                        hint={
                            counts.filtered !== counts.total
                                ? `${counts.filtered} match your filters`
                                : 'All expenses on record'
                        }
                        icon={ReceiptText}
                        tone="neutral"
                    />
                </StatStrip>

                <ModuleToolbar
                    search={filterForm.data.search}
                    onSearchChange={(value) => {
                        filterForm.setData('search', value);
                        navigate({ search: value });
                    }}
                    searchPlaceholder="Search reference, payee, category or notes…"
                    onClear={handleReset}
                    activeFilterCount={activeFilterCount}
                    onOpenFilters={() => setShowFilters(true)}
                />

                <FilterDrawer
                    open={showFilters}
                    onOpenChange={setShowFilters}
                    title="Filter expenses"
                    description="Narrow the register by category, branch or the date the money was spent."
                    fields={filterFields}
                    value={filterValues}
                    onApply={applyFilters}
                    onClear={clearFilters}
                />

                <section className="overflow-hidden card-surface">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                        <div>
                            <h2 className="text-sm font-semibold text-foreground">
                                Expense register
                            </h2>
                            <p className="text-[11.5px] text-muted-foreground">
                                Newest spending first. Amounts are what left the
                                business, not what was budgeted.
                            </p>
                        </div>
                        <Badge variant="outline" className="text-[10.5px]">
                            {counts.filtered} shown
                        </Badge>
                    </div>

                    {can.manage && selected.length > 0 && (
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

                    {expenses.data.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-primary">
                                <ReceiptText className="h-5 w-5" />
                            </span>
                            <p className="text-[13px] font-semibold text-foreground">
                                {activeFilterCount > 0 || filters.search
                                    ? 'No expenses match these filters'
                                    : 'No expenses recorded yet'}
                            </p>
                            <p className="max-w-sm text-[11.5px] leading-relaxed text-muted-foreground">
                                {activeFilterCount > 0 || filters.search
                                    ? 'Widen the date range, clear the filters or search for a different payee.'
                                    : 'Record fuel, rent, salaries or repairs as they happen — the monthly totals build themselves.'}
                            </p>
                            {activeFilterCount > 0 || filters.search ? (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="mt-1 h-8 rounded-[9px] px-3 text-[12px]"
                                    onClick={handleReset}
                                >
                                    Clear filters
                                </Button>
                            ) : (
                                can.manage && (
                                    <Button
                                        type="button"
                                        className="mt-1 h-8 gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold"
                                        onClick={openCreate}
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Record first expense
                                    </Button>
                                )
                            )}
                        </div>
                    ) : (
                        <>
                            <table className="hidden w-full text-[12.5px] md:table">
                                <thead>
                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                        {can.manage && (
                                            <th className="w-10 px-4 py-2">
                                                <Checkbox
                                                    checked={allSelected}
                                                    onCheckedChange={(value) =>
                                                        toggleAll(
                                                            value === true,
                                                        )
                                                    }
                                                    aria-label="Select all expenses"
                                                />
                                            </th>
                                        )}
                                        <th className="px-4 py-2 font-semibold">
                                            Date
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Expense
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Category
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Paid via
                                        </th>
                                        {isGlobalView && (
                                            <th className="px-3 py-2 font-semibold">
                                                Branch
                                            </th>
                                        )}
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Amount
                                        </th>
                                        <th className="px-4 py-2 text-right font-semibold">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {expenses.data.map((expense) => (
                                        <tr
                                            key={expense.id}
                                            onClick={() => setViewing(expense)}
                                            className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/30"
                                        >
                                            {can.manage && (
                                                <td
                                                    className="w-10 px-4 py-2.5"
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                >
                                                    <Checkbox
                                                        checked={selected.includes(
                                                            expense.id,
                                                        )}
                                                        disabled={
                                                            expense.is_auto
                                                        }
                                                        onCheckedChange={(
                                                            value,
                                                        ) =>
                                                            toggleRow(
                                                                expense.id,
                                                                value === true,
                                                            )
                                                        }
                                                        aria-label={`Select ${expense.reference}`}
                                                    />
                                                </td>
                                            )}
                                            <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                                                {formatDate(
                                                    dateOnly(
                                                        expense.expense_date,
                                                    ),
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="flex items-center gap-1.5 font-medium text-foreground">
                                                    {expense.payee || '—'}
                                                    {expense.is_auto && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-primary/30 text-[9.5px] text-primary"
                                                        >
                                                            Auto
                                                        </Badge>
                                                    )}
                                                </p>
                                                <p className="font-mono text-[10.5px] text-muted-foreground">
                                                    {expense.reference}
                                                    {expense.payment_reference
                                                        ? ` · Ref ${expense.payment_reference}`
                                                        : ''}
                                                    {expense.user
                                                        ? ` · ${expense.user.name}`
                                                        : ''}
                                                    {expense.is_auto &&
                                                    expense.source_label
                                                        ? ` · ${expense.source_label}`
                                                        : ''}
                                                </p>
                                                {expense.notes && (
                                                    <p className="mt-0.5 max-w-[260px] truncate text-[10.5px] text-muted-foreground">
                                                        {expense.notes}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[10px]"
                                                >
                                                    {expense.category?.name ??
                                                        'Uncategorised'}
                                                </Badge>
                                            </td>
                                            <td className="px-3 py-2.5 text-muted-foreground">
                                                {methodLabels[
                                                    expense.payment_method
                                                ] ?? expense.payment_method}
                                            </td>
                                            {isGlobalView && (
                                                <td className="px-3 py-2.5 text-muted-foreground">
                                                    {expense.branch
                                                        ? `${expense.branch.name} (${expense.branch.code})`
                                                        : '—'}
                                                </td>
                                            )}
                                            <td className="px-3 py-2.5 text-right font-semibold text-foreground tabular-nums">
                                                {formatCurrency(expense.amount)}
                                            </td>
                                            <td
                                                className="px-4 py-2.5"
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                <div className="flex justify-end">
                                                    <RowActions
                                                        label={`Actions for ${expense.reference}`}
                                                        actions={[
                                                            {
                                                                key: 'view',
                                                                label: 'View details',
                                                                icon: Eye,
                                                                onSelect: () =>
                                                                    setViewing(
                                                                        expense,
                                                                    ),
                                                            },
                                                            ...(!expense.is_auto &&
                                                            can.manage
                                                                ? [
                                                                      {
                                                                          key: 'edit',
                                                                          label: 'Edit expense',
                                                                          icon: Pencil,
                                                                          onSelect:
                                                                              () =>
                                                                                  openEdit(
                                                                                      expense,
                                                                                  ),
                                                                      },
                                                                      {
                                                                          key: 'delete',
                                                                          label: 'Delete expense',
                                                                          icon: Trash2,
                                                                          destructive: true,
                                                                          onSelect:
                                                                              () =>
                                                                                  setDeleting(
                                                                                      expense,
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
                                {expenses.data.map((expense) => (
                                    <div
                                        key={expense.id}
                                        onClick={() => setViewing(expense)}
                                        className="flex cursor-pointer items-start justify-between gap-2 px-4 py-3 transition-colors hover:bg-secondary/30"
                                    >
                                        {can.manage && (
                                            <span
                                                className="pt-0.5"
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                <Checkbox
                                                    checked={selected.includes(
                                                        expense.id,
                                                    )}
                                                    disabled={expense.is_auto}
                                                    onCheckedChange={(value) =>
                                                        toggleRow(
                                                            expense.id,
                                                            value === true,
                                                        )
                                                    }
                                                    aria-label={`Select ${expense.reference}`}
                                                />
                                            </span>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-[12.5px] font-medium text-foreground">
                                                {expense.payee ||
                                                    expense.category?.name ||
                                                    expense.reference}
                                            </p>
                                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                                                {formatDate(
                                                    dateOnly(
                                                        expense.expense_date,
                                                    ),
                                                )}
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[10px]"
                                                >
                                                    {expense.category?.name ??
                                                        'Uncategorised'}
                                                </Badge>
                                                {methodLabels[
                                                    expense.payment_method
                                                ] ?? expense.payment_method}
                                                {isGlobalView && expense.branch
                                                    ? ` · ${expense.branch.name}`
                                                    : ''}
                                                {expense.is_auto && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-primary/30 text-[9.5px] text-primary"
                                                    >
                                                        Auto
                                                    </Badge>
                                                )}
                                            </p>
                                            <p className="font-mono text-[10px] text-muted-foreground">
                                                {expense.reference}
                                                {expense.payment_reference
                                                    ? ` · Ref ${expense.payment_reference}`
                                                    : ''}
                                                {expense.user
                                                    ? ` · ${expense.user.name}`
                                                    : ''}
                                                {expense.is_auto &&
                                                expense.source_label
                                                    ? ` · ${expense.source_label}`
                                                    : ''}
                                            </p>
                                        </div>
                                        <div
                                            className="flex shrink-0 items-center gap-1"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <span className="text-[12.5px] font-semibold text-foreground tabular-nums">
                                                {formatCurrency(expense.amount)}
                                            </span>
                                            <RowActions
                                                label={`Actions for ${expense.reference}`}
                                                actions={[
                                                    {
                                                        key: 'view',
                                                        label: 'View details',
                                                        icon: Eye,
                                                        onSelect: () =>
                                                            setViewing(expense),
                                                    },
                                                    ...(!expense.is_auto &&
                                                    can.manage
                                                        ? [
                                                              {
                                                                  key: 'edit',
                                                                  label: 'Edit expense',
                                                                  icon: Pencil,
                                                                  onSelect:
                                                                      () =>
                                                                          openEdit(
                                                                              expense,
                                                                          ),
                                                              },
                                                              {
                                                                  key: 'delete',
                                                                  label: 'Delete expense',
                                                                  icon: Trash2,
                                                                  destructive: true,
                                                                  onSelect:
                                                                      () =>
                                                                          setDeleting(
                                                                              expense,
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

                            <div className="border-t border-border">
                                <Pagination
                                    products={expenses}
                                    perPage={filterForm.data.perPage}
                                    onPerPageChange={(value) => {
                                        filterForm.setData('perPage', value);
                                        navigate({ perPage: value });
                                    }}
                                    totalCount={counts.total}
                                    filteredCount={counts.filtered}
                                    search={filterForm.data.search}
                                    embedded
                                />
                            </div>
                        </>
                    )}
                </section>
            </div>

            <SimpleModalForm
                title={editing ? 'Update expense' : 'Record expense'}
                description="Money leaving the business. Choose the category, when it was spent and how it was paid."
                fields={expenseFields}
                buttons={[
                    {
                        key: 'cancel',
                        type: 'button',
                        label: 'Cancel',
                        variant: 'outline',
                    },
                    {
                        key: 'submit',
                        type: 'submit',
                        label: editing ? 'Save changes' : 'Record expense',
                        variant: 'default',
                    },
                ]}
                data={expenseForm.data}
                setData={(name: string, value: any) =>
                    expenseForm.setData(name as any, value)
                }
                processing={expenseForm.processing}
                handleSubmit={submitExpense}
                errors={expenseForm.errors}
                open={formOpen}
                onOpenChange={(open: boolean) => {
                    if (!open) closeForm();
                    else setFormOpen(true);
                }}
                mode={editing ? 'edit' : 'create'}
                layout="split"
                identityIcon={ReceiptText}
                entityLabel="Expense"
                identityMeta={editing?.reference}
                identityCaption={
                    editing
                        ? `${editing.category?.name ?? 'Uncategorised'} · ${formatCurrency(editing.amount)}`
                        : 'A single cash-out that reports can group by category.'
                }
            />

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open: boolean) => !open && setDeleting(null)}
                title="Remove this expense?"
                description={
                    deleting ? (
                        <>
                            {deleting.reference} (
                            {formatCurrency(deleting.amount)}) will be removed
                            from the register and from spend reports. This
                            cannot be undone.
                        </>
                    ) : (
                        ''
                    )
                }
                confirmLabel="Remove expense"
                processing={deleteProcessing}
                onConfirm={confirmDelete}
            />

            <ConfirmDialog
                open={bulkConfirm}
                onOpenChange={setBulkConfirm}
                title={`Delete ${selected.length} expense${selected.length === 1 ? '' : 's'}?`}
                description="Manual expenses will be removed from the register and from spend reports. Auto expenses stay because they belong to a fuel, purchase or transfer record."
                confirmLabel="Delete selected"
                processing={bulkProcessing}
                onConfirm={confirmBulkDelete}
            />

            <Dialog
                open={viewing !== null}
                onOpenChange={(open: boolean) => !open && setViewing(null)}
            >
                <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-[640px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <ReceiptText className="h-4 w-4 text-primary" />
                            Expense details
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Everything recorded about this cash-out, including
                            who captured it and where it came from.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        {viewing && (
                            <RecordSheet
                                reference={viewing.reference}
                                status={viewing.is_auto ? 'Auto' : 'Manual'}
                                tone={viewing.is_auto ? 'info' : 'neutral'}
                                amount={Number(viewing.amount)}
                                amountCaption="Amount spent"
                                partyLabel="Payee"
                                partyName={
                                    viewing.payee ||
                                    viewing.category?.name ||
                                    'Uncategorised'
                                }
                                partyIcon={ReceiptText}
                                contextLabel="Branch"
                                contextValue={
                                    viewing.branch
                                        ? `${viewing.branch.name} (${viewing.branch.code})`
                                        : undefined
                                }
                                contextIcon={Building2}
                                meta={[
                                    {
                                        icon: CalendarDays,
                                        label: 'Date spent',
                                        value: formatDate(
                                            dateOnly(viewing.expense_date),
                                        ),
                                    },
                                    {
                                        icon: Tags,
                                        label: 'Category',
                                        value:
                                            viewing.category?.name ??
                                            'Uncategorised',
                                    },
                                    {
                                        icon: Wallet,
                                        label: 'Paid via',
                                        value:
                                            methodLabels[
                                                viewing.payment_method
                                            ] ?? viewing.payment_method,
                                    },
                                ]}
                                facts={[
                                    {
                                        label: 'Payment reference',
                                        value: viewing.payment_reference || '—',
                                    },
                                    {
                                        label: 'Recorded by',
                                        value: viewing.user?.name ?? '—',
                                    },
                                    ...(viewing.is_auto
                                        ? [
                                              {
                                                  label: 'Source',
                                                  value:
                                                      viewing.source_label ??
                                                      'System record',
                                              },
                                          ]
                                        : []),
                                ]}
                                note={viewing.notes}
                            />
                        )}
                    </div>

                    <DialogFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        {viewing && !viewing.is_auto && can.manage && (
                            <Button
                                variant="outline"
                                onClick={() => {
                                    const expense = viewing;
                                    setViewing(null);
                                    openEdit(expense);
                                }}
                            >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            onClick={() => setViewing(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={categoriesOpen}
                onOpenChange={(open: boolean) => {
                    setCategoriesOpen(open);
                    if (!open) resetCategoryDraft();
                }}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[700px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="flex items-center gap-2 text-[15px]">
                            <Tags className="h-4 w-4 text-primary" />
                            Expense categories
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Group spending so reports can compare fuel, rent,
                            wages and repairs. Categories already used by an
                            expense cannot be deleted — deactivate them instead.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[66vh] overflow-y-auto">
                        <div className="grid gap-3 border-b border-border bg-muted/30 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
                            <div className="grid gap-1.5">
                                <Label className="text-[11px]">Name</Label>
                                <Input
                                    className="h-9 text-[12.5px]"
                                    value={categoryDraft.name}
                                    onChange={(event) =>
                                        setCategoryDraft({
                                            ...categoryDraft,
                                            name: event.target.value,
                                        })
                                    }
                                    placeholder="e.g. Security"
                                />
                                {categoryErrors.name && (
                                    <p className="text-[10.5px] text-destructive">
                                        {categoryErrors.name}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1.5">
                                <Label className="text-[11px]">
                                    Description (optional)
                                </Label>
                                <Input
                                    className="h-9 text-[12.5px]"
                                    value={categoryDraft.description}
                                    onChange={(event) =>
                                        setCategoryDraft({
                                            ...categoryDraft,
                                            description: event.target.value,
                                        })
                                    }
                                    placeholder="What belongs here"
                                />
                                {categoryErrors.description && (
                                    <p className="text-[10.5px] text-destructive">
                                        {categoryErrors.description}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-end gap-1.5">
                                <Button
                                    type="button"
                                    className="h-9 gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold"
                                    onClick={saveCategory}
                                    disabled={
                                        categorySaving ||
                                        categoryDraft.name.trim() === ''
                                    }
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    {categoryEditing ? 'Save' : 'Add'}
                                </Button>
                                {categoryEditing && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-9 rounded-[9px] px-3 text-[12px]"
                                        onClick={resetCategoryDraft}
                                        disabled={categorySaving}
                                    >
                                        Cancel
                                    </Button>
                                )}
                            </div>
                        </div>

                        <table className="w-full text-[12.5px]">
                            <thead>
                                <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                    <th className="px-5 py-2 font-semibold">
                                        Category
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Expenses
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                        Active
                                    </th>
                                    <th className="px-5 py-2 text-right font-semibold">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {categories.map((category) => (
                                    <tr
                                        key={category.id}
                                        className="border-b border-border/60 last:border-0"
                                    >
                                        <td className="px-5 py-2.5">
                                            <p className="font-medium text-foreground">
                                                {category.name}
                                            </p>
                                            {category.description && (
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {category.description}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">
                                            {category.expenses_count}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <Switch
                                                    checked={category.is_active}
                                                    onCheckedChange={() =>
                                                        toggleCategory(category)
                                                    }
                                                    aria-label={`Toggle ${category.name}`}
                                                />
                                                <span className="text-[10.5px] text-muted-foreground">
                                                    {category.is_active
                                                        ? 'Active'
                                                        : 'Inactive'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-5 py-2.5">
                                            <div className="flex justify-end gap-0.5">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 rounded-[7px] text-muted-foreground hover:bg-secondary hover:text-primary"
                                                    aria-label={`Edit ${category.name}`}
                                                    onClick={() =>
                                                        editCategory(category)
                                                    }
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 rounded-[7px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                                    aria-label={`Delete ${category.name}`}
                                                    onClick={() =>
                                                        setCategoryToDelete(
                                                            category,
                                                        )
                                                    }
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-[9px] px-4 text-[12.5px]"
                            onClick={() => setCategoriesOpen(false)}
                        >
                            Done
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={categoryToDelete !== null}
                onOpenChange={(open: boolean) =>
                    !open && setCategoryToDelete(null)
                }
                title="Delete this category?"
                description={
                    categoryToDelete
                        ? `"${categoryToDelete.name}" will be removed from the category list. If any expense uses it, the system will ask you to deactivate it instead.`
                        : ''
                }
                confirmLabel="Delete category"
                processing={categoryDeleteProcessing}
                onConfirm={confirmCategoryDelete}
            />
        </AppLayout>
    );
}
