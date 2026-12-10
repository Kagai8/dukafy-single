<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\CustomerDebt;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Stock;
use App\Models\StockTransfer;
use App\Support\CatalogueScope;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class DashboardController extends Controller
{
    public function index(Request $request)
    {
        /** @var \App\Models\User $user */
        $user = Auth::user();
        $days = (int) $request->input('days', 7);

        if (! in_array($days, [7, 30], true)) {
            $days = 7;
        }

        $canSwitchBranches = $user->can('view-all-branches-analytics');
        $branches = $canSwitchBranches
            ? Branch::orderBy('name')->get(['id', 'name'])
            : collect();

        $isGlobal = $user->isGlobal();
        $branchId = $user->branch_id;

        if ($canSwitchBranches) {
            $requestedBranch = $request->input('branch', 'all');

            if ($requestedBranch === 'all' || $requestedBranch === null) {
                $isGlobal = true;
                $branchId = null;
            } elseif ($branches->contains('id', (int) $requestedBranch)) {
                $isGlobal = false;
                $branchId = (int) $requestedBranch;
            }
        }

        return Inertia::render('dashboard', [
            'stats' => $this->buildStats($isGlobal, $branchId),
            'chartData' => $this->buildChartData($isGlobal, $branchId, $days),
            'salesSummary' => $this->buildSalesSummary($isGlobal, $branchId, $days),
            'branchComparison' => $this->buildBranchComparison($isGlobal, $branchId, $days),
            'sparklines' => $this->buildSparklines($isGlobal, $branchId),
            'goal' => [
                'month_to_date' => $this->sumSales(
                    $isGlobal,
                    $branchId,
                    Carbon::now()->startOfMonth(),
                    Carbon::now(),
                ),
            ],
            'lowStockItems' => $this->buildLowStockItems($isGlobal, $branchId),
            'cashUp' => $this->buildCashUp($isGlobal, $branchId),
            'recentPayments' => $this->buildRecentPayments($isGlobal, $branchId),
            'topProducts' => $this->buildTopProducts($isGlobal, $branchId),
            'filters' => ['days' => $days],
            'branches' => $branches,
            'branchFilter' => $canSwitchBranches ? ($isGlobal ? 'all' : $branchId) : null,
            'canSwitchBranches' => $canSwitchBranches,
        ]);
    }

    // ------------------------------------------------------------------
    // YOUR PRIVATE METHODS (UNTOUCHED)
    // ------------------------------------------------------------------

    /**
     * Sellable catalogue entries across the modules the business has switched
     * on. Internal ingredients are stock inputs, not catalogue items.
     */
    private function activeCatalogueCount(): int
    {
        $types = CatalogueScope::sellableTypes();

        if ($types === []) {
            return 0;
        }

        return Product::where('is_active', true)
            ->where('is_ingredient', false)
            ->whereIn('item_type', $types)
            ->count();
    }

    private function buildStats(bool $isGlobal, ?int $branchId): array
    {
        $paymentQuery = Payment::where('status', 'completed')->where('method', '!=', 'credit_limit');
        $stockQuery = Stock::query();
        $transferQuery = StockTransfer::query();

        // Debts carry their own branch now, so POS credit is not dropped the
        // way it was when this filtered only invoice-sourced debts.
        $debtQuery = CustomerDebt::where('status', 'active');
        $payoutQuery = \App\Models\PaymentToCustomer::query();

        if (! $isGlobal && $branchId) {
            $paymentQuery->where('branch_id', $branchId);
            $stockQuery->where('branch_id', $branchId);
            $transferQuery->where('destination_branch_id', $branchId);
            $debtQuery->where('branch_id', $branchId);
            $payoutQuery->where('branch_id', $branchId);
        }

        return [
            'total_branches' => $isGlobal ? Branch::count() : 1,
            'active_products' => $this->activeCatalogueCount(),
            'pending_transfers' => $transferQuery->where('status', 'sent')->count(),
            'low_stock_items' => $stockQuery->whereColumn('current_stock', '<=', 'reorder_level')
                ->where('reorder_level', '>', 0)
                ->count(),
            'today_revenue' => round(
                (float) $paymentQuery->whereDate('payment_date', Carbon::today())->sum('amount')
                - (float) $payoutQuery->whereDate('payment_date', Carbon::today())->sum('amount'),
                2
            ),
            'total_debt' => $debtQuery->sum('balance'),
        ];
    }

    private function buildChartData(bool $isGlobal, ?int $branchId, int $days): array
    {
        $startDate = Carbon::now()->subDays($days - 1)->startOfDay();
        $endDate = Carbon::now()->endOfDay();

        $current = $this->dailySales($isGlobal, $branchId, $startDate, $endDate);

        $chartData = [];

        foreach (CarbonPeriod::create($startDate, $endDate) as $date) {
            $dateString = $date->format('Y-m-d');
            $chartData[] = [
                'date' => $date->format($days === 7 ? 'D' : 'M j'),
                'total' => (float) ($current[$dateString] ?? 0),
            ];
        }

        return $chartData;
    }

    /**
     * @return \Illuminate\Support\Collection<string, float>
     */
    private function dailySales(bool $isGlobal, ?int $branchId, Carbon $start, Carbon $end)
    {
        $query = Sale::whereNotIn('status', ['void', 'cancelled'])
            ->whereBetween('created_at', [$start, $end]);

        if (! $isGlobal && $branchId) {
            $query->where('branch_id', $branchId);
        }

        $sales = $query
            ->selectRaw('DATE(created_at) as date, SUM(total_amount) as total')
            ->groupBy('date')
            ->pluck('total', 'date');

        $returns = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$start->toDateString(), $end->toDateString()]);

        if (! $isGlobal && $branchId) {
            $returns->where('branch_id', $branchId);
        }

        $returned = $returns
            ->selectRaw('DATE(return_date) as date, SUM(total_amount) as total')
            ->groupBy('date')
            ->pluck('total', 'date');

        return $sales->keys()
            ->merge($returned->keys())
            ->unique()
            ->mapWithKeys(fn ($date) => [
                $date => (float) ($sales[$date] ?? 0) - (float) ($returned[$date] ?? 0),
            ]);
    }

    private function buildSparklines(bool $isGlobal, ?int $branchId): array
    {
        $days = 7;
        $start = Carbon::now()->subDays($days - 1)->startOfDay();
        $end = Carbon::now()->endOfDay();

        $paymentQuery = Payment::whereBetween('payment_date', [$start, $end])
            ->where('status', 'completed')
            ->where('method', '!=', 'credit_limit');

        $debtQuery = CustomerDebt::whereBetween('created_at', [$start, $end]);

        if (! $isGlobal && $branchId) {
            $paymentQuery->where('branch_id', $branchId);
            $debtQuery->where('branch_id', $branchId);
        }

        $payments = $paymentQuery
            ->selectRaw('DATE(payment_date) as date, SUM(amount) as total')
            ->groupBy('date')
            ->pluck('total', 'date');

        $debts = $debtQuery
            ->selectRaw('DATE(created_at) as date, SUM(principal_amount) as total')
            ->groupBy('date')
            ->pluck('total', 'date');

        $series = ['revenue' => [], 'debt' => []];

        foreach (CarbonPeriod::create($start, $end) as $date) {
            $key = $date->format('Y-m-d');
            $series['revenue'][] = (float) ($payments[$key] ?? 0);
            $series['debt'][] = (float) ($debts[$key] ?? 0);
        }

        return $series;
    }

    private function buildTopProducts(bool $isGlobal, ?int $branchId): array
    {
        $returnedQty = "(
            SELECT COALESCE(SUM(cri.quantity), 0)
            FROM customer_return_items cri
            JOIN customer_returns cr ON cr.id = cri.customer_return_id
            WHERE cr.status = 'active'
              AND cri.product_id = sale_items.product_id
        )";
        $returnedAmount = "(
            SELECT COALESCE(SUM(cri.amount), 0)
            FROM customer_return_items cri
            JOIN customer_returns cr ON cr.id = cri.customer_return_id
            WHERE cr.status = 'active'
              AND cri.product_id = sale_items.product_id
        )";

        if (! $isGlobal && $branchId) {
            $returnedQty = str_replace(
                'AND cri.product_id = sale_items.product_id',
                'AND cri.product_id = sale_items.product_id AND cr.branch_id = '.(int) $branchId,
                $returnedQty,
            );
            $returnedAmount = str_replace(
                'AND cri.product_id = sale_items.product_id',
                'AND cri.product_id = sale_items.product_id AND cr.branch_id = '.(int) $branchId,
                $returnedAmount,
            );
        }

        $query = DB::table('sale_items')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->leftJoin('products', 'products.id', '=', 'sale_items.product_id')
            ->leftJoin('categories', 'categories.id', '=', 'products.category_id')
            ->whereNotIn('sales.status', ['void', 'cancelled'])
            ->select(
                'products.name',
                'products.sku',
                'categories.name as category',
                DB::raw("SUM(sale_items.quantity) - MAX({$returnedQty}) as qty"),
                DB::raw("SUM(sale_items.total_price) - MAX({$returnedAmount}) as revenue")
            )
            ->groupBy('products.id', 'products.name', 'products.sku', 'categories.name')
            ->havingRaw("SUM(sale_items.quantity) - MAX({$returnedQty}) > 0")
            ->orderByDesc('qty')
            ->limit(5);

        if (! $isGlobal && $branchId) {
            $query->where('sales.branch_id', $branchId);
        }

        return $query->get()->map(function ($item) {
            return [
                'name' => $item->name ?? 'Unknown Item',
                'sku' => $item->sku ?? '-',
                'category' => $item->category ?? 'Uncategorised',
                'qty' => \App\Support\Quantity::normalize($item->qty),
                'revenue' => (float) $item->revenue,
            ];
        })->toArray();
    }

    private function sumSales(bool $isGlobal, ?int $branchId, Carbon $start, Carbon $end): float
    {
        $query = Sale::whereNotIn('status', ['void', 'cancelled'])
            ->whereBetween('created_at', [$start, $end]);

        if (! $isGlobal && $branchId) {
            $query->where('branch_id', $branchId);
        }

        $returns = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$start->toDateString(), $end->toDateString()])
            ->when(! $isGlobal && $branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->sum('total_amount');

        return (float) $query->sum('total_amount') - (float) $returns;
    }

    private function buildSalesSummary(bool $isGlobal, ?int $branchId, int $days): array
    {
        $start = Carbon::now()->subDays($days - 1)->startOfDay();
        $end = Carbon::now();

        $current = $this->sumSales($isGlobal, $branchId, $start, $end);

        $previousEnd = $start->copy()->subSecond();
        $previousStart = $previousEnd->copy()->subDays($days - 1)->startOfDay();
        $previous = $this->sumSales($isGlobal, $branchId, $previousStart, $previousEnd);

        return [
            'current' => $current,
            'change_percent' => $previous > 0
                ? round((($current - $previous) / $previous) * 100, 1)
                : null,
        ];
    }

    private function buildBranchComparison(bool $isGlobal, ?int $branchId, int $days): array
    {
        $start = Carbon::now()->subDays($days - 1)->startOfDay();
        $previousEnd = $start->copy()->subSecond();
        $previousStart = $previousEnd->copy()->subDays($days - 1)->startOfDay();

        $currentQuery = Sale::whereNotIn('status', ['void', 'cancelled'])
            ->whereBetween('created_at', [$start, Carbon::now()]);

        $previousQuery = Sale::whereNotIn('status', ['void', 'cancelled'])
            ->whereBetween('created_at', [$previousStart, $previousEnd]);

        if (! $isGlobal && $branchId) {
            $currentQuery->where('branch_id', $branchId);
            $previousQuery->where('branch_id', $branchId);
        }

        $current = $currentQuery
            ->selectRaw('branch_id, SUM(total_amount) as total')
            ->groupBy('branch_id')
            ->pluck('total', 'branch_id');

        $previous = $previousQuery
            ->selectRaw('branch_id, SUM(total_amount) as total')
            ->groupBy('branch_id')
            ->pluck('total', 'branch_id');

        $currentReturns = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$start->toDateString(), Carbon::now()->toDateString()])
            ->when(! $isGlobal && $branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw('branch_id, SUM(total_amount) as total')
            ->groupBy('branch_id')
            ->pluck('total', 'branch_id');

        $previousReturns = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$previousStart->toDateString(), $previousEnd->toDateString()])
            ->when(! $isGlobal && $branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw('branch_id, SUM(total_amount) as total')
            ->groupBy('branch_id')
            ->pluck('total', 'branch_id');

        $branches = Branch::query()
            ->when(! $isGlobal && $branchId, fn ($q) => $q->where('id', $branchId))
            ->orderBy('name')
            ->get(['id', 'name']);

        $rows = $branches->map(function (Branch $branch) use ($current, $previous, $currentReturns, $previousReturns) {
            $now = (float) ($current[$branch->id] ?? 0) - (float) ($currentReturns[$branch->id] ?? 0);
            $before = (float) ($previous[$branch->id] ?? 0) - (float) ($previousReturns[$branch->id] ?? 0);

            return [
                'name' => $branch->name,
                'total' => $now,
                'change_percent' => $before > 0
                    ? round((($now - $before) / $before) * 100, 1)
                    : null,
            ];
        })->sortByDesc('total')->values()->toArray();

        $max = collect($rows)->max('total') ?: 1;

        return array_map(function ($row) use ($max) {
            $row['share'] = $max > 0 ? round(($row['total'] / $max) * 100) : 0;

            return $row;
        }, $rows);
    }

    private function buildLowStockItems(bool $isGlobal, ?int $branchId): array
    {
        $query = Stock::with(['product:id,name,sku', 'branch:id,name'])
            ->whereColumn('current_stock', '<=', 'reorder_level')
            ->where('reorder_level', '>', 0)
            ->orderBy('current_stock')
            ->limit(5);

        if (! $isGlobal && $branchId) {
            $query->where('branch_id', $branchId);
        }

        return $query->get()->map(function (Stock $stock) {
            return [
                'product_id' => $stock->product_id,
                'branch_id' => $stock->branch_id,
                'name' => $stock->product?->name ?? 'Unknown item',
                'sku' => $stock->product?->sku ?? '—',
                'branch' => $stock->branch?->name,
                'current_stock' => \App\Support\Quantity::normalize($stock->current_stock),
                'reorder_level' => \App\Support\Quantity::normalize($stock->reorder_level),
                'reorder_quantity' => \App\Support\Quantity::normalize($stock->reorder_quantity),
            ];
        })->toArray();
    }

    private function buildCashUp(bool $isGlobal, ?int $branchId): array
    {
        $query = Payment::whereDate('payment_date', Carbon::today())
            ->where('status', 'completed')
            ->where('method', '!=', 'credit_limit');

        if (! $isGlobal && $branchId) {
            $query->where('branch_id', $branchId);
        }

        $rows = $query
            ->selectRaw('method, SUM(amount) as total')
            ->groupBy('method')
            ->pluck('total', 'method');

        // Change and refunds leave the drawer, so they must reduce the method
        // bucket they were paid out from.
        DB::table('payment_to_customers')
            ->whereDate('payment_date', Carbon::today())
            ->when(! $isGlobal && $branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("COALESCE(method, 'cash') as method, SUM(amount) as total")
            ->groupBy('method')
            ->pluck('total', 'method')
            ->each(function ($total, $method) use (&$rows) {
                $rows[$method] = (float) ($rows[$method] ?? 0) - (float) $total;
            });

        $total = (float) $rows->sum();

        $methods = $rows
            ->map(function ($amount, $method) use ($total) {
                return [
                    'method' => $method,
                    'label' => ucfirst(str_replace('_', ' ', (string) $method)),
                    'amount' => (float) $amount,
                    'percent' => $total > 0 ? round(((float) $amount / $total) * 100) : 0,
                ];
            })
            ->sortByDesc('amount')
            ->values()
            ->toArray();

        return ['total' => $total, 'methods' => $methods];
    }

    private function buildRecentPayments(bool $isGlobal, ?int $branchId): array
    {
        $query = Payment::with(['payable'])
            ->where(function ($query) {
                $query->where('status', '!=', 'void')->orWhereNull('status');
            })
            ->latest('payment_date')
            ->latest('id')
            ->take(5);

        if (! $isGlobal && $branchId) {
            $query->where('branch_id', $branchId);
        }

        return $query->get()->map(function (Payment $payment) {
            $payable = $payment->payable;

            $customer = 'Walk-in customer';
            $reference = $payment->transaction_ref;

            if ($payable instanceof Invoice) {
                $customer = $payable->customer?->name ?? $customer;
                $reference = $payable->invoice_number ?? $reference;
            }

            return [
                'customer' => $customer,
                'reference' => $reference ?: '—',
                'time' => $payment->created_at?->isToday()
                    ? 'Today, '.$payment->created_at->format('g:i A')
                    : $payment->created_at?->format('M j, g:i A'),
                'amount' => (float) $payment->amount,
                'method' => ucfirst(str_replace('_', ' ', (string) $payment->method)),
                'status' => ucfirst((string) $payment->status),
            ];
        })->toArray();
    }
}
