<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\Supplier;
use App\Models\SupplierDeliverySchedule;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\Models\Permission;

/**
 * QA: the Inbound operator (Phase 11.8) — one-step ordered POs, recurring
 * delivery schedules, structured damaged/missing receipt exceptions, the
 * close-short escape hatch and the permission surfaces around them.
 */
class InboundSchedulesTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'standard'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function inboundPo(int $qty = 10, float $cost = 60, ?Supplier $supplier = null): PurchaseOrder
    {
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.store'), [
                'supplier_id' => ($supplier ?? $this->supplier)->id,
                'branch_id' => $this->warehouse->id,
                'order_date' => now()->toDateString(),
                'expected_delivery_date' => now()->toDateString(),
                'from_inbound' => true,
                'items' => [
                    ['product_id' => $this->productA->id, 'quantity' => $qty, 'cost' => $cost],
                ],
            ])
            ->assertRedirect('/warehousing?tab=inbound&branch='.$this->warehouse->id);

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    protected function confirmPo(PurchaseOrder $po): void
    {
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertRedirect()
            ->assertSessionHas('flash.success');
    }

    protected function line(PurchaseOrder $po): PurchaseOrderItem
    {
        return PurchaseOrderItem::where('purchase_order_id', $po->id)->firstOrFail();
    }

    protected function schedule(array $attributes = [], array $items = []): SupplierDeliverySchedule
    {
        $this->actingAs($this->admin)
            ->post(route('supplier-delivery-schedules.store'), array_merge([
                'branch_id' => $this->warehouse->id,
                'supplier_id' => $this->supplier->id,
                'cadence_type' => SupplierDeliverySchedule::CADENCE_INTERVAL,
                'interval_days' => 7,
                'next_expected_date' => now()->subDays(2)->toDateString(),
                'is_active' => true,
                'items' => $items === [] ? [
                    ['product_id' => $this->productA->id, 'quantity' => 8, 'unit_cost' => 55],
                ] : $items,
            ], $attributes))
            ->assertRedirect();

        return SupplierDeliverySchedule::latest('id')->firstOrFail();
    }

    protected function boardUser(array $permissions = ['access-warehousing']): User
    {
        $user = User::create([
            'name' => 'QA Inbound Clerk',
            'email' => 'qa.inbound.'.uniqid().'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        foreach ($permissions as $permission) {
            Permission::findOrCreate($permission, 'web');
            $user->givePermissionTo($permission);
        }

        return $user->fresh();
    }

    public function test_inbound_creates_a_purchase_order_awaiting_supplier_confirmation(): void
    {
        $this->pack($this->warehouse);

        $po = $this->inboundPo(12);

        $this->assertSame('draft', $po->status);
        $this->assertNull($po->supplier_delivery_schedule_id);
        $this->assertNull($po->approved_by_id);
        $this->assertNull($po->approved_at);
        $this->assertEquals(720, (float) $po->total_amount);

        // The register keeps unconfirmed orders visible with the confirm action.
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('inbound.data.0.number', $po->po_number)
                ->where('inbound.data.0.status', 'draft')
                ->where('inboundCounts.awaiting', 1)
                ->where('inboundOperator.can.confirm', true)
            );
    }

    public function test_confirming_a_draft_enables_receiving(): void
    {
        $this->pack($this->warehouse, 'standard');
        $po = $this->inboundPo(6);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po))
            ->assertSessionHas('flash.error');

        $this->assertSame('draft', $po->fresh()->status);

        $this->confirmPo($po);

        $po->refresh();
        $this->assertSame('ordered', $po->status);
        $this->assertSame($this->admin->id, $po->approved_by_id);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertSessionHas('flash.error');

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po))
            ->assertRedirect();

        $this->assertSame('received', $po->fresh()->status);
    }

    public function test_registry_retains_received_and_cancelled_orders(): void
    {
        $this->pack($this->warehouse, 'standard');

        $received = $this->inboundPo(2);
        $this->confirmPo($received);
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $received))
            ->assertRedirect();

        $cancelled = $this->inboundPo(1);
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.cancel', $cancelled))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('inbound.data', 2)
                ->where('inboundCounts.received', 1)
                ->where('inboundCounts.cancelled', 1)
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id.'&status=received')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('inbound.data', 1)
                ->where('inbound.data.0.id', $received->id)
            );
    }

    public function test_order_numbers_skip_soft_deleted_orders(): void
    {
        $this->pack($this->warehouse);

        $first = $this->inboundPo(3);
        $year = date('Y');
        $this->assertSame("PO-{$year}-00001", $first->po_number);

        // A deleted order keeps its number: the next create must not reuse it.
        $first->delete();

        $second = $this->inboundPo(2);
        $this->assertSame("PO-{$year}-00002", $second->po_number);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inbound.data.0.number', $second->po_number)
            );
    }

    public function test_inbound_rejects_a_schedule_from_another_supplier(): void
    {
        $this->pack($this->warehouse);
        $schedule = $this->schedule();

        $other = Supplier::create([
            'name' => 'QA Other Supplier',
            'slug' => 'qa-other-supplier',
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.store'), [
                'supplier_id' => $other->id,
                'branch_id' => $this->warehouse->id,
                'supplier_delivery_schedule_id' => $schedule->id,
                'order_date' => now()->toDateString(),
                'mark_ordered' => true,
                'from_inbound' => true,
                'items' => [
                    ['product_id' => $this->productA->id, 'quantity' => 1, 'cost' => 10],
                ],
            ])
            ->assertSessionHasErrors('supplier_delivery_schedule_id');
    }

    public function test_schedule_generates_one_order_per_cycle_and_advances_after_receipt(): void
    {
        $this->pack($this->warehouse);
        $schedule = $this->schedule();

        $this->assertSame('Every 7 days', $schedule->cadenceLabel());

        $this->actingAs($this->admin)
            ->post(route('supplier-delivery-schedules.generate', $schedule))
            ->assertRedirect()
            ->assertSessionHas('flash.success');

        $po = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame('draft', $po->status);
        $this->assertSame($schedule->id, $po->supplier_delivery_schedule_id);
        $this->assertSame(now()->toDateString(), $po->expected_delivery_date->toDateString());
        $this->assertEquals(55, (float) $this->line($po)->unit_cost);

        // A second generate is blocked while the cycle's unconfirmed order is open.
        $this->actingAs($this->admin)
            ->post(route('supplier-delivery-schedules.generate', $schedule))
            ->assertSessionHas('flash.error');

        $this->assertSame(
            1,
            PurchaseOrder::withoutGlobalScopes()->where('supplier_delivery_schedule_id', $schedule->id)->count()
        );

        $this->confirmPo($po);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po))
            ->assertRedirect();

        $this->assertSame('received', $po->fresh()->status);
        $this->assertTrue($schedule->fresh()->next_expected_date->toDateString() > now()->toDateString());
    }

    public function test_schedule_skip_moves_past_today_and_delete_removes_it(): void
    {
        $this->pack($this->warehouse);
        $schedule = $this->schedule([
            'next_expected_date' => now()->subDays(3)->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->post(route('supplier-delivery-schedules.skip', $schedule))
            ->assertRedirect();

        $this->assertTrue($schedule->fresh()->next_expected_date->toDateString() > now()->toDateString());

        $this->actingAs($this->admin)
            ->delete(route('supplier-delivery-schedules.destroy', $schedule))
            ->assertRedirect();

        $this->assertDatabaseMissing('supplier_delivery_schedules', ['id' => $schedule->id]);
    }

    public function test_standard_receipt_requires_all_outstanding_units_accounted_for(): void
    {
        $this->pack($this->warehouse, 'standard');
        $po = $this->inboundPo(10);
        $this->confirmPo($po);
        $line = $this->line($po);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'items' => [[
                    'id' => $line->id,
                    'good' => 6,
                    'damaged' => 1,
                    'missing' => 2,
                ]],
            ])
            ->assertSessionHasErrors('items');

        $this->assertSame('ordered', $po->fresh()->status);
        $this->assertSame(100, $this->qty($this->productA, $this->warehouse));
    }

    public function test_standard_receipt_records_damage_and_shortage_as_structured_data(): void
    {
        $this->pack($this->warehouse, 'standard');
        $po = $this->inboundPo(10);
        $this->confirmPo($po);
        $line = $this->line($po);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'notes' => 'Two cartons short, one crushed.',
                'items' => [[
                    'id' => $line->id,
                    'good' => 6,
                    'damaged' => 1,
                    'missing' => 3,
                ]],
            ])
            ->assertRedirect();

        $this->assertSame('received', $po->fresh()->status);
        $this->assertSame(7, (int) $this->line($po)->quantity_received);
        $this->assertSame(106, $this->qty($this->productA, $this->warehouse));
        $this->assertDatabaseHas('purchase_order_receipt_items', [
            'purchase_order_item_id' => $line->id,
            'quantity_good' => 6,
            'quantity_damaged' => 1,
            'quantity_missing' => 3,
        ]);

        $receipt = $po->fresh()->receipts()->firstOrFail();
        $this->assertSame(1, (int) $receipt->items()->sum('quantity_damaged'));
        $this->assertSame(3, (int) $receipt->items()->sum('quantity_missing'));
        $this->assertSame('Two cartons short, one crushed.', $receipt->notes);
    }

    public function test_advanced_receipt_stays_partial_then_closes_short(): void
    {
        $this->pack($this->warehouse, 'advanced');
        $po = $this->inboundPo(10);
        $this->confirmPo($po);
        $line = $this->line($po);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'items' => [[
                    'id' => $line->id,
                    'good' => 4,
                    'damaged' => 1,
                    'missing' => 0,
                ]],
            ])
            ->assertRedirect();

        $po->refresh();
        $this->assertSame('partial', $po->status);
        $this->assertSame(104, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inbound.data.0.units_outstanding', 5)
            );

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.close-short', $po))
            ->assertRedirect();

        $po->refresh();
        $this->assertSame('received', $po->status);
        $this->assertSame(2, $po->receipts()->count());
        $this->assertDatabaseHas('purchase_order_receipt_items', [
            'purchase_order_item_id' => $line->id,
            'quantity_missing' => 5,
        ]);
        $this->assertSame(104, $this->qty($this->productA, $this->warehouse));
    }

    public function test_standard_pack_cannot_close_short(): void
    {
        $this->pack($this->warehouse, 'standard');
        $po = $this->inboundPo(4);
        $this->confirmPo($po);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.close-short', $po))
            ->assertSessionHas('flash.error');

        $this->assertSame('ordered', $po->fresh()->status);
    }

    public function test_clerk_without_purchase_order_access_sees_the_list_and_can_still_receive(): void
    {
        $this->pack($this->warehouse, 'standard');
        $po = $this->inboundPo(5);
        $this->confirmPo($po);
        $clerk = $this->boardUser(['access-warehousing']);

        $this->actingAs($clerk)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundOperator.can.receive', false)
                ->where('inboundOperator.can.confirm', false)
                ->where('inboundOperator.can.create', false)
                ->where('inboundOperator.can.manageSchedules', false)
                ->has('inbound.data', 1)
            );

        $this->actingAs($clerk)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertForbidden();

        $this->actingAs($clerk)
            ->post(route('purchase-orders.receive', $po))
            ->assertForbidden();

        Permission::findOrCreate('receive-purchase-order', 'web');
        $clerk->givePermissionTo('receive-purchase-order');

        $this->actingAs($clerk->fresh())
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('inboundOperator.can.receive', true)
                ->where('inboundOperator.can.confirm', false)
                ->where('inboundOperator.can.create', false)
            );

        $this->actingAs($clerk->fresh())
            ->post(route('purchase-orders.receive', $po))
            ->assertRedirect();

        $this->assertSame('received', $po->fresh()->status);
        $this->assertSame(105, $this->qty($this->productA, $this->warehouse));
    }

    public function test_schedule_endpoints_are_gated_by_permission(): void
    {
        $this->pack($this->warehouse);
        $schedule = $this->schedule();
        $clerk = $this->boardUser(['access-warehousing']);

        $this->actingAs($clerk)
            ->post(route('supplier-delivery-schedules.skip', $schedule))
            ->assertForbidden();

        Permission::findOrCreate('manage-delivery-schedules', 'web');
        $clerk->givePermissionTo('manage-delivery-schedules');

        $this->actingAs($clerk->fresh())
            ->post(route('supplier-delivery-schedules.skip', $schedule))
            ->assertRedirect();

        // Generating an order also needs purchase-order access.
        $this->actingAs($clerk->fresh())
            ->post(route('supplier-delivery-schedules.generate', $schedule->fresh()))
            ->assertForbidden();
    }
}
