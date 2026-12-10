<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\CompanySetting;
use App\Models\CreditTransaction;
use App\Models\Customer;
use App\Models\CustomerDebt;
use App\Models\CustomerReturn;
use App\Models\CustomerReturnItem;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\ManualTransaction;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Stock;
use App\Support\DocumentNumber;
use App\Support\InvoiceLedger;
use App\Support\MoneyTrail;
use App\Support\OfferPricing;
use App\Support\PesapalGateway;
use App\Support\Quantity;
use App\Support\SaleStock;
use App\Support\StockLedger;
use App\Support\Tax;
use App\Support\ThermalPaper;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon; // 🟢 NEW MODEL
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class InvoiceController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $status = $request->input('status');
        $paymentStatus = $request->input('paymentStatus');

        // ... (Query building remains the same) ...
        $query = Invoice::with([
            'customer' => function ($q) {
                $q->select('id', 'name', 'credit_limit')
                    ->withSum(['debts' => function ($d) {
                        $d->where('status', 'active');
                    }], 'balance');
            },
            'user', 'branch', 'items.product', 'voidApprover', 'refunder',
        ]);

        if ($search) {
            // ... (Search logic remains same) ...
            $query->where(function ($q) use ($search) {
                $q->where('invoice_number', 'ilike', "%{$search}%")
                    ->orWhere('status', 'ilike', "%{$search}%")
                    ->orWhereHas('customer', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($dateFrom || $dateTo) {
            // ... (Date logic remains same) ...
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && $end) {
                $query->whereBetween('invoice_date', [$start, $end]);
            } elseif ($start) {
                $query->whereDate('invoice_date', '>=', $start);
            } elseif ($end) {
                $query->whereDate('invoice_date', '<=', $end);
            }
        }
        if ($status) {
            $query->where('status', $status);
        }

        if ($paymentStatus === 'outstanding') {
            $query->whereIn('payment_status', ['unpaid', 'partial']);
        } elseif ($paymentStatus) {
            $query->where('payment_status', $paymentStatus);
        }

        // 1. DRAFTS: Invoices waiting to be posted
        $draftCount = Invoice::where('status', 'draft')->count();

        // 2. OUTSTANDING: Money owed to us (Posted invoices not yet fully paid)
        // We calculate (Total - Paid) for all 'posted' invoices
        $outstanding = Invoice::where('status', 'posted')
            ->sum(DB::raw('total_amount - paid_amount'));

        // 3. COLLECTED: Actual cash in hand (Sum of paid_amount for valid invoices)
        // Exclude drafts and voided invoices
        $collected = Invoice::whereNotIn('status', ['draft', 'void'])
            ->sum('paid_amount');

        $stats = [
            'draft_count' => $draftCount,
            'outstanding' => $outstanding,
            'collected' => $collected,
        ];
        // 🟢 END NEW STATS

        // ... (Lookup data logic remains same) ...
        $customers = Customer::select('id', 'name', 'credit_limit')
            ->withSum(['debts' => function ($q) {
                $q->where('status', 'active');
            }], 'balance')
            ->get()
            ->map(function ($c) {
                $limit = $c->credit_limit ?? 0;
                $debt = $c->debts_sum_balance ?? 0;
                $available = max(0, $limit - $debt);

                return [
                    'id' => $c->id,
                    'name' => $c->name,
                    'credit_limit' => $limit,
                    'available_credit' => $available,
                ];
            });

        $products = Product::select('id', 'name', 'sku', 'retail_price', 'wholesale_price', 'special_price', 'tax_class', 'item_type', 'has_bom')->get();
        $activeOffers = OfferPricing::activeOffers();
        $products->each(function (Product $product) use ($activeOffers) {
            $offer = $activeOffers[(int) $product->id] ?? null;
            $product->setAttribute('offer', $offer ? [
                'id' => $offer->id,
                'label' => $offer->label,
                'value_label' => $offer->valueLabel(),
                'price' => (float) $offer->unitPriceFor((float) $product->retail_price),
            ] : null);
        });
        $productStocks = Stock::select('product_id', 'branch_id', 'current_stock')
            ->get()
            ->groupBy('product_id')
            ->map(fn ($stocks) => $stocks->keyBy('branch_id')->map(fn ($stock) => (float) $stock->current_stock));

        $totalCount = Invoice::count();
        $filteredCount = $query->count();

        $transform = function (Invoice $invoice) {
            // ... (Transform logic remains same) ...
            $custLimit = $invoice->customer->credit_limit ?? 0;
            $custDebt = $invoice->customer->debts_sum_balance ?? 0;
            $custAvailable = max(0, $custLimit - $custDebt);

            return [
                'id' => $invoice->id,
                'invoice_number' => $invoice->invoice_number,
                'invoice_date' => $invoice->invoice_date->format('Y-m-d'),
                'due_date' => $invoice->due_date ? $invoice->due_date->format('Y-m-d') : null,
                'customer_name' => $invoice->customer->name ?? 'Unknown',
                'customer_id' => $invoice->customer_id,
                'customer_credit_limit' => $custLimit,
                'customer_available_credit' => $custAvailable,
                'user_name' => $invoice->user->name ?? 'System',
                'branch_name' => $invoice->branch->name ?? 'N/A',
                'total_amount' => $invoice->total_amount,
                'paid_amount' => $invoice->paid_amount,
                'balance_due' => $invoice->total_amount - $invoice->paid_amount,
                'status' => $invoice->status,
                'payment_status' => $invoice->payment_status,
                'payment_arrangement' => $invoice->payment_arrangement,
                'notes' => $invoice->notes,
                'voided_at' => $invoice->voided_at ? $invoice->voided_at->format('Y-m-d H:i') : null,
                'voided_by_name' => $invoice->voidApprover->name ?? null,
                'void_reason' => $invoice->void_reason,
                'refunded_at' => $invoice->refunded_at ? $invoice->refunded_at->format('Y-m-d H:i') : null,
                'refunded_by_name' => $invoice->refunder->name ?? null,
                'items' => $invoice->items->map(fn ($item) => [
                    'product_id' => $item->product_id,
                    'product_name' => $item->product->name ?? 'N/A',
                    'quantity' => $item->quantity,
                    'unit_price' => $item->unit_price,
                    'price_category' => $item->price_category,
                    'sub_total' => $item->sub_total,
                ]),
            ];
        };

        // 🟢 FIX IS HERE
        if ($perPage === -1) {
            $all = $query->latest('created_at')->get()->map($transform);
            $invoices = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [], // 🟢 ADDED: Empty array so .map() doesn't crash
            ];
        } else {
            $paginator = $query->latest('created_at')->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $invoices = $paginator;
        }

        return Inertia::render('invoices/index', [
            'invoices' => $invoices,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'status', 'paymentStatus']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'lookupData' => [
                'customers' => $customers,
                'products' => $products,
                'productStocks' => $productStocks->toArray(),
            ],
            'tax' => CompanySetting::taxSettings(),
            'taxClasses' => Tax::options(),
            'stats' => $stats,
        ]);
    }

    /**
     * Display the invoice as a document with payment history and activity.
     */
    public function show(Invoice $invoice)
    {
        $invoice->load([
            'customer',
            'branch',
            'user',
            'items.product',
            'payments.user',
            'voidApprover',
            'refunder',
        ]);

        $returns = CustomerReturn::query()
            ->with(['items.product', 'user'])
            ->where('source_type', Invoice::class)
            ->where('source_id', $invoice->id)
            ->orderBy('return_date')
            ->orderBy('id')
            ->get();

        $activeReturns = $returns->where('status', CustomerReturn::STATUS_ACTIVE);

        $customer = $invoice->customer;
        $creditLimit = (float) ($customer->credit_limit ?? 0);
        $activeDebt = (float) CustomerDebt::where('customer_id', $invoice->customer_id)
            ->where('status', 'active')
            ->sum('balance');

        return Inertia::render('invoices/show', [
            'invoice' => [
                'id' => $invoice->id,
                'invoice_number' => $invoice->invoice_number,
                'invoice_date' => $invoice->invoice_date->format('Y-m-d'),
                'due_date' => $invoice->due_date?->format('Y-m-d'),
                'status' => $invoice->status,
                'payment_status' => $invoice->payment_status,
                'payment_arrangement' => $invoice->payment_arrangement,
                'sub_total' => (float) $invoice->sub_total,
                'tax_amount' => (float) $invoice->tax_amount,
                'discount_amount' => (float) $invoice->discount_amount,
                'total_amount' => (float) $invoice->total_amount,
                'paid_amount' => (float) $invoice->paid_amount,
                'balance_due' => (float) ($invoice->total_amount - $invoice->paid_amount),
                'notes' => $invoice->notes,
                'prepared_by' => $invoice->user->name ?? 'System',
                'branch_name' => $invoice->branch->name ?? 'N/A',
                'branch_address' => $invoice->branch->address ?? null,
                'branch_phone' => $invoice->branch->phone ?? null,
                'branch_email' => $invoice->branch->email ?? null,
                'customer_id' => $invoice->customer_id,
                'customer_name' => $customer->name ?? 'Unknown',
                'customer_phone' => $customer->number ?? null,
                'customer_email' => $customer->email ?? null,
                'customer_credit_limit' => $creditLimit,
                'customer_available_credit' => max(0, $creditLimit - $activeDebt),
                'voided_at' => $invoice->voided_at?->format('Y-m-d H:i'),
                'void_reason' => $invoice->void_reason,
                'voided_by_name' => $invoice->voidApprover->name ?? null,
                'refunded_at' => $invoice->refunded_at?->format('Y-m-d H:i'),
                'refunded_by_name' => $invoice->refunder->name ?? null,
                'items' => $invoice->items->map(fn (InvoiceItem $item) => [
                    'id' => $item->id,
                    'product_name' => $item->product->name ?? 'N/A',
                    'sku' => $item->product->sku ?? null,
                    'quantity' => (float) $item->quantity,
                    'unit_price' => (float) $item->unit_price,
                    'price_category' => $item->price_category,
                    'discount_amount' => (float) $item->discount_amount,
                    'sub_total' => (float) $item->sub_total,
                ])->values(),
            ],
            'payments' => $invoice->payments
                ->sortBy('payment_date')
                ->values()
                ->map(fn (Payment $payment) => [
                    'id' => $payment->id,
                    'amount' => (float) $payment->amount,
                    'method' => $payment->method,
                    'transaction_ref' => $payment->transaction_ref,
                    'status' => $payment->status,
                    'payment_date' => $payment->payment_date?->format('Y-m-d'),
                    'recorded_by' => $payment->user->name ?? 'System',
                ]),
            'returns' => $returns->map(fn (CustomerReturn $return) => [
                'id' => $return->id,
                'return_number' => $return->return_number,
                'return_date' => $return->return_date->format('Y-m-d'),
                'settlement' => $return->settlement,
                'refund_method' => $return->refund_method,
                'refund_reference' => $return->refund_reference,
                'credit_note_number' => $return->credit_note_number,
                'total_amount' => (float) $return->total_amount,
                'refunded_amount' => (float) $return->refunded_amount,
                'status' => $return->status,
                'reason' => $return->reason,
                'recorded_by' => $return->user->name ?? 'System',
                'items' => $return->items->map(fn (CustomerReturnItem $item) => [
                    'product_name' => $item->product->name ?? 'N/A',
                    'sku' => $item->product->sku ?? null,
                    'quantity' => (float) $item->quantity,
                    'unit_price' => (float) $item->unit_price,
                    'amount' => (float) $item->amount,
                    'disposition' => $item->disposition,
                ])->values(),
            ])->values(),
            'returns_summary' => [
                'returned_total' => round((float) $activeReturns->sum('total_amount'), 2),
                'refunded_total' => round((float) $activeReturns->sum('refunded_amount'), 2),
                'credit_total' => round(
                    (float) $activeReturns
                        ->where('settlement', CustomerReturn::SETTLEMENT_CREDIT)
                        ->sum('total_amount'),
                    2
                ),
                'net_total' => round(
                    (float) $invoice->total_amount - (float) $activeReturns->sum('total_amount'),
                    2
                ),
            ],
        ]);
    }

    public function store(Request $request)
    {
        if (! Auth::user()->branchCanSell()) {
            return back()->with('error', 'This branch is not set up to sell to customers.');
        }

        $validated = $request->validate([
            'customer_id' => 'required|exists:customers,id',
            'invoice_date' => 'required|date',
            'due_date' => 'nullable|date|after_or_equal:invoice_date',
            'payment_arrangement' => 'required|in:full,partial',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.unit_price' => 'required|numeric|min:0',
            'items.*.price_category' => 'required|in:retail,wholesale,special,manual,offer',
        ]);

        DB::beginTransaction();
        try {
            $invoiceNumber = DocumentNumber::next('INV', 'invoices', 'invoice_number');

            [$itemsToCreate, $subTotal, $taxTotal] = $this->resolveItems($validated['items']);

            $invoice = Invoice::create([
                'customer_id' => $validated['customer_id'],
                'invoice_number' => $invoiceNumber,
                'invoice_date' => $validated['invoice_date'],
                'due_date' => $validated['due_date'] ?? null,
                'payment_arrangement' => $validated['payment_arrangement'],
                'notes' => $validated['notes'] ?? null,
                'sub_total' => $subTotal,
                'tax_amount' => $taxTotal,
                'total_amount' => $subTotal,
                'status' => 'draft',
                'payment_status' => 'unpaid',
            ]);

            $invoice->items()->saveMany($itemsToCreate);

            DB::commit();
            // 🟢 NOTIFY BRANCH
            $this->notifyBranch(
                $invoice->branch_id,
                'Draft Invoice Created',
                "Invoice #{$invoiceNumber} created by ".Auth::user()->name.'. Status: Draft.',
                route('invoices.index')
            );

            return redirect()->route('invoices.index')->with('success', 'Draft Invoice created successfully.');

        } catch (ValidationException $e) {
            DB::rollBack();
            throw $e;
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Invoice Creation Failed: '.$e->getMessage());

            return back()->with('error', 'Failed to create invoice: '.$e->getMessage());
        }
    }

    public function update(Request $request, Invoice $invoice)
    {
        if ($invoice->status !== 'draft') {
            return back()->with('error', 'Only DRAFTS can be edited.');
        }

        $validated = $request->validate([
            'customer_id' => 'required|exists:customers,id',
            'invoice_date' => 'required|date',
            'due_date' => 'nullable|date',
            'payment_arrangement' => 'required|in:full,partial',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.unit_price' => 'required|numeric|min:0',
            'items.*.price_category' => 'required|in:retail,wholesale,special,manual,offer',
        ]);

        DB::beginTransaction();
        try {
            [$itemsToCreate, $subTotal, $taxTotal] = $this->resolveItems($validated['items']);

            $invoice->update([
                'customer_id' => $validated['customer_id'],
                'invoice_date' => $validated['invoice_date'],
                'due_date' => $validated['due_date'] ?? null,
                'payment_arrangement' => $validated['payment_arrangement'],
                'notes' => $validated['notes'] ?? null,
                'sub_total' => $subTotal,
                'tax_amount' => $taxTotal,
                'total_amount' => $subTotal,
            ]);

            $invoice->items()->delete();
            $invoice->items()->saveMany($itemsToCreate);

            DB::commit();

            return back()->with('success', 'Draft Invoice updated successfully.');

        } catch (ValidationException $e) {
            DB::rollBack();
            throw $e;
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Invoice Update Failed: '.$e->getMessage());

            return back()->with('error', 'Failed to update invoice: '.$e->getMessage());
        }
    }

    public function destroy(Invoice $invoice)
    {
        if ($invoice->status !== 'draft') {
            return back()->with('error', 'Only DRAFTS can be deleted.');
        }

        $invoice->items()->delete();
        $invoice->delete();

        return back()->with('success', 'Draft invoice deleted.');
    }

    /**
     * POST ACTION: Finalize Invoice, Deduct Stock, Set as Unpaid.
     */
    public function post(Invoice $invoice)
    {
        if (! Auth::user()->branchCanSell()) {
            return back()->with('error', 'This branch is not set up to sell to customers.');
        }

        if ($invoice->status !== 'draft') {
            return back()->with('error', 'Invoice is already posted.');
        }

        if ($invoice->customer?->isSystemRecord() && $invoice->payment_arrangement !== 'full') {
            return back()->with('error', 'Walk-in customers cannot have Partial arrangements.');
        }

        $reason = AdjustmentReason::firstOrCreate(
            ['name' => 'Invoice'],
            ['name' => 'Invoice', 'type' => 'out']
        );

        DB::beginTransaction();
        try {
            $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();

            if ($invoice->status !== 'draft') {
                throw new \RuntimeException('Invoice is already posted.');
            }

            $invoice->load('items.product.components.component');

            // 1. DEDUCT STOCK (services and recipe parents handled by SaleStock)
            foreach ($invoice->items as $item) {
                SaleStock::sell(
                    $item->product,
                    (int) $invoice->branch_id,
                    Quantity::normalize($item->quantity),
                    StockLedger::SALE,
                    $invoice,
                    $reason->id,
                    "Invoice Posted: {$invoice->invoice_number}",
                );
            }

            // 🟢 UPDATE INVOICE ONLY (Do not create Sale yet)
            // Invoice table typically allows 'unpaid'.
            // We do NOT create the Sale record here to avoid the "Sales Table Check Constraint" error.
            $invoice->update([
                'status' => 'posted',
                'payment_status' => 'unpaid',
            ]);

            // A partial arrangement means the balance belongs on the customer's
            // account from the moment the invoice is posted, so the AR ledger,
            // aging and credit-limit checks see it immediately.
            if ($invoice->payment_arrangement === 'partial'
                && (float) $invoice->total_amount > 0
                && $invoice->customer_id) {
                $alreadyOnAccount = CustomerDebt::where('customer_id', $invoice->customer_id)
                    ->where('source_type', Invoice::class)
                    ->where('source_id', $invoice->id)
                    ->where('status', 'active')
                    ->exists();

                if (! $alreadyOnAccount) {
                    $customer = Customer::whereKey($invoice->customer_id)->lockForUpdate()->first();
                    $currentDebt = (float) CustomerDebt::where('customer_id', $invoice->customer_id)
                        ->where('status', 'active')
                        ->lockForUpdate()
                        ->get()
                        ->sum('balance');
                    $newDebt = round((float) $invoice->total_amount - (float) $invoice->paid_amount, 2);
                    $limit = (float) ($customer->credit_limit ?? 0);

                    if (! $customer || ($currentDebt + $newDebt) > ($limit + 0.009)) {
                        throw new \RuntimeException(
                            'Credit limit exceeded for '.($customer->name ?? 'this customer').'. '
                            .'Posting this balance on account would bring the debt to '
                            .number_format($currentDebt + $newDebt, 2).' against a limit of '.number_format($limit, 2)
                            .'. Raise the limit or collect payment first.'
                        );
                    }

                    CustomerDebt::create([
                        'customer_id' => $invoice->customer_id,
                        'branch_id' => $invoice->branch_id,
                        'user_id' => Auth::id(),
                        'source_type' => Invoice::class,
                        'source_id' => $invoice->id,
                        'principal_amount' => $newDebt,
                        'balance' => $newDebt,
                        'due_date' => $invoice->due_date ?: Carbon::now()->addDays(30),
                        'status' => 'active',
                        'notes' => "Balance on account for invoice {$invoice->invoice_number}",
                    ]);
                }
            }

            DB::commit();
            // 🟢 NOTIFY BRANCH
            $this->notifyBranch(
                $invoice->branch_id,
                'Invoice Posted',
                "Invoice #{$invoice->invoice_number} is now live. Stock deducted.",
                route('invoices.index')
            );

            return back()->with('success', 'Invoice Posted. Ready for Payment.');

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Invoice Posting Failed: '.$e->getMessage());

            return back()->with('error', 'Error Posting: '.$e->getMessage());
        }
    }

    /**
     * VOID ACTION: Reverse Invoice and Stock.
     */
    public function void(Invoice $invoice)
    {
        if ($invoice->status !== 'posted') {
            return back()->with('error', 'Only POSTED invoices can be voided.');
        }

        if ($this->hasActiveReturns($invoice)) {
            return back()->with('error', 'This invoice has returns recorded. Cancel the returns first, or void the remaining lines from the Returns register.');
        }

        $reason = AdjustmentReason::firstOrCreate(
            ['name' => 'Void Invoice'],
            ['name' => 'Void Invoice', 'type' => 'in']
        );

        DB::beginTransaction();
        try {
            $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $invoice->load('items.product.components.component');

            if ($invoice->status !== 'posted') {
                throw new \RuntimeException('Only posted invoices can be voided.');
            }

            // Money already taken in must leave through the refund path so the
            // cash drawer and the customer's account both stay correct.
            if (MoneyTrail::cashIn($invoice) > 0) {
                throw new \RuntimeException('This invoice has payments recorded. Refund it instead of voiding.');
            }

            // 1. REVERSE STOCK (services and recipe parents handled by SaleStock)
            foreach ($invoice->items as $item) {
                SaleStock::restore(
                    $item->product,
                    (int) $invoice->branch_id,
                    Quantity::normalize($item->quantity),
                    StockLedger::SALE_VOID,
                    $invoice,
                    $reason->id,
                    "Invoice Voided: {$invoice->invoice_number}",
                );
            }

            // 2. CANCEL LEDGER (Sale) - Only if it exists!
            $sale = Sale::where('source_id', $invoice->id)
                ->where('source_type', Invoice::class)
                ->first();

            if ($sale) {
                $sale->update(['status' => 'cancelled', 'payment_status' => 'partial']);
            }

            // 3. CLEAR ANY BALANCE HELD ON THE CUSTOMER'S ACCOUNT
            CustomerDebt::where('customer_id', $invoice->customer_id)
                ->where('source_type', Invoice::class)
                ->where('source_id', $invoice->id)
                ->where('status', 'active')
                ->update([
                    'balance' => 0,
                    'status' => 'cleared',
                    'settled_at' => now(),
                    'written_off_at' => now(),
                    'notes' => DB::raw("coalesce(notes || ' | ', '') || 'Invoice voided'"),
                ]);

            // 4. UPDATE INVOICE
            $invoice->update([
                'status' => 'void',
                'voided_at' => now(),
                'voided_by' => Auth::id(),
                'void_reason' => 'Manual Void',
            ]);

            DB::commit();
            // 🟢 NOTIFY BRANCH
            $this->notifyBranch(
                $invoice->branch_id,
                'Invoice Voided',
                "Invoice #{$invoice->invoice_number} was VOIDED by ".Auth::user()->name.'. Stock returned.',
                route('invoices.index')
            );

            return back()->with('success', 'Invoice Voided successfully. Stock returned.');

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Invoice Void Failed: '.$e->getMessage());

            return back()->with('error', 'Failed to void invoice: '.$e->getMessage());
        }
    }

    /**
     * PAYMENT ACTION: Receive Money & Create/Update Sales Ledger
     */
    public function addPayment(Request $request, Invoice $invoice)
    {
        Log::info("💰 Payment Started | Invoice: {$invoice->invoice_number}", $request->all());

        if ($invoice->status !== 'posted') {
            return back()->with('error', 'Invoice must be POSTED before adding payments.');
        }

        $validated = $request->validate([
            'payments' => 'required|array|min:1',
            'payments.*.amount' => 'required|numeric|min:0.01',
            'payments.*.method' => 'required|in:cash,mpesa,card,bank_transfer,credit_limit,other',
            'payments.*.transaction_ref' => 'nullable|string|max:120',
            'payments.*.mpesaMode' => 'nullable|string',
            'payments.*.gateway' => 'nullable|string|max:40',
            'payments.*.card_type' => 'nullable|string|max:20',
            'payments.*.card_last_four' => 'nullable|string|max:4',
            'payments.*.card_auth_code' => 'nullable|string|max:40',
            'payments.*.payment_date' => 'required|date',
        ]);

        DB::beginTransaction();
        try {
            $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();

            if ($invoice->status !== 'posted') {
                throw new \RuntimeException('Invoice must be POSTED before adding payments.');
            }

            $groupId = 'GRP-'.strtoupper(Str::random(8));
            $remaining = round((float) $invoice->total_amount - (float) $invoice->paid_amount, 2);
            $appliedTotal = 0.0;
            $change = 0.0;

            foreach ($validated['payments'] as $line) {
                $method = $line['method'];
                $tendered = round((float) $line['amount'], 2);
                $date = $line['payment_date'];
                $ref = $line['transaction_ref'] ?? null;

                BranchPaymentSetting::assertEnabled((int) $invoice->branch_id, $method);

                if ($remaining <= 0.009) {
                    break;
                }

                if ($ref && Payment::where('payable_type', Invoice::class)
                    ->where('payable_id', $invoice->id)
                    ->where('transaction_ref', $ref)
                    ->where('status', 'completed')
                    ->exists()) {
                    throw new \RuntimeException("Payment reference {$ref} is already recorded for this invoice.");
                }

                if ($method === 'credit_limit') {
                    if (MoneyTrail::invoiceDebtBalance($invoice) > 0.009) {
                        throw new \RuntimeException('This invoice balance is already on the customer\'s account.');
                    }
                    if ($tendered > $remaining + 0.009) {
                        throw new \RuntimeException('Credit amount cannot exceed the invoice balance.');
                    }
                }

                $amount = min($tendered, $remaining);
                $lineChange = $method === 'credit_limit' ? 0 : round($tendered - $amount, 2);

                $childModel = null;

                // --- Payment Creation Logic ---
                if ($method === 'mpesa') {
                    // Claim the confirmed Daraja transaction so one receipt
                    // cannot be posted to two invoices.
                    $childModel = \App\Models\MpesaTransaction::claimConfirmed((int) $invoice->branch_id, $ref, $tendered);

                    if (! $childModel) {
                        MoneyTrail::assertReferenceUnused($ref);
                        $childModel = ManualTransaction::create([
                            'method_category' => 'mpesa_manual', 'reference_no' => $ref, 'amount_tendered' => $tendered,
                            'notes' => ($line['mpesaMode'] ?? null) === 'stk' ? 'M-Pesa STK (Orphan)' : 'Manual M-Pesa',
                        ]);
                    }
                } elseif (in_array($method, ['cash', 'bank_transfer', 'other'])) {
                    MoneyTrail::assertReferenceUnused($ref);
                    $category = match ($method) {
                        'cash' => 'cash', 'bank_transfer' => 'bank_transfer', default => 'other'
                    };
                    $childModel = ManualTransaction::create([
                        'method_category' => $category, 'reference_no' => $ref, 'amount_tendered' => $tendered,
                    ]);
                } elseif ($method === 'card') {
                    $claimed = PesapalGateway::claim((int) $invoice->branch_id, $ref, $tendered);

                    if (($line['gateway'] ?? null) === PesapalGateway::PROVIDER && ! $claimed) {
                        throw new \RuntimeException('This card payment is not confirmed by Pesapal yet. Finish it on the card page, or record the card manually.');
                    }

                    $childModel = CardTransaction::create([
                        'card_type' => $line['card_type'] ?? 'card',
                        'auth_code' => $line['card_auth_code'] ?? $ref,
                        'last_four' => $line['card_last_four'] ?? null,
                    ]);
                } elseif ($method === 'credit_limit') {
                    $customer = $invoice->customer_id
                        ? Customer::whereKey($invoice->customer_id)->lockForUpdate()->first()
                        : null;
                    if (! $customer) {
                        throw new \RuntimeException('Credit sales need a customer.');
                    }
                    $currentDebt = (float) CustomerDebt::where('customer_id', $customer->id)
                        ->where('status', 'active')
                        ->lockForUpdate()
                        ->get()
                        ->sum('balance');
                    if (($currentDebt + $amount) > ((float) $customer->credit_limit + 0.009)) {
                        throw new \RuntimeException('Credit limit exceeded for '.$customer->name.'.');
                    }
                    $debt = CustomerDebt::create([
                        'customer_id' => $customer->id,
                        'branch_id' => $invoice->branch_id,
                        'user_id' => Auth::id(),
                        'source_type' => Invoice::class,
                        'source_id' => $invoice->id,
                        'principal_amount' => $amount,
                        'balance' => $amount,
                        'due_date' => $invoice->due_date ?: Carbon::now()->addDays(30),
                        'status' => 'active',
                        'notes' => "Credit settlement for invoice {$invoice->invoice_number}",
                    ]);
                    $childModel = CreditTransaction::create([
                        'customer_id' => $customer->id, 'customer_debt_id' => $debt->id, 'amount' => $amount, 'running_balance' => $currentDebt + $amount,
                    ]);
                }

                if (! $childModel) {
                    throw new \RuntimeException("Unsupported payment method: {$method}.");
                }

                $payment = Payment::create([
                    'branch_id' => $invoice->branch_id,
                    'user_id' => Auth::id(),
                    'payment_group_id' => $groupId,
                    'payable_type' => Invoice::class,
                    'payable_id' => $invoice->id,
                    'invoice_id' => $invoice->id,
                    'method_type' => $childModel->getMorphClass(),
                    'method_id' => $childModel->id,
                    'method' => $method,
                    'gateway' => $line['gateway'] ?? null,
                    'meta' => ['tendered' => $tendered, 'change' => $lineChange],
                    'transaction_ref' => $ref,
                    'amount' => $amount,
                    'status' => 'completed',
                    'payment_date' => $date,
                ]);

                if ($childModel instanceof \App\Models\MpesaTransaction) {
                    $childModel->update(['payment_id' => $payment->id]);
                }

                if ($method !== 'credit_limit') {
                    MoneyTrail::reduceInvoiceDebt($invoice, $amount);
                    $change = round($change + $lineChange, 2);
                }

                $appliedTotal = round($appliedTotal + $amount, 2);
                $remaining = round($remaining - $amount, 2);
            }

            if ($appliedTotal <= 0) {
                throw new \RuntimeException('This invoice is already fully paid.');
            }

            // 🟢 2. RECORD CHANGE (If Any)
            if ($change > 0) {
                MoneyTrail::payOut(
                    'change',
                    $change,
                    'cash',
                    $invoice,
                    null,
                    $invoice->customer_id,
                    "Change for invoice {$invoice->invoice_number}",
                );
            }

            // 🟢 UPDATE INVOICE
            $newPaidAmount = round((float) $invoice->paid_amount + $appliedTotal, 2);
            $invStatus = $newPaidAmount >= ((float) $invoice->total_amount - 0.01) ? 'paid' : 'partial';

            $invoice->update([
                'paid_amount' => $newPaidAmount,
                'payment_status' => $invStatus,
            ]);

            // 🟢 CREATE OR UPDATE SALE (Lazy Load)
            InvoiceLedger::sync($invoice, $newPaidAmount, $invStatus);

            DB::commit();

            // 🟢 NOTIFY BRANCH
            $paymentMessage = 'Payment of '.number_format($appliedTotal)." received for Invoice #{$invoice->invoice_number}.";
            if ($change > 0) {
                $paymentMessage .= ' Change given: '.number_format($change);
            }

            $this->notifyBranch(
                $invoice->branch_id,
                'Payment Received',
                $paymentMessage,
                route('invoices.index')
            );

            // Helpful message
            $msg = $change > 0
                ? 'Payment Recorded. Change Due: KSh '.number_format($change, 2)
                : 'Payment Recorded Successfully.';

            return back()->with('success', $msg);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Payment Error: '.$e->getMessage());

            return back()->with('error', 'Error: '.$e->getMessage());
        }
    }

    public function refund(Invoice $invoice)
    {
        // 1. Checks
        if ($invoice->status !== 'posted') {
            return back()->with('error', 'Only POSTED invoices can be refunded.');
        }

        if ($this->hasActiveReturns($invoice)) {
            return back()->with('error', 'This invoice has returns recorded. Record further refunds from the Returns register so stock is not restored twice.');
        }

        if ($invoice->paid_amount <= 0) {
            return back()->with('error', 'No payments found to refund. Use VOID instead.');
        }

        $reason = AdjustmentReason::firstOrCreate(
            ['name' => 'Refunded Invoice'],
            ['name' => 'Refunded Invoice', 'type' => 'in']
        );

        DB::beginTransaction();
        try {
            $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $invoice->load(['items.product.components.component', 'customer']);

            if ($invoice->status !== 'posted') {
                throw new \RuntimeException('Only posted invoices can be refunded.');
            }

            // Only cash that actually reached the till can be handed back.
            $refundAmount = MoneyTrail::refundableCash($invoice);

            if ($refundAmount <= 0) {
                throw new \RuntimeException('No cash is available to refund on this invoice. Use VOID if nothing was paid.');
            }

            // ---------------------------------------------------------
            // A. RETURN STOCK (Inventory)
            // ---------------------------------------------------------
            foreach ($invoice->items as $item) {
                SaleStock::restore(
                    $item->product,
                    (int) $invoice->branch_id,
                    Quantity::normalize($item->quantity),
                    StockLedger::REFUND,
                    $invoice,
                    $reason->id,
                    "Refunded: {$invoice->invoice_number}",
                );
            }

            // ---------------------------------------------------------
            // B. LOG MONEY OUT (Cash Flow)
            // ---------------------------------------------------------
            MoneyTrail::payOut(
                'refund',
                $refundAmount,
                'cash',
                $invoice,
                null,
                $invoice->customer_id,
                "Full refund for Invoice #{$invoice->invoice_number}",
            );

            // ---------------------------------------------------------
            // C. UPDATE LEDGER (Sales Table)
            // ---------------------------------------------------------
            $sale = Sale::where('source_id', $invoice->id)
                ->where('source_type', Invoice::class)
                ->first();

            if ($sale) {
                $sale->update([
                    'status' => 'returned',
                    'paid_amount' => max(round((float) $sale->paid_amount - $refundAmount, 2), 0),
                ]);
                Log::info("✅ Sale #{$sale->id} marked as returned.");
            } else {
                Log::warning("⚠️ No Sale record found for Invoice #{$invoice->id} during refund.");
            }

            // ---------------------------------------------------------
            // D. CLEAR ANY BALANCE ON THE CUSTOMER'S ACCOUNT
            // ---------------------------------------------------------
            CustomerDebt::where('customer_id', $invoice->customer_id)
                ->where('source_type', Invoice::class)
                ->where('source_id', $invoice->id)
                ->where('status', 'active')
                ->update([
                    'balance' => 0,
                    'status' => 'cleared',
                    'settled_at' => now(),
                    'written_off_at' => now(),
                    'notes' => DB::raw("coalesce(notes || ' | ', '') || 'Written off: invoice refunded'"),
                ]);

            // ---------------------------------------------------------
            // E. UPDATE INVOICE STATUS
            // ---------------------------------------------------------
            $invoice->update([
                'status' => 'refunded',
                'paid_amount' => max(round((float) $invoice->paid_amount - $refundAmount, 2), 0),
                'refunded_at' => now(),
                'refunded_by' => Auth::id(),
            ]);

            DB::commit();
            // 🟢 NOTIFY BRANCH
            $this->notifyBranch(
                $invoice->branch_id,
                'Invoice Refunded',
                'Refund of KSh '.number_format($refundAmount)." processed for Invoice #{$invoice->invoice_number} by ".Auth::user()->name,
                route('invoices.index')
            );

            return back()->with('success', 'Refund Processed. Stock returned & Cash logged.');

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Refund Failed: '.$e->getMessage());

            return back()->with('error', 'Refund failed: '.$e->getMessage());
        }
    }

    public function printReceipt(Invoice $invoice)
    {
        // Ensure we have the payment history loaded
        $invoice->load(['customer', 'branch', 'user', 'items.product', 'payments']);

        $pdf = Pdf::loadView('invoices.receipt-pdf', compact('invoice'))
            ->setPaper('a5', 'portrait'); // A5 is standard for professional receipts (half A4)

        // Stream allows them to print immediately from browser
        return $pdf->stream("Receipt_{$invoice->invoice_number}.pdf");
    }

    public function thermalReceipt(Invoice $invoice)
    {
        $invoice->load(['customer', 'branch', 'user', 'items.product', 'payments']);

        $pdf = Pdf::loadView('invoices.thermal-receipt', compact('invoice'))
            ->setPaper(ThermalPaper::size($invoice->items->count(), $invoice->payments->count() + 4), 'portrait');

        return $pdf->stream("Receipt_{$invoice->invoice_number}_80mm.pdf");
    }

    public function exportSinglePdf(Invoice $invoice)
    {
        // 🟢 LOAD EVERYTHING: Context, Items, Payments, and Audit Users
        $invoice->load([
            'customer',
            'branch',
            'user',
            'items.product',
            'payments.user', // Load who took the payment
            'voidApprover',
            'refunder',
        ]);

        $pdf = Pdf::loadView('invoices.single-pdf', compact('invoice'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("Invoice_{$invoice->invoice_number}.pdf");
    }

    public function exportSingleExcel(Invoice $invoice)
    {
        $invoice->load(['customer', 'branch', 'user', 'items.product']);

        return Excel::download(new class($invoice) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $invoice;

            public function __construct($invoice)
            {
                $this->invoice = $invoice;
            }

            public function collection()
            {
                $rows = collect([]);
                foreach ($this->invoice->items as $item) {
                    $rows->push([$this->invoice->invoice_number, $this->invoice->invoice_date->format('Y-m-d'), $this->invoice->customer->name, Str::upper($this->invoice->status), $item->product->name, $item->quantity, $item->unit_price, $item->sub_total]);
                }

                return $rows;
            }

            public function headings(): array
            {
                return ['Invoice #', 'Date', 'Customer', 'Status', 'Product', 'Qty', 'Unit Price', 'Total'];
            }
        }, "invoice_{$invoice->invoice_number}.xlsx");
    }

    public function bulkExportPDF($ids)
    {
        $idArray = explode(',', $ids);
        $invoices = Invoice::whereIn('id', $idArray)->with(['customer', 'branch', 'user'])->withCount('items')->latest()->get();
        if ($invoices->isEmpty()) {
            return back()->with('error', 'No invoices selected.');
        }
        $pdf = Pdf::loadView('invoices.bulk-pdf', compact('invoices'))->setPaper('a4', 'portrait');

        return $pdf->download('invoices_register.pdf');
    }

    public function bulkExportExcel($ids)
    {
        $idArray = explode(',', $ids);
        $invoices = Invoice::whereIn('id', $idArray)->with(['customer', 'branch', 'user'])->withCount('items')->latest()->get();
        if ($invoices->isEmpty()) {
            return back()->with('error', 'No invoices selected.');
        }

        return Excel::download(new class($invoices) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $invoices;

            public function __construct($invoices)
            {
                $this->invoices = $invoices;
            }

            public function collection()
            {
                return $this->invoices->map(fn ($inv) => [$inv->id, $inv->invoice_number, $inv->customer->name, $inv->branch->name, $inv->total_amount, $inv->paid_amount, Str::upper($inv->status), $inv->invoice_date->format('Y-m-d'), $inv->user->name]);
            }

            public function headings(): array
            {
                return ['ID', 'Invoice #', 'Customer', 'Branch', 'Total', 'Paid', 'Status', 'Date', 'Created By'];
            }
        }, 'invoices_register.xlsx');
    }

    /**
     * Re-price lines against the catalogue so offers and tiers cannot be
     * tampered with by a stale or edited cart. Tax is snapshotted per line at
     * this moment; the line total stored is what the customer pays.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array{0: array<int, InvoiceItem>, 1: float, 2: float}
     */
    private function resolveItems(array $items): array
    {
        $products = Product::whereIn('id', collect($items)->pluck('product_id'))
            ->get()
            ->keyBy('id');
        $taxSettings = CompanySetting::taxSettings();

        $subTotal = 0;
        $taxTotal = 0;
        $models = [];

        foreach (array_values($items) as $index => $item) {
            $product = $products->get((int) $item['product_id']);

            // Serial-tracked goods must go through the POS so the sold unit,
            // its IMEI and the warranty snapshot are recorded on the receipt.
            if ($product?->tracks_serial) {
                throw ValidationException::withMessages([
                    "items.{$index}.product_id" => "{$product->name} is serial-tracked. Sell it at the POS so the IMEI and warranty are recorded.",
                ]);
            }

            $line = OfferPricing::resolveLine(
                $product,
                $item['price_category'] ?? 'retail',
                (float) $item['unit_price']
            );
            $quantity = Quantity::normalize($item['quantity']);
            Quantity::guardProduct($product, $quantity, "items.{$index}.quantity", $product?->name ?? 'This product');

            $tax = Tax::lineSnapshot($product, (float) $line['unit_price'], $quantity, $taxSettings);
            $subTotal = round($subTotal + $tax['gross'], 2);
            $taxTotal = round($taxTotal + $tax['tax_amount'], 2);

            $models[] = new InvoiceItem([
                'product_id' => $item['product_id'],
                'product_name' => $product?->name,
                'product_sku' => $product?->sku,
                'quantity' => $quantity,
                'unit_price' => $line['unit_price'],
                'price_category' => $line['price_category'],
                'discount_id' => $line['discount_id'],
                'discount_amount' => round((float) $line['discount_amount'] * $quantity, 2),
                'sub_total' => $tax['gross'],
                'tax_class' => $tax['tax_class'],
                'tax_rate' => $tax['tax_rate'],
                'tax_amount' => $tax['tax_amount'],
            ]);
        }

        return [$models, $subTotal, $taxTotal];
    }

    /**
     * A posted invoice with active returns must not be voided or refunded from
     * here — those paths restore every line and would double-count stock.
     */
    private function hasActiveReturns(Invoice $invoice): bool
    {
        return CustomerReturnItem::query()
            ->whereHas('customerReturn', fn ($query) => $query->where('status', CustomerReturn::STATUS_ACTIVE))
            ->whereIn('invoice_item_id', $invoice->items()->select('id'))
            ->exists();
    }
}
