<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\Category;
use App\Models\CompanySetting;
use App\Models\Customer;
use App\Models\CustomerDebt;
use App\Models\ManualTransaction;
use App\Models\MpesaTransaction;
use App\Models\Payment;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use App\Models\PosSaleItem;
use App\Models\PosSession;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\StockSerial;
use App\Models\Unit;
use App\Support\CatalogueScope;
use App\Support\MoneyTrail;
use App\Support\OfferPricing;
use App\Support\PesapalGateway;
use App\Support\ProductCosting;
use App\Support\Quantity;
use App\Support\SaleStock;
use App\Support\StockLedger;
use App\Support\Tax;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

// 🟢 ADDED MISSING IMPORT

class PosController extends Controller
{
    public function index(Request $request)
    {
        if (! Auth::user()->branchCanSell()) {
            abort(403, 'This branch is not set up to sell to customers. Enable selling on the branch or contact an administrator.');
        }

        $branchId = Auth::user()->branch_id;

        $activeSession = PosSession::where('user_id', Auth::id())
            ->where('branch_id', $branchId)
            ->where('status', 'open')
            ->first();

        $categories = Category::select('id', 'name')->orderBy('name')->get();

        $activeOffers = OfferPricing::activeOffers();

        $products = Product::with(['category', 'unit', 'components.component.unit', 'stocks' => function ($q) use ($branchId) {
            $q->where('branch_id', $branchId);
        }])
            ->select('id', 'category_id', 'unit_id', 'name', 'sku', 'plu', 'barcode', 'retail_price', 'wholesale_price', 'special_price', 'main_image', 'tax_class', 'item_type', 'has_bom', 'tracks_serial', 'warranty_type', 'warranty_months')
            // The till only offers what the business can currently sell: no
            // inactive rows, no internal ingredients and nothing from a
            // catalogue module that has been switched off.
            ->where('is_active', true)
            ->where('is_ingredient', false)
            ->where(function ($q) {
                $types = CatalogueScope::sellableTypes();

                if ($types === []) {
                    $q->whereRaw('1 = 0');
                } else {
                    $q->whereIn('item_type', $types);
                }
            })
            ->get()
            ->map(function (Product $product) use ($activeOffers) {
                $firstStock = $product->stocks->first();
                $stock = $firstStock ? $firstStock->current_stock : 0;
                $offer = $activeOffers[(int) $product->id] ?? null;

                return [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'plu' => $product->plu,
                    'barcode' => $product->barcode,
                    'unit_id' => $product->unit_id,
                    'unit_name' => $product->unit?->name,
                    'unit_sold_by' => $product->unit?->sold_by ?? Unit::SOLD_BY_COUNT,
                    'retail_price' => (float) $product->retail_price,
                    'wholesale_price' => (float) $product->wholesale_price,
                    'special_price' => (float) $product->special_price,
                    'tax_class' => $product->tax_class,
                    'stock' => Quantity::normalize($stock),
                    'category_id' => $product->category_id,
                    'category_name' => $product->category?->name,
                    'item_type' => $product->item_type,
                    'is_service' => $product->isService(),
                    'has_bom' => (bool) $product->has_bom,
                    'tracks_serial' => (bool) $product->tracks_serial,
                    'warranty_type' => $product->warranty_type ?? Product::WARRANTY_NONE,
                    'warranty_months' => $product->warranty_months,
                    'sells_without_stock' => $product->isService() || $product->has_bom,
                    'main_image' => $product->main_image ? Storage::disk('public')->url($product->main_image) : null,
                    'addon_options' => $this->addonOptionsFor($product),
                    'offer' => $offer ? [
                        'id' => $offer->id,
                        'label' => $offer->label,
                        'value_label' => $offer->valueLabel(),
                        'price' => (float) $offer->unitPriceFor((float) $product->retail_price),
                    ] : null,
                ];
            });

        $topSellerIds = PosSaleItem::query()
            ->join('pos_sales', 'pos_sales.id', '=', 'pos_sale_items.pos_sale_id')
            ->where('pos_sales.branch_id', $branchId)
            ->where('pos_sales.created_at', '>=', now()->subDays(90))
            ->groupBy('pos_sale_items.product_id')
            ->orderByRaw('SUM(pos_sale_items.quantity) DESC')
            ->limit(8)
            ->pluck('pos_sale_items.product_id');

        $productsById = $products->keyBy('id');
        $favourites = $topSellerIds
            ->map(fn ($id) => $productsById->get($id))
            ->filter()
            ->values();

        if ($favourites->count() < 8) {
            $favourites = $favourites
                ->concat(
                    $products
                        ->whereNotIn('id', $favourites->pluck('id'))
                        ->where('stock', '>', 0)
                        ->take(8 - $favourites->count())
                )
                ->values();
        }

        $customers = Customer::select('id', 'name', 'number', 'credit_limit', 'loyalty_points')
            ->withSum(['debts' => function ($q) {
                $q->where('status', 'active');
            }], 'balance')
            ->orderBy('name')
            ->get()
            ->map(function ($c) {
                $limit = $c->credit_limit ?? 0;
                $debt = $c->debts_sum_balance ?? 0;
                $available = max(0, $limit - $debt);

                return [
                    'id' => $c->id,
                    'name' => $c->name,
                    'phone' => $c->number,
                    'credit_limit' => $limit,
                    'current_debt' => $debt,
                    'available_credit' => $available,
                    'loyalty_points' => $c->loyalty_points ?? 0,
                ];
            });

        $parkedSales = PosSale::where('branch_id', $branchId)
            ->where('status', 'parked')
            ->with([
                'customer:id,name',
                'items.product.unit',
                'items.product.stocks',
                'items.product.components.component.unit',
            ])
            ->latest()
            ->get();

        $walkInCustomer = Customer::where('name', 'Walk-In Customer')->first();
        if (! $walkInCustomer) {
            $walkInCustomer = Customer::create([
                'name' => 'Walk-In Customer', 'number' => '000000000', 'credit_limit' => 0, 'branch_id' => Auth::user()->branch_id,
            ]);
            $walkInDebt = 0;
        } else {
            $walkInDebt = $walkInCustomer->debts()->where('status', 'active')->sum('balance');
        }

        $walkInLimit = (float) ($walkInCustomer->credit_limit ?? 0);

        // Same shape as the $customers entries above so the POS can swap between them.
        $defaultCustomer = [
            'id' => $walkInCustomer->id,
            'name' => $walkInCustomer->name,
            'phone' => $walkInCustomer->number,
            'credit_limit' => $walkInLimit,
            'current_debt' => (float) $walkInDebt,
            'available_credit' => max(0, $walkInLimit - (float) $walkInDebt),
            'loyalty_points' => $walkInCustomer->loyalty_points ?? 0,
        ];

        $company = CompanySetting::active();

        return Inertia::render('pos/index', [
            'initialProducts' => $products,
            'favourites' => $favourites,
            'categories' => $categories,
            'customers' => $customers,
            'activeSession' => $activeSession,
            'defaultCustomer' => $defaultCustomer,
            'parkedSales' => $parkedSales,
            'company' => $company,
            'tax' => CompanySetting::taxSettings(),
            'taxClasses' => Tax::options(),
        ]);
    }

    public function store(Request $request)
    {
        if (! Auth::user()->branchCanSell()) {
            return back()->with('error', 'This branch is not set up to sell to customers.');
        }

        $validated = $request->validate([
            'customer_id' => 'required|exists:customers,id',
            'cart' => 'required|array|min:1',
            'cart.*.id' => 'required|exists:products,id',
            'cart.*.qty' => 'required|numeric|min:0.001',
            'cart.*.price' => 'required|numeric|min:0',
            'cart.*.priceType' => 'nullable|in:retail,wholesale,special,manual,offer',
            'cart.*.serials' => 'nullable|array',
            'cart.*.serials.*' => 'nullable|string|max:120',
            'cart.*.addons' => 'nullable|array',
            'cart.*.addons.*' => 'integer',
            'payments' => 'required_if:status,completed|array',
            'payments.*.amount' => 'required|numeric|min:0.01',
            'payments.*.method' => 'required|in:cash,mpesa,card,bank_transfer,credit_limit,other',
            'payments.*.transaction_ref' => 'nullable|string|max:120',
            'payments.*.gateway' => 'nullable|string|max:40',
            'payments.*.card_type' => 'nullable|string|max:20',
            'payments.*.card_last_four' => 'nullable|string|max:4',
            'payments.*.card_auth_code' => 'nullable|string|max:40',
            'status' => 'required|in:completed,parked',
            'idempotency_key' => 'nullable|string|max:64',
        ]);

        DB::beginTransaction();
        try {
            $user = Auth::user();
            $idempotencyKey = $validated['idempotency_key'] ?? null;

            // A double-click or a flaky connection must not ring the sale twice.
            // The advisory lock serialises retries with the same key; a replay
            // returns the original receipt instead of creating a second sale.
            if ($idempotencyKey) {
                DB::select('SELECT pg_advisory_xact_lock(?)', [crc32('pos-sale:'.$idempotencyKey)]);

                $existing = PosSale::where('idempotency_key', $idempotencyKey)
                    ->where('branch_id', $user->branch_id)
                    ->first();

                if ($existing) {
                    DB::rollBack();

                    return $this->saleResponse($existing, $existing->status);
                }
            }

            $session = PosSession::firstOrCreate(
                ['user_id' => $user->id, 'branch_id' => $user->branch_id, 'status' => 'open'],
                ['opening_cash' => 0, 'start_time' => now()]
            );

            $reason = AdjustmentReason::firstOrCreate(['name' => 'POS'], ['name' => 'POS', 'type' => 'out']);

            $productsById = Product::with(['unit', 'components.component.unit'])->whereIn('id', collect($validated['cart'])->pluck('id'))
                ->get()
                ->keyBy('id');

            $subTotal = 0;
            $taxTotal = 0;
            $taxSettings = CompanySetting::taxSettings();
            $resolvedLines = [];
            $quantities = [];
            foreach ($validated['cart'] as $index => $item) {
                $product = $productsById->get((int) $item['id']);
                $quantity = Quantity::normalize($item['qty']);
                if ($product) {
                    Quantity::guardProduct($product, $quantity, "cart.{$index}.qty", $product->name);
                }
                CatalogueScope::assertSellable($product, "cart.{$index}.id");
                $quantities[$index] = $quantity;
                $addonLines = [];
                $addonProducts = [];
                $addonUnitPrice = 0.0;
                $addonUnitCost = 0.0;

                $selectedAddons = collect($item['addons'] ?? [])
                    ->map(fn ($id) => (int) $id)
                    ->unique()
                    ->values();

                if ($selectedAddons->isNotEmpty()) {
                    $available = $product?->has_bom
                        ? $product->components->where('is_addon', true)->keyBy('component_product_id')
                        : collect();

                    foreach ($selectedAddons as $componentId) {
                        $addonLine = $available->get($componentId);
                        $component = $addonLine?->component;

                        if (! $addonLine || ! $component || $component->isService()) {
                            throw ValidationException::withMessages([
                                "cart.{$index}.addons" => "{$product?->name} does not offer that extra.",
                            ]);
                        }

                        $unitCost = ProductCosting::unitCost($component);
                        $addonUnitPrice += (float) ($addonLine->addon_price ?? 0);
                        $addonUnitCost += $unitCost * (float) $addonLine->quantity;

                        $addonLines[] = [
                            'id' => (int) $component->id,
                            'name' => $component->name,
                            'price' => round((float) ($addonLine->addon_price ?? 0), 2),
                            'quantity' => (float) $addonLine->quantity,
                            'unit' => $component->unit?->name,
                            'cost' => round($unitCost * (float) $addonLine->quantity, 2),
                        ];
                        $addonProducts[] = [
                            'product' => $component,
                            'quantity' => (float) $addonLine->quantity,
                        ];
                    }
                }

                $line = OfferPricing::resolveLine(
                    $product,
                    $item['priceType'] ?? 'retail',
                    (float) $item['price']
                );
                $line['unit_price'] = round((float) $line['unit_price'] + $addonUnitPrice, 2);
                $line['addons'] = $addonLines;
                $line['addon_products'] = $addonProducts;
                $line['addon_unit_cost'] = $addonUnitCost;
                $tax = Tax::lineSnapshot($product, (float) $line['unit_price'], $quantity, $taxSettings);
                $line['sub_total'] = $tax['gross'];
                $line['tax'] = $tax;
                $resolvedLines[$index] = $line;
                $subTotal = round($subTotal + $tax['gross'], 2);
                $taxTotal = round($taxTotal + $tax['tax_amount'], 2);
            }

            $sale = PosSale::create([
                'branch_id' => $user->branch_id,
                'user_id' => $user->id,
                'customer_id' => $validated['customer_id'],
                'pos_session_id' => $session->id,
                'receipt_number' => 'RCP-'.strtoupper(Str::random(8)),
                'total_amount' => $subTotal,
                'tax_amount' => $taxTotal,
                'status' => $validated['status'],
                'tendered_amount' => 0,
                'change_amount' => 0,
                'idempotency_key' => $idempotencyKey,
            ]);

            $soldAt = now();

            foreach ($validated['cart'] as $index => $item) {
                $line = $resolvedLines[$index];
                $quantity = $quantities[$index];
                $product = $productsById->get((int) $item['id']);
                $serialUnits = [];
                $lineSerials = [];

                if ($product && $product->tracks_serial && $validated['status'] === 'completed') {
                    $serials = array_values(array_filter(
                        array_map(
                            fn ($serial) => strtoupper(trim((string) $serial)),
                            (array) ($item['serials'] ?? []),
                        ),
                        fn ($serial) => $serial !== '',
                    ));

                    if (! Quantity::isWhole($quantity) || count($serials) !== (int) round($quantity)) {
                        throw ValidationException::withMessages([
                            "cart.{$index}.serials" => "{$product->name} needs {$quantity} serial number(s), one per unit.",
                        ]);
                    }

                    if (count(array_unique($serials)) !== count($serials)) {
                        throw ValidationException::withMessages([
                            "cart.{$index}.serials" => "{$product->name} has the same serial number twice. Each unit needs its own number.",
                        ]);
                    }

                    foreach ($serials as $serialNo) {
                        $unit = StockSerial::query()
                            ->where('product_id', $product->id)
                            ->whereRaw('UPPER(stock_serials.serial_no) = ?', [$serialNo])
                            ->lockForUpdate()
                            ->first();

                        if (! $unit) {
                            throw ValidationException::withMessages([
                                "cart.{$index}.serials" => "Serial {$serialNo} is not registered for {$product->name}. Register it under Products → Serial units first.",
                            ]);
                        }

                        if ((int) $unit->branch_id !== (int) $user->branch_id) {
                            throw ValidationException::withMessages([
                                "cart.{$index}.serials" => "Serial {$serialNo} is registered at another branch. Sell it where it is stocked.",
                            ]);
                        }

                        if ($unit->status !== StockSerial::STATUS_IN_STOCK) {
                            throw ValidationException::withMessages([
                                "cart.{$index}.serials" => "Serial {$serialNo} is already ".str_replace('_', ' ', $unit->status).'. Only in-stock units can be sold.',
                            ]);
                        }

                        $serialUnits[] = $unit;
                        $lineSerials[] = $serialNo;
                    }
                }

                $warranty = $product
                    ? $this->warrantySnapshot($product, $soldAt)
                    : ['type' => null, 'months' => null, 'expires_at' => null];

                $posItem = PosSaleItem::create([
                    'pos_sale_id' => $sale->id,
                    'product_id' => $item['id'],
                    'product_name' => $product?->name,
                    'product_sku' => $product?->sku,
                    'quantity' => $quantity,
                    'price_category' => $line['price_category'],
                    'unit_price' => $line['unit_price'],
                    'discount_id' => $line['discount_id'],
                    'discount_amount' => round((float) $line['discount_amount'] * $quantity, 2),
                    'sub_total' => $line['sub_total'],
                    'tax_class' => $line['tax']['tax_class'],
                    'tax_rate' => $line['tax']['tax_rate'],
                    'tax_amount' => $line['tax']['tax_amount'],
                    'addons' => $line['addons'] ?: null,
                    'serials' => $lineSerials ?: null,
                    'warranty_type' => $warranty['type'],
                    'warranty_months' => $warranty['months'],
                    'warranty_expires_at' => $warranty['expires_at'],
                ]);

                SaleStock::sell(
                    $product,
                    (int) $user->branch_id,
                    $quantity,
                    StockLedger::POS_SALE,
                    $sale,
                    $reason->id,
                    "POS Sale: {$sale->receipt_number}",
                    $user->id,
                );

                foreach ($line['addon_products'] as $addon) {
                    SaleStock::sell(
                        $addon['product'],
                        (int) $user->branch_id,
                        Quantity::normalize($quantity * $addon['quantity']),
                        StockLedger::POS_SALE,
                        $sale,
                        $reason->id,
                        "POS Sale: {$sale->receipt_number} (extra)",
                        $user->id,
                    );
                }

                foreach ($serialUnits as $unit) {
                    $unit->update([
                        'branch_id' => $user->branch_id,
                        'status' => StockSerial::STATUS_SOLD,
                        'source_type' => PosSale::class,
                        'source_id' => $sale->id,
                        'pos_sale_item_id' => $posItem->id,
                        'last_customer_return_id' => null,
                        'sold_at' => $soldAt,
                        'warranty_type' => $warranty['type'] ?? Product::WARRANTY_NONE,
                        'warranty_months' => $warranty['months'],
                        'warranty_expires_at' => $warranty['expires_at'],
                        'claimed_count' => 0,
                    ]);
                }
            }

            if ($validated['status'] === 'completed') {
                $settled = $this->processPayments($sale, $validated['payments']);
                $paymentStatus = $settled >= ((float) $sale->total_amount - 0.01) ? 'paid' : 'partial';

                $ledger = Sale::create([
                    'branch_id' => $user->branch_id, 'user_id' => $user->id, 'customer_id' => $validated['customer_id'],
                    'source_type' => PosSale::class, 'source_id' => $sale->id, 'reference_no' => $sale->receipt_number,
                    'total_amount' => $sale->total_amount, 'tax_amount' => $sale->tax_amount, 'paid_amount' => $settled, 'payment_status' => $paymentStatus, 'status' => 'completed',
                ]);

                $costs = Product::with('components.component')
                    ->whereIn('id', $sale->items->pluck('product_id')->unique())
                    ->get()
                    ->keyBy('id');

                foreach ($sale->items as $posItem) {
                    $product = $costs->get($posItem->product_id);

                    SaleItem::create([
                        'sale_id' => $ledger->id, 'product_id' => $posItem->product_id,
                        'product_name' => $posItem->product_name ?? $product?->name,
                        'product_sku' => $posItem->product_sku ?? $product?->sku,
                        'source_item_id' => $posItem->id,
                        'source_item_type' => PosSaleItem::class, 'quantity' => $posItem->quantity,
                        'unit_price' => $posItem->unit_price,
                        'unit_cost' => $product
                            ? round(ProductCosting::unitCost($product) + collect($posItem->addons ?? [])->sum('cost'), 2)
                            : 0,
                        'total_price' => $posItem->sub_total, 'price_category' => $posItem->price_category,
                        'tax_class' => $posItem->tax_class, 'tax_rate' => $posItem->tax_rate, 'tax_amount' => $posItem->tax_amount,
                        'addons' => $posItem->addons,
                        'serials' => $posItem->serials,
                        'warranty_type' => $posItem->warranty_type,
                        'warranty_months' => $posItem->warranty_months,
                        'warranty_expires_at' => $posItem->warranty_expires_at,
                    ]);
                }
            }

            DB::commit();

            // 🟢 NOTIFICATION TRIGGER
            // Now links to the Sales Index page
            if ($validated['status'] === 'completed') {
                $this->notifyBranch(
                    $user->branch_id,
                    'New POS Sale',
                    "Receipt #{$sale->receipt_number} generated by {$user->name} (".number_format($sale->total_amount).')',
                    route('sales.index') // 👈 Links to your Sales History list
                );
            }

            return $this->saleResponse($sale, $validated['status']);

        } catch (ValidationException $e) {
            DB::rollBack();

            return back()
                ->with('error', collect($e->errors())->flatten()->first())
                ->withErrors($e->errors());
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('POS Error: '.$e->getMessage());

            return back()->with('error', 'Error: '.$e->getMessage());
        }
    }

    private function saleResponse(PosSale $sale, string $status)
    {
        $sale->loadMissing('customer');

        return back()->with([
            'success' => $status === 'parked' ? 'Sale Parked Successfully' : 'Sale Completed Successfully',
            'receipt_data' => $status === 'completed' ? [
                'id' => $sale->id,
                'number' => $sale->receipt_number,
                'change' => $sale->change_amount,
                'total' => (float) $sale->total_amount,
                'tax' => (float) $sale->tax_amount,
                'customer' => $sale->customer?->name ?? 'Walk-in Customer',
            ] : null,
        ]);
    }

    /**
     * Freeze the cover that applies on the sale date. Reports and claims read
     * this snapshot instead of today's product policy.
     *
     * @return array{type: ?string, months: ?int, expires_at: mixed}
     */
    private function warrantySnapshot(Product $product, $soldAt): array
    {
        $type = $product->warranty_type ?? Product::WARRANTY_NONE;
        $months = (int) ($product->warranty_months ?? 0);

        if ($type === Product::WARRANTY_NONE || $months <= 0) {
            return ['type' => null, 'months' => null, 'expires_at' => null];
        }

        return [
            'type' => $type,
            'months' => $months,
            'expires_at' => $soldAt->copy()->addMonths($months),
        ];
    }

    /**
     * Extras a dish offers at the till: what the guest pays and how much of
     * the ingredient is consumed when the cashier selects it.
     *
     * @return array<int, array{id: int, name: string, price: float, quantity: float, unit: ?string}>
     */
    private function addonOptionsFor(Product $product): array
    {
        if (! $product->has_bom) {
            return [];
        }

        return $product->components
            ->where('is_addon', true)
            ->filter(fn ($line) => $line->component && ! $line->component->isService())
            ->map(fn ($line) => [
                'id' => (int) $line->component_product_id,
                'name' => $line->component->name,
                'price' => round((float) ($line->addon_price ?? 0), 2),
                'quantity' => (float) $line->quantity,
                'unit' => $line->component->unit?->name,
            ])
            ->values()
            ->all();
    }

    /**
     * Record every tender line and return the amount that actually settled the
     * sale (cash + credit). Over-tender becomes change and never counts as paid.
     */
    private function processPayments(PosSale $sale, array $paymentsData): float
    {
        $groupId = 'POS-'.strtoupper(Str::random(8));
        $remaining = round((float) $sale->total_amount, 2);
        $settled = 0.0;
        $change = 0.0;
        $cashTendered = 0.0;

        foreach ($paymentsData as $line) {
            if ($remaining <= 0.009) {
                break;
            }

            $method = $line['method'];
            $tendered = round((float) $line['amount'], 2);
            $ref = $line['transaction_ref'] ?? null;

            BranchPaymentSetting::assertEnabled((int) $sale->branch_id, $method);

            if ($method === 'credit_limit') {
                if ($tendered > $remaining + 0.009) {
                    throw new \RuntimeException('Credit amount cannot exceed the sale total.');
                }

                $customer = Customer::find($sale->customer_id);
                $currentDebt = CustomerDebt::where('customer_id', $sale->customer_id)
                    ->where('status', 'active')
                    ->sum('balance');

                if (! $customer || ($currentDebt + $tendered) > (float) ($customer->credit_limit ?? 0)) {
                    throw new \RuntimeException('Credit limit exceeded for '.($customer->name ?? 'this customer').'.');
                }

                CustomerDebt::create([
                    'branch_id' => $sale->branch_id,
                    'user_id' => $sale->user_id,
                    'customer_id' => $sale->customer_id,
                    'source_type' => PosSale::class,
                    'source_id' => $sale->id,
                    'principal_amount' => $tendered,
                    'balance' => $tendered,
                    'status' => 'active',
                    'due_date' => now()->addDays(30),
                    'notes' => "POS credit sale {$sale->receipt_number}",
                ]);

                // Settles the sale without moving cash; kept in the payments ledger
                // so the settled amount and its source are auditable.
                Payment::create([
                    'branch_id' => $sale->branch_id, 'user_id' => $sale->user_id, 'payment_group_id' => $groupId,
                    'payable_type' => PosSale::class, 'payable_id' => $sale->id,
                    'method' => 'credit_limit', 'amount' => $tendered, 'status' => 'completed',
                    'payment_date' => now(),
                ]);

                $settled = round($settled + $tendered, 2);
                $remaining = round($remaining - $tendered, 2);

                continue;
            }

            $amount = round(min($tendered, $remaining), 2);
            $lineChange = round($tendered - $amount, 2);
            $childModel = null;

            if ($method === 'mpesa') {
                // Claim the confirmed Daraja transaction so the same receipt
                // can never settle a second sale.
                $childModel = MpesaTransaction::claimConfirmed((int) $sale->branch_id, $ref, $tendered);

                if (! $childModel) {
                    MoneyTrail::assertReferenceUnused($ref);
                    $childModel = ManualTransaction::create([
                        'method_category' => 'mpesa_manual', 'reference_no' => $ref, 'amount_tendered' => $tendered, 'notes' => 'POS Sale',
                    ]);
                }
            } elseif (in_array($method, ['cash', 'bank_transfer', 'other'])) {
                MoneyTrail::assertReferenceUnused($ref);
                $category = match ($method) {
                    'cash' => 'cash',
                    'bank_transfer' => 'bank_transfer',
                    default => 'other',
                };
                $childModel = ManualTransaction::create([
                    'method_category' => $category, 'reference_no' => $ref, 'amount_tendered' => $tendered, 'notes' => 'POS Sale',
                ]);
            } elseif ($method === 'card') {
                $claimed = PesapalGateway::claim((int) $sale->branch_id, $ref, $tendered);

                if (($line['gateway'] ?? null) === PesapalGateway::PROVIDER && ! $claimed) {
                    throw new \RuntimeException('This card payment is not confirmed by Pesapal yet. Finish it on the card page, or record the card manually.');
                }

                $childModel = CardTransaction::create([
                    'card_type' => $line['card_type'] ?? 'card',
                    'auth_code' => $line['card_auth_code'] ?? $ref,
                    'last_four' => $line['card_last_four'] ?? null,
                ]);
            }

            if (! $childModel) {
                throw new \RuntimeException("Unsupported payment method: {$method}.");
            }

            $payment = Payment::create([
                'branch_id' => $sale->branch_id, 'user_id' => $sale->user_id, 'payment_group_id' => $groupId,
                'payable_type' => PosSale::class, 'payable_id' => $sale->id, 'method_type' => $childModel->getMorphClass(),
                'method_id' => $childModel->id, 'method' => $method, 'gateway' => $line['gateway'] ?? null,
                'meta' => ['tendered' => $tendered, 'change' => $lineChange],
                'transaction_ref' => $ref, 'amount' => $amount, 'status' => 'completed', 'payment_date' => now(),
            ]);

            if ($childModel instanceof MpesaTransaction) {
                $childModel->update(['payment_id' => $payment->id]);
            }

            $settled = round($settled + $amount, 2);
            $remaining = round($remaining - $amount, 2);
            $change = round($change + $lineChange, 2);
            $cashTendered = round($cashTendered + $tendered, 2);
        }

        if ($remaining > 0.009) {
            throw new \RuntimeException('Payment is KES '.number_format($remaining, 2).' short of the sale total.');
        }

        $sale->update([
            'tendered_amount' => $cashTendered,
            'change_amount' => $change,
        ]);

        if ($change > 0) {
            MoneyTrail::payOut(
                'change',
                $change,
                'cash',
                null,
                $sale,
                $sale->customer_id,
                "Change for POS Receipt #{$sale->receipt_number}",
            );
        }

        return $settled;
    }

    public function openSession(Request $request)
    {
        if (! Auth::user()->branchCanSell()) {
            return back()->with('error', 'This branch is not set up to sell to customers.');
        }

        $validated = $request->validate(['opening_cash' => 'required|numeric|min:0']);
        $user = Auth::user();

        if (PosSession::where('user_id', $user->id)->where('branch_id', $user->branch_id)->where('status', 'open')->exists()) {
            return back()->with('error', 'You already have an open session.');
        }

        PosSession::create([
            'branch_id' => $user->branch_id,
            'user_id' => $user->id,
            'start_time' => now(),
            'opening_cash' => $validated['opening_cash'],
            'status' => 'open',
        ]);

        // 🟢 NOTIFY BRANCH (Shift Started)
        $this->notifyBranch(
            $user->branch_id,
            'Register Opened',
            "{$user->name} opened a new shift. Opening Float: ".number_format($validated['opening_cash']),
            null // No specific link needed, or link to POS
        );

        return back()->with('success', 'Register Opened Successfully.');
    }

    public function closeSession(Request $request)
    {
        $validated = $request->validate([
            'closing_cash' => 'required|numeric|min:0',
            'notes' => 'nullable|string',
        ]);

        $user = Auth::user();

        // Find the open session
        $session = PosSession::where('user_id', $user->id)
            ->where('branch_id', $user->branch_id)
            ->where('status', 'open')
            ->first();

        if (! $session) {
            return back()->with('error', 'No open session found to close.');
        }

        // Calculate expected cash from cash tenders only, then remove the cash
        // handed back as change or customer refunds.
        $sales = $session->sales()->where('status', 'completed')->with('payments')->get();
        $cashSales = $sales->sum(fn ($sale) => $sale->payments->where('method', 'cash')->sum('amount'));
        $changeOut = $sales->sum(fn ($sale) => (float) $sale->change_amount);

        $cashRefunds = (float) PaymentToCustomer::query()
            ->whereIn('pos_sale_id', $sales->pluck('id'))
            ->where('type', 'refund')
            ->where(fn ($q) => $q->whereNull('method')->orWhere('method', 'cash'))
            ->sum('amount');

        $expectedCash = round((float) $session->opening_cash + $cashSales - $changeOut - $cashRefunds, 2);
        $difference = $validated['closing_cash'] - $expectedCash;

        $session->update([
            'end_time' => now(),
            'closing_cash' => $validated['closing_cash'],
            'cash_difference' => $difference,
            'status' => 'closed',
            'notes' => $validated['notes'] ?? null,
        ]);

        // 🟢 NOTIFY BRANCH (Shift Ended - Important for Managers)
        // We include the difference so managers spot theft/errors immediately
        $diffString = $difference > 0 ? '+'.number_format($difference) : number_format($difference);

        $this->notifyBranch(
            $user->branch_id,
            'Register Closed',
            "{$user->name} closed shift. Count: ".number_format($validated['closing_cash']).". Diff: {$diffString}",
            route('sales.index') // Link to sales to review performance
        );

        return back()->with('success', 'Register Closed Successfully. Shift Ended.');
    }

    public function destroy(PosSale $posSale)
    {
        if ($posSale->status !== 'parked') {
            return back()->with('error', 'Only parked sales can be resumed. Completed sales must be returned through the Returns register.');
        }

        DB::transaction(function () use ($posSale) {
            $posSale = PosSale::whereKey($posSale->id)->lockForUpdate()->firstOrFail();

            if ($posSale->status !== 'parked') {
                throw new \RuntimeException('This sale is no longer parked.');
            }

            foreach ($posSale->items as $item) {
                StockLedger::post(
                    (int) $item->product_id,
                    (int) $posSale->branch_id,
                    Quantity::normalize($item->quantity),
                    StockLedger::POS_RESUME,
                    $posSale,
                    null,
                    "Resumed POS Sale: {$posSale->receipt_number}",
                );
            }
            $posSale->items()->delete();
            $posSale->delete();
        });

        return back()->with('success', 'Sale Resumed');
    }
}
