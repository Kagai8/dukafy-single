<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\PurchaseOrder;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the Inbound board's Log sub-tab (Phase 11.13c) — a read-only,
 * event-level trail across purchase orders and incoming transfers.
 */
class InboundLogTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function createPo(int $qty = 10, ?Branch $branch = null): PurchaseOrder
    {
        $branch ??= $this->warehouse;

        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $branch->id,
            'order_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $qty, 'cost' => 60],
            ],
        ])->assertRedirect();

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    protected function orderedPo(int $qty = 10, ?Branch $branch = null): PurchaseOrder
    {
        $po = $this->createPo($qty, $branch);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertRedirect();

        return $po->fresh();
    }

    protected function transfer(Branch $source, Branch $destination, string $status, array $attributes = []): StockTransfer
    {
        $approved = in_array($status, ['accepted', 'sent', 'received'], true);

        $transfer = StockTransfer::create(array_merge([
            'source_branch_id' => $source->id,
            'destination_branch_id' => $destination->id,
            'status' => $status,
            'transfer_date' => now()->toDateString(),
            'reference' => 'TR-QA-'.Str::upper(Str::random(6)),
            'user_id' => $this->admin->id,
            'approved_status' => $approved ? 'approved' : 'pending',
            'approved_by_id' => $approved ? $this->admin->id : null,
            'approved_at' => $approved ? now() : null,
        ], $attributes));

        StockTransferItem::create([
            'stock_transfer_id' => $transfer->id,
            'product_id' => $this->productA->id,
            'quantity' => 4,
        ]);

        return $transfer;
    }

    public function test_log_lists_purchase_order_events_newest_first_with_group_counts(): void
    {
        $this->pack($this->warehouse);

        $po = $this->createPo();

        $this->travel(1)->minutes();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertRedirect();

        $this->travel(1)->minutes();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po->fresh()), ['delivery_cost' => 250])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.sub', 'log')
                ->where('inboundLogCounts.all', 3)
                ->where('inboundLogCounts.orders', 2)
                ->where('inboundLogCounts.receipts', 1)
                ->where('inboundLogCounts.transfers', 0)
                ->has('logEvents.data', 3)
                ->where('logEvents.data.0.kind', 'po_received')
                ->where('logEvents.data.0.group', 'receipts')
                ->where('logEvents.data.0.document', $po->po_number)
                ->where('logEvents.data.0.party', 'QA Supplier')
                ->where('logEvents.data.0.amount', 250)
                ->where('logEvents.data.0.units', 10)
                ->where('logEvents.data.0.actor', $this->admin->name)
                ->where('logEvents.data.1.kind', 'po_confirmed')
                ->where('logEvents.data.1.group', 'orders')
                ->where('logEvents.data.2.kind', 'po_created')
                ->where('logEvents.data.2.group', 'orders')
            );
    }

    public function test_purchase_order_emails_appear_in_the_log(): void
    {
        Mail::fake();
        $this->pack($this->warehouse);

        $this->supplier->update(['email' => 'log@qa-supplier.test']);
        $po = $this->createPo();

        $this->travel(1)->minutes();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id.'&status=orders')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundLogCounts.orders', 2)
                ->has('logEvents.data', 2)
                ->where('logEvents.data.0.kind', 'po_emailed')
                ->where('logEvents.data.0.group', 'orders')
                ->where('logEvents.data.0.document', $po->po_number)
                ->where('logEvents.data.0.status', 'sent')
                ->where('logEvents.data.0.actor', $this->admin->name)
                ->where('logEvents.data.0.notes', 'To log@qa-supplier.test')
                ->where('logEvents.data.1.kind', 'po_created')
            );
    }

    public function test_purchase_order_requested_at_is_written_in_app_time(): void
    {
        $po = $this->orderedPo();

        // The DB default used to fill requested_at in UTC, three hours behind
        // the app clock in Nairobi — enough to push po_created out of a
        // month-boundary log window.
        $this->assertLessThanOrEqual(2, abs($po->requested_at->diffInSeconds($po->created_at)));
    }

    public function test_short_close_is_logged_as_its_own_receipt_event(): void
    {
        $this->pack($this->warehouse);

        $po = $this->orderedPo(10);
        $item = $po->items()->firstOrFail();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'items' => [['id' => $item->id, 'good' => 4, 'damaged' => 0, 'missing' => 0]],
            ])
            ->assertRedirect();

        $this->travel(1)->minutes();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.close-short', $po->fresh()))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id.'&status=receipts')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundLogCounts.all', 2)
                ->where('inboundLogCounts.orders', 0)
                ->where('inboundLogCounts.receipts', 2)
                ->has('logEvents.data', 2)
                ->where('logEvents.data.0.kind', 'po_short')
                ->where('logEvents.data.0.missing', 6)
                ->where('logEvents.data.1.kind', 'po_received')
                ->where('logEvents.data.1.units', 4)
            );
    }

    public function test_incoming_transfer_lifecycle_events_are_logged(): void
    {
        $this->pack($this->warehouse);

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
            'approved_at' => now()->subMinutes(10),
        ]);

        $this->actingAs($this->admin)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertRedirect();
        $this->assertSame('received', $transfer->fresh()->status);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id.'&status=transfers')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundLogCounts.all', 3)
                ->where('inboundLogCounts.orders', 0)
                ->where('inboundLogCounts.receipts', 0)
                ->where('inboundLogCounts.transfers', 3)
                ->has('logEvents.data', 3)
                ->where('logEvents.data.0.kind', 'tr_received')
                ->where('logEvents.data.0.document', $transfer->reference)
                ->where('logEvents.data.0.party', $this->branch->name)
                ->where('logEvents.data.1.kind', 'tr_approved')
                ->where('logEvents.data.2.kind', 'tr_dispatched')
                ->where('logEvents.data.2.date_only', true)
            );
    }

    public function test_log_respects_the_date_window(): void
    {
        $this->pack($this->warehouse);

        $this->orderedPo();

        $tomorrow = now()->addDay()->toDateString();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id.'&date_from='.$tomorrow.'&date_to='.$tomorrow)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundLogCounts.all', 0)
                ->has('logEvents.data', 0)
            );
    }

    public function test_log_requires_warehouse_access(): void
    {
        $plain = User::create([
            'name' => 'QA No Access',
            'email' => 'qa.log.noaccess@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        $this->actingAs($plain)
            ->get('/warehousing?tab=inbound&sub=log&branch='.$this->warehouse->id)
            ->assertForbidden();
    }
}
