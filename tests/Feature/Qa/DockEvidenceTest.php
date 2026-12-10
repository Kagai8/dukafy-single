<?php

namespace Tests\Feature\Qa;

use App\Models\DockBooking;
use App\Models\PurchaseOrder;
use App\Models\SupplierDeliverySchedule;
use App\Models\WarehouseDock;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * Phase 13c — a booking attached to real work (a supplier delivery or an open
 * purchase order) and the read-only Booking history sub-tab.
 */
class DockEvidenceTest extends QaTestCase
{
    protected function dock(string $name = 'Dock 1'): WarehouseDock
    {
        return WarehouseDock::create([
            'name' => $name,
        ]);
    }

    protected function schedule(bool $active = true): SupplierDeliverySchedule
    {
        return SupplierDeliverySchedule::create([
            'supplier_id' => $this->supplier->id,
            'cadence_type' => SupplierDeliverySchedule::CADENCE_INTERVAL,
            'interval_days' => 7,
            'next_expected_date' => now()->addDays(2)->toDateString(),
            'is_active' => $active,
            'created_by_id' => $this->admin->id,
        ]);
    }

    protected function purchaseOrder(string $status = PurchaseOrder::STATUS_ORDERED): PurchaseOrder
    {
        return PurchaseOrder::create([
            'supplier_id' => $this->supplier->id,
            'user_id' => $this->admin->id,
            'requested_by_id' => $this->admin->id,
            'requested_at' => now(),
            'po_number' => 'PO-QA-'.uniqid(),
            'order_date' => now()->subDays(10)->toDateString(),
            'expected_delivery_date' => now()->addDays(3)->toDateString(),
            'total_amount' => 12000,
            'status' => $status,
        ]);
    }

    protected function book(WarehouseDock $dock, array $overrides = [])
    {
        return $this->actingAs($this->admin)->post('/warehousing/docks/bookings', array_merge([
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_INBOUND,
            'starts_at' => now()->toDateString().' 09:00',
            'ends_at' => now()->toDateString().' 10:00',
        ], $overrides));
    }

    public function test_a_booking_can_attach_to_an_active_supplier_delivery(): void
    {
        $dock = $this->dock();
        $schedule = $this->schedule();
        $this->schedule(active: false);

        $this->book($dock, [
            'source_type' => 'schedule',
            'source_id' => $schedule->id,
        ])->assertRedirect()->assertSessionHas('success');

        $booking = DockBooking::withoutGlobalScopes()->firstOrFail();
        $this->assertSame($schedule->id, $booking->supplier_delivery_schedule_id);

        $due = now()->addDays(2)->format('j M');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dockBookings.0.source', "Delivery · QA Supplier · due {$due}")
                ->has('dockAttachOptions.deliveries', 1)
                ->where('dockAttachOptions.deliveries.0.value', "schedule:{$schedule->id}")
                ->where('dockAttachOptions.deliveries.0.direction', 'inbound')
                ->has('dockAttachOptions.loads', 0)
            );
    }

    public function test_a_booking_can_attach_to_an_open_purchase_order(): void
    {
        $dock = $this->dock();
        $order = $this->purchaseOrder();
        $this->purchaseOrder(PurchaseOrder::STATUS_RECEIVED);

        $this->book($dock, [
            'source_type' => 'purchase_order',
            'source_id' => $order->id,
        ])->assertRedirect()->assertSessionHas('success');

        $booking = DockBooking::withoutGlobalScopes()->firstOrFail();
        $this->assertSame($order->id, $booking->purchase_order_id);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dockBookings.0.source', fn ($source) => str_starts_with($source, $order->po_number))
                ->has('dockAttachOptions.deliveries', 1)
                ->where('dockAttachOptions.deliveries.0.value', "purchase_order:{$order->id}")
            );
    }

    public function test_an_attachment_must_match_the_visit_direction(): void
    {
        $dock = $this->dock();
        $schedule = $this->schedule();

        $this->book($dock, [
            'direction' => DockBooking::DIRECTION_OUTBOUND,
            'source_type' => 'schedule',
            'source_id' => $schedule->id,
        ])->assertSessionHasErrors('source_id');

        $this->assertSame(0, DockBooking::withoutGlobalScopes()->count());
    }

    public function test_a_closed_purchase_order_cannot_be_attached(): void
    {
        $dock = $this->dock();
        $order = $this->purchaseOrder(PurchaseOrder::STATUS_RECEIVED);

        $this->book($dock, [
            'source_type' => 'purchase_order',
            'source_id' => $order->id,
        ])->assertSessionHasErrors('source_id');

        $this->assertSame(0, DockBooking::withoutGlobalScopes()->count());
    }

    public function test_the_history_sub_tab_lists_closed_bookings_newest_close_first(): void
    {
        $dock = $this->dock();

        $this->book($dock, [
            'starts_at' => now()->toDateString().' 08:00',
            'ends_at' => now()->toDateString().' 09:00',
        ])->assertRedirect();
        $completed = DockBooking::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->book($dock, [
            'starts_at' => now()->toDateString().' 09:00',
            'ends_at' => now()->toDateString().' 10:00',
        ])->assertRedirect();
        $cancelled = DockBooking::withoutGlobalScopes()->latest('id')->firstOrFail();

        // A booking still open on the day must not appear in history.
        $this->book($dock, [
            'starts_at' => now()->toDateString().' 10:00',
            'ends_at' => now()->toDateString().' 11:00',
        ])->assertRedirect();

        $completed->update([
            'status' => DockBooking::STATUS_COMPLETED,
            'completed_at' => now()->subHours(2),
        ]);
        $cancelled->update([
            'status' => DockBooking::STATUS_CANCELLED,
            'updated_at' => now()->subHour(),
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&sub=history')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dockSub', 'history')
                ->where('filters.sub', 'history')
                ->where('docks', null)
                ->where('dockBookings', null)
                ->where('dockHistory.counts.all', 2)
                ->where('dockHistory.counts.completed', 1)
                ->where('dockHistory.counts.cancelled', 1)
                ->has('dockHistory.rows', 2)
                ->where('dockHistory.rows.0.id', $cancelled->id)
                ->where('dockHistory.rows.0.status', DockBooking::STATUS_CANCELLED)
                ->where('dockHistory.rows.0.closed_at', fn ($value) => $value !== null)
                ->where('dockHistory.rows.1.id', $completed->id)
                ->where('dockHistory.rows.1.status', DockBooking::STATUS_COMPLETED)
            );
    }

    public function test_an_unknown_docks_sub_tab_falls_back_to_the_board(): void
    {
        $this->dock();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&sub=bogus')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dockSub', 'board')
                ->where('filters.sub', 'board')
                ->has('docks', 1)
                ->where('dockHistory', null)
            );
    }
}
