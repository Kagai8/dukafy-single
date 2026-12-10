<?php

namespace Tests\Feature\Qa;

use App\Models\CustomerReturnItem;
use App\Models\PosSale;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\StockSerial;
use App\Models\WarrantyClaim;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: serial intake, POS validation, exact return, and the warranty desk.
 */
class SerialWarrantyLifecycleTest extends QaTestCase
{
    private function createSerialProduct(array $overrides = []): Product
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), array_merge([
                'name' => 'QA Warranty Phone',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'unit_id' => $this->unit->id,
                'supplier_ids' => [$this->supplier->id],
                'retail_price' => 30000,
                'buying_price' => 25000,
                'is_active' => 1,
                'is_purchasable' => 1,
                'tracks_serial' => 1,
                'warranty_type' => 'store',
                'warranty_months' => 12,
                'opening_branch_id' => $this->warehouse->id,
                'opening_quantity' => 3,
                'opening_serials' => ['IMEI-QA-0001', 'IMEI-QA-0002', 'IMEI-QA-0003'],
                'opening_ack' => 1,
            ], $overrides))
            ->assertRedirect(route('products.index'));

        return Product::where('name', $overrides['name'] ?? 'QA Warranty Phone')->firstOrFail();
    }

    private function sellOne(Product $product, string $serial): PosSale
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [[
                'id' => $product->id,
                'qty' => 1,
                'price' => 30000,
                'priceType' => 'retail',
                'serials' => [$serial],
            ]],
            'payments' => [['amount' => 30000, 'method' => 'cash']],
        ])->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_intake_requires_one_serial_per_unit_and_rejects_duplicates(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), [
                'name' => 'QA Short Serials',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'unit_id' => $this->unit->id,
                'supplier_ids' => [$this->supplier->id],
                'retail_price' => 100,
                'buying_price' => 50,
                'is_active' => 1,
                'is_purchasable' => 1,
                'tracks_serial' => 1,
                'warranty_type' => 'store',
                'warranty_months' => 12,
                'opening_branch_id' => $this->warehouse->id,
                'opening_quantity' => 2,
                'opening_serials' => ['IMEI-SHORT-1'],
                'opening_ack' => 1,
            ])
            ->assertSessionHasErrors('opening_serials');

        $product = $this->createSerialProduct();

        $this->assertSame(3, StockSerial::where('product_id', $product->id)->where('status', StockSerial::STATUS_IN_STOCK)->count());

        $this->actingAs($this->admin)
            ->post(route('products.store'), [
                'name' => 'QA Duplicate Serials',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'unit_id' => $this->unit->id,
                'supplier_ids' => [$this->supplier->id],
                'retail_price' => 100,
                'buying_price' => 50,
                'is_active' => 1,
                'is_purchasable' => 1,
                'tracks_serial' => 1,
                'warranty_type' => 'store',
                'warranty_months' => 12,
                'opening_branch_id' => $this->warehouse->id,
                'opening_quantity' => 1,
                'opening_serials' => ['IMEI-QA-0001'],
                'opening_ack' => 1,
            ])
            ->assertSessionHasErrors('opening_serials');
    }

    public function test_pos_sale_snapshots_warranty_and_marks_the_exact_unit_sold(): void
    {
        $product = $this->createSerialProduct();

        $sale = $this->sellOne($product, 'IMEI-QA-0001');

        $unit = StockSerial::where('serial_no', 'IMEI-QA-0001')->firstOrFail();
        $this->assertSame(StockSerial::STATUS_SOLD, $unit->status);
        $this->assertSame('store', $unit->warranty_type);
        $this->assertSame(12, $unit->warranty_months);
        $this->assertNotNull($unit->warranty_expires_at);

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();
        $line = SaleItem::where('sale_id', $ledger->id)->firstOrFail();

        $this->assertSame(['IMEI-QA-0001'], $line->serials);
        $this->assertSame('store', $line->warranty_type);
        $this->assertSame(12, $line->warranty_months);
        $this->assertEquals($unit->warranty_expires_at?->toDateTimeString(), $line->warranty_expires_at?->toDateTimeString());
    }

    public function test_return_records_the_exact_serial_and_puts_it_back_in_stock(): void
    {
        $product = $this->createSerialProduct();
        $sale = $this->sellOne($product, 'IMEI-QA-0002');
        $item = $sale->items()->firstOrFail();
        $before = $this->qty($product, $this->warehouse);

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $this->warehouse->id,
            'customer_id' => $this->walkIn->id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'credit_note',
            'credit_note_number' => 'CN-QA-1',
            'reason' => 'Faulty unit',
            'items' => [[
                'product_id' => $product->id,
                'item_id' => $item->id,
                'quantity' => 1,
                'disposition' => 'restore',
                'serials' => ['IMEI-NOT-SOLD'],
            ]],
        ])->assertSessionHasErrors('items');

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $this->warehouse->id,
            'customer_id' => $this->walkIn->id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'credit_note',
            'credit_note_number' => 'CN-QA-2',
            'reason' => 'Faulty unit',
            'items' => [[
                'product_id' => $product->id,
                'item_id' => $item->id,
                'quantity' => 1,
                'disposition' => 'restore',
                'serials' => ['IMEI-QA-0002'],
            ]],
        ])->assertRedirect();

        $unit = StockSerial::where('serial_no', 'IMEI-QA-0002')->firstOrFail();
        $this->assertSame(StockSerial::STATUS_IN_STOCK, $unit->status);
        $this->assertSame($before + 1, $this->qty($product, $this->warehouse));

        $returnItem = CustomerReturnItem::latest('id')->firstOrFail();
        $this->assertSame(['IMEI-QA-0002'], $returnItem->serials);
    }

    public function test_repair_claim_moves_the_unit_out_and_back(): void
    {
        $product = $this->createSerialProduct();
        $this->sellOne($product, 'IMEI-QA-0001');

        $this->actingAs($this->admin)->post(route('warranty.store'), [
            'serial' => 'IMEI-QA-0001',
            'type' => 'repair',
            'notes' => 'No power',
        ])->assertRedirect();

        $claim = WarrantyClaim::latest('id')->firstOrFail();
        $this->assertSame(WarrantyClaim::STATUS_IN_REPAIR, $claim->status);
        $this->assertSame(StockSerial::STATUS_IN_REPAIR, StockSerial::where('serial_no', 'IMEI-QA-0001')->value('status'));

        $this->actingAs($this->admin)
            ->post(route('warranty.resolve', $claim->id))
            ->assertRedirect();

        $this->assertSame(WarrantyClaim::STATUS_RESOLVED, $claim->fresh()->status);
        $this->assertSame(StockSerial::STATUS_SOLD, StockSerial::where('serial_no', 'IMEI-QA-0001')->value('status'));
    }

    public function test_replacement_swaps_in_stock_unit_and_keeps_the_original_expiry(): void
    {
        $product = $this->createSerialProduct();
        $sale = $this->sellOne($product, 'IMEI-QA-0001');
        $original = StockSerial::where('serial_no', 'IMEI-QA-0001')->firstOrFail();
        $spare = StockSerial::where('serial_no', 'IMEI-QA-0002')->firstOrFail();
        $before = $this->qty($product, $this->warehouse);

        $this->actingAs($this->admin)->post(route('warranty.store'), [
            'serial' => 'IMEI-QA-0001',
            'type' => 'replacement',
            'replacement_serial_id' => $spare->id,
            'notes' => 'Dead on arrival',
        ])->assertRedirect();

        $claim = WarrantyClaim::latest('id')->firstOrFail();
        $this->assertSame(WarrantyClaim::STATUS_RESOLVED, $claim->status);
        $this->assertSame($spare->id, $claim->replacement_serial_id);
        $this->assertSame($sale->id, $claim->pos_sale_id);

        $this->assertSame(StockSerial::STATUS_REPLACED, $original->fresh()->status);
        $replacement = $spare->fresh();
        $this->assertSame(StockSerial::STATUS_SOLD, $replacement->status);
        $this->assertEquals($original->warranty_expires_at?->toDateTimeString(), $replacement->warranty_expires_at?->toDateTimeString());
        $this->assertSame($before - 1, $this->qty($product, $this->warehouse));
    }

    public function test_replacement_cost_is_deducted_in_reports_without_revenue(): void
    {
        $product = $this->createSerialProduct();
        $this->sellOne($product, 'IMEI-QA-0001');
        $spare = StockSerial::where('serial_no', 'IMEI-QA-0002')->firstOrFail();

        $this->actingAs($this->admin)->post(route('warranty.store'), [
            'serial' => 'IMEI-QA-0001',
            'type' => 'replacement',
            'replacement_serial_id' => $spare->id,
        ])->assertRedirect();

        $claim = WarrantyClaim::latest('id')->firstOrFail();
        $period = ['from' => now()->startOfMonth()->toDateString(), 'to' => now()->endOfMonth()->toDateString()];

        $this->actingAs($this->admin)
            ->get(route('reports.index', ['section' => 'monthly_close'] + $period))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('payload.cards', function ($cards) {
                    $card = collect($cards)->firstWhere('label', 'Warranty replacements');

                    return $card !== null && (float) $card['value'] === 25000.0;
                })
                ->where('payload.tables', function ($tables) {
                    $trend = collect($tables)->firstWhere('key', 'pnl_trend');
                    $month = collect($trend['rows'])->last();

                    return (float) $month['warranty'] === 25000.0;
                })
            );

        $this->actingAs($this->admin)
            ->get(route('reports.index', ['section' => 'finance'] + $period))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('payload.tables', function ($tables) use ($claim) {
                    $table = collect($tables)->firstWhere('key', 'warranty_replacements');

                    return $table !== null
                        && $table['rows'][0]['claim'] === $claim->claim_number
                        && (float) $table['rows'][0]['cost'] === 25000.0;
                })
            );
    }

    public function test_invoice_cannot_sell_a_serial_tracked_product(): void
    {
        $product = $this->createSerialProduct();

        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 1,
                'unit_price' => 30000,
                'price_category' => 'retail',
            ]],
        ])->assertSessionHasErrors('items.0.product_id');
    }
}
