<?php

namespace App\Http\Controllers;

use App\Exports\ReportsWorkbook;
use App\Models\Branch;
use App\Models\Budget;
use App\Models\ExpenseCategory;
use App\Models\InvoiceItem;
use App\Models\PosSaleItem;
use App\Models\StockValueSnapshot;
use App\Models\Supplier;
use App\Models\SupplierBill;
use App\Models\SupplierBillPayment;
use App\Models\WarrantyClaim;
use App\Support\StockLedger;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class ReportsController extends Controller
{
    private const SECTIONS = [
        'monthly_close' => 'Monthly close',
        'finance' => 'Finance',
        'sales' => 'Sales',
        'purchasing' => 'Purchasing',
        'inventory' => 'Inventory',
        'assets' => 'Warranty & assets',
        'operations' => 'Operations',
        'governance' => 'Governance',
    ];

    private const BUCKETS = ['Current', '1-30 days', '31-60 days', '61-90 days', 'Over 90 days'];

    public function index(Request $request)
    {
        $validated = $request->validate([
            'section' => ['nullable', 'string', Rule::in(array_keys(self::SECTIONS))],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'branch' => ['nullable', 'string'],
        ]);

        $section = $validated['section'] ?? 'monthly_close';
        [$start, $end] = $this->resolvePeriod($validated['from'] ?? null, $validated['to'] ?? null);
        $branchId = $this->resolveBranch($request, $validated['branch'] ?? 'all');

        return Inertia::render('reports/index', [
            'sections' => collect(self::SECTIONS)->map(fn ($label, $id) => ['id' => $id, 'label' => $label])->values(),
            'section' => $section,
            'payload' => $this->payload($section, $start, $end, $branchId),
            'filters' => [
                'from' => $start->toDateString(),
                'to' => $end->toDateString(),
                'branch' => $branchId ?? 'all',
            ],
            'branches' => $this->visibleBranches($request),
            'lookups' => [
                'expense_categories' => ExpenseCategory::where('is_active', true)->orderBy('name')->get(['id', 'name']),
                'suppliers' => Supplier::orderBy('name')->get(['id', 'name']),
            ],
            'can' => [
                'export' => (bool) $request->user()?->can('export-reports'),
                'budgets' => (bool) $request->user()?->can('manage-budgets'),
                'bills' => (bool) $request->user()?->can('manage-supplier-bills'),
            ],
        ]);
    }

    public function export(Request $request)
    {
        $validated = $request->validate([
            'section' => ['nullable', 'string', Rule::in(array_keys(self::SECTIONS))],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'branch' => ['nullable', 'string'],
            'format' => ['required', 'string', Rule::in(['pdf', 'excel'])],
        ]);

        $section = $validated['section'] ?? 'monthly_close';
        [$start, $end] = $this->resolvePeriod($validated['from'] ?? null, $validated['to'] ?? null);
        $branchId = $this->resolveBranch($request, $validated['branch'] ?? 'all');
        $payload = $this->payload($section, $start, $end, $branchId);

        $slug = str_replace('_', '-', $section);
        $filename = "reports-{$slug}-{$start->format('Ymd')}-{$end->format('Ymd')}";

        if ($validated['format'] === 'excel') {
            return Excel::download(new ReportsWorkbook($payload), $filename.'.xlsx');
        }

        $branch = $branchId ? Branch::find($branchId) : null;

        $pdf = Pdf::loadView('reports.module', [
            'payload' => $payload,
            'branch' => $branch,
            'period' => $payload['period_label'],
        ])->setPaper('a4', 'landscape');

        return $pdf->download($filename.'.pdf');
    }

    public function storeBudget(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => ['required', 'exists:branches,id'],
            'period' => ['required', 'date_format:Y-m'],
            'revenue_target' => ['required', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
            'lines' => ['nullable', 'array'],
            'lines.*.expense_category_id' => ['nullable', 'exists:expense_categories,id'],
            'lines.*.label' => ['nullable', 'string', 'max:80'],
            'lines.*.amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        $budget = Budget::updateOrCreate(
            ['branch_id' => $validated['branch_id'], 'period' => $validated['period']],
            ['revenue_target' => $validated['revenue_target'], 'notes' => $validated['notes'] ?? null]
        );

        $lines = collect($validated['lines'] ?? [])
            ->filter(fn ($line) => (float) ($line['amount'] ?? 0) > 0)
            ->map(function ($line) {
                $label = trim((string) ($line['label'] ?? ''));

                if ($label === '' && ! empty($line['expense_category_id'])) {
                    $label = ExpenseCategory::find($line['expense_category_id'])?->name ?? 'Expense';
                }

                return [
                    'expense_category_id' => $line['expense_category_id'] ?? null,
                    'label' => $label !== '' ? $label : 'Expense',
                    'amount' => round((float) $line['amount'], 2),
                ];
            })
            ->values()
            ->all();

        $budget->lines()->delete();
        if ($lines !== []) {
            $budget->lines()->createMany($lines);
        }

        return back()->with('success', 'Budget saved for '.$validated['period'].'.');
    }

    public function storeSupplierBill(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => ['required', 'exists:branches,id'],
            'supplier_id' => ['required', 'exists:suppliers,id'],
            'reference' => ['required', 'string', 'max:60'],
            'bill_date' => ['required', 'date'],
            'due_date' => ['nullable', 'date', 'after_or_equal:bill_date'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        SupplierBill::create([
            'branch_id' => $validated['branch_id'],
            'supplier_id' => $validated['supplier_id'],
            'user_id' => $request->user()?->id,
            'reference' => $validated['reference'],
            'bill_date' => $validated['bill_date'],
            'due_date' => $validated['due_date'] ?? null,
            'amount' => round((float) $validated['amount'], 2),
            'paid_amount' => 0,
            'status' => SupplierBill::STATUS_UNPAID,
            'notes' => $validated['notes'] ?? null,
        ]);

        return back()->with('success', 'Supplier bill recorded.');
    }

    public function storeSupplierBillPayment(Request $request, SupplierBill $bill)
    {
        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'paid_on' => ['required', 'date'],
            'method' => ['required', 'string', Rule::in(['cash', 'bank_transfer', 'mpesa', 'card', 'cheque', 'other'])],
            'reference' => ['nullable', 'string', 'max:80'],
        ]);

        $amount = round((float) $validated['amount'], 2);

        if ($amount > $bill->balance() + 0.009) {
            return back()->withErrors(['amount' => 'Payment exceeds the outstanding balance of '.number_format($bill->balance(), 2).'.']);
        }

        SupplierBillPayment::create([
            'supplier_bill_id' => $bill->id,
            'branch_id' => $bill->branch_id,
            'user_id' => $request->user()?->id,
            'amount' => $amount,
            'paid_on' => $validated['paid_on'],
            'method' => $validated['method'],
            'reference' => $validated['reference'] ?? null,
        ]);

        $bill->recalculate();

        return back()->with('success', 'Supplier payment recorded.');
    }

    // -----------------------------------------------------------------
    // Payload assembly
    // -----------------------------------------------------------------

    private function payload(string $section, Carbon $start, Carbon $end, ?int $branchId): array
    {
        $builders = [
            'monthly_close' => 'monthlyClose',
            'finance' => 'financeSection',
            'sales' => 'salesSection',
            'purchasing' => 'purchasingSection',
            'inventory' => 'inventorySection',
            'assets' => 'assetsSection',
            'operations' => 'operationsSection',
            'governance' => 'governanceSection',
        ];

        $data = $this->{$builders[$section]}($start, $end, $branchId);

        return array_merge([
            'section' => $section,
            'title' => self::SECTIONS[$section],
            'from' => $start->toDateString(),
            'to' => $end->toDateString(),
            'period_label' => $this->periodLabel($start, $end),
            'branch_id' => $branchId,
            'cards' => [],
            'tables' => [],
            'notes' => [],
        ], $data);
    }

    private function monthlyClose(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $pnl = $this->profitAndLoss($start, $end, $branchId);
        $expenses = $this->expenseSummary($start, $end, $branchId);
        $ar = $this->agedReceivables($branchId);
        $ap = $this->agedPayables($branchId);
        $valuation = $this->valuationSummary($end, $branchId);
        $budget = $this->budgetComparison($start, $end, $branchId, $pnl, $expenses);
        $tax = $this->taxSummary($start, $end, $branchId);

        $movement = $this->stockMovement($start, $end, $branchId);
        $variances = $this->countVariances($start, $end, $branchId);

        $margin = $pnl['revenue'] > 0 ? round($pnl['gross'] / $pnl['revenue'] * 100, 1) : 0;

        return [
            'cards' => [
                ['label' => 'Revenue', 'value' => $pnl['revenue'], 'format' => 'money', 'hint' => 'Net of returns'],
                ['label' => 'Gross profit', 'value' => $pnl['gross'], 'format' => 'money', 'hint' => $margin.'% margin'],
                ['label' => 'Operating expenses', 'value' => $pnl['opex'], 'format' => 'money', 'hint' => 'Recorded spend'],
                ['label' => 'Warranty replacements', 'value' => $pnl['warranty'], 'format' => 'money', 'hint' => 'Stock issued free under claim'],
                ['label' => 'Net profit', 'value' => $pnl['net'], 'format' => 'money', 'hint' => $pnl['net'] >= 0 ? 'Surplus' : 'Loss'],
                ['label' => 'Stock at cost', 'value' => $valuation['current_value'], 'format' => 'money', 'hint' => number_format($valuation['current_qty'], 2).' units'],
                ['label' => 'Receivables', 'value' => $ar['total'], 'format' => 'money', 'hint' => 'Active customer debt'],
                ['label' => 'Payables', 'value' => $ap['total'], 'format' => 'money', 'hint' => 'Unpaid supplier bills'],
                ['label' => 'Tax on sales', 'value' => $tax['total_tax'], 'format' => 'money', 'hint' => 'Output tax for the month'],
            ],
            'tables' => [
                $this->table('pnl_trend', 'Profit and loss — trailing 12 months', [
                    ['key' => 'month', 'label' => 'Month'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'cogs', 'label' => 'COGS', 'format' => 'money'],
                    ['key' => 'gross', 'label' => 'Gross', 'format' => 'money'],
                    ['key' => 'opex', 'label' => 'Opex', 'format' => 'money'],
                    ['key' => 'warranty', 'label' => 'Warranty', 'format' => 'money'],
                    ['key' => 'net', 'label' => 'Net', 'format' => 'money'],
                ], $this->pnlTrend($end->format('Y-m'), $branchId)),
                $this->table('expenses', 'Operating expenses by category', [
                    ['key' => 'category', 'label' => 'Category'],
                    ['key' => 'entries', 'label' => 'Entries', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Amount', 'format' => 'money'],
                ], $expenses['rows']),
                $this->table('budget', 'Budget vs actual', [
                    ['key' => 'line', 'label' => 'Line'],
                    ['key' => 'budget', 'label' => 'Budget', 'format' => 'money'],
                    ['key' => 'actual', 'label' => 'Actual', 'format' => 'money'],
                    ['key' => 'variance', 'label' => 'Variance', 'format' => 'money'],
                    ['key' => 'usage', 'label' => 'Used %', 'format' => 'percent'],
                ], $budget['rows']),
                $this->table('ar_aging', 'Receivables aging', [
                    ['key' => 'bucket', 'label' => 'Bucket'],
                    ['key' => 'customers', 'label' => 'Customers', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Balance', 'format' => 'money'],
                ], $ar['rows']),
                $this->table('ap_aging', 'Payables aging', [
                    ['key' => 'bucket', 'label' => 'Bucket'],
                    ['key' => 'suppliers', 'label' => 'Suppliers', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Balance', 'format' => 'money'],
                ], $ap['rows']),
                $this->table('tax', 'Tax summary', [
                    ['key' => 'tax_class', 'label' => 'Tax class'],
                    ['key' => 'rate', 'label' => 'Rate', 'format' => 'percent'],
                    ['key' => 'taxable', 'label' => 'Taxable sales', 'format' => 'money'],
                    ['key' => 'tax', 'label' => 'Tax', 'format' => 'money'],
                ], $tax['rows']),
                $this->table('valuation', 'Stock valuation by branch', [
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'quantity', 'label' => 'Units', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'At cost', 'format' => 'money'],
                    ['key' => 'snapshot', 'label' => 'Month-end snapshot', 'format' => 'money'],
                ], $valuation['rows']),
                $this->table('movement', 'Stock movement by type', [
                    ['key' => 'movement', 'label' => 'Movement'],
                    ['key' => 'in_qty', 'label' => 'In', 'format' => 'number'],
                    ['key' => 'out_qty', 'label' => 'Out', 'format' => 'number'],
                    ['key' => 'net_qty', 'label' => 'Net', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value impact', 'format' => 'money'],
                ], $movement),
                $this->table('variances', 'Cycle count variances', [
                    ['key' => 'reference', 'label' => 'Count'],
                    ['key' => 'posted_at', 'label' => 'Posted', 'format' => 'date'],
                    ['key' => 'lines', 'label' => 'Lines', 'format' => 'number'],
                    ['key' => 'variance_qty', 'label' => 'Variance qty', 'format' => 'number'],
                    ['key' => 'variance_value', 'label' => 'Value', 'format' => 'money'],
                ], $variances),
            ],
            'notes' => [
                'Revenue is net of active customer returns in the period. COGS uses the cost snapshot captured on each sale line.',
                'Warranty replacements leave stock at cost without a sale, so that cost is deducted after gross profit and is never counted as revenue.',
                'Payables come from supplier bills you record; purchase orders are commitments and are excluded until billed.',
            ],
        ];
    }

    private function financeSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $cash = $this->cashMovement($start, $end, $branchId);
        $expenses = $this->expenseSummary($start, $end, $branchId);
        $ar = $this->agedReceivables($branchId);
        $ap = $this->agedPayables($branchId);
        $daily = $this->dailyClose($start, $end, $branchId);
        $discounts = $this->discountUsage($start, $end, $branchId);
        $drawer = $this->drawerSummary($start, $end, $branchId);
        $warrantyCost = $this->warrantyCost($start, $end, $branchId);
        $warrantyClaims = $this->warrantyReplacements($start, $end, $branchId);

        return [
            'cards' => [
                ['label' => 'Cash in', 'value' => $cash['in'], 'format' => 'money', 'hint' => 'Completed tenders'],
                ['label' => 'Cash out', 'value' => $cash['out'], 'format' => 'money', 'hint' => 'Expenses and bills paid'],
                ['label' => 'Net movement', 'value' => $cash['net'], 'format' => 'money', 'hint' => 'In minus out'],
                ['label' => 'Receivables', 'value' => $ar['total'], 'format' => 'money', 'hint' => 'Customer debt'],
                ['label' => 'Payables', 'value' => $ap['total'], 'format' => 'money', 'hint' => 'Supplier bills'],
                ['label' => 'Warranty replacements', 'value' => $warrantyCost, 'format' => 'money', 'hint' => 'Stock cost issued free under claim'],
                ['label' => 'POS cash variance', 'value' => $daily['variance'], 'format' => 'money', 'hint' => $daily['shortages'].' short sessions'],
            ],
            'tables' => [
                $this->table('cash_movement', 'Cash movement by method', [
                    ['key' => 'method', 'label' => 'Method'],
                    ['key' => 'in', 'label' => 'In', 'format' => 'money'],
                    ['key' => 'out', 'label' => 'Out', 'format' => 'money'],
                    ['key' => 'net', 'label' => 'Net', 'format' => 'money'],
                ], $cash['rows']),
                $this->table('expenses', 'Expenses by category', [
                    ['key' => 'category', 'label' => 'Category'],
                    ['key' => 'entries', 'label' => 'Entries', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Amount', 'format' => 'money'],
                ], $expenses['rows']),
                $this->table('daily_close', 'Daily close', [
                    ['key' => 'date', 'label' => 'Date'],
                    ['key' => 'sessions', 'label' => 'Sessions', 'format' => 'number'],
                    ['key' => 'opening', 'label' => 'Opening cash', 'format' => 'money'],
                    ['key' => 'closing', 'label' => 'Closing cash', 'format' => 'money'],
                    ['key' => 'difference', 'label' => 'Difference', 'format' => 'money'],
                ], $daily['rows']),
                $this->table('ar_aging', 'Receivables aging', [
                    ['key' => 'bucket', 'label' => 'Bucket'],
                    ['key' => 'customers', 'label' => 'Customers', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Balance', 'format' => 'money'],
                ], $ar['rows']),
                $this->table('ap_aging', 'Payables aging', [
                    ['key' => 'bucket', 'label' => 'Bucket'],
                    ['key' => 'suppliers', 'label' => 'Suppliers', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Balance', 'format' => 'money'],
                ], $ap['rows']),
                $this->table('discounts', 'Discount usage', [
                    ['key' => 'discount', 'label' => 'Discount'],
                    ['key' => 'uses', 'label' => 'Uses', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Value given', 'format' => 'money'],
                ], $discounts['rows']),
                $this->table('drawer', 'Cash drawer opens', [
                    ['key' => 'result', 'label' => 'Result'],
                    ['key' => 'opens', 'label' => 'Opens', 'format' => 'number'],
                ], $drawer['rows']),
                $this->table('warranty_replacements', 'Warranty replacements issued', [
                    ['key' => 'claim', 'label' => 'Claim'],
                    ['key' => 'date', 'label' => 'Date', 'format' => 'date'],
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'replaced_serial', 'label' => 'Unit out'],
                    ['key' => 'issued_serial', 'label' => 'Unit in'],
                    ['key' => 'cost', 'label' => 'Cost', 'format' => 'money'],
                ], $warrantyClaims),
            ],
            'notes' => [
                'Cash in excludes credit-limit tenders. Cash out combines the expense register and payments against supplier bills.',
                'Warranty replacement cost is the buying price of the unit issued free. It never appears as revenue and no customer payment is expected.',
            ],
        ];
    }

    private function salesSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $byCashier = $this->salesBy('users.name', 'sales.user_id', $start, $end, $branchId, 'users');
        $byHour = $this->salesByHour($start, $end, $branchId);
        $byCategory = $this->salesByDimension('categories.name', 'products.category_id', 'categories', $start, $end, $branchId);
        $byBrand = $this->salesByDimension('brands.name', 'products.brand_id', 'brands', $start, $end, $branchId);
        $topCustomers = $this->topCustomers($start, $end, $branchId);
        $quotations = $this->quotationConversion($start, $end, $branchId);
        $branches = $this->branchComparison($start, $end);
        $returns = $this->returnsByReason($start, $end, $branchId);
        $pnl = $this->profitAndLoss($start, $end, $branchId);
        $orders = $this->salesQuery($start, $end, $branchId)->count();

        return [
            'cards' => [
                ['label' => 'Revenue', 'value' => $pnl['revenue'], 'format' => 'money', 'hint' => 'Net of returns'],
                ['label' => 'Gross profit', 'value' => $pnl['gross'], 'format' => 'money', 'hint' => 'Revenue minus COGS'],
                ['label' => 'Transactions', 'value' => $orders, 'format' => 'number', 'hint' => 'Completed sales'],
                ['label' => 'Average basket', 'value' => $orders > 0 ? round($pnl['revenue'] / $orders, 2) : 0, 'format' => 'money', 'hint' => 'Revenue per sale'],
                ['label' => 'Returns value', 'value' => $pnl['returns'], 'format' => 'money', 'hint' => 'Active returns in month'],
            ],
            'tables' => [
                $this->table('by_cashier', 'Revenue by cashier', [
                    ['key' => 'name', 'label' => 'Cashier'],
                    ['key' => 'sales', 'label' => 'Sales', 'format' => 'number'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'average', 'label' => 'Average', 'format' => 'money'],
                ], $byCashier),
                $this->table('by_hour', 'Revenue by hour', [
                    ['key' => 'hour', 'label' => 'Hour'],
                    ['key' => 'sales', 'label' => 'Sales', 'format' => 'number'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                ], $byHour),
                $this->table('by_category', 'Revenue by category', [
                    ['key' => 'name', 'label' => 'Category'],
                    ['key' => 'quantity', 'label' => 'Qty', 'format' => 'number'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'cost', 'label' => 'COGS', 'format' => 'money'],
                    ['key' => 'margin', 'label' => 'Margin', 'format' => 'money'],
                ], $byCategory),
                $this->table('by_brand', 'Revenue by brand', [
                    ['key' => 'name', 'label' => 'Brand'],
                    ['key' => 'quantity', 'label' => 'Qty', 'format' => 'number'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'margin', 'label' => 'Margin', 'format' => 'money'],
                ], $byBrand),
                $this->table('top_customers', 'Top customers', [
                    ['key' => 'name', 'label' => 'Customer'],
                    ['key' => 'sales', 'label' => 'Sales', 'format' => 'number'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'last_sale', 'label' => 'Last sale', 'format' => 'date'],
                ], $topCustomers),
                $this->table('quotations', 'Quotation conversion', [
                    ['key' => 'status', 'label' => 'Status'],
                    ['key' => 'count', 'label' => 'Quotations', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value', 'format' => 'money'],
                ], $quotations),
                $this->table('branches', 'Branch comparison', [
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'revenue', 'label' => 'Revenue', 'format' => 'money'],
                    ['key' => 'cogs', 'label' => 'COGS', 'format' => 'money'],
                    ['key' => 'gross', 'label' => 'Gross', 'format' => 'money'],
                    ['key' => 'margin', 'label' => 'Margin %', 'format' => 'percent'],
                ], $branches),
                $this->table('returns', 'Returns by reason', [
                    ['key' => 'reason', 'label' => 'Reason'],
                    ['key' => 'count', 'label' => 'Returns', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value', 'format' => 'money'],
                ], $returns),
            ],
        ];
    }

    private function purchasingSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $spend = $this->supplierSpend($start, $end, $branchId);
        $ap = $this->agedPayables($branchId);
        $bills = $this->openBills($branchId);
        $prices = $this->priceHistory($branchId);
        $lead = $this->purchaseLeadTime($start, $end, $branchId);
        $returns = $this->supplierReturns($start, $end, $branchId);

        $overdue = collect($ap['rows'])->whereIn('bucket', ['31-60 days', '61-90 days', 'Over 90 days'])->sum('amount');

        return [
            'cards' => [
                ['label' => 'Billed this month', 'value' => $spend['total'], 'format' => 'money', 'hint' => $spend['count'].' supplier bills'],
                ['label' => 'Payables', 'value' => $ap['total'], 'format' => 'money', 'hint' => 'Open bills'],
                ['label' => 'Overdue', 'value' => $overdue, 'format' => 'money', 'hint' => 'Older than 30 days'],
                ['label' => 'Returns to suppliers', 'value' => $returns['total'], 'format' => 'money', 'hint' => 'Active returns this month'],
            ],
            'tables' => [
                $this->table('supplier_spend', 'Supplier spend', [
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'bills', 'label' => 'Bills', 'format' => 'number'],
                    ['key' => 'billed', 'label' => 'Billed', 'format' => 'money'],
                    ['key' => 'paid', 'label' => 'Paid', 'format' => 'money'],
                    ['key' => 'outstanding', 'label' => 'Outstanding', 'format' => 'money'],
                ], $spend['rows']),
                $this->table('open_bills', 'Open supplier bills', [
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'reference', 'label' => 'Reference'],
                    ['key' => 'bill_date', 'label' => 'Bill date', 'format' => 'date'],
                    ['key' => 'due_date', 'label' => 'Due', 'format' => 'date'],
                    ['key' => 'amount', 'label' => 'Amount', 'format' => 'money'],
                    ['key' => 'paid', 'label' => 'Paid', 'format' => 'money'],
                    ['key' => 'balance', 'label' => 'Balance', 'format' => 'money'],
                    ['key' => 'id', 'label' => 'ID', 'format' => 'number'],
                ], $bills),
                $this->table('ap_aging', 'Payables aging', [
                    ['key' => 'bucket', 'label' => 'Bucket'],
                    ['key' => 'suppliers', 'label' => 'Suppliers', 'format' => 'number'],
                    ['key' => 'amount', 'label' => 'Balance', 'format' => 'money'],
                ], $ap['rows']),
                $this->table('price_history', 'Purchase price history', [
                    ['key' => 'date', 'label' => 'PO date', 'format' => 'date'],
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'quantity', 'label' => 'Qty', 'format' => 'number'],
                    ['key' => 'unit_cost', 'label' => 'Unit cost', 'format' => 'money'],
                ], $prices),
                $this->table('lead_time', 'Purchase order lead time', [
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'orders', 'label' => 'Received POs', 'format' => 'number'],
                    ['key' => 'days', 'label' => 'Avg days', 'format' => 'number'],
                ], $lead),
                $this->table('supplier_returns', 'Supplier returns', [
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'count', 'label' => 'Returns', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value', 'format' => 'money'],
                    ['key' => 'credited', 'label' => 'Credited', 'format' => 'number'],
                ], $returns['rows']),
            ],
            'notes' => [
                'Record supplier bills from this tab so payables, aging and cash-out stay accurate. Purchase orders alone are commitments.',
            ],
        ];
    }

    private function inventorySection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $valuation = $this->valuationSummary($end, $branchId);
        $low = $this->lowStock($branchId);
        $aging = $this->stockAging($branchId);
        $dead = $this->deadStock($branchId);
        $turnover = $this->stockTurnover($start, $end, $branchId, $valuation['current_value']);
        $movement = $this->stockMovement($start, $end, $branchId);
        $variances = $this->countVariances($start, $end, $branchId);
        $delivery = $this->deliveryCosts($start, $end, $branchId);

        return [
            'cards' => [
                ['label' => 'Stock at cost', 'value' => $valuation['current_value'], 'format' => 'money', 'hint' => number_format($valuation['current_qty'], 2).' units'],
                ['label' => 'Low stock lines', 'value' => count($low), 'format' => 'number', 'hint' => 'At or below reorder level'],
                ['label' => 'Dead stock value', 'value' => collect($dead)->sum('value'), 'format' => 'money', 'hint' => 'No sales in 90 days'],
                ['label' => 'Turns (90 days)', 'value' => $turnover['turns'], 'format' => 'number', 'hint' => $turnover['days_cover'].' days of cover'],
            ],
            'tables' => [
                $this->table('low_stock', 'Low stock and reorder', [
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'sku', 'label' => 'SKU'],
                    ['key' => 'stock', 'label' => 'On hand', 'format' => 'number'],
                    ['key' => 'reorder', 'label' => 'Reorder at', 'format' => 'number'],
                    ['key' => 'shortfall', 'label' => 'Shortfall', 'format' => 'number'],
                ], $low),
                $this->table('aging', 'Stock aging', [
                    ['key' => 'bucket', 'label' => 'Age'],
                    ['key' => 'quantity', 'label' => 'Units', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'At cost', 'format' => 'money'],
                ], $aging),
                $this->table('dead_stock', 'Dead stock', [
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'stock', 'label' => 'On hand', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value', 'format' => 'money'],
                    ['key' => 'last_sale', 'label' => 'Last sale', 'format' => 'date'],
                ], $dead),
                $this->table('turnover', 'Turnover detail', [
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'sold', 'label' => 'Sold 90d', 'format' => 'number'],
                    ['key' => 'cogs', 'label' => 'COGS 90d', 'format' => 'money'],
                    ['key' => 'stock', 'label' => 'On hand', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Stock value', 'format' => 'money'],
                    ['key' => 'days_cover', 'label' => 'Days cover', 'format' => 'number'],
                ], $turnover['rows']),
                $this->table('movement', 'Stock movement by type', [
                    ['key' => 'movement', 'label' => 'Movement'],
                    ['key' => 'in_qty', 'label' => 'In', 'format' => 'number'],
                    ['key' => 'out_qty', 'label' => 'Out', 'format' => 'number'],
                    ['key' => 'net_qty', 'label' => 'Net', 'format' => 'number'],
                    ['key' => 'value', 'label' => 'Value impact', 'format' => 'money'],
                ], $movement),
                $this->table('variances', 'Cycle count variances', [
                    ['key' => 'reference', 'label' => 'Count'],
                    ['key' => 'posted_at', 'label' => 'Posted', 'format' => 'date'],
                    ['key' => 'lines', 'label' => 'Lines', 'format' => 'number'],
                    ['key' => 'variance_qty', 'label' => 'Variance qty', 'format' => 'number'],
                    ['key' => 'variance_value', 'label' => 'Value', 'format' => 'money'],
                ], $variances),
                $this->table('delivery', 'Delivery costs', [
                    ['key' => 'type', 'label' => 'Source'],
                    ['key' => 'count', 'label' => 'Documents', 'format' => 'number'],
                    ['key' => 'cost', 'label' => 'Cost', 'format' => 'money'],
                ], $delivery),
            ],
            'notes' => [
                'A warranty replacement appears as an outbound movement valued at the product buying price; that same value is deducted from net profit in the monthly close.',
            ],
        ];
    }

    /**
     * Warranty cover, serialised units and stock expiry in one ledger view.
     */
    private function assetsSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $warranty = DB::table('sale_items')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->join('branches', 'branches.id', '=', 'sales.branch_id')
            // The cover frozen onto the sale line, not today's product policy.
            ->whereNotNull('sale_items.warranty_expires_at')
            ->where('sales.status', 'completed')
            ->when($branchId, fn ($q) => $q->where('sales.branch_id', $branchId))
            ->orderByDesc('sales.created_at')
            ->limit(200)
            ->get([
                'branches.name as branch',
                'products.name as product',
                'sale_items.quantity',
                'sale_items.warranty_type',
                'sale_items.warranty_months',
                'sale_items.warranty_expires_at',
                'sales.created_at as sold_at',
            ])
            ->map(function ($row) {
                $soldAt = Carbon::parse($row->sold_at);
                $expires = Carbon::parse($row->warranty_expires_at);
                $daysLeft = (int) now()->startOfDay()->diffInDays($expires->copy()->startOfDay(), false);

                return [
                    'branch' => $row->branch,
                    'product' => $row->product,
                    'quantity' => (float) $row->quantity,
                    'sold_at' => $soldAt->toDateString(),
                    'expires_on' => $expires->toDateString(),
                    'state' => $daysLeft < 0 ? 'Expired' : ($daysLeft <= 30 ? 'Expiring' : 'Active'),
                    'days_left' => $daysLeft,
                ];
            })
            ->values()
            ->all();

        $serials = DB::table('stock_serials')
            ->join('products', 'products.id', '=', 'stock_serials.product_id')
            ->join('branches', 'branches.id', '=', 'stock_serials.branch_id')
            ->when($branchId, fn ($q) => $q->where('stock_serials.branch_id', $branchId))
            ->orderByDesc('stock_serials.created_at')
            ->limit(200)
            ->get([
                'stock_serials.serial_no',
                'products.name as product',
                'branches.name as branch',
                'stock_serials.status',
                'stock_serials.sold_at',
                'stock_serials.warranty_expires_at',
            ])
            ->map(fn ($row) => [
                'serial_no' => $row->serial_no,
                'product' => $row->product,
                'branch' => $row->branch,
                'status' => ucfirst(str_replace('_', ' ', $row->status)),
                'sold_at' => $row->sold_at ? Carbon::parse($row->sold_at)->toDateString() : '—',
                'cover_ends' => $row->warranty_expires_at ? Carbon::parse($row->warranty_expires_at)->toDateString() : '—',
            ])
            ->values()
            ->all();

        $batches = DB::table('stock_lots')
            ->join('products', 'products.id', '=', 'stock_lots.product_id')
            ->join('branches', 'branches.id', '=', 'stock_lots.branch_id')
            ->where('stock_lots.quantity_remaining', '>', 0)
            ->whereNotNull('stock_lots.expiry_date')
            ->when($branchId, fn ($q) => $q->where('stock_lots.branch_id', $branchId))
            ->orderBy('stock_lots.expiry_date')
            ->limit(200)
            ->get([
                'products.name as product',
                'branches.name as branch',
                'stock_lots.batch_no',
                'stock_lots.expiry_date',
                'stock_lots.quantity_remaining',
            ])
            ->map(function ($row) {
                $expiry = Carbon::parse($row->expiry_date);
                $daysLeft = (int) now()->startOfDay()->diffInDays($expiry->copy()->startOfDay(), false);

                return [
                    'product' => $row->product,
                    'branch' => $row->branch,
                    'batch_no' => $row->batch_no ?: '—',
                    'expiry_date' => $expiry->toDateString(),
                    'quantity' => (float) $row->quantity_remaining,
                    'state' => $daysLeft < 0 ? 'Expired' : ($daysLeft <= 30 ? 'Expiring' : 'Fresh'),
                    'days_left' => $daysLeft,
                ];
            })
            ->values()
            ->all();

        return [
            'cards' => [
                ['label' => 'Units under warranty', 'value' => count($warranty), 'format' => 'number', 'hint' => 'Sold warranty lines'],
                ['label' => 'Warranty expiring', 'value' => collect($warranty)->where('state', 'Expiring')->count(), 'format' => 'number', 'hint' => 'Within 30 days'],
                ['label' => 'Registered serials', 'value' => count($serials), 'format' => 'number', 'hint' => 'All tracked units'],
                ['label' => 'Batches expiring', 'value' => collect($batches)->whereIn('state', ['Expiring', 'Expired'])->count(), 'format' => 'number', 'hint' => 'Inside 30 days or past'],
            ],
            'tables' => [
                $this->table('warranty', 'Warranty registry', [
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'quantity', 'label' => 'Units', 'format' => 'number'],
                    ['key' => 'sold_at', 'label' => 'Sold', 'format' => 'date'],
                    ['key' => 'expires_on', 'label' => 'Cover ends', 'format' => 'date'],
                    ['key' => 'state', 'label' => 'State'],
                    ['key' => 'days_left', 'label' => 'Days left', 'format' => 'number'],
                ], $warranty),
                $this->table('serials', 'Serial register', [
                    ['key' => 'serial_no', 'label' => 'Serial / IMEI'],
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'status', 'label' => 'Status'],
                    ['key' => 'sold_at', 'label' => 'Sold'],
                    ['key' => 'cover_ends', 'label' => 'Cover ends'],
                ], $serials),
                $this->table('batches', 'Batch expiry', [
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'branch', 'label' => 'Branch'],
                    ['key' => 'batch_no', 'label' => 'Batch'],
                    ['key' => 'expiry_date', 'label' => 'Expiry', 'format' => 'date'],
                    ['key' => 'quantity', 'label' => 'On hand', 'format' => 'number'],
                    ['key' => 'state', 'label' => 'State'],
                    ['key' => 'days_left', 'label' => 'Days left', 'format' => 'number'],
                ], $batches),
            ],
            'notes' => [
                'Warranty cover is read from the snapshot stored on each sale line, so later product edits never rewrite history.',
                'Serial rows appear when a unit is registered at intake and move through sold, returned, in repair and replaced. Batch expiry follows the earliest lot that would be picked first.',
            ],
        ];
    }

    private function operationsSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $daily = $this->dailyClose($start, $end, $branchId);
        $drawer = $this->drawerSummary($start, $end, $branchId);
        $fuel = $this->fuelSummary($start, $end, $branchId);
        $delivery = $this->deliveryCosts($start, $end, $branchId);

        return [
            'cards' => [
                ['label' => 'POS cash variance', 'value' => $daily['variance'], 'format' => 'money', 'hint' => 'Across closed sessions'],
                ['label' => 'Short sessions', 'value' => $daily['shortages'], 'format' => 'number', 'hint' => 'Difference below zero'],
                ['label' => 'Drawer opens', 'value' => $drawer['total'], 'format' => 'number', 'hint' => 'Signed tickets issued'],
                ['label' => 'Fuel spend', 'value' => $fuel['cost'], 'format' => 'money', 'hint' => $fuel['entries'].' entries'],
            ],
            'tables' => [
                $this->table('daily_close', 'Daily close', [
                    ['key' => 'date', 'label' => 'Date'],
                    ['key' => 'sessions', 'label' => 'Sessions', 'format' => 'number'],
                    ['key' => 'opening', 'label' => 'Opening cash', 'format' => 'money'],
                    ['key' => 'closing', 'label' => 'Closing cash', 'format' => 'money'],
                    ['key' => 'difference', 'label' => 'Difference', 'format' => 'money'],
                ], $daily['rows']),
                $this->table('drawer', 'Drawer results', [
                    ['key' => 'result', 'label' => 'Result'],
                    ['key' => 'opens', 'label' => 'Opens', 'format' => 'number'],
                ], $drawer['rows']),
                $this->table('drawer_recent', 'Recent drawer opens', [
                    ['key' => 'receipt', 'label' => 'Receipt'],
                    ['key' => 'result', 'label' => 'Result'],
                    ['key' => 'user', 'label' => 'User'],
                    ['key' => 'at', 'label' => 'Time', 'format' => 'date'],
                ], $drawer['recent']),
                $this->table('fuel', 'Fleet fuel', [
                    ['key' => 'vehicle', 'label' => 'Vehicle'],
                    ['key' => 'entries', 'label' => 'Entries', 'format' => 'number'],
                    ['key' => 'litres', 'label' => 'Litres', 'format' => 'number'],
                    ['key' => 'cost', 'label' => 'Cost', 'format' => 'money'],
                    ['key' => 'km', 'label' => 'Odometer span', 'format' => 'number'],
                ], $fuel['rows']),
                $this->table('delivery', 'Delivery costs', [
                    ['key' => 'type', 'label' => 'Source'],
                    ['key' => 'count', 'label' => 'Documents', 'format' => 'number'],
                    ['key' => 'cost', 'label' => 'Cost', 'format' => 'money'],
                ], $delivery),
            ],
        ];
    }

    private function governanceSection(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $health = $this->dataHealth($branchId);
        $ledger = $this->recentLedger($branchId);
        $drawer = $this->drawerSummary($start, $end, $branchId);
        $payments = $this->recentSupplierPayments($branchId);

        return [
            'cards' => [
                ['label' => 'Sale lines missing cost', 'value' => $health['missing_cost'], 'format' => 'number', 'hint' => 'Backfill with products buying price'],
                ['label' => 'Negative stock rows', 'value' => $health['negative_stock'], 'format' => 'number', 'hint' => 'Investigate ledger'],
                ['label' => 'Overdue supplier bills', 'value' => $health['overdue_bills'], 'format' => 'number', 'hint' => 'Past due date'],
                ['label' => 'Last stock snapshot', 'value' => $health['last_snapshot'] ?? 'None', 'format' => 'text', 'hint' => 'reports:snapshot-stock daily'],
            ],
            'tables' => [
                $this->table('health', 'Data health', [
                    ['key' => 'check', 'label' => 'Check'],
                    ['key' => 'value', 'label' => 'Result'],
                    ['key' => 'status', 'label' => 'Status'],
                ], $health['rows']),
                $this->table('ledger', 'Recent stock ledger', [
                    ['key' => 'at', 'label' => 'Time', 'format' => 'date'],
                    ['key' => 'product', 'label' => 'Product'],
                    ['key' => 'movement', 'label' => 'Movement'],
                    ['key' => 'quantity', 'label' => 'Qty', 'format' => 'number'],
                    ['key' => 'user', 'label' => 'User'],
                ], $ledger),
                $this->table('drawer', 'Drawer opens this month', [
                    ['key' => 'result', 'label' => 'Result'],
                    ['key' => 'opens', 'label' => 'Opens', 'format' => 'number'],
                ], $drawer['rows']),
                $this->table('supplier_payments', 'Recent supplier payments', [
                    ['key' => 'paid_on', 'label' => 'Paid', 'format' => 'date'],
                    ['key' => 'supplier', 'label' => 'Supplier'],
                    ['key' => 'amount', 'label' => 'Amount', 'format' => 'money'],
                    ['key' => 'method', 'label' => 'Method'],
                ], $payments),
            ],
            'notes' => [
                'A scheduled daily snapshot job (reports:snapshot-stock) keeps turnover and month-end valuation trends accurate.',
            ],
        ];
    }

    // -----------------------------------------------------------------
    // Shared report queries
    // -----------------------------------------------------------------

    private function profitAndLoss(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $revenue = (float) $this->salesItemsQuery($start, $end, $branchId)->sum('sale_items.total_price');
        $cogs = (float) $this->salesItemsQuery($start, $end, $branchId)
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->sum(DB::raw('sale_items.quantity * COALESCE(sale_items.unit_cost, products.buying_price)'));

        $returnsQuery = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$start->toDateString(), $end->toDateString()]);
        $this->scopeBranch($returnsQuery, $branchId);

        $returns = (float) (clone $returnsQuery)->sum('total_amount');
        // Prefer the cost frozen onto the original sale line. Services and
        // dishes carry their cost there; products.buying_price alone would
        // wrongly value a returned dish at zero.
        $returnsCost = (float) DB::table('customer_return_items')
            ->join('customer_returns', 'customer_returns.id', '=', 'customer_return_items.customer_return_id')
            ->leftJoin('sale_items as invoice_lines', function ($join) {
                $join->on('invoice_lines.source_item_id', '=', 'customer_return_items.invoice_item_id')
                    ->where('invoice_lines.source_item_type', '=', InvoiceItem::class);
            })
            ->leftJoin('sale_items as pos_lines', function ($join) {
                $join->on('pos_lines.source_item_id', '=', 'customer_return_items.pos_sale_item_id')
                    ->where('pos_lines.source_item_type', '=', PosSaleItem::class);
            })
            ->leftJoin('products', 'products.id', '=', 'customer_return_items.product_id')
            ->where('customer_returns.status', 'active')
            ->whereBetween('customer_returns.return_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('customer_returns.branch_id', $branchId))
            ->sum(DB::raw('customer_return_items.quantity * COALESCE(invoice_lines.unit_cost, pos_lines.unit_cost, products.buying_price, 0)'));

        $opex = (float) DB::table('expenses')
            ->whereNull('deleted_at')
            ->whereBetween('expense_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->sum('amount');

        // Units issued free under a claim leave stock but never create a sale
        // line, so their cost is deducted separately or it vanishes from profit.
        $warranty = $this->warrantyCost($start, $end, $branchId);

        $netRevenue = round($revenue - $returns, 2);
        $netCogs = round($cogs - $returnsCost, 2);
        $gross = round($netRevenue - $netCogs, 2);

        return [
            'revenue' => $netRevenue,
            'returns' => round($returns, 2),
            'cogs' => $netCogs,
            'gross' => $gross,
            'opex' => round($opex, 2),
            'warranty' => $warranty,
            'net' => round($gross - $opex - $warranty, 2),
        ];
    }

    private function pnlTrend(string $month, ?int $branchId): array
    {
        $current = Carbon::createFromFormat('Y-m', $month)->startOfMonth();
        $from = $current->copy()->subMonths(11)->startOfMonth();
        $to = $current->copy()->endOfMonth();

        $revenue = $this->salesItemsQuery($from, $to, $branchId)
            ->selectRaw("to_char(sales.created_at, 'YYYY-MM') as bucket, SUM(sale_items.total_price) as amount")
            ->groupBy('bucket')
            ->pluck('amount', 'bucket');

        $cogs = $this->salesItemsQuery($from, $to, $branchId)
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->selectRaw("to_char(sales.created_at, 'YYYY-MM') as bucket, SUM(sale_items.quantity * COALESCE(sale_items.unit_cost, products.buying_price)) as amount")
            ->groupBy('bucket')
            ->pluck('amount', 'bucket');

        $returns = DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$from->toDateString(), $to->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("to_char(return_date, 'YYYY-MM') as bucket, SUM(total_amount) as amount")
            ->groupBy('bucket')
            ->pluck('amount', 'bucket');

        $opex = DB::table('expenses')
            ->whereNull('deleted_at')
            ->whereBetween('expense_date', [$from->toDateString(), $to->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("to_char(expense_date, 'YYYY-MM') as bucket, SUM(amount) as amount")
            ->groupBy('bucket')
            ->pluck('amount', 'bucket');

        $warranty = DB::table('stock_adjustments')
            ->join('products', 'products.id', '=', 'stock_adjustments.product_id')
            ->where('stock_adjustments.movement_type', StockLedger::WARRANTY_REPLACEMENT)
            ->where('stock_adjustments.type', 'out')
            ->whereBetween('stock_adjustments.created_at', [$from, $to])
            ->when($branchId, fn ($q) => $q->where('stock_adjustments.branch_id', $branchId))
            ->selectRaw("to_char(stock_adjustments.created_at, 'YYYY-MM') as bucket")
            ->selectRaw('SUM(stock_adjustments.quantity * COALESCE(products.buying_price, 0)) as amount')
            ->groupBy('bucket')
            ->pluck('amount', 'bucket');

        $rows = [];
        for ($i = 0; $i < 12; $i++) {
            $cursor = $from->copy()->addMonths($i);
            $key = $cursor->format('Y-m');
            $rev = round((float) ($revenue[$key] ?? 0) - (float) ($returns[$key] ?? 0), 2);
            $cost = round((float) ($cogs[$key] ?? 0), 2);
            $expense = round((float) ($opex[$key] ?? 0), 2);
            $warrantyCost = round((float) ($warranty[$key] ?? 0), 2);

            $rows[] = [
                'month' => $cursor->format('M Y'),
                'revenue' => $rev,
                'cogs' => $cost,
                'gross' => round($rev - $cost, 2),
                'opex' => $expense,
                'warranty' => $warrantyCost,
                'net' => round($rev - $cost - $expense - $warrantyCost, 2),
            ];
        }

        return $rows;
    }

    private function expenseSummary(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('expenses')
            ->leftJoin('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->whereNull('expenses.deleted_at')
            ->whereBetween('expenses.expense_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('expenses.branch_id', $branchId))
            ->selectRaw("COALESCE(expense_categories.name, 'Uncategorised') as category, COUNT(*) as entries, SUM(expenses.amount) as amount")
            ->groupByRaw("COALESCE(expense_categories.name, 'Uncategorised')")
            ->orderByDesc('amount')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        return ['rows' => $rows];
    }

    private function valuationSummary(Carbon $end, ?int $branchId): array
    {
        $current = DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->when($branchId, fn ($q) => $q->where('stocks.branch_id', $branchId))
            ->selectRaw('COALESCE(SUM(stocks.current_stock), 0) as quantity, COALESCE(SUM(stocks.current_stock * COALESCE(products.buying_price, 0)), 0) as value')
            ->first();

        $branches = DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->join('branches', 'branches.id', '=', 'stocks.branch_id')
            ->when($branchId, fn ($q) => $q->where('stocks.branch_id', $branchId))
            ->selectRaw('branches.id as branch_id, branches.name as branch')
            ->selectRaw('COALESCE(SUM(stocks.current_stock), 0) as quantity')
            ->selectRaw('COALESCE(SUM(stocks.current_stock * COALESCE(products.buying_price, 0)), 0) as value')
            ->groupBy('branches.id', 'branches.name')
            ->orderBy('branches.name')
            ->get();

        $latest = StockValueSnapshot::query()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->where('snapshot_date', '<=', $end->toDateString())
            ->orderByDesc('snapshot_date')
            ->get()
            ->groupBy('branch_id')
            ->map(fn ($items) => (float) $items->first()->total_value);

        $rows = $branches->map(fn ($row) => [
            'branch' => $row->branch,
            'quantity' => round((float) $row->quantity, 3),
            'value' => round((float) $row->value, 2),
            'snapshot' => $latest[$row->branch_id] ?? null,
        ])->values()->all();

        return [
            'current_qty' => (float) ($current->quantity ?? 0),
            'current_value' => (float) ($current->value ?? 0),
            'rows' => $rows,
        ];
    }

    private function agedReceivables(?int $branchId): array
    {
        $debts = DB::table('customer_debts')
            ->where('status', 'active')
            ->where('balance', '>', 0)
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->get(['customer_id', 'balance', 'due_date', 'created_at']);

        $rows = $this->bucketRows($debts, 'customer_id', 'customers');
        $total = round((float) $debts->sum('balance'), 2);

        return ['rows' => $rows, 'total' => $total];
    }

    private function agedPayables(?int $branchId): array
    {
        $bills = DB::table('supplier_bills')
            ->whereNotIn('status', [SupplierBill::STATUS_PAID])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->get(['supplier_id', DB::raw('amount - paid_amount as balance'), 'due_date', 'bill_date']);

        $bills = $bills->map(function ($bill) {
            $bill->balance = (float) $bill->balance;
            $bill->created_at = $bill->bill_date;

            return $bill;
        });

        $rows = $this->bucketRows($bills, 'supplier_id', 'suppliers');
        $total = round((float) $bills->sum('balance'), 2);

        return ['rows' => $rows, 'total' => $total];
    }

    /**
     * Bucket rows by days past due, counting distinct owners.
     */
    private function bucketRows($rows, string $ownerKey, string $countLabel): array
    {
        $ownerCountKey = $countLabel === 'customers' ? 'customers' : 'suppliers';
        $buckets = array_fill_keys(self::BUCKETS, ['amount' => 0.0, 'owners' => []]);
        $today = now()->startOfDay();

        foreach ($rows as $row) {
            $due = $row->due_date ? Carbon::parse($row->due_date)->startOfDay() : null;
            $base = $due ?? ($row->created_at ? Carbon::parse($row->created_at)->startOfDay() : $today);
            $days = (int) $base->diffInDays($today, false);

            $label = match (true) {
                $days <= 0 => 'Current',
                $days <= 30 => '1-30 days',
                $days <= 60 => '31-60 days',
                $days <= 90 => '61-90 days',
                default => 'Over 90 days',
            };

            $buckets[$label]['amount'] += (float) $row->balance;
            if (isset($row->{$ownerKey}) && $row->{$ownerKey}) {
                $buckets[$label]['owners'][$row->{$ownerKey}] = true;
            }
        }

        return collect($buckets)
            ->map(fn ($bucket, $label) => [
                'bucket' => $label,
                $ownerCountKey => count($bucket['owners']),
                'amount' => round($bucket['amount'], 2),
            ])
            ->values()
            ->all();
    }

    private function taxSummary(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('invoice_items')
            ->join('invoices', 'invoices.id', '=', 'invoice_items.invoice_id')
            ->whereNull('invoices.voided_at')
            ->whereBetween('invoices.invoice_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('invoices.branch_id', $branchId))
            ->selectRaw("COALESCE(invoice_items.tax_class, 'Standard') as tax_class")
            ->selectRaw('COALESCE(invoice_items.tax_rate, 0) as rate')
            ->selectRaw('SUM(invoice_items.sub_total) as taxable')
            ->selectRaw('SUM(invoice_items.tax_amount) as tax')
            ->groupByRaw("COALESCE(invoice_items.tax_class, 'Standard'), COALESCE(invoice_items.tax_rate, 0)")
            ->orderByDesc('rate')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        return [
            'rows' => $rows,
            'total_tax' => round(collect($rows)->sum('tax'), 2),
        ];
    }

    private function budgetComparison(Carbon $start, Carbon $end, ?int $branchId, array $pnl, array $expenses): array
    {
        $from = $start->format('Y-m');
        $to = $end->format('Y-m');
        $periodLabel = $from === $to ? $from : $from.' to '.$to;

        $budgets = Budget::query()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->whereBetween('period', [$from, $to])
            ->with('lines')
            ->get();

        if ($budgets->isEmpty()) {
            return ['rows' => [[
                'line' => 'No budget set for '.$periodLabel,
                'budget' => 0,
                'actual' => 0,
                'variance' => 0,
                'usage' => 0,
            ]]];
        }

        $target = round((float) $budgets->sum('revenue_target'), 2);
        $actualRevenue = $pnl['revenue'];

        $rows = [[
            'line' => 'Revenue',
            'budget' => $target,
            'actual' => $actualRevenue,
            'variance' => round($actualRevenue - $target, 2),
            'usage' => $target > 0 ? round($actualRevenue / $target * 100, 1) : 0,
        ]];

        $expenseByLabel = collect($expenses['rows'])->keyBy('category');

        $lineTotals = [];
        foreach ($budgets as $budget) {
            foreach ($budget->lines as $line) {
                $lineTotals[$line->label] = ($lineTotals[$line->label] ?? 0) + (float) $line->amount;
            }
        }

        foreach ($lineTotals as $lineLabel => $budgeted) {
            $actual = (float) (($expenseByLabel[$lineLabel]->amount ?? 0));

            $rows[] = [
                'line' => $lineLabel,
                'budget' => round($budgeted, 2),
                'actual' => round($actual, 2),
                'variance' => round($actual - $budgeted, 2),
                'usage' => $budgeted > 0 ? round($actual / $budgeted * 100, 1) : 0,
            ];
        }

        return ['rows' => $rows];
    }

    private function stockMovement(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('stock_adjustments')
            ->join('products', 'products.id', '=', 'stock_adjustments.product_id')
            ->whereBetween('stock_adjustments.created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('stock_adjustments.branch_id', $branchId))
            ->selectRaw('stock_adjustments.movement_type as movement')
            ->selectRaw("SUM(CASE WHEN stock_adjustments.type = 'in' THEN stock_adjustments.quantity ELSE 0 END) as in_qty")
            ->selectRaw("SUM(CASE WHEN stock_adjustments.type = 'out' THEN stock_adjustments.quantity ELSE 0 END) as out_qty")
            ->selectRaw("SUM(CASE WHEN stock_adjustments.type = 'in' THEN stock_adjustments.quantity ELSE -stock_adjustments.quantity END) as net_qty")
            ->selectRaw("SUM((CASE WHEN stock_adjustments.type = 'in' THEN stock_adjustments.quantity ELSE -stock_adjustments.quantity END) * COALESCE(products.buying_price, 0)) as value")
            ->groupBy('stock_adjustments.movement_type')
            ->orderByDesc('net_qty')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    /**
     * Replacement units leave stock at cost with no matching sale, so their
     * value is a warranty cost rather than revenue or COGS.
     */
    private function warrantyCost(Carbon $start, Carbon $end, ?int $branchId): float
    {
        return round((float) DB::table('stock_adjustments')
            ->join('products', 'products.id', '=', 'stock_adjustments.product_id')
            ->where('stock_adjustments.movement_type', StockLedger::WARRANTY_REPLACEMENT)
            ->where('stock_adjustments.type', 'out')
            ->whereBetween('stock_adjustments.created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('stock_adjustments.branch_id', $branchId))
            ->sum(DB::raw('stock_adjustments.quantity * COALESCE(products.buying_price, 0)')), 2);
    }

    private function warrantyReplacements(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('stock_adjustments')
            ->join('products', 'products.id', '=', 'stock_adjustments.product_id')
            ->join('branches', 'branches.id', '=', 'stock_adjustments.branch_id')
            ->join('warranty_claims', 'warranty_claims.id', '=', 'stock_adjustments.source_id')
            ->leftJoin('stock_serials as replaced_units', 'replaced_units.id', '=', 'warranty_claims.stock_serial_id')
            ->leftJoin('stock_serials as issued_units', 'issued_units.id', '=', 'warranty_claims.replacement_serial_id')
            ->where('stock_adjustments.movement_type', StockLedger::WARRANTY_REPLACEMENT)
            ->where('stock_adjustments.source_type', WarrantyClaim::class)
            ->whereBetween('stock_adjustments.created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('stock_adjustments.branch_id', $branchId))
            ->select([
                'warranty_claims.claim_number',
                'warranty_claims.opened_at',
                'products.name as product',
                'branches.name as branch',
                'replaced_units.serial_no as replaced_serial',
                'issued_units.serial_no as issued_serial',
            ])
            ->selectRaw('stock_adjustments.quantity * COALESCE(products.buying_price, 0) as cost')
            ->orderByDesc('stock_adjustments.created_at')
            ->limit(200)
            ->get()
            ->map(fn ($row) => [
                'claim' => $row->claim_number,
                'date' => $row->opened_at ? Carbon::parse($row->opened_at)->toDateString() : '—',
                'product' => $row->product,
                'branch' => $row->branch,
                'replaced_serial' => $row->replaced_serial ?? '—',
                'issued_serial' => $row->issued_serial ?? '—',
                'cost' => round((float) $row->cost, 2),
            ])
            ->all();
    }

    private function countVariances(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('stock_count_sessions')
            ->join('stock_count_lines', 'stock_count_lines.stock_count_session_id', '=', 'stock_count_sessions.id')
            ->join('products', 'products.id', '=', 'stock_count_lines.product_id')
            ->where('stock_count_sessions.status', 'posted')
            ->whereBetween('stock_count_sessions.posted_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('stock_count_sessions.branch_id', $branchId))
            ->selectRaw('stock_count_sessions.reference, stock_count_sessions.posted_at')
            ->selectRaw('COUNT(stock_count_lines.counted_qty) as lines')
            ->selectRaw('SUM(CASE WHEN stock_count_lines.counted_qty IS NOT NULL THEN stock_count_lines.counted_qty - stock_count_lines.system_qty ELSE 0 END) as variance_qty')
            ->selectRaw('SUM(CASE WHEN stock_count_lines.counted_qty IS NOT NULL THEN (stock_count_lines.counted_qty - stock_count_lines.system_qty) * COALESCE(products.buying_price, 0) ELSE 0 END) as variance_value')
            ->groupBy('stock_count_sessions.id', 'stock_count_sessions.reference', 'stock_count_sessions.posted_at')
            ->orderByDesc('stock_count_sessions.posted_at')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function cashMovement(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $in = DB::table('payments')
            ->where('status', 'completed')
            ->where('method', '!=', 'credit_limit')
            ->whereBetween('payment_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("COALESCE(method, 'other') as method")
            ->selectRaw("SUM(CASE WHEN type = 'refund' THEN -amount ELSE amount END) as amount")
            ->groupBy('method')
            ->pluck('amount', 'method');

        $expenses = DB::table('expenses')
            ->whereNull('deleted_at')
            ->whereBetween('expense_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("COALESCE(payment_method, 'other') as method, SUM(amount) as amount")
            ->groupBy('method')
            ->pluck('amount', 'method');

        $bills = DB::table('supplier_bill_payments')
            ->whereBetween('paid_on', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("COALESCE(method, 'other') as method, SUM(amount) as amount")
            ->groupBy('method')
            ->pluck('amount', 'method');

        $methods = collect($in->keys())->merge($expenses->keys())->merge($bills->keys())->unique()->values();

        $rows = $methods->map(function ($method) use ($in, $expenses, $bills) {
            $inAmount = round((float) ($in[$method] ?? 0), 2);
            $outAmount = round((float) ($expenses[$method] ?? 0) + (float) ($bills[$method] ?? 0), 2);

            return [
                'method' => str_replace('_', ' ', $method),
                'in' => $inAmount,
                'out' => $outAmount,
                'net' => round($inAmount - $outAmount, 2),
            ];
        })->all();

        $totalIn = round((float) $in->sum(), 2);
        $totalOut = round((float) $expenses->sum() + (float) $bills->sum(), 2);

        return [
            'rows' => $rows,
            'in' => $totalIn,
            'out' => $totalOut,
            'net' => round($totalIn - $totalOut, 2),
        ];
    }

    private function dailyClose(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('pos_sessions')
            ->whereBetween('start_time', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("to_char(start_time, 'YYYY-MM-DD') as date")
            ->selectRaw('COUNT(*) as sessions')
            ->selectRaw('COALESCE(SUM(opening_cash), 0) as opening')
            ->selectRaw('COALESCE(SUM(closing_cash), 0) as closing')
            ->selectRaw('COALESCE(SUM(cash_difference), 0) as difference')
            ->groupBy('date')
            ->orderByDesc('date')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        $variance = round((float) collect($rows)->sum('difference'), 2);
        $shortages = (int) DB::table('pos_sessions')
            ->whereBetween('start_time', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->where('cash_difference', '<', 0)
            ->count();

        return ['rows' => $rows, 'variance' => $variance, 'shortages' => $shortages];
    }

    private function discountUsage(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $invoice = DB::table('invoice_items')
            ->join('invoices', 'invoices.id', '=', 'invoice_items.invoice_id')
            ->leftJoin('discounts', 'discounts.id', '=', 'invoice_items.discount_id')
            ->whereNotNull('invoice_items.discount_id')
            ->whereNull('invoices.voided_at')
            ->whereBetween('invoices.invoice_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('invoices.branch_id', $branchId))
            ->selectRaw("COALESCE(discounts.label, 'Discount #' || invoice_items.discount_id) as discount, COUNT(*) as uses, SUM(invoice_items.discount_amount) as amount")
            ->groupByRaw("COALESCE(discounts.label, 'Discount #' || invoice_items.discount_id)")
            ->get();

        $pos = DB::table('pos_sale_items')
            ->join('pos_sales', 'pos_sales.id', '=', 'pos_sale_items.pos_sale_id')
            ->leftJoin('discounts', 'discounts.id', '=', 'pos_sale_items.discount_id')
            ->whereNotNull('pos_sale_items.discount_id')
            ->whereBetween('pos_sales.created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('pos_sales.branch_id', $branchId))
            ->selectRaw("COALESCE(discounts.label, 'Discount #' || pos_sale_items.discount_id) as discount, COUNT(*) as uses, SUM(pos_sale_items.discount_amount) as amount")
            ->groupByRaw("COALESCE(discounts.label, 'Discount #' || pos_sale_items.discount_id)")
            ->get();

        $rows = $invoice->concat($pos)
            ->groupBy('discount')
            ->map(fn ($items, $label) => [
                'discount' => $label,
                'uses' => (int) $items->sum('uses'),
                'amount' => round((float) $items->sum('amount'), 2),
            ])
            ->values()
            ->sortByDesc('amount')
            ->values()
            ->all();

        return ['rows' => $rows];
    }

    private function drawerSummary(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('drawer_opens')
            ->whereBetween('created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw('result, COUNT(*) as opens')
            ->groupBy('result')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        $recent = DB::table('drawer_opens')
            ->leftJoin('users', 'users.id', '=', 'drawer_opens.user_id')
            ->when($branchId, fn ($q) => $q->where('drawer_opens.branch_id', $branchId))
            ->orderByDesc('drawer_opens.created_at')
            ->limit(20)
            ->get(['drawer_opens.receipt_number as receipt', 'drawer_opens.result', 'users.name as user', 'drawer_opens.created_at as at'])
            ->map(fn ($row) => (array) $row)
            ->all();

        $total = (int) DB::table('drawer_opens')
            ->whereBetween('created_at', [$start, $end])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->count();

        return ['rows' => $rows, 'recent' => $recent, 'total' => $total];
    }

    private function salesQuery(Carbon $start, Carbon $end, ?int $branchId)
    {
        $query = DB::table('sales')
            ->whereBetween('sales.created_at', [$start, $end])
            ->whereNotIn('sales.status', ['returned', 'cancelled']);
        $this->scopeBranch($query, $branchId, 'sales.branch_id');

        return $query;
    }

    private function salesItemsQuery(Carbon $start, Carbon $end, ?int $branchId)
    {
        $query = DB::table('sale_items')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->whereBetween('sales.created_at', [$start, $end])
            ->whereNotIn('sales.status', ['returned', 'cancelled']);
        $this->scopeBranch($query, $branchId, 'sales.branch_id');

        return $query;
    }

    private function salesBy(string $select, string $groupColumn, Carbon $start, Carbon $end, ?int $branchId, string $joinTable): array
    {
        return $this->salesQuery($start, $end, $branchId)
            ->join($joinTable, $joinTable.'.id', '=', $groupColumn)
            ->selectRaw("COALESCE({$select}, 'Unassigned') as name")
            ->selectRaw('COUNT(*) as sales')
            ->selectRaw('SUM(sales.total_amount) as revenue')
            ->groupBy($select)
            ->orderByDesc('revenue')
            ->limit(50)
            ->get()
            ->map(fn ($row) => [
                'name' => $row->name,
                'sales' => (int) $row->sales,
                'revenue' => round((float) $row->revenue, 2),
                'average' => (int) $row->sales > 0 ? round((float) $row->revenue / (int) $row->sales, 2) : 0,
            ])
            ->all();
    }

    private function salesByHour(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return $this->salesQuery($start, $end, $branchId)
            ->selectRaw('EXTRACT(HOUR FROM sales.created_at) as hour')
            ->selectRaw('COUNT(*) as sales')
            ->selectRaw('SUM(sales.total_amount) as revenue')
            ->groupBy('hour')
            ->orderBy('hour')
            ->get()
            ->map(fn ($row) => [
                'hour' => str_pad((string) (int) $row->hour, 2, '0', STR_PAD_LEFT).':00',
                'sales' => (int) $row->sales,
                'revenue' => round((float) $row->revenue, 2),
            ])
            ->all();
    }

    private function salesByDimension(string $select, string $groupColumn, string $joinTable, Carbon $start, Carbon $end, ?int $branchId): array
    {
        return $this->salesItemsQuery($start, $end, $branchId)
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->join($joinTable, $joinTable.'.id', '=', $groupColumn)
            ->selectRaw("COALESCE({$select}, 'Unassigned') as name")
            ->selectRaw('SUM(sale_items.quantity) as quantity')
            ->selectRaw('SUM(sale_items.total_price) as revenue')
            ->selectRaw('SUM(sale_items.quantity * COALESCE(sale_items.unit_cost, products.buying_price)) as cost')
            ->groupBy($select)
            ->orderByDesc('revenue')
            ->limit(30)
            ->get()
            ->map(fn ($row) => [
                'name' => $row->name,
                'quantity' => round((float) $row->quantity, 3),
                'revenue' => round((float) $row->revenue, 2),
                'cost' => round((float) $row->cost, 2),
                'margin' => round((float) $row->revenue - (float) $row->cost, 2),
            ])
            ->all();
    }

    private function topCustomers(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return $this->salesQuery($start, $end, $branchId)
            ->join('customers', 'customers.id', '=', 'sales.customer_id')
            ->where('sales.customer_id', '>', 1)
            ->selectRaw('customers.name as name')
            ->selectRaw('COUNT(*) as sales')
            ->selectRaw('SUM(sales.total_amount) as revenue')
            ->selectRaw('MAX(sales.created_at) as last_sale')
            ->groupBy('customers.id', 'customers.name')
            ->orderByDesc('revenue')
            ->limit(20)
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function quotationConversion(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('quotations')
            ->whereBetween('quotation_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw('status, COUNT(*) as count, SUM(total_amount) as value')
            ->groupBy('status')
            ->orderByDesc('count')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function branchComparison(Carbon $start, Carbon $end): array
    {
        $revenue = DB::table('sales')
            ->join('branches', 'branches.id', '=', 'sales.branch_id')
            ->whereBetween('sales.created_at', [$start, $end])
            ->whereNotIn('sales.status', ['returned', 'cancelled'])
            ->selectRaw('branches.name as branch, SUM(sales.total_amount) as revenue')
            ->groupBy('branches.name')
            ->pluck('revenue', 'branch');

        $cogs = DB::table('sale_items')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->join('branches', 'branches.id', '=', 'sales.branch_id')
            ->whereBetween('sales.created_at', [$start, $end])
            ->whereNotIn('sales.status', ['returned', 'cancelled'])
            ->selectRaw('branches.name as branch, SUM(sale_items.quantity * COALESCE(sale_items.unit_cost, products.buying_price)) as cogs')
            ->groupBy('branches.name')
            ->pluck('cogs', 'branch');

        return $revenue->map(function ($value, $branch) use ($cogs) {
            $cost = (float) ($cogs[$branch] ?? 0);
            $value = (float) $value;

            return [
                'branch' => $branch,
                'revenue' => round($value, 2),
                'cogs' => round($cost, 2),
                'gross' => round($value - $cost, 2),
                'margin' => $value > 0 ? round(($value - $cost) / $value * 100, 1) : 0,
            ];
        })->values()->all();
    }

    private function returnsByReason(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('customer_returns')
            ->where('status', 'active')
            ->whereBetween('return_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw("COALESCE(NULLIF(reason, ''), 'Unspecified') as reason")
            ->selectRaw('COUNT(*) as count')
            ->selectRaw('SUM(total_amount) as value')
            ->groupByRaw("COALESCE(NULLIF(reason, ''), 'Unspecified')")
            ->orderByDesc('value')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function supplierSpend(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('supplier_bills')
            ->join('suppliers', 'suppliers.id', '=', 'supplier_bills.supplier_id')
            ->whereBetween('supplier_bills.bill_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('supplier_bills.branch_id', $branchId))
            ->selectRaw('suppliers.name as supplier')
            ->selectRaw('COUNT(supplier_bills.id) as bills')
            ->selectRaw('SUM(supplier_bills.amount) as billed')
            ->selectRaw('SUM(supplier_bills.paid_amount) as paid')
            ->selectRaw('SUM(supplier_bills.amount - supplier_bills.paid_amount) as outstanding')
            ->groupBy('suppliers.id', 'suppliers.name')
            ->orderByDesc('billed')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        return ['rows' => $rows, 'total' => round((float) collect($rows)->sum('billed'), 2), 'count' => (int) collect($rows)->sum('bills')];
    }

    private function openBills(?int $branchId): array
    {
        return DB::table('supplier_bills')
            ->join('suppliers', 'suppliers.id', '=', 'supplier_bills.supplier_id')
            ->whereNotIn('supplier_bills.status', [SupplierBill::STATUS_PAID])
            ->when($branchId, fn ($q) => $q->where('supplier_bills.branch_id', $branchId))
            ->orderBy('supplier_bills.due_date')
            ->limit(100)
            ->get([
                'supplier_bills.id',
                'suppliers.name as supplier',
                'supplier_bills.reference',
                'supplier_bills.bill_date',
                'supplier_bills.due_date',
                'supplier_bills.amount',
                'supplier_bills.paid_amount as paid',
                DB::raw('supplier_bills.amount - supplier_bills.paid_amount as balance'),
                'supplier_bills.status',
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function priceHistory(?int $branchId): array
    {
        return DB::table('purchase_order_items')
            ->join('purchase_orders', 'purchase_orders.id', '=', 'purchase_order_items.purchase_order_id')
            ->join('products', 'products.id', '=', 'purchase_order_items.product_id')
            ->leftJoin('suppliers', 'suppliers.id', '=', 'purchase_orders.supplier_id')
            ->when($branchId, fn ($q) => $q->where('purchase_orders.branch_id', $branchId))
            ->where('purchase_orders.order_date', '>=', now()->subMonths(6)->toDateString())
            ->orderByDesc('purchase_orders.order_date')
            ->limit(50)
            ->get([
                'purchase_orders.order_date as date',
                'products.name as product',
                DB::raw("COALESCE(suppliers.name, 'Unassigned') as supplier"),
                'purchase_order_items.quantity_ordered as quantity',
                'purchase_order_items.unit_cost',
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function purchaseLeadTime(Carbon $start, Carbon $end, ?int $branchId): array
    {
        return DB::table('purchase_orders')
            ->join('suppliers', 'suppliers.id', '=', 'purchase_orders.supplier_id')
            ->whereNotNull('purchase_orders.received_at')
            ->whereNotNull('purchase_orders.order_date')
            ->whereBetween('purchase_orders.order_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('purchase_orders.branch_id', $branchId))
            ->selectRaw('suppliers.name as supplier')
            ->selectRaw('COUNT(*) as orders')
            ->selectRaw('ROUND(AVG(EXTRACT(EPOCH FROM (purchase_orders.received_at - purchase_orders.order_date)) / 86400)::numeric, 1) as days')
            ->groupBy('suppliers.id', 'suppliers.name')
            ->orderByDesc('orders')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function supplierReturns(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('supplier_returns')
            ->join('suppliers', 'suppliers.id', '=', 'supplier_returns.supplier_id')
            ->where('supplier_returns.status', 'active')
            ->whereBetween('supplier_returns.return_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('supplier_returns.branch_id', $branchId))
            ->selectRaw('suppliers.name as supplier')
            ->selectRaw('COUNT(*) as count')
            ->selectRaw('SUM(supplier_returns.total_amount) as value')
            ->selectRaw('SUM(CASE WHEN supplier_returns.credit_received_at IS NOT NULL THEN 1 ELSE 0 END) as credited')
            ->groupBy('suppliers.id', 'suppliers.name')
            ->orderByDesc('value')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        return ['rows' => $rows, 'total' => round((float) collect($rows)->sum('value'), 2)];
    }

    private function lowStock(?int $branchId): array
    {
        return DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->join('branches', 'branches.id', '=', 'stocks.branch_id')
            ->whereColumn('stocks.current_stock', '<=', 'stocks.reorder_level')
            ->when($branchId, fn ($q) => $q->where('stocks.branch_id', $branchId))
            ->orderByRaw('(stocks.reorder_level - stocks.current_stock) DESC')
            ->limit(60)
            ->get([
                'branches.name as branch',
                'products.name as product',
                'products.sku',
                'stocks.current_stock as stock',
                'stocks.reorder_level as reorder',
                DB::raw('GREATEST(stocks.reorder_level - stocks.current_stock, 0) as shortfall'),
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function stockAging(?int $branchId): array
    {
        return DB::table('stock_lots')
            ->join('products', 'products.id', '=', 'stock_lots.product_id')
            ->where('stock_lots.quantity_remaining', '>', 0)
            ->when($branchId, fn ($q) => $q->where('stock_lots.branch_id', $branchId))
            ->selectRaw("CASE
                WHEN stock_lots.received_at >= NOW() - INTERVAL '30 days' THEN '0-30 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '60 days' THEN '31-60 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '90 days' THEN '61-90 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '180 days' THEN '91-180 days'
                ELSE 'Over 180 days' END as bucket")
            ->selectRaw('SUM(stock_lots.quantity_remaining) as quantity')
            ->selectRaw('SUM(stock_lots.quantity_remaining * COALESCE(products.buying_price, 0)) as value')
            ->groupByRaw("CASE
                WHEN stock_lots.received_at >= NOW() - INTERVAL '30 days' THEN '0-30 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '60 days' THEN '31-60 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '90 days' THEN '61-90 days'
                WHEN stock_lots.received_at >= NOW() - INTERVAL '180 days' THEN '91-180 days'
                ELSE 'Over 180 days' END")
            ->orderByRaw('bucket ASC')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function deadStock(?int $branchId): array
    {
        $lastSales = DB::table('sale_items')
            ->join('sales', 'sales.id', '=', 'sale_items.sale_id')
            ->selectRaw('sale_items.product_id, MAX(sales.created_at) as last_sale')
            ->groupBy('sale_items.product_id');

        return DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->join('branches', 'branches.id', '=', 'stocks.branch_id')
            ->leftJoinSub($lastSales, 'sold', 'sold.product_id', '=', 'products.id')
            ->where('stocks.current_stock', '>', 0)
            ->where(function ($q) {
                $q->whereNull('sold.last_sale')
                    ->orWhere('sold.last_sale', '<', now()->subDays(90));
            })
            ->when($branchId, fn ($q) => $q->where('stocks.branch_id', $branchId))
            ->orderByRaw('stocks.current_stock * COALESCE(products.buying_price, 0) DESC')
            ->limit(60)
            ->get([
                'products.name as product',
                'branches.name as branch',
                'stocks.current_stock as stock',
                DB::raw('stocks.current_stock * COALESCE(products.buying_price, 0) as value'),
                'sold.last_sale',
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function stockTurnover(Carbon $start, Carbon $end, ?int $branchId, float $currentValue): array
    {
        $from = $end->copy()->subDays(90)->startOfDay();

        $inventory = DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->when($branchId, fn ($q) => $q->where('stocks.branch_id', $branchId))
            ->selectRaw('stocks.product_id')
            ->selectRaw('SUM(stocks.current_stock) as stock')
            ->selectRaw('SUM(stocks.current_stock * COALESCE(products.buying_price, 0)) as value')
            ->groupBy('stocks.product_id');

        $rows = $this->salesItemsQuery($from, $end, $branchId)
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->leftJoinSub($inventory, 'inv', 'inv.product_id', '=', 'products.id')
            ->selectRaw('products.name as product')
            ->selectRaw('SUM(sale_items.quantity) as sold')
            ->selectRaw('SUM(sale_items.quantity * COALESCE(sale_items.unit_cost, products.buying_price)) as cogs')
            ->selectRaw('COALESCE(MAX(inv.stock), 0) as stock')
            ->selectRaw('COALESCE(MAX(inv.value), 0) as value')
            ->groupBy('products.id', 'products.name')
            ->orderByDesc('cogs')
            ->limit(40)
            ->get()
            ->map(function ($row) {
                $sold = (float) $row->sold;
                $stock = (float) $row->stock;
                $daily = $sold / 90;

                return [
                    'product' => $row->product,
                    'sold' => round($sold, 3),
                    'cogs' => round((float) $row->cogs, 2),
                    'stock' => round($stock, 3),
                    'value' => round((float) $row->value, 2),
                    'days_cover' => $daily > 0 ? round($stock / $daily, 1) : null,
                ];
            })
            ->all();

        $cogs90 = round((float) collect($rows)->sum('cogs'), 2);
        $turns = $currentValue > 0 ? round($cogs90 / $currentValue, 2) : 0;

        return [
            'rows' => $rows,
            'turns' => $turns,
            'days_cover' => $turns > 0 ? round(90 / $turns, 1) : 0,
        ];
    }

    private function deliveryCosts(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $transfers = DB::table('stock_transfers')
            ->whereBetween('transfer_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('source_branch_id', $branchId))
            ->selectRaw('COUNT(*) as count, COALESCE(SUM(delivery_cost), 0) as cost')
            ->first();

        $purchases = DB::table('purchase_orders')
            ->whereBetween('order_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->selectRaw('COUNT(*) as count, COALESCE(SUM(delivery_cost), 0) as cost')
            ->first();

        return [
            ['type' => 'Stock transfers', 'count' => (int) ($transfers->count ?? 0), 'cost' => round((float) ($transfers->cost ?? 0), 2)],
            ['type' => 'Purchase orders', 'count' => (int) ($purchases->count ?? 0), 'cost' => round((float) ($purchases->cost ?? 0), 2)],
        ];
    }

    private function fuelSummary(Carbon $start, Carbon $end, ?int $branchId): array
    {
        $rows = DB::table('vehicle_fuel_entries')
            ->join('vehicles', 'vehicles.id', '=', 'vehicle_fuel_entries.vehicle_id')
            ->whereBetween('vehicle_fuel_entries.entry_date', [$start->toDateString(), $end->toDateString()])
            ->when($branchId, fn ($q) => $q->where('vehicles.branch_id', $branchId))
            ->selectRaw('vehicles.name as vehicle')
            ->selectRaw('COUNT(*) as entries')
            ->selectRaw('COALESCE(SUM(vehicle_fuel_entries.litres), 0) as litres')
            ->selectRaw('COALESCE(SUM(vehicle_fuel_entries.amount), 0) as cost')
            ->selectRaw('COALESCE(MAX(vehicle_fuel_entries.odometer) - MIN(vehicle_fuel_entries.odometer), 0) as km')
            ->groupBy('vehicles.id', 'vehicles.name')
            ->orderByDesc('cost')
            ->get()
            ->map(fn ($row) => (array) $row)
            ->all();

        return [
            'rows' => $rows,
            'entries' => (int) collect($rows)->sum('entries'),
            'cost' => round((float) collect($rows)->sum('cost'), 2),
        ];
    }

    private function recentLedger(?int $branchId): array
    {
        return DB::table('stock_adjustments')
            ->join('products', 'products.id', '=', 'stock_adjustments.product_id')
            ->leftJoin('users', 'users.id', '=', 'stock_adjustments.user_id')
            ->when($branchId, fn ($q) => $q->where('stock_adjustments.branch_id', $branchId))
            ->orderByDesc('stock_adjustments.created_at')
            ->limit(25)
            ->get([
                'stock_adjustments.created_at as at',
                'products.name as product',
                'stock_adjustments.movement_type as movement',
                'stock_adjustments.quantity',
                DB::raw("COALESCE(users.name, 'System') as user"),
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function recentSupplierPayments(?int $branchId): array
    {
        return DB::table('supplier_bill_payments')
            ->join('supplier_bills', 'supplier_bills.id', '=', 'supplier_bill_payments.supplier_bill_id')
            ->join('suppliers', 'suppliers.id', '=', 'supplier_bills.supplier_id')
            ->when($branchId, fn ($q) => $q->where('supplier_bill_payments.branch_id', $branchId))
            ->orderByDesc('supplier_bill_payments.paid_on')
            ->limit(25)
            ->get([
                'supplier_bill_payments.paid_on',
                'suppliers.name as supplier',
                'supplier_bill_payments.amount',
                'supplier_bill_payments.method',
            ])
            ->map(fn ($row) => (array) $row)
            ->all();
    }

    private function dataHealth(?int $branchId): array
    {
        $missingCostQuery = DB::table('sale_items');
        if ($branchId) {
            $missingCostQuery->join('sales', 'sales.id', '=', 'sale_items.sale_id')
                ->where('sales.branch_id', $branchId);
        }
        $missingCost = (int) $missingCostQuery->whereNull('sale_items.unit_cost')->count();

        $negative = (int) DB::table('stocks')
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->where('current_stock', '<', 0)
            ->count();

        $overdue = DB::table('supplier_bills')
            ->whereNotIn('status', [SupplierBill::STATUS_PAID])
            ->whereNotNull('due_date')
            ->where('due_date', '<', now()->toDateString())
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));
        $overdueCount = (clone $overdue)->count();

        $lastSnapshot = StockValueSnapshot::query()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->max('snapshot_date');

        $rows = [
            ['check' => 'Sale lines missing cost snapshot', 'value' => $missingCost, 'status' => $missingCost === 0 ? 'Healthy' : 'Backfill needed'],
            ['check' => 'Stock rows below zero', 'value' => $negative, 'status' => $negative === 0 ? 'Healthy' : 'Investigate'],
            ['check' => 'Overdue supplier bills', 'value' => $overdueCount, 'status' => $overdueCount === 0 ? 'Healthy' : 'Follow up'],
            ['check' => 'Last stock value snapshot', 'value' => $lastSnapshot ?: 'None', 'status' => $lastSnapshot ? 'Recorded' : 'Run reports:snapshot-stock'],
        ];

        return [
            'missing_cost' => $missingCost,
            'negative_stock' => $negative,
            'overdue_bills' => $overdueCount,
            'last_snapshot' => $lastSnapshot,
            'rows' => $rows,
        ];
    }

    private function resolvePeriod(?string $from, ?string $to): array
    {
        if ($from === null && $to === null) {
            $start = now()->startOfMonth()->startOfDay();
            $end = now()->endOfMonth()->endOfDay();

            return [$start, $end];
        }

        if ($from !== null && $to === null) {
            $start = Carbon::parse($from)->startOfDay();

            return [$start, $start->copy()->endOfMonth()->endOfDay()];
        }

        if ($from === null && $to !== null) {
            $end = Carbon::parse($to)->endOfDay();
            $start = $end->copy()->startOfMonth()->startOfDay();

            return [$start, $end];
        }

        $start = Carbon::parse($from)->startOfDay();
        $end = Carbon::parse($to)->endOfDay();

        if ($start->greaterThan($end)) {
            throw ValidationException::withMessages([
                'from' => 'The start date must be on or before the end date.',
            ]);
        }

        return [$start, $end];
    }

    private function periodLabel(Carbon $start, Carbon $end): string
    {
        $isFullMonth = $start->day === 1
            && $start->isSameMonth($end)
            && $end->day === $end->daysInMonth;

        if ($isFullMonth) {
            return $start->format('F Y');
        }

        $isFullYear = $start->month === 1
            && $start->day === 1
            && $end->month === 12
            && $end->day === 31
            && $start->year === $end->year;

        if ($isFullYear) {
            return (string) $start->year;
        }

        $format = $start->year === $end->year ? 'j M' : 'j M Y';

        return $start->format($format).' – '.$end->format('j M Y');
    }

    private function resolveBranch(Request $request, string $branch): ?int
    {
        $user = $request->user();

        if ($user && ! $user->isGlobal()) {
            return $user->branch_id ? (int) $user->branch_id : null;
        }

        if ($branch === '' || $branch === 'all') {
            return null;
        }

        return (int) $branch;
    }

    private function visibleBranches(Request $request)
    {
        $user = $request->user();

        return Branch::query()
            ->when($user && ! $user->isGlobal(), fn ($q) => $q->where('id', $user->branch_id))
            ->orderBy('name')
            ->get(['id', 'name']);
    }

    private function scopeBranch($query, ?int $branchId, string $column = 'branch_id'): void
    {
        if ($branchId) {
            $query->where($column, $branchId);
        }
    }

    private function table(string $key, string $title, array $columns, array $rows): array
    {
        return [
            'key' => $key,
            'title' => $title,
            'columns' => $columns,
            'rows' => $rows,
        ];
    }
}
