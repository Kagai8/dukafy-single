<?php

namespace Tests\Feature\Qa;

use App\Models\Delivery;
use App\Models\Driver;
use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\Sale;
use App\Models\StockLocationAllocation;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\WarehouseLocation;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Customer deliveries — delivery load, bin picks, packing, assignment and
 * proof of delivery. Stock must never move in this flow; it left at sale time.
 */
class DeliveryFlowTest extends QaTestCase
{
    private function postedInvoice(int $quantity = 5, ?int $customerId = null): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $customerId ?? $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $quantity, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)
            ->post(route('invoices.post', $invoice))
            ->assertRedirect();

        return $invoice->fresh();
    }

    private function scheduleDelivery(Invoice $invoice, string $address = '12 Market Street, Nakuru'): Delivery
    {
        $this->actingAs($this->admin)
            ->post(route('invoices.delivery.store', $invoice), [
                'address' => $address,
                'contact_name' => 'QA Receiver',
                'contact_phone' => '0711000111',
            ])
            ->assertRedirect();

        return Delivery::query()->latest('id')->firstOrFail();
    }

    private function bin(string $code, string $name): WarehouseLocation
    {
        return WarehouseLocation::create([
            'code' => $code,
            'name' => $name,
            'kind' => WarehouseLocation::KIND_BIN,
            'is_active' => true,
        ]);
    }

    public function test_invoice_delivery_creates_pending_load_without_touching_stock(): void
    {
        $invoice = $this->postedInvoice(4);
        $afterPost = $this->qty($this->productA);

        $delivery = $this->scheduleDelivery($invoice);

        $this->assertSame(Delivery::STATUS_PENDING, $delivery->status);
        $this->assertSame('12 Market Street, Nakuru', $delivery->delivery_address);
        $this->assertSame($invoice->id, $delivery->invoice_id);
        $this->assertCount(1, $delivery->lines);
        $this->assertEquals(4, (float) $delivery->lines->first()->quantity);
        $this->assertSame($afterPost, $this->qty($this->productA), 'Delivery must not move stock.');
    }

    public function test_walk_in_invoice_cannot_be_scheduled_for_delivery(): void
    {
        $invoice = $this->postedInvoice(2, $this->walkIn->id);

        $this->actingAs($this->admin)
            ->post(route('invoices.delivery.store', $invoice), [
                'address' => '12 Market Street, Nakuru',
            ])
            ->assertSessionHas('error');

        $this->assertSame(0, Delivery::query()->count());
    }

    public function test_an_invoice_can_only_be_scheduled_once(): void
    {
        $invoice = $this->postedInvoice(2);
        $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)
            ->post(route('invoices.delivery.store', $invoice), [
                'address' => 'Another street',
            ])
            ->assertSessionHas('error');

        $this->assertSame(1, Delivery::query()->count());
    }

    public function test_pick_list_follows_oldest_bin_first_and_flags_unassigned_stock(): void
    {
        $older = $this->bin('B-OLD', 'Oldest bin');
        $newer = $this->bin('B-NEW', 'Newer bin');

        StockLocationAllocation::create([
            'warehouse_location_id' => $newer->id,
            'product_id' => $this->productA->id,
            'quantity' => 10,
        ]);
        $old = StockLocationAllocation::create([
            'warehouse_location_id' => $older->id,
            'product_id' => $this->productA->id,
            'quantity' => 2,
        ]);
        // Force deterministic ordering: the older row predates the newer one.
        $old->forceFill(['created_at' => now()->subDay()])->saveQuietly();

        $invoice = $this->postedInvoice(5);
        $delivery = $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)
            ->post(route('deliveries.pick', $delivery))
            ->assertSessionHas('success');

        $picks = $delivery->pickLines()->orderBy('id')->get();

        $this->assertCount(2, $picks);
        $this->assertSame($older->id, $picks[0]->warehouse_location_id);
        $this->assertEquals(2, (float) $picks[0]->quantity);
        $this->assertSame($newer->id, $picks[1]->warehouse_location_id);
        $this->assertEquals(3, (float) $picks[1]->quantity);

        // A shortfall is surfaced rather than hidden.
        StockLocationAllocation::query()->update(['quantity' => 1]);
        $this->actingAs($this->admin)
            ->post(route('deliveries.pick', $delivery), ['regenerate' => true])
            ->assertSessionHas('success');

        $regenerated = $delivery->pickLines()->orderBy('id')->get();
        $this->assertSame(3, $regenerated->count());
        $this->assertNull($regenerated->last()->warehouse_location_id);
        $this->assertSame('Unassigned stock', $regenerated->last()->location_label);
        $this->assertEquals(3, (float) $regenerated->last()->quantity);
    }

    public function test_confirm_pick_requires_every_unit_then_marks_the_load_picked(): void
    {
        $invoice = $this->postedInvoice(3);
        $delivery = $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)->post(route('deliveries.pick', $delivery));

        $picks = $delivery->pickLines()->get();

        $this->actingAs($this->admin)
            ->post(route('deliveries.pick.confirm', $delivery), [
                'lines' => $picks->map(fn ($pick) => [
                    'id' => $pick->id,
                    'picked_quantity' => 1,
                ])->all(),
            ])
            ->assertSessionHasErrors('lines');

        $this->assertSame(Delivery::STATUS_PENDING, $delivery->fresh()->status);

        $this->actingAs($this->admin)
            ->post(route('deliveries.pick.confirm', $delivery), [
                'lines' => $picks->map(fn ($pick) => [
                    'id' => $pick->id,
                    'picked_quantity' => (float) $pick->quantity,
                ])->all(),
            ])
            ->assertSessionHas('success');

        $delivery->refresh();
        $this->assertSame(Delivery::STATUS_PICKED, $delivery->status);
        $this->assertSame($this->admin->id, $delivery->picked_by_id);
        $this->assertNotNull($delivery->picked_at);
    }

    public function test_packing_requires_a_sealed_package(): void
    {
        $invoice = $this->postedInvoice(2);
        $delivery = $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)->post(route('deliveries.pick', $delivery));

        $picks = $delivery->pickLines()->get();
        $this->actingAs($this->admin)->post(route('deliveries.pick.confirm', $delivery), [
            'lines' => $picks->map(fn ($pick) => [
                'id' => $pick->id,
                'picked_quantity' => (float) $pick->quantity,
            ])->all(),
        ]);

        $this->actingAs($this->admin)
            ->post(route('deliveries.pack', $delivery), [
                'boxes' => 2,
                'sealed' => false,
            ])
            ->assertSessionHasErrors('sealed');

        $this->actingAs($this->admin)
            ->post(route('deliveries.pack', $delivery), [
                'boxes' => 2,
                'sealed' => true,
                'notes' => 'Fragile',
            ])
            ->assertSessionHas('success');

        $delivery->refresh();
        $this->assertSame(Delivery::STATUS_PACKED, $delivery->status);
        $this->assertSame(2, $delivery->pack_boxes);
        $this->assertTrue($delivery->pack_sealed);
    }

    public function test_dispatch_requires_assignment_and_delivery_requires_packing(): void
    {
        $invoice = $this->postedInvoice(2);
        $delivery = $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)->post(route('deliveries.pick', $delivery));
        $picks = $delivery->pickLines()->get();
        $this->actingAs($this->admin)->post(route('deliveries.pick.confirm', $delivery), [
            'lines' => $picks->map(fn ($pick) => [
                'id' => $pick->id,
                'picked_quantity' => (float) $pick->quantity,
            ])->all(),
        ]);
        $this->actingAs($this->admin)->post(route('deliveries.pack', $delivery), [
            'boxes' => 1,
            'sealed' => true,
        ]);

        $driver = Driver::create(['name' => 'QA Driver', 'phone' => '0722000222', 'is_active' => true]);
        $vehicle = Vehicle::create(['name' => 'QA Van', 'plate_number' => 'KDA 001A', 'type' => 'van', 'is_active' => true]);

        $this->actingAs($this->admin)
            ->post(route('deliveries.deliver', $delivery))
            ->assertSessionHasErrors('assignment');

        $this->actingAs($this->admin)
            ->put(route('deliveries.assign', $delivery), [
                'driver_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
            ])
            ->assertSessionHas('success');

        $this->assertSame($driver->id, $delivery->fresh()->driver_id);

        $this->actingAs($this->admin)
            ->post(route('deliveries.deliver', $delivery), ['notes' => 'Received by customer'])
            ->assertSessionHas('success');

        $delivery->refresh();
        $this->assertSame(Delivery::STATUS_DELIVERED, $delivery->status);
        $this->assertSame($this->admin->id, $delivery->delivered_by_id);
        $this->assertNotNull($delivery->delivered_at);
    }

    public function test_board_renders_live_loads_and_delivered_history(): void
    {
        $invoice = $this->postedInvoice(2);
        $delivery = $this->scheduleDelivery($invoice);

        $this->actingAs($this->admin)
            ->get(route('deliveries.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('deliveries/index')
                ->has('board', 1)
                ->where('board.0.id', $delivery->id)
                ->where('board.0.status', Delivery::STATUS_PENDING)
                ->has('board.0.lines', 1)
                ->has('history.data')
                ->where('stats.pending', 1)
                ->where('can.pickPack', true));
    }

    public function test_the_board_requires_a_delivery_permission(): void
    {
        $outsider = User::factory()->create();

        $this->actingAs($outsider)
            ->get(route('deliveries.index'))
            ->assertForbidden();
    }

    public function test_a_pos_sale_can_request_a_delivery_load(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->customer->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 2, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 200, 'method' => 'cash']],
            'delivery' => [
                'requested' => true,
                'address' => '55 Kenyatta Avenue',
                'contact_phone' => '0733000333',
            ],
        ])->assertRedirect();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
        $delivery = Delivery::query()->latest('id')->firstOrFail();

        $this->assertSame(Delivery::STATUS_PENDING, $delivery->status);
        $this->assertSame('55 Kenyatta Avenue', $delivery->delivery_address);

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();

        $this->assertSame($ledger->id, $delivery->sale_id);

        // The sale deducted stock; creating the load must not deduct again.
        $this->assertSame(98, $this->qty($this->productA));
    }

    public function test_a_pos_delivery_requires_an_address(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->customer->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 1, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 100, 'method' => 'cash']],
            'delivery' => ['requested' => true, 'address' => ''],
        ])->assertSessionHasErrors('delivery.address');

        $this->assertSame(0, Delivery::query()->count());
    }
}
