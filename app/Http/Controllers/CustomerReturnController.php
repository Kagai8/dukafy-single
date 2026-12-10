<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\Branch;
use App\Models\Customer;
use App\Models\CustomerReturn;
use App\Models\CustomerReturnItem;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use App\Models\PosSaleItem;
use App\Models\Product;
use App\Models\Sale;
use App\Models\StockSerial;
use App\Models\WarehouseLocation;
use App\Support\MoneyTrail;
use App\Support\Quantity;
use App\Support\SaleStock;
use App\Support\StockLedger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

/**
 * Customer returns: a partial, line-level return against an invoice or a POS
 * receipt, or a walk-in return at a branch that sells to customers. Restocked
 * lines go back through the stock ledger; damaged lines never re-enter stock.
 */
class CustomerReturnController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $branches = $this->branchOptions($user);
        $branchId = (int) ($request->input('branch_id') ?: ($user->isGlobal() ? 0 : $user->branch_id));

        if ($branchId && ! $branches->pluck('id')->contains($branchId)) {
            $branchId = 0;
        }

        $query = CustomerReturn::query()
            ->with(['branch:id,name,code', 'customer:id,name,number', 'user:id,name', 'items.product:id,name,sku']);

        if ($branchId) {
            $query->where('branch_id', $branchId);
        }

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($inner) use ($search) {
                $inner->where('return_number', 'ilike', "%{$search}%")
                    ->orWhere('source_reference', 'ilike', "%{$search}%")
                    ->orWhereHas('customer', fn ($q) => $q->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($dateFrom = $request->input('date_from')) {
            $query->whereDate('return_date', '>=', $dateFrom);
        }

        if ($dateTo = $request->input('date_to')) {
            $query->whereDate('return_date', '<=', $dateTo);
        }

        if ($settlement = $request->input('settlement')) {
            if (in_array($settlement, CustomerReturn::SETTLEMENTS, true)) {
                $query->where('settlement', $settlement);
            }
        }

        if ($status = $request->input('status')) {
            if (in_array($status, CustomerReturn::STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        $baseStats = (clone $query)
            ->where('status', CustomerReturn::STATUS_ACTIVE)
            ->whereDate('return_date', '>=', now()->subDays(30)->toDateString());
        $stats = [
            'returns' => (clone $baseStats)->count(),
            'restored' => (int) CustomerReturnItem::query()
                ->whereIn('customer_return_id', (clone $baseStats)->select('id'))
                ->where('disposition', CustomerReturn::DISPOSITION_RESTORE)
                ->sum('quantity'),
            'damaged' => (int) CustomerReturnItem::query()
                ->whereIn('customer_return_id', (clone $baseStats)->select('id'))
                ->where('disposition', CustomerReturn::DISPOSITION_DAMAGED)
                ->sum('quantity'),
            'refunded' => (float) (clone $baseStats)->sum('refunded_amount'),
            'credit_notes' => (clone $baseStats)->where('settlement', CustomerReturn::SETTLEMENT_CREDIT)->count(),
        ];

        $returns = $query
            ->orderByDesc('return_date')
            ->orderByDesc('id')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (CustomerReturn $return) => $this->row($return));

        return Inertia::render('returns/index', [
            'returns' => $returns,
            'stats' => $stats,
            'branches' => $branches,
            'products' => Product::query()
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'sku', 'retail_price', 'tracks_serial'])
                ->map(fn (Product $product) => [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'retail_price' => (float) $product->retail_price,
                    'tracks_serial' => (bool) $product->tracks_serial,
                ]),
            'reasons' => CustomerReturn::REASONS,
            'customers' => Customer::query()
                ->orderBy('name')
                ->limit(300)
                ->get(['id', 'name', 'number']),
            'refund_methods' => CustomerReturn::REFUND_METHODS,
            'filters' => [
                'search' => $request->input('search'),
                'date_from' => $request->input('date_from'),
                'date_to' => $request->input('date_to'),
                'settlement' => $request->input('settlement'),
                'status' => $request->input('status'),
                'branch_id' => $branchId ?: null,
            ],
            'can' => [
                'process' => $user->can('process-customer-returns'),
            ],
        ]);
    }

    /**
     * Find the sale document a customer is returning against.
     */
    public function lookup(Request $request)
    {
        $data = $request->validate([
            'source' => ['required', Rule::in(['invoice', 'pos'])],
            'q' => ['required', 'string', 'min:1', 'max:60'],
            'branch_id' => ['nullable', 'integer'],
        ]);

        $needle = '%'.trim($data['q']).'%';
        $branchId = $data['branch_id'] ?? null;

        if ($data['source'] === 'invoice') {
            $invoices = Invoice::query()
                ->with(['items.product:id,name,sku', 'customer:id,name'])
                ->where('status', 'posted')
                ->where('invoice_number', 'ilike', $needle)
                ->when($branchId, fn ($query) => $query->where('branch_id', $branchId))
                ->orderByDesc('invoice_date')
                ->limit(8)
                ->get();

            return $invoices->map(function (Invoice $invoice) {
                $returned = CustomerReturnItem::query()
                    ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
                    ->whereIn('invoice_item_id', $invoice->items->pluck('id'))
                    ->selectRaw('invoice_item_id, SUM(quantity) as qty')
                    ->groupBy('invoice_item_id')
                    ->pluck('qty', 'invoice_item_id');

                return [
                    'type' => 'invoice',
                    'id' => $invoice->id,
                    'reference' => $invoice->invoice_number,
                    'date' => $invoice->invoice_date?->format('Y-m-d'),
                    'customer' => $invoice->customer?->name,
                    'total' => (float) $invoice->total_amount,
                    'items' => $invoice->items->map(fn (InvoiceItem $item) => [
                        'item_id' => $item->id,
                        'product_id' => $item->product_id,
                        'name' => $item->product?->name ?? 'Product',
                        'sku' => $item->product?->sku,
                        'quantity' => Quantity::normalize($item->quantity),
                        'returnable' => max(0, Quantity::normalize((float) $item->quantity - Quantity::normalize($returned[$item->id] ?? 0))),
                        'unit_price' => (float) $item->unit_price,
                    ])->values(),
                ];
            })->values();
        }

        $sales = PosSale::query()
            ->with(['items.product:id,name,sku', 'customer:id,name'])
            ->where('status', 'completed')
            ->where('receipt_number', 'ilike', $needle)
            ->when($branchId, fn ($query) => $query->where('branch_id', $branchId))
            ->orderByDesc('id')
            ->limit(8)
            ->get();

        return $sales->map(function (PosSale $sale) {
            $returned = CustomerReturnItem::query()
                ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
                ->whereIn('pos_sale_item_id', $sale->items->pluck('id'))
                ->selectRaw('pos_sale_item_id, SUM(quantity) as qty')
                ->groupBy('pos_sale_item_id')
                ->pluck('qty', 'pos_sale_item_id');

            $liveSerials = StockSerial::query()
                ->whereIn('pos_sale_item_id', $sale->items->pluck('id'))
                ->where('status', StockSerial::STATUS_SOLD)
                ->get(['serial_no', 'pos_sale_item_id'])
                ->groupBy('pos_sale_item_id')
                ->map(fn ($units) => $units->pluck('serial_no')->values());

            return [
                'type' => 'pos',
                'id' => $sale->id,
                'reference' => $sale->receipt_number,
                'date' => $sale->created_at?->format('Y-m-d'),
                'customer' => $sale->customer?->name,
                'total' => (float) $sale->total_amount,
                'items' => $sale->items->map(fn (PosSaleItem $item) => [
                    'item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'name' => $item->product?->name ?? 'Product',
                    'sku' => $item->product?->sku,
                    'quantity' => Quantity::normalize($item->quantity),
                    'returnable' => max(0, Quantity::normalize((float) $item->quantity - Quantity::normalize($returned[$item->id] ?? 0))),
                    'unit_price' => (float) $item->unit_price,
                    'tracks_serial' => (bool) $item->product?->tracks_serial,
                    'serials' => ($liveSerials[$item->id] ?? collect())->values(),
                    'warranty_type' => $item->warranty_type,
                    'warranty_expires_at' => $item->warranty_expires_at?->format('Y-m-d'),
                ])->values(),
            ];
        })->values();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'customer_id' => ['nullable', 'integer', 'exists:customers,id'],
            'source_type' => ['nullable', Rule::in(['invoice', 'pos'])],
            'source_id' => ['nullable', 'integer', 'required_with:source_type'],
            'reason' => ['nullable', 'string', 'max:255'],
            'settlement' => ['required', Rule::in(CustomerReturn::SETTLEMENTS)],
            'refund_method' => ['nullable', Rule::in(CustomerReturn::REFUND_METHODS), 'required_if:settlement,refund'],
            'refund_reference' => ['nullable', 'string', 'max:60'],
            'credit_note_number' => ['nullable', 'string', 'max:60', 'required_if:settlement,credit_note'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.item_id' => ['nullable', 'integer'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001', 'max:100000'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'items.*.disposition' => ['required', Rule::in(CustomerReturn::DISPOSITIONS)],
            'items.*.serials' => ['nullable', 'array'],
            'items.*.serials.*' => ['nullable', 'string', 'max:120'],
        ]);

        $branch = $this->branchInScope($request, (int) $data['branch_id']);
        $sourceType = $data['source_type'] ?? null;
        $invoice = null;
        $posSale = null;

        if ($sourceType === 'invoice') {
            $invoice = Invoice::query()->with('items')->find((int) $data['source_id']);
            abort_unless($invoice && (int) $invoice->branch_id === (int) $branch->id, 403, 'That invoice belongs to another branch.');
            abort_unless($invoice->status === 'posted', 422, 'Only posted invoices can be returned against.');
        } elseif ($sourceType === 'pos') {
            $posSale = PosSale::query()->with('items')->find((int) $data['source_id']);
            abort_unless($posSale && (int) $posSale->branch_id === (int) $branch->id, 403, 'That receipt belongs to another branch.');
        } elseif (! $branch->sells_to_customers) {
            throw ValidationException::withMessages([
                'branch_id' => 'This branch does not sell to customers, so a walk-in return cannot be recorded here.',
            ]);
        }

        $lines = $this->resolveLines($data['items'], $invoice, $posSale, (int) $branch->id);
        $total = round(array_sum(array_column($lines, 'amount')), 2);

        // Damaged units never re-enter sellable stock. If the branch keeps a
        // quarantine bin, record where they physically sit so the floor staff
        // can find and dispose of them.
        $quarantineBin = WarehouseLocation::query()
            ->where('branch_id', $branch->id)
            ->where('kind', WarehouseLocation::KIND_BIN)
            ->where('is_quarantine', true)
            ->where('is_active', true)
            ->first();

        $return = DB::transaction(function () use ($request, $data, $branch, $invoice, $posSale, $sourceType, $lines, $total, $quarantineBin) {
            // Lock the source document first so two cashiers cannot both return
            // the same units; resolve the lines again against the locked rows.
            if ($invoice) {
                $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();
                abort_unless($invoice->status === 'posted', 422, 'Only posted invoices can be returned against.');
            }

            if ($posSale) {
                $posSale = PosSale::whereKey($posSale->id)->lockForUpdate()->firstOrFail();
            }

            if ($invoice || $posSale) {
                $lines = $this->resolveLines($data['items'], $invoice, $posSale, (int) $branch->id);
                $total = round(array_sum(array_column($lines, 'amount')), 2);
            }

            $reason = AdjustmentReason::where('slug', 'customer-return')->first();

            // Refunds can never exceed cash this sale actually brought in,
            // minus change already given and refunds already paid out.
            $refundAmount = 0.0;
            if ($data['settlement'] === CustomerReturn::SETTLEMENT_REFUND) {
                $source = $invoice ?? $posSale;
                $refundAmount = $source ? MoneyTrail::refundableCash($source) : 0.0;

                if ($refundAmount <= 0) {
                    throw ValidationException::withMessages([
                        'settlement' => 'No cash is available to refund on this sale. Record the return as an exchange, credit note, or on-account instead.',
                    ]);
                }

                $refundAmount = round(min($total, $refundAmount), 2);
            }

            $return = CustomerReturn::create([
                'branch_id' => $branch->id,
                'customer_id' => $data['customer_id']
                    ?? $invoice?->customer_id
                    ?? $posSale?->customer_id,
                'user_id' => $request->user()->id,
                'return_number' => CustomerReturn::nextNumber(),
                'return_date' => now()->toDateString(),
                'source_type' => $sourceType === 'invoice' ? Invoice::class : ($sourceType === 'pos' ? PosSale::class : null),
                'source_id' => $invoice?->id ?? $posSale?->id,
                'source_reference' => $invoice?->invoice_number ?? $posSale?->receipt_number,
                'reason' => $data['reason'] ?? null,
                'settlement' => $data['settlement'],
                'refund_method' => $data['refund_method'] ?? null,
                'refund_reference' => $data['refund_reference'] ?? null,
                'credit_note_number' => $data['credit_note_number'] ?? null,
                'total_amount' => $total,
                'refunded_amount' => $refundAmount,
                'notes' => $data['notes'] ?? null,
            ]);

            foreach ($lines as $line) {
                CustomerReturnItem::create([
                    'customer_return_id' => $return->id,
                    'product_id' => $line['product_id'],
                    'invoice_item_id' => $line['invoice_item_id'],
                    'pos_sale_item_id' => $line['pos_sale_item_id'],
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'amount' => $line['amount'],
                    'disposition' => $line['disposition'],
                    'warehouse_location_id' => $line['disposition'] === CustomerReturn::DISPOSITION_DAMAGED
                        ? $quarantineBin?->id
                        : null,
                    'serials' => $line['serials'] ?: null,
                ]);

                if ($line['serials']) {
                    StockSerial::query()
                        ->whereIn(DB::raw('UPPER(stock_serials.serial_no)'), $line['serials'])
                        ->where('status', StockSerial::STATUS_SOLD)
                        ->update([
                            'status' => $line['disposition'] === CustomerReturn::DISPOSITION_RESTORE
                                ? StockSerial::STATUS_IN_STOCK
                                : StockSerial::STATUS_RETURNED,
                            'last_customer_return_id' => $return->id,
                            'updated_at' => now(),
                        ]);
                }

                if ($line['disposition'] === CustomerReturn::DISPOSITION_RESTORE) {
                    $product = Product::with('components.component')->find($line['product_id']);

                    if ($product) {
                        SaleStock::restore(
                            $product,
                            (int) $branch->id,
                            Quantity::normalize($line['quantity']),
                            StockLedger::CUSTOMER_RETURN,
                            $return,
                            $reason?->id,
                            "Return {$return->return_number}",
                            (int) $request->user()->id,
                        );
                    }

                    // Extras live outside the recipe tree, so a returned plate
                    // puts back the same add-on quantity that was consumed.
                    if ($line['pos_sale_item_id']) {
                        $posItem = PosSaleItem::find($line['pos_sale_item_id']);

                        foreach ((array) ($posItem?->addons ?? []) as $addon) {
                            $component = Product::find($addon['id'] ?? null);

                            if ($component) {
                                SaleStock::restore(
                                    $component,
                                    (int) $branch->id,
                                    Quantity::normalize($line['quantity'] * (float) ($addon['quantity'] ?? 0)),
                                    StockLedger::CUSTOMER_RETURN,
                                    $return,
                                    $reason?->id,
                                    "Return {$return->return_number} (extra)",
                                    (int) $request->user()->id,
                                );
                            }
                        }
                    }
                }
            }

            if ($refundAmount > 0) {
                MoneyTrail::payOut(
                    'refund',
                    $refundAmount,
                    $data['refund_method'],
                    $invoice,
                    $posSale,
                    $return->customer_id,
                    "Return {$return->return_number}",
                    $data['refund_reference'] ?? null,
                );
            }

            // Money returned reduces what the document counts as settled, and
            // an on-account return lowers the balance the customer owes.
            if ($invoice) {
                $newPaid = max(round((float) $invoice->paid_amount - $refundAmount, 2), 0);
                $invoice->update([
                    'paid_amount' => $newPaid,
                    'payment_status' => $newPaid >= ((float) $invoice->total_amount - 0.01) ? 'paid' : ($newPaid > 0 ? 'partial' : 'unpaid'),
                ]);

                $this->closeInvoiceWhenFullyReturned($invoice, (int) $request->user()->id);
            }

            if ($posSale) {
                $sale = Sale::query()
                    ->where('source_id', $posSale->id)
                    ->where('source_type', PosSale::class)
                    ->lockForUpdate()
                    ->first();

                if ($sale) {
                    $sale->update([
                        'paid_amount' => max(round((float) $sale->paid_amount - $refundAmount, 2), 0),
                    ]);
                }

                $this->closePosWhenFullyReturned($posSale);
            }

            // A credit-note return lowers whatever the customer still owes on
            // this document, whether it came from an invoice or a POS credit sale.
            if ($data['settlement'] === CustomerReturn::SETTLEMENT_CREDIT) {
                $source = $invoice ?? $posSale;

                if ($source) {
                    $reduced = MoneyTrail::reduceSourceDebt($source, $total);

                    if ($reduced > 0.009) {
                        $return->update(['debt_reduced_amount' => $reduced]);
                    }
                }
            }

            return $return;
        });

        $restocked = collect($lines)->where('disposition', CustomerReturn::DISPOSITION_RESTORE)->sum('quantity');
        $damaged = collect($lines)->where('disposition', CustomerReturn::DISPOSITION_DAMAGED)->sum('quantity');

        $message = "Return {$return->return_number} recorded — ".Quantity::format($restocked).' unit'.(Quantity::isWhole($restocked) && (int) $restocked === 1 ? '' : 's').' restocked, '.Quantity::format($damaged).' damaged.';

        if ($damaged > 0 && $quarantineBin) {
            $message .= " Damaged units are held in quarantine bin {$quarantineBin->code}.";
        }

        return back()->with('success', $message);
    }

    /**
     * Cancel an active return: pull the restocked units back out, reverse the
     * money out, and reopen the invoice if these lines were what closed it.
     */
    public function cancel(Request $request, CustomerReturn $customerReturn)
    {
        $this->branchInScope($request, $customerReturn->branch_id);

        abort_unless(
            $customerReturn->status === CustomerReturn::STATUS_ACTIVE,
            422,
            'Only an active return can be cancelled.',
        );

        try {
            $reversed = DB::transaction(function () use ($request, $customerReturn) {
                // Re-check status under lock: a double-submitted cancel must
                // restore stock and money exactly once.
                $customerReturn = CustomerReturn::whereKey($customerReturn->id)->lockForUpdate()->firstOrFail();

                abort_unless(
                    $customerReturn->status === CustomerReturn::STATUS_ACTIVE,
                    422,
                    'This return has already been cancelled.',
                );

                $reason = AdjustmentReason::where('slug', 'customer-return')->first();
                $userId = (int) $request->user()->id;

                $customerReturn->load('items');
                $restocked = 0.0;

                foreach ($customerReturn->items as $item) {
                    if ($item->serials) {
                        StockSerial::query()
                            ->whereIn(DB::raw('UPPER(stock_serials.serial_no)'), $item->serials)
                            ->whereIn('status', [StockSerial::STATUS_IN_STOCK, StockSerial::STATUS_RETURNED])
                            ->update([
                                'status' => StockSerial::STATUS_SOLD,
                                'last_customer_return_id' => null,
                                'updated_at' => now(),
                            ]);
                    }

                    if ($item->disposition !== CustomerReturn::DISPOSITION_RESTORE) {
                        continue;
                    }

                    $product = Product::with('components.component')->find($item->product_id);

                    if ($product) {
                        SaleStock::sell(
                            $product,
                            (int) $customerReturn->branch_id,
                            Quantity::normalize($item->quantity),
                            StockLedger::CUSTOMER_RETURN_CANCELLED,
                            $customerReturn,
                            $reason?->id,
                            "Cancelled return {$customerReturn->return_number}",
                            $userId,
                        );
                    }

                    if ($item->pos_sale_item_id) {
                        $posItem = PosSaleItem::find($item->pos_sale_item_id);

                        foreach ((array) ($posItem?->addons ?? []) as $addon) {
                            $component = Product::find($addon['id'] ?? null);

                            if ($component) {
                                SaleStock::sell(
                                    $component,
                                    (int) $customerReturn->branch_id,
                                    Quantity::normalize($item->quantity * (float) ($addon['quantity'] ?? 0)),
                                    StockLedger::CUSTOMER_RETURN_CANCELLED,
                                    $customerReturn,
                                    $reason?->id,
                                    "Cancelled return {$customerReturn->return_number} (extra)",
                                    $userId,
                                );
                            }
                        }
                    }

                    $restocked += Quantity::normalize($item->quantity);
                }

                if ($customerReturn->settlement === CustomerReturn::SETTLEMENT_REFUND && (float) $customerReturn->refunded_amount > 0) {
                    PaymentToCustomer::create([
                        'branch_id' => $customerReturn->branch_id,
                        'user_id' => $userId,
                        'customer_id' => $customerReturn->customer_id,
                        'invoice_id' => $customerReturn->source_type === Invoice::class ? $customerReturn->source_id : null,
                        'pos_sale_id' => $customerReturn->source_type === PosSale::class ? $customerReturn->source_id : null,
                        'amount' => -1 * (float) $customerReturn->refunded_amount,
                        'type' => 'refund',
                        'method' => $customerReturn->refund_method ?? 'cash',
                        'notes' => "Reversal of return {$customerReturn->return_number}",
                        'payment_date' => now(),
                    ]);
                }

                $customerReturn->update(['status' => CustomerReturn::STATUS_CANCELLED]);

                // Put the debt reduction back before the documents are reopened.
                $debtReduced = (float) $customerReturn->debt_reduced_amount;
                $source = $customerReturn->source_type && $customerReturn->source_id
                    ? $customerReturn->source_type::find($customerReturn->source_id)
                    : null;

                if ($debtReduced > 0.009 && $source) {
                    MoneyTrail::restoreSourceDebt($source, $debtReduced);
                }

                // Put the money position back where it was before the return.
                $refunded = (float) $customerReturn->refunded_amount;
                if ($refunded > 0 && $customerReturn->source_type === Invoice::class) {
                    $invoice = Invoice::query()->whereKey($customerReturn->source_id)->lockForUpdate()->first();
                    if ($invoice) {
                        $newPaid = round((float) $invoice->paid_amount + $refunded, 2);
                        $invoice->update([
                            'paid_amount' => min($newPaid, (float) $invoice->total_amount),
                            'payment_status' => $newPaid >= ((float) $invoice->total_amount - 0.01) ? 'paid' : 'partial',
                        ]);
                    }
                } elseif ($refunded > 0 && $customerReturn->source_type === PosSale::class) {
                    Sale::query()
                        ->where('source_id', $customerReturn->source_id)
                        ->where('source_type', PosSale::class)
                        ->increment('paid_amount', $refunded);
                }

                $this->reopenInvoiceIfNotFullyReturned($customerReturn);

                return $restocked;
            });
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with(
            'success',
            "Return {$customerReturn->return_number} cancelled — the refund is reversed and ".Quantity::format($reversed).' restocked unit'.(Quantity::isWhole($reversed) && (int) $reversed === 1 ? '' : 's').' removed from stock.',
        );
    }

    /**
     * @return array<int, array{product_id: int, invoice_item_id: ?int, pos_sale_item_id: ?int, quantity: float, unit_price: float, amount: float, disposition: string}>
     */
    private function resolveLines(array $inputs, ?Invoice $invoice, ?PosSale $posSale, int $branchId): array
    {
        $invoiceItems = $invoice?->items->keyBy('id');
        $posItems = $posSale?->items->keyBy('id');
        $returned = collect();

        if ($invoice) {
            $returned = CustomerReturnItem::query()
                ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
                ->whereIn('invoice_item_id', $invoiceItems->keys())
                ->selectRaw('invoice_item_id, SUM(quantity) as qty')
                ->groupBy('invoice_item_id')
                ->pluck('qty', 'invoice_item_id');
        } elseif ($posSale) {
            $returned = CustomerReturnItem::query()
                ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
                ->whereIn('pos_sale_item_id', $posItems->keys())
                ->selectRaw('pos_sale_item_id, SUM(quantity) as qty')
                ->groupBy('pos_sale_item_id')
                ->pluck('qty', 'pos_sale_item_id');
        }

        // Source lines group by document line; walk-in lines group by product so
        // several different products in one return stay separate.
        $requested = collect($inputs)->groupBy(fn ($line) => $invoice || $posSale
            ? (int) ($line['item_id'] ?? 0)
            : (int) ($line['product_id'] ?? 0));
        $lines = [];
        $errors = [];

        foreach ($requested as $itemId => $group) {
            $quantity = Quantity::normalize($group->sum('quantity'));

            if ($invoice) {
                $item = $invoiceItems->get((int) $itemId);
                if (! $item) {
                    $errors['items'] = 'One of the lines is not part of this invoice.';

                    continue;
                }

                $available = max(0, Quantity::normalize((float) $item->quantity - Quantity::normalize($returned[$item->id] ?? 0)));
                if ($quantity > $available + 0.0005) {
                    $errors['items'] = 'Only '.Quantity::format($available).' of '.($item->product?->name ?? 'that product').' can still be returned.'.(Quantity::isZero($available) ? ' (Change the disposition of the earlier return if it was damaged.)' : '');

                    continue;
                }

                $rate = $this->documentRate((float) $invoice->sub_total, (float) $invoice->total_amount);
                $unit = round(((float) $item->sub_total / max(0.001, (float) $item->quantity)) * $rate, 2);

                foreach ($group as $line) {
                    $lineQuantity = Quantity::normalize($line['quantity']);
                    Quantity::guardProductId((int) $item->product_id, $lineQuantity, 'items', $item->product?->name ?? 'Product');

                    $lines[] = [
                        'product_id' => (int) $item->product_id,
                        'invoice_item_id' => (int) $item->id,
                        'pos_sale_item_id' => null,
                        'quantity' => $lineQuantity,
                        'unit_price' => $unit,
                        'amount' => round($unit * $lineQuantity, 2),
                        'disposition' => $line['disposition'],
                        'serials' => null,
                    ];
                }
            } elseif ($posSale) {
                $item = $posItems->get((int) $itemId);
                if (! $item) {
                    $errors['items'] = 'One of the lines is not part of this receipt.';

                    continue;
                }

                $available = max(0, Quantity::normalize((float) $item->quantity - Quantity::normalize($returned[$item->id] ?? 0)));
                if ($quantity > $available + 0.0005) {
                    $errors['items'] = 'Only '.Quantity::format($available).' of '.($item->product?->name ?? 'that product').' can still be returned.';

                    continue;
                }

                $subTotal = (float) $posSale->items->sum('sub_total');
                $rate = $this->documentRate($subTotal, (float) $posSale->total_amount);
                $unit = round(((float) $item->sub_total / max(0.001, (float) $item->quantity)) * $rate, 2);

                $serialized = (bool) $item->product?->tracks_serial;
                $unitSerials = $this->validateReturnSerials(
                    $group,
                    $quantity,
                    $serialized,
                    (int) $item->id,
                    (int) $posSale->branch_id,
                );

                $cursor = 0;
                foreach ($group as $line) {
                    $lineQuantity = Quantity::normalize($line['quantity']);
                    Quantity::guardProductId((int) $item->product_id, $lineQuantity, 'items', $item->product?->name ?? 'Product');

                    $lineSerials = null;
                    if ($serialized) {
                        $take = (int) round($lineQuantity);
                        $lineSerials = array_slice($unitSerials, $cursor, $take);
                        $cursor += $take;
                    }

                    $lines[] = [
                        'product_id' => (int) $item->product_id,
                        'invoice_item_id' => null,
                        'pos_sale_item_id' => (int) $item->id,
                        'quantity' => $lineQuantity,
                        'unit_price' => $unit,
                        'amount' => round($unit * $lineQuantity, 2),
                        'disposition' => $line['disposition'],
                        'serials' => $lineSerials,
                    ];
                }
            } else {
                $product = Product::query()->with('unit')->whereKey((int) $group->first()['product_id'])->first();
                if (! $product) {
                    $errors['items'] = 'Choose products that exist.';

                    continue;
                }

                $unit = round((float) ($group->first()['unit_price'] ?? $product->retail_price), 2);

                $serialized = (bool) $product->tracks_serial;
                $unitSerials = $this->validateReturnSerials(
                    $group,
                    $quantity,
                    $serialized,
                    null,
                    (int) $branchId,
                    (int) $product->id,
                );

                $cursor = 0;
                foreach ($group as $line) {
                    $lineQuantity = Quantity::normalize($line['quantity']);
                    Quantity::guardProduct($product, $lineQuantity, 'items', $product->name);

                    $lineSerials = null;
                    if ($serialized) {
                        $take = (int) round($lineQuantity);
                        $lineSerials = array_slice($unitSerials, $cursor, $take);
                        $cursor += $take;
                    }

                    $lines[] = [
                        'product_id' => (int) $product->id,
                        'invoice_item_id' => null,
                        'pos_sale_item_id' => null,
                        'quantity' => $lineQuantity,
                        'unit_price' => $unit,
                        'amount' => round($unit * $lineQuantity, 2),
                        'disposition' => $line['disposition'],
                        'serials' => $lineSerials,
                    ];
                }
            }
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $lines;
    }

    /**
     * A serial-tracked line must name the exact units coming back, and those
     * units must still be sold on that receipt (not already returned).
     *
     * @return array<int, string>
     */
    private function validateReturnSerials(
        $group,
        float $quantity,
        bool $serialized,
        ?int $posItemId,
        int $branchId,
        ?int $productId = null,
    ): array {
        if (! $serialized) {
            return [];
        }

        if (! Quantity::isWhole($quantity)) {
            throw ValidationException::withMessages([
                'items' => 'Serial-tracked products are returned in whole units.',
            ]);
        }

        $serials = $group
            ->flatMap(fn ($line) => (array) ($line['serials'] ?? []))
            ->map(fn ($serial) => strtoupper(trim((string) $serial)))
            ->filter()
            ->values()
            ->all();

        if (count($serials) !== (int) round($quantity)) {
            throw ValidationException::withMessages([
                'items' => 'Select the exact serial number for each unit coming back.',
            ]);
        }

        if (count(array_unique($serials)) !== count($serials)) {
            throw ValidationException::withMessages([
                'items' => 'The same serial number appears twice in this return.',
            ]);
        }

        $units = StockSerial::query()
            ->where('branch_id', $branchId)
            ->where('status', StockSerial::STATUS_SOLD)
            ->when($posItemId, fn ($query) => $query->where('pos_sale_item_id', $posItemId))
            ->when($productId, fn ($query) => $query->where('product_id', $productId))
            ->whereIn(DB::raw('UPPER(stock_serials.serial_no)'), $serials)
            ->count();

        if ($units !== count($serials)) {
            throw ValidationException::withMessages([
                'items' => 'One or more serials are not sold units on this document, or were already returned.',
            ]);
        }

        return $serials;
    }

    /**
     * Tax and order-level discounts live on the document, not the line, so
     * every unit refunds at the document's effective rate.
     */
    private function documentRate(float $lineSubTotal, float $documentTotal): float
    {
        if ($lineSubTotal <= 0) {
            return 1.0;
        }

        return $documentTotal / $lineSubTotal;
    }

    private function closeInvoiceWhenFullyReturned(Invoice $invoice, int $userId): void
    {
        $returned = CustomerReturnItem::query()
            ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
            ->whereIn('invoice_item_id', $invoice->items->pluck('id'))
            ->selectRaw('invoice_item_id, SUM(quantity) as qty')
            ->groupBy('invoice_item_id')
            ->pluck('qty', 'invoice_item_id');

        $fullyReturned = $invoice->items->every(
            fn (InvoiceItem $item) => Quantity::normalize($returned[$item->id] ?? 0) >= Quantity::normalize($item->quantity) - 0.0005
        );

        if (! $fullyReturned) {
            return;
        }

        $invoice->update([
            'status' => 'refunded',
            'refunded_at' => now(),
            'refunded_by' => $userId,
        ]);

        Sale::query()
            ->where('source_id', $invoice->id)
            ->where('source_type', Invoice::class)
            ->update(['status' => 'returned']);
    }

    private function closePosWhenFullyReturned(PosSale $posSale): void
    {
        $returned = CustomerReturnItem::query()
            ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
            ->whereIn('pos_sale_item_id', $posSale->items->pluck('id'))
            ->selectRaw('pos_sale_item_id, SUM(quantity) as qty')
            ->groupBy('pos_sale_item_id')
            ->pluck('qty', 'pos_sale_item_id');

        $fullyReturned = $posSale->items->every(
            fn (PosSaleItem $item) => Quantity::normalize($returned[$item->id] ?? 0) >= Quantity::normalize($item->quantity) - 0.0005
        );

        if (! $fullyReturned) {
            return;
        }

        $posSale->update(['status' => 'returned']);

        Sale::query()
            ->where('source_id', $posSale->id)
            ->where('source_type', PosSale::class)
            ->update(['status' => 'returned']);
    }

    private function reopenInvoiceIfNotFullyReturned(CustomerReturn $return): void
    {
        if ($return->source_type !== Invoice::class || ! $return->source_id) {
            return;
        }

        $invoice = Invoice::query()->with('items')->find($return->source_id);

        if (! $invoice || $invoice->status !== 'refunded') {
            return;
        }

        $returned = CustomerReturnItem::query()
            ->whereHas('customerReturn', fn ($q) => $q->where('status', CustomerReturn::STATUS_ACTIVE))
            ->whereIn('invoice_item_id', $invoice->items->pluck('id'))
            ->selectRaw('invoice_item_id, SUM(quantity) as qty')
            ->groupBy('invoice_item_id')
            ->pluck('qty', 'invoice_item_id');

        $fullyReturned = $invoice->items->every(
            fn (InvoiceItem $item) => Quantity::normalize($returned[$item->id] ?? 0) >= Quantity::normalize($item->quantity) - 0.0005
        );

        if ($fullyReturned) {
            return;
        }

        $invoice->update([
            'status' => 'posted',
            'refunded_at' => null,
            'refunded_by' => null,
        ]);

        Sale::query()
            ->where('source_id', $invoice->id)
            ->where('source_type', Invoice::class)
            ->update(['status' => 'completed']);
    }

    private function branchInScope(Request $request, int $branchId): Branch
    {
        $query = Branch::query()->whereKey($branchId);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->first();

        abort_unless($branch, 403, 'That branch is outside your scope.');

        return $branch;
    }

    private function branchOptions($user)
    {
        $query = Branch::query()->where('is_active', true)->orderBy('name');

        if (! $user->isGlobal()) {
            $query->whereKey($user->branch_id ?? 0);
        }

        return $query->get(['id', 'name', 'code', 'sells_to_customers'])
            ->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'code' => $branch->code,
                'sells_to_customers' => (bool) $branch->sells_to_customers,
            ]);
    }

    private function row(CustomerReturn $return): array
    {
        return [
            'id' => $return->id,
            'return_number' => $return->return_number,
            'return_date' => $return->return_date?->format('Y-m-d'),
            'branch' => $return->branch?->name,
            'branch_code' => $return->branch?->code,
            'customer' => $return->customer?->name ?? 'Walk-in customer',
            'customer_number' => $return->customer?->number,
            'source_type' => $return->source_type === Invoice::class ? 'Invoice' : ($return->source_type === PosSale::class ? 'POS receipt' : 'Walk-in'),
            'source_reference' => $return->source_reference,
            'reason' => $return->reason,
            'settlement' => $return->settlement,
            'refund_method' => $return->refund_method,
            'refund_reference' => $return->refund_reference,
            'credit_note_number' => $return->credit_note_number,
            'total_amount' => (float) $return->total_amount,
            'refunded_amount' => (float) $return->refunded_amount,
            'notes' => $return->notes,
            'status' => $return->status,
            'processed_by' => $return->user?->name,
            'restored_units' => Quantity::normalize($return->items->where('disposition', CustomerReturn::DISPOSITION_RESTORE)->sum('quantity')),
            'damaged_units' => Quantity::normalize($return->items->where('disposition', CustomerReturn::DISPOSITION_DAMAGED)->sum('quantity')),
            'items' => $return->items->map(fn (CustomerReturnItem $item) => [
                'product' => $item->product?->name ?? 'Product',
                'sku' => $item->product?->sku,
                'quantity' => Quantity::normalize($item->quantity),
                'unit_price' => (float) $item->unit_price,
                'amount' => (float) $item->amount,
                'disposition' => $item->disposition,
                'serials' => $item->serials ?? [],
            ])->values(),
        ];
    }
}
