<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\DockBooking;
use App\Models\User;
use App\Models\WarehouseDock;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * Phase 13b — the Docks tab: the bay registry, day view and bookings with the
 * double-booking guard and the check-in -> complete / cancel lifecycle.
 */
class DockBoardTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function dock(Branch $branch, string $name = 'Dock 1', int $capacity = 1): WarehouseDock
    {
        return WarehouseDock::create([
            'branch_id' => $branch->id,
            'name' => $name,
            'capacity' => $capacity,
        ]);
    }

    protected function book(
        WarehouseDock $dock,
        string $from = '09:00',
        string $to = '10:00',
        ?string $date = null,
        string $direction = 'inbound',
    ) {
        return $this->actingAs($this->admin)->post('/warehousing/docks/bookings', [
            'branch_id' => $dock->branch_id,
            'warehouse_dock_id' => $dock->id,
            'direction' => $direction,
            'starts_at' => ($date ?? now()->toDateString()).' '.$from,
            'ends_at' => ($date ?? now()->toDateString()).' '.$to,
        ]);
    }

    public function test_the_docks_tab_lists_the_registry_and_the_day(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock)->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'docks')
                ->where('dockDate', now()->toDateString())
                ->has('docks', 1)
                ->where('docks.0.name', 'Dock 1')
                ->where('docks.0.bookings', 1)
                ->where('docks.0.next', '09:00')
                ->has('dockBookings', 1)
                ->where('dockBookings.0.dock_name', 'Dock 1')
                ->where('dockBookings.0.starts', '09:00')
                ->where('dockBookings.0.ends', '10:00')
                ->where('dockBookings.0.direction', 'inbound')
                ->where('dockBookings.0.status', DockBooking::STATUS_BOOKED)
                ->where('dockSummary.docks', 1)
                ->where('dockSummary.bookings', 1)
                ->where('can.manageDocks', true)
                ->where('can.bookDocks', true)
            );
    }

    public function test_the_docks_tab_only_shows_the_selected_day(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock, '09:00', '10:00', now()->addDay()->toDateString())->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->has('dockBookings', 0));

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id.'&dock_date='.now()->addDay()->toDateString())
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->has('dockBookings', 1));
    }

    public function test_a_standard_pack_branch_has_no_docks_tab(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('tab', 'overview'));
    }

    public function test_docks_can_be_added_edited_and_removed(): void
    {
        $this->pack($this->warehouse);
        $this->actingAs($this->admin);

        $this->post('/warehousing/docks', [
            'branch_id' => $this->warehouse->id,
            'name' => 'Dock 1',
            'capacity' => 2,
        ])->assertRedirect()->assertSessionHas('success');

        $dock = WarehouseDock::firstOrFail();

        $this->assertSame(2, $dock->capacity);

        $this->put('/warehousing/docks/'.$dock->id, [
            'branch_id' => $this->warehouse->id,
            'name' => 'Dock One',
            'capacity' => 1,
            'is_active' => false,
        ])->assertRedirect()->assertSessionHas('success');

        $dock->refresh();

        $this->assertSame('Dock One', $dock->name);
        $this->assertFalse($dock->is_active);

        $this->delete('/warehousing/docks/'.$dock->id)
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertSame(0, WarehouseDock::count());
    }

    public function test_dock_names_are_unique_inside_a_branch(): void
    {
        $this->pack($this->warehouse);
        $this->dock($this->warehouse);

        $this->actingAs($this->admin)
            ->post('/warehousing/docks', [
                'branch_id' => $this->warehouse->id,
                'name' => 'Dock 1',
            ])
            ->assertSessionHasErrors('name');
    }

    public function test_a_dock_with_booking_history_cannot_be_deleted(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock)->assertRedirect();

        $this->delete('/warehousing/docks/'.$dock->id)
            ->assertRedirect()
            ->assertSessionHas('error');

        $this->assertSame(1, WarehouseDock::count());
    }

    public function test_an_overlapping_booking_on_the_same_bay_is_rejected(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock, '09:00', '10:00')->assertRedirect();

        $this->book($dock, '09:30', '10:30')
            ->assertRedirect()
            ->assertSessionHasErrors('starts_at');

        $this->assertSame(1, DockBooking::count());

        // Touching windows and a different bay are both fine.
        $this->book($dock, '10:00', '11:00')->assertRedirect();
        $this->book($this->dock($this->warehouse, 'Dock 2'), '09:30', '10:30')->assertRedirect();

        $this->assertSame(3, DockBooking::count());
    }

    public function test_a_bay_with_two_vehicle_capacity_accepts_two_overlapping_bookings(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse, 'Dock 1', 2);

        $this->actingAs($this->admin);
        $this->book($dock, '09:00', '10:00')->assertRedirect();
        $this->book($dock, '09:15', '10:15')->assertRedirect();

        $this->book($dock, '09:30', '10:30')
            ->assertRedirect()
            ->assertSessionHasErrors('starts_at');

        $this->assertSame(2, DockBooking::count());
    }

    public function test_a_booking_must_end_after_it_starts(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin)
            ->post('/warehousing/docks/bookings', [
                'branch_id' => $this->warehouse->id,
                'warehouse_dock_id' => $dock->id,
                'direction' => 'inbound',
                'starts_at' => now()->toDateString().' 10:00',
                'ends_at' => now()->toDateString().' 09:00',
            ])
            ->assertSessionHasErrors('ends_at');

        $this->assertSame(0, DockBooking::count());
    }

    public function test_inactive_docks_cannot_be_booked(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);
        $dock->update(['is_active' => false]);

        $this->actingAs($this->admin)
            ->post('/warehousing/docks/bookings', [
                'branch_id' => $this->warehouse->id,
                'warehouse_dock_id' => $dock->id,
                'direction' => 'inbound',
                'starts_at' => now()->toDateString().' 09:00',
                'ends_at' => now()->toDateString().' 10:00',
            ])
            ->assertSessionHasErrors('warehouse_dock_id');
    }

    public function test_a_booking_moves_from_booked_to_on_site_to_completed(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock)->assertRedirect();
        $booking = DockBooking::firstOrFail();

        $this->post("/warehousing/docks/bookings/{$booking->id}/status", [
            'status' => DockBooking::STATUS_CHECKED_IN,
        ])->assertRedirect()->assertSessionHas('success');

        $booking->refresh();

        $this->assertSame(DockBooking::STATUS_CHECKED_IN, $booking->status);
        $this->assertNotNull($booking->checked_in_at);

        $this->post("/warehousing/docks/bookings/{$booking->id}/status", [
            'status' => DockBooking::STATUS_COMPLETED,
        ])->assertRedirect()->assertSessionHas('success');

        $booking->refresh();

        $this->assertSame(DockBooking::STATUS_COMPLETED, $booking->status);
        $this->assertNotNull($booking->completed_at);

        // A finished booking cannot be cancelled afterwards.
        $this->post("/warehousing/docks/bookings/{$booking->id}/status", [
            'status' => DockBooking::STATUS_CANCELLED,
        ])->assertSessionHasErrors('status');
    }

    public function test_cancelling_a_booking_frees_the_window(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $this->actingAs($this->admin);
        $this->book($dock, '09:00', '10:00')->assertRedirect();
        $booking = DockBooking::firstOrFail();

        $this->post("/warehousing/docks/bookings/{$booking->id}/status", [
            'status' => DockBooking::STATUS_CANCELLED,
        ])->assertRedirect();

        $this->book($dock, '09:30', '10:30')->assertRedirect();

        $this->assertSame(1, DockBooking::where('status', DockBooking::STATUS_BOOKED)->count());
    }

    public function test_dock_actions_need_their_permissions(): void
    {
        $this->pack($this->warehouse);
        $dock = $this->dock($this->warehouse);

        $clerk = User::create([
            'name' => 'QA Gate Clerk',
            'email' => 'qa.gate.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $clerk->givePermissionTo(['access-warehousing', 'access-docks']);

        $this->actingAs($clerk)
            ->post('/warehousing/docks/bookings', [
                'branch_id' => $this->warehouse->id,
                'warehouse_dock_id' => $dock->id,
                'direction' => 'inbound',
                'starts_at' => now()->toDateString().' 09:00',
                'ends_at' => now()->toDateString().' 10:00',
            ])
            ->assertForbidden();

        $this->actingAs($clerk)
            ->post('/warehousing/docks', [
                'branch_id' => $this->warehouse->id,
                'name' => 'Dock 9',
            ])
            ->assertForbidden();

        $this->actingAs($clerk)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'docks')
                ->where('can.manageDocks', false)
                ->where('can.bookDocks', false)
            );
    }

    public function test_a_booker_with_only_the_booking_permission_opens_the_docks_tab(): void
    {
        $this->pack($this->warehouse);
        $this->dock($this->warehouse);

        $booker = User::create([
            'name' => 'QA Gate Booker',
            'email' => 'qa.gate.booker@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $booker->givePermissionTo('book-dock-slots');

        $this->actingAs($booker)
            ->get('/warehousing?tab=docks&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'docks')
                ->has('docks', 1)
                ->where('can.bookDocks', true)
                ->where('can.manageDocks', false)
            );
    }
}
