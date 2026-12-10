<?php

namespace App\Http\Controllers;

use App\Exports\FinancialReportExport;
use App\Http\Requests\ReportFilterRequest;
use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\CompanySetting;
use App\Models\Customer;
use App\Models\CustomerDebt;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\PosSaleItem;
use App\Models\Product;
use App\Models\SaleItem;
use App\Models\User;
use Barryvdh\DomPDF\Facade\Pdf;
// For change calculation
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class FinancialReportController extends Controller
{
    public function index(ReportFilterRequest $request)
    {
        Log::info('Financial Hub Access', ['user' => Auth::id(), 'params' => $request->all()]);

        $validated = $request->validated();
        $tab = $validated['tab'] ?? 'profit_loss';

        // The shared filter request defaults to the inventory tab; coerce it here.
        if (! in_array($tab, ['profit_loss', 'performance', 'tax_summary', 'payments', 'debt_aging', 'refunds_voids'], true)) {
            $tab = 'profit_loss';
            $validated['tab'] = $tab;
        }
        // perPage may legitimately be -1, which the UI uses to mean "all rows".
        $perPage = isset($validated['perPage']) ? (int) $validated['perPage'] : 10;
        if ($perPage === 0) {
            $perPage = 10;
        }

        try {
            [$query, $sortCol] = $this->buildReportQuery($tab, $validated);
            $sortCol = $this->resolveSortColumn($tab, $validated, $sortCol);
            $direction = ($validated['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';

            $this->applyFinancialFilters($query, $validated, $tab);

            $reportData = ($perPage === -1)
                ? $query->orderBy($sortCol, $direction)->get()
                : $query->orderBy($sortCol, $direction)->paginate($perPage)->withQueryString();

            return Inertia::render('financial-reports/index', [
                'reportData' => $reportData,
                'stats' => $this->calculateFinancialStats($validated),
                'lookups' => $this->getFinancialLookups(),
                'filters' => $validated,
            ]);

        } catch (\Exception $e) {
            Log::error('Financial Report Error', ['msg' => $e->getMessage(), 'trace' => $e->getTraceAsString()]);

            return back()->withErrors(['error' => 'Failed to load report data.']);
        }
    }

    /**
     * Build the base query and sort column for a report tab.
     *
     * @return array{0: \Illuminate\Database\Eloquent\Builder, 1: string}
     */
    private function buildReportQuery(string $tab, array $filters = []): array
    {
        switch ($tab) {
            case 'performance':
                $returned = $this->activeReturnsScope($filters)
                    ->leftJoin('sale_items as invoice_lines', function ($join) {
                        $join->on('invoice_lines.source_item_id', '=', 'customer_return_items.invoice_item_id')
                            ->where('invoice_lines.source_item_type', '=', InvoiceItem::class);
                    })
                    ->leftJoin('sale_items as pos_lines', function ($join) {
                        $join->on('pos_lines.source_item_id', '=', 'customer_return_items.pos_sale_item_id')
                            ->where('pos_lines.source_item_type', '=', PosSaleItem::class);
                    })
                    ->leftJoin('products', 'products.id', '=', 'customer_return_items.product_id')
                    ->selectRaw('customer_return_items.product_id, SUM(customer_return_items.quantity) as qty, SUM(customer_return_items.amount) as amount')
                    ->selectRaw('SUM(customer_return_items.quantity * COALESCE(invoice_lines.unit_cost, pos_lines.unit_cost, products.buying_price, 0)) as cost')
                    ->groupBy('customer_return_items.product_id');

                $query = SaleItem::query()
                    ->join('sales', 'sale_items.sale_id', '=', 'sales.id')
                    ->join('products', 'sale_items.product_id', '=', 'products.id')
                    ->leftJoinSub($returned, 'returned', 'returned.product_id', '=', 'products.id')
                    ->whereNotIn('sales.status', ['returned', 'cancelled'])
                    ->select(
                        'products.name as product_name',
                        'products.sku',
                        DB::raw('SUM(sale_items.quantity) - COALESCE(MAX(returned.qty), 0) as total_qty_sold'),
                        DB::raw('SUM(sale_items.total_price) - COALESCE(MAX(returned.amount), 0) as total_revenue'),
                        DB::raw('SUM((sale_items.unit_price - COALESCE(sale_items.unit_cost, products.buying_price)) * sale_items.quantity) - COALESCE(MAX(returned.amount), 0) + COALESCE(MAX(returned.cost), 0) as total_profit'),
                        DB::raw('CASE WHEN (SUM(sale_items.total_price) - COALESCE(MAX(returned.amount), 0)) > 0 THEN ROUND(((SUM((sale_items.unit_price - COALESCE(sale_items.unit_cost, products.buying_price)) * sale_items.quantity) - COALESCE(MAX(returned.amount), 0) + COALESCE(MAX(returned.cost), 0)) / (SUM(sale_items.total_price) - COALESCE(MAX(returned.amount), 0))) * 100, 2) ELSE 0 END as avg_margin')
                    )
                    ->groupBy('products.id', 'products.name', 'products.sku');
                $sortCol = 'total_qty_sold';
                break;

            case 'tax_summary':
                $query = Invoice::query()
                    ->join('customers', 'invoices.customer_id', '=', 'customers.id')
                    ->select(
                        'invoices.*',
                        'invoices.invoice_number as reference_no',
                        'invoices.total_amount as total_payable',
                        'customers.name as customer_name'
                    );
                $sortCol = 'invoice_date';
                break;

            case 'payments':
                // Only real cash movements belong here; credit settlements are not cash.
                // Change lives in payment_to_customers keyed by the payable, so it is
                // spread pro-rata over the settling rows to keep the column totals exact.
                $changeSub = "COALESCE((SELECT SUM(ptc.amount) FROM payment_to_customers ptc
                    WHERE ptc.type = 'change'
                      AND ((payments.payable_type = 'App\\\\Models\\\\Invoice' AND ptc.invoice_id = payments.payable_id)
                        OR (payments.payable_type = 'App\\\\Models\\\\PosSale' AND ptc.pos_sale_id = payments.payable_id))), 0)";
                $tenderSub = "(SELECT SUM(p2.amount) FROM payments p2
                    WHERE p2.payable_type = payments.payable_type
                      AND p2.payable_id = payments.payable_id
                      AND p2.status = 'completed'
                      AND p2.method <> 'credit_limit')";
                $changeExpr = "ROUND({$changeSub} * payments.amount / NULLIF({$tenderSub}, 0), 2)";

                // payments.amount is already the amount that settled the
                // document; change is a separate cash-out row. Show the tender
                // as settled + change so the columns add up without deducting
                // the change a second time.
                $query = Payment::query()
                    ->join('users', 'payments.user_id', '=', 'users.id')
                    ->where('payments.status', 'completed')
                    ->where('payments.method', '!=', 'credit_limit')
                    ->select(
                        'payments.method as payment_method',
                        'users.name as user_name',
                        DB::raw("payments.amount + {$changeExpr} as amount_tendered"),
                        DB::raw("{$changeExpr} as change_given"),
                        DB::raw('payments.amount as net_amount'),
                        'payments.created_at'
                    );
                $sortCol = 'payments.created_at';
                break;

            case 'debt_aging':
                $query = CustomerDebt::query()
                    ->join('customers', 'customer_debts.customer_id', '=', 'customers.id')
                    ->where('customer_debts.status', 'active')
                    ->where('customer_debts.balance', '>', 0)
                    ->select(
                        'customer_debts.*',
                        'customers.name as customer_name',
                        DB::raw('GREATEST(EXTRACT(DAY FROM (NOW() - COALESCE(customer_debts.due_date, customer_debts.created_at)))::int, 0) as days_overdue')
                    );
                $sortCol = 'customer_debts.due_date';
                break;

            case 'refunds_voids':
                $query = Invoice::query()
                    ->join('users', 'invoices.user_id', '=', 'users.id')
                    ->where(function ($q) {
                        $q->whereNotNull('invoices.voided_at')
                            ->orWhereNotNull('invoices.refunded_at');
                    })
                    ->select(
                        'invoices.invoice_number as reference_no',
                        'users.name as staff_name',
                        'invoices.total_amount as amount',
                        DB::raw("COALESCE(invoices.void_reason, 'Refunded invoice') as reason_note"),
                        DB::raw('COALESCE(invoices.voided_at, invoices.refunded_at) as created_at'),
                        DB::raw("CASE WHEN invoices.voided_at IS NOT NULL THEN 'Void' ELSE 'Refund' END as void_type")
                    );
                $sortCol = 'created_at';
                break;

            case 'profit_loss':
            default:
                $invoiceReturns = $this->activeReturnsScope($filters)
                    ->whereNotNull('customer_return_items.invoice_item_id')
                    ->selectRaw('customer_return_items.invoice_item_id, SUM(customer_return_items.quantity) as qty, SUM(customer_return_items.amount) as amount')
                    ->groupBy('customer_return_items.invoice_item_id');

                $posReturns = $this->activeReturnsScope($filters)
                    ->whereNotNull('customer_return_items.pos_sale_item_id')
                    ->selectRaw('customer_return_items.pos_sale_item_id, SUM(customer_return_items.quantity) as qty, SUM(customer_return_items.amount) as amount')
                    ->groupBy('customer_return_items.pos_sale_item_id');

                $invoiceMorph = InvoiceItem::class;
                $posMorph = PosSaleItem::class;
                $netQty = "(sale_items.quantity
                    - CASE WHEN sale_items.source_item_type = '{$invoiceMorph}' THEN COALESCE(ret_inv.qty, 0) ELSE 0 END
                    - CASE WHEN sale_items.source_item_type = '{$posMorph}' THEN COALESCE(ret_pos.qty, 0) ELSE 0 END)";
                $netAmount = "(sale_items.total_price
                    - CASE WHEN sale_items.source_item_type = '{$invoiceMorph}' THEN COALESCE(ret_inv.amount, 0) ELSE 0 END
                    - CASE WHEN sale_items.source_item_type = '{$posMorph}' THEN COALESCE(ret_pos.amount, 0) ELSE 0 END)";

                $query = SaleItem::query()
                    ->join('sales', 'sale_items.sale_id', '=', 'sales.id')
                    ->join('products', 'sale_items.product_id', '=', 'products.id')
                    ->join('branches', 'sales.branch_id', '=', 'branches.id')
                    ->leftJoinSub($invoiceReturns, 'ret_inv', 'ret_inv.invoice_item_id', '=', 'sale_items.source_item_id')
                    ->leftJoinSub($posReturns, 'ret_pos', 'ret_pos.pos_sale_item_id', '=', 'sale_items.source_item_id')
                    ->whereNotIn('sales.status', ['returned', 'cancelled'])
                    ->select(
                        'sale_items.id',
                        'sale_items.sale_id',
                        'sale_items.product_id',
                        'sale_items.created_at',
                        'products.name as product_name',
                        DB::raw('COALESCE(sale_items.unit_cost, products.buying_price) as unit_cost'),
                        'branches.name as branch_name',
                        'sales.reference_no',
                        'sale_items.price_category',
                        'sale_items.unit_price',
                        DB::raw("{$netQty} as quantity"),
                        DB::raw("{$netAmount} as total_price"),
                        DB::raw("((sale_items.unit_price - COALESCE(sale_items.unit_cost, products.buying_price)) * {$netQty}) as gross_profit")
                    )
                    ->whereRaw("{$netQty} > 0");
                $sortCol = 'sale_items.created_at';
                break;
        }

        return [$query, $sortCol];
    }

    /**
     * Active refunds/credit notes for the report's date, branch and lookups.
     */
    private function activeReturnsScope(array $filters): \Illuminate\Database\Query\Builder
    {
        $returns = DB::table('customer_return_items')
            ->join('customer_returns', 'customer_returns.id', '=', 'customer_return_items.customer_return_id')
            ->where('customer_returns.status', 'active');

        $user = Auth::user();
        $scopedBranch = $user && ! $user->isGlobal() ? $user->branch_id : null;
        $branchFilter = $scopedBranch
            ?? ((! empty($filters['branch_id']) && $filters['branch_id'] !== 'all') ? $filters['branch_id'] : null);

        if ($branchFilter) {
            $returns->where('customer_returns.branch_id', $branchFilter);
        }
        if (! empty($filters['start_date'])) {
            $returns->whereDate('customer_returns.return_date', '>=', $filters['start_date']);
        }
        if (! empty($filters['end_date'])) {
            $returns->whereDate('customer_returns.return_date', '<=', $filters['end_date']);
        }
        if (! empty($filters['product_id'])) {
            $returns->where('customer_return_items.product_id', $filters['product_id']);
        }
        if (! empty($filters['customer_id'])) {
            $returns->where('customer_returns.customer_id', $filters['customer_id']);
        }
        if (! empty($filters['brand_id'])) {
            $returns->whereIn('customer_return_items.product_id', function ($query) use ($filters) {
                $query->select('id')->from('products')->where('brand_id', $filters['brand_id']);
            });
        }

        return $returns;
    }

    /**
     * Map a UI sort key to a whitelisted SQL column for the active tab.
     */
    private function resolveSortColumn(string $tab, array $data, string $default): string
    {
        $sort = $data['sort'] ?? null;

        if (! is_string($sort) || $sort === '') {
            return $default;
        }

        $sortable = [
            'profit_loss' => [
                'sales.reference_no' => 'sales.reference_no',
                'product_name' => 'products.name',
                'price_category' => 'sale_items.price_category',
                'branch_name' => 'branches.name',
                'quantity' => 'quantity',
                'unit_price' => 'sale_items.unit_price',
                'total_price' => 'total_price',
                'gross_profit' => 'gross_profit',
                'created_at' => 'sale_items.created_at',
            ],
            'performance' => [
                'product_name' => 'products.name',
                'sku' => 'products.sku',
                'total_qty_sold' => 'total_qty_sold',
                'total_revenue' => 'total_revenue',
                'total_profit' => 'total_profit',
                'avg_margin' => 'avg_margin',
            ],
            'tax_summary' => [
                'invoice_date' => 'invoices.invoice_date',
                'reference_no' => 'invoices.invoice_number',
                'customer_name' => 'customers.name',
                'sub_total' => 'invoices.sub_total',
                'tax_amount' => 'invoices.tax_amount',
                'total_payable' => 'invoices.total_amount',
            ],
        ];

        return $sortable[$tab][$sort] ?? $default;
    }

    /**
     * Stream the current tab as a downloadable report.
     */
    public function export(ReportFilterRequest $request, string $format)
    {
        $validated = $request->validated();
        $tab = $validated['tab'] ?? 'profit_loss';

        try {
            [$query, $sortCol] = $this->buildReportQuery($tab, $validated);
            $this->applyFinancialFilters($query, $validated, $tab);

            $rows = $query->orderBy($sortCol, 'desc')->limit(5000)->get();
            $filename = 'financial-'.$tab.'-report-'.now()->format('Ymd');

            if ($format === 'pdf') {
                $pdf = Pdf::loadView('reports.financial', [
                    'rows' => $rows,
                    'tab' => $tab,
                    'filters' => $validated,
                    'company' => CompanySetting::where('is_default', true)->first(),
                ])->setPaper('a4', 'landscape');

                return $pdf->download($filename.'.pdf');
            }

            return Excel::download(new FinancialReportExport($rows, $tab), $filename.'.xlsx');

        } catch (\Exception $e) {
            Log::error('Financial Report Export Error', ['msg' => $e->getMessage(), 'tab' => $tab]);

            return back()->with('error', 'Could not export this report: '.$e->getMessage());
        }
    }

    private function applyFinancialFilters($query, array $data, string $tab)
    {
        $table = $query->getModel()->getTable();

        // Branch users are pinned to their own branch even when the filter says "all".
        $user = Auth::user();
        $scopedBranch = $user && ! $user->isGlobal() ? $user->branch_id : null;

        if ($scopedBranch) {
            if (in_array($tab, ['profit_loss', 'performance'], true)) {
                $query->where('sales.branch_id', $scopedBranch);
            } elseif (Schema::hasColumn($table, 'branch_id')) {
                $query->where($table.'.branch_id', $scopedBranch);
            }
        }

        // 🟢 Branch Filter (Sales vs Invoices vs Payments)
        // Every report joins a different base table, so only filter on a column that
        // the current tab actually selects; otherwise the query fails at the DB.
        if (! empty($data['branch_id']) && $data['branch_id'] !== 'all') {
            if (in_array($tab, ['profit_loss', 'performance'], true)) {
                $query->where('sales.branch_id', $data['branch_id']);
            } elseif (Schema::hasColumn($table, 'branch_id')) {
                $query->where($table.'.branch_id', $data['branch_id']);
            }
        }

        // 🟢 Free-text search, scoped to the columns each tab exposes
        if (! empty($data['search'])) {
            $term = '%'.addcslashes($data['search'], '%_\\').'%';

            $query->where(function ($q) use ($tab, $term) {
                switch ($tab) {
                    case 'performance':
                        $q->whereLike('products.name', $term, caseSensitive: false)
                            ->orWhereLike('products.sku', $term, caseSensitive: false);
                        break;
                    case 'tax_summary':
                        $q->whereLike('invoices.invoice_number', $term, caseSensitive: false)
                            ->orWhereLike('customers.name', $term, caseSensitive: false);
                        break;
                    case 'payments':
                        $q->whereLike('users.name', $term, caseSensitive: false)
                            ->orWhereLike('payments.method', $term, caseSensitive: false);
                        break;
                    case 'debt_aging':
                        $q->whereLike('customers.name', $term, caseSensitive: false);
                        break;
                    case 'refunds_voids':
                        $q->whereLike('invoices.invoice_number', $term, caseSensitive: false)
                            ->orWhereLike('users.name', $term, caseSensitive: false);
                        break;
                    default:
                        $q->whereLike('sales.reference_no', $term, caseSensitive: false)
                            ->orWhereLike('products.name', $term, caseSensitive: false);
                }
            });
        }

        // 🟢 Date Range
        $dateField = ($tab === 'tax_summary') ? 'invoice_date' : 'created_at';
        if (Schema::hasColumn($table, $dateField)) {
            if (! empty($data['start_date'])) {
                $query->whereDate($table.'.'.$dateField, '>=', $data['start_date']);
            }
            if (! empty($data['end_date'])) {
                $query->whereDate($table.'.'.$dateField, '<=', $data['end_date']);
            }
        }

        // 🟢 Specific Lookups
        if (! empty($data['product_id']) && Schema::hasColumn($table, 'product_id')) {
            $query->where($table.'.product_id', $data['product_id']);
        }
        if (! empty($data['customer_id']) && Schema::hasColumn($table, 'customer_id')) {
            $query->where($table.'.customer_id', $data['customer_id']);
        }
        if (! empty($data['payment_method']) && Schema::hasColumn($table, 'method')) {
            $query->where($table.'.method', $data['payment_method']);
        }
        if (! empty($data['brand_id']) && method_exists($query->getModel(), 'product')) {
            $query->whereHas('product', fn ($q) => $q->where('brand_id', $data['brand_id']));
        }
    }

    private function calculateFinancialStats(array $filters)
    {
        $tab = $filters['tab'] ?? 'profit_loss';

        // Basic Stats for P&L and Performance
        if (in_array($tab, ['profit_loss', 'performance'])) {
            $q = SaleItem::query()->join('products', 'sale_items.product_id', '=', 'products.id')
                ->whereNotIn('sales.status', ['returned', 'cancelled']);
            // Branch join for filtering
            $q->join('sales', 'sale_items.sale_id', '=', 'sales.id');
            $this->applyFinancialFilters($q, $filters, $tab);

            $returns = $this->activeReturnsScope($filters)
                ->leftJoin('sale_items as invoice_lines', function ($join) {
                    $join->on('invoice_lines.source_item_id', '=', 'customer_return_items.invoice_item_id')
                        ->where('invoice_lines.source_item_type', '=', InvoiceItem::class);
                })
                ->leftJoin('sale_items as pos_lines', function ($join) {
                    $join->on('pos_lines.source_item_id', '=', 'customer_return_items.pos_sale_item_id')
                        ->where('pos_lines.source_item_type', '=', PosSaleItem::class);
                })
                ->leftJoin('products', 'products.id', '=', 'customer_return_items.product_id')
                ->selectRaw('COALESCE(SUM(customer_return_items.amount), 0) as amount')
                ->selectRaw('COALESCE(SUM(customer_return_items.quantity * COALESCE(invoice_lines.unit_cost, pos_lines.unit_cost, products.buying_price, 0)), 0) as cost')
                ->first();

            $revenue = round((float) $q->sum('sale_items.total_price') - (float) ($returns->amount ?? 0), 2);
            $cost = round((float) $q->sum(DB::raw('COALESCE(sale_items.unit_cost, products.buying_price) * sale_items.quantity')) - (float) ($returns->cost ?? 0), 2);

            return [
                'total_revenue' => $revenue,
                'total_cost' => $cost,
                'gross_profit' => round($revenue - $cost, 2),
                'manual_price_sales' => (int) (clone $q)->where('sale_items.price_category', 'manual')->count(),
            ];
        }

        return [];
    }

    private function getFinancialLookups()
    {
        return [
            'branches' => Branch::all(['id', 'name']),
            'customers' => Customer::all(['id', 'name']),
            'users' => User::all(['id', 'name']),
            'brands' => Brand::all(['id', 'name']),
            'categories' => Category::all(['id', 'name']),
            'products' => Product::select('id', 'name', 'sku')->get(),

            // 🟢 These fix the TypeScript 'options' error
            'report_limits' => [
                ['id' => '10', 'name' => 'Top 10'],
                ['id' => '50', 'name' => 'Top 50'],
                ['id' => 'all', 'name' => 'All Products'],
            ],
            'tax_statuses' => [
                ['id' => 'taxable', 'name' => 'Taxable'],
                ['id' => 'exempt', 'name' => 'Exempt'],
            ],
            'payment_methods' => [
                ['id' => 'cash', 'name' => 'Cash'],
                ['id' => 'mpesa', 'name' => 'M-Pesa'],
                ['id' => 'bank', 'name' => 'Bank/Card'],
            ],
            'aging_buckets' => [
                ['id' => 'current', 'name' => '0-30 Days'],
                ['id' => 'overdue', 'name' => '31-60 Days'],
                ['id' => 'critical', 'name' => '60+ Days'],
            ],
            'void_types' => [
                ['id' => 'void', 'name' => 'Voided Invoice'],
                ['id' => 'refund', 'name' => 'Product Refund'],
            ],
        ];
    }
}
