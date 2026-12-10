<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ExpenseController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $isGlobal = $user->isGlobal();

        $search = $request->input('search');
        $categoryId = $request->integer('category') ?: null;
        $branchId = $isGlobal
            ? ($request->integer('branch') ?: null)
            : $user->branch_id;
        $dateFrom = $this->dateFilter($request->input('dateFrom'));
        $dateTo = $this->dateFilter($request->input('dateTo'));
        $perPage = (int) ($request->input('perPage', 10));

        $query = Expense::query()
            ->with([
                'category:id,name',
                'branch:id,name,code',
                'user:id,name',
            ])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->when($categoryId, fn ($q) => $q->where('expense_category_id', $categoryId))
            ->when($dateFrom, fn ($q) => $q->whereDate('expense_date', '>=', $dateFrom))
            ->when($dateTo, fn ($q) => $q->whereDate('expense_date', '<=', $dateTo))
            ->when($search, function ($q, $search) {
                $q->where(function ($inner) use ($search) {
                    $inner->where('reference', 'ilike', "%{$search}%")
                        ->orWhere('payee', 'ilike', "%{$search}%")
                        ->orWhere('payment_reference', 'ilike', "%{$search}%")
                        ->orWhere('notes', 'ilike', "%{$search}%")
                        ->orWhereHas('category', fn ($c) => $c->where('name', 'ilike', "%{$search}%"));
                });
            })
            ->orderByDesc('expense_date')
            ->orderByDesc('id');

        $filteredCount = (clone $query)->count();
        $totalCount = Expense::query()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->count();

        $expenses = $query
            ->paginate($perPage === -1 ? max($filteredCount, 1) : min(max($perPage, 1), 100))
            ->withQueryString();

        $monthStart = Carbon::now()->startOfMonth();
        $monthEnd = Carbon::now()->endOfMonth();
        $lastMonthStart = Carbon::now()->subMonthNoOverflow()->startOfMonth();
        $lastMonthEnd = Carbon::now()->subMonthNoOverflow()->endOfMonth();

        $baseStats = fn () => Expense::query()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));

        $thisMonth = (float) $baseStats()
            ->whereBetween('expense_date', [$monthStart, $monthEnd])
            ->sum('amount');
        $lastMonth = (float) $baseStats()
            ->whereBetween('expense_date', [$lastMonthStart, $lastMonthEnd])
            ->sum('amount');
        $today = (float) $baseStats()
            ->whereDate('expense_date', Carbon::today())
            ->sum('amount');

        $topCategory = $baseStats()
            ->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->whereBetween('expenses.expense_date', [$monthStart->toDateString(), $monthEnd->toDateString()])
            ->selectRaw('expense_categories.name as name, SUM(expenses.amount) as total')
            ->groupBy('expense_categories.id', 'expense_categories.name')
            ->orderByDesc('total')
            ->first();

        $categories = ExpenseCategory::query()
            ->withCount('expenses')
            ->orderBy('name')
            ->get()
            ->map(fn (ExpenseCategory $category) => [
                'id' => $category->id,
                'name' => $category->name,
                'slug' => $category->slug,
                'description' => $category->description,
                'is_active' => $category->is_active,
                'expenses_count' => $category->expenses_count,
            ]);

        return Inertia::render('expenses/index', [
            'expenses' => $expenses,
            'categories' => $categories,
            'branches' => $isGlobal
                ? Branch::orderBy('name')->get(['id', 'name', 'code'])
                : [],
            'stats' => [
                'this_month' => round($thisMonth, 2),
                'last_month' => round($lastMonth, 2),
                'change_percent' => $lastMonth > 0
                    ? round((($thisMonth - $lastMonth) / $lastMonth) * 100, 1)
                    : null,
                'today' => round($today, 2),
                'this_month_entries' => $baseStats()
                    ->whereBetween('expense_date', [$monthStart, $monthEnd])
                    ->count(),
                'top_category' => $topCategory
                    ? ['name' => $topCategory->name, 'total' => round((float) $topCategory->total, 2)]
                    : null,
            ],
            'filters' => [
                'search' => $search,
                'category' => $categoryId,
                'branch' => $branchId,
                'dateFrom' => $dateFrom,
                'dateTo' => $dateTo,
                'perPage' => $perPage,
            ],
            'counts' => [
                'total' => $totalCount,
                'filtered' => $filteredCount,
            ],
            'can' => [
                'manage' => $user->can('manage-expenses'),
            ],
            'methods' => Expense::METHODS,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request);

        $expense = DB::transaction(function () use ($request, $data) {
            return Expense::create([
                'branch_id' => $this->branchId($request, $data),
                'expense_category_id' => $data['expense_category_id'],
                'expense_date' => $data['expense_date'],
                'payee' => $data['payee'] ?? null,
                'payment_method' => $data['payment_method'],
                'payment_reference' => $data['payment_reference'] ?? null,
                'amount' => $data['amount'],
                'notes' => $data['notes'] ?? null,
            ]);
        });

        return back()->with(
            'success',
            'Expense '.$expense->reference.' recorded — '.$this->amount($expense->amount).'.'
        );
    }

    public function update(Request $request, Expense $expense): RedirectResponse
    {
        $this->guardAutoExpense($expense);

        $data = $this->validated($request, $expense);

        $expense->update([
            'branch_id' => $this->branchId($request, $data, $expense),
            'expense_category_id' => $data['expense_category_id'],
            'expense_date' => $data['expense_date'],
            'payee' => $data['payee'] ?? null,
            'payment_method' => $data['payment_method'],
            'payment_reference' => $data['payment_reference'] ?? null,
            'amount' => $data['amount'],
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Expense '.$expense->reference.' updated.');
    }

    public function destroy(Expense $expense): RedirectResponse
    {
        $this->guardAutoExpense($expense);

        $expense->delete();

        return back()->with('success', 'Expense '.$expense->reference.' removed.');
    }

    public function bulkDestroy(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer'],
        ]);

        $expenses = Expense::query()
            ->whereIn('id', array_unique($data['ids']))
            ->get();

        $removed = 0;
        $skipped = 0;

        foreach ($expenses as $expense) {
            if ($expense->isAuto()) {
                $skipped++;

                continue;
            }

            $expense->delete();
            $removed++;
        }

        if ($removed === 0) {
            return back()->with('error', 'No expenses were removed. Auto expenses can only be changed from their source record.');
        }

        $message = $removed.' expense'.($removed === 1 ? '' : 's').' removed.';

        if ($skipped > 0) {
            $message .= ' '.$skipped.' auto expense'.($skipped === 1 ? ' was' : 's were').' left — update the source record instead.';
        }

        return back()->with('success', $message);
    }

    /**
     * Auto rows mirror a fuel entry, purchase order or transfer. Editing them
     * here would drift from the source, so the source record is the control.
     */
    private function guardAutoExpense(Expense $expense): void
    {
        if (! $expense->isAuto()) {
            return;
        }

        throw ValidationException::withMessages([
            'expense' => 'This expense is generated from '.$expense->sourceLabel().'. Update that record instead.',
        ]);
    }

    public function storeCategory(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('expense_categories', 'name')],
            'description' => ['nullable', 'string', 'max:255'],
            'is_active' => ['boolean'],
        ]);

        ExpenseCategory::create([
            'name' => $data['name'],
            'slug' => $this->uniqueSlug($data['name']),
            'description' => $data['description'] ?? null,
            'is_active' => $data['is_active'] ?? true,
        ]);

        return back()->with('success', $data['name'].' added to expense categories.');
    }

    public function updateCategory(Request $request, ExpenseCategory $expenseCategory): RedirectResponse
    {
        $data = $request->validate([
            'name' => [
                'required',
                'string',
                'max:80',
                Rule::unique('expense_categories', 'name')->ignore($expenseCategory->id),
            ],
            'description' => ['nullable', 'string', 'max:255'],
            'is_active' => ['boolean'],
        ]);

        $expenseCategory->update([
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'is_active' => $data['is_active'] ?? $expenseCategory->is_active,
        ]);

        return back()->with('success', $expenseCategory->name.' updated.');
    }

    public function destroyCategory(ExpenseCategory $expenseCategory): RedirectResponse
    {
        $used = $expenseCategory->expenses()->withTrashed()->count();

        if ($used > 0) {
            return back()->with(
                'error',
                $expenseCategory->name.' is used by '.$used.' expense'.($used === 1 ? '' : 's').'. Deactivate it instead of deleting.'
            );
        }

        $name = $expenseCategory->name;
        $expenseCategory->delete();

        return back()->with('success', $name.' removed from expense categories.');
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request, ?Expense $expense = null): array
    {
        $data = $request->validate([
            'expense_category_id' => ['required', 'integer', Rule::exists('expense_categories', 'id')],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')],
            'expense_date' => ['required', 'date', 'before_or_equal:today'],
            'payee' => ['nullable', 'string', 'max:120'],
            'payment_method' => ['required', Rule::in(Expense::METHODS)],
            'payment_reference' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999.99'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if ((int) ($expense?->expense_category_id ?? 0) !== (int) $data['expense_category_id']
            && ! ExpenseCategory::whereKey($data['expense_category_id'])->where('is_active', true)->exists()) {
            throw ValidationException::withMessages([
                'expense_category_id' => 'That category is inactive. Choose an active category or reactivate it first.',
            ]);
        }

        return $data;
    }

    private function branchId(Request $request, array $data, ?Expense $expense = null): int
    {
        $user = $request->user();

        if (! $user->isGlobal()) {
            return (int) $user->branch_id;
        }

        $branchId = (int) ($data['branch_id'] ?? $expense?->branch_id ?? 0);

        if ($branchId <= 0) {
            throw ValidationException::withMessages([
                'branch_id' => 'Choose the branch this expense belongs to.',
            ]);
        }

        return $branchId;
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'expense-category';
        $slug = $base;
        $counter = 2;

        while (ExpenseCategory::where('slug', $slug)->exists()) {
            $slug = $base.'-'.$counter;
            $counter++;
        }

        return $slug;
    }

    private function dateFilter(mixed $value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return Carbon::parse($value)->toDateString();
        } catch (\Throwable) {
            return null;
        }
    }

    private function amount(float|string $amount): string
    {
        return 'KES '.number_format((float) $amount, 2);
    }
}
