<?php

namespace Tests\Feature\Qa;

use App\Models\DockBooking;
use App\Models\StockCountSession;
use App\Models\User;
use App\Models\WarehouseDock;
use App\Models\WarehouseTask;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Permission;

/**
 * Phase 13a foundations: the dock and task schema, branch isolation and the
 * six new warehousing permissions.
 */
class DockTaskFoundationTest extends QaTestCase
{
    public function test_dock_bookings_store_their_window_and_relations(): void
    {
        $this->actingAs($this->admin);

        $dock = WarehouseDock::create([
            'branch_id' => $this->warehouse->id,
            'name' => 'Dock 1',
        ]);

        $booking = DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_INBOUND,
            'starts_at' => '2026-12-02 09:00:00',
            'ends_at' => '2026-12-02 10:00:00',
            'created_by_id' => $this->admin->id,
        ]);

        $this->assertSame(1, $dock->fresh()->capacity);
        $this->assertTrue($dock->fresh()->is_active);
        $this->assertSame(DockBooking::STATUS_BOOKED, $booking->fresh()->status);
        $this->assertSame('2026-12-02 09:00:00', $booking->starts_at->toDateTimeString());
        $this->assertSame($dock->id, $booking->dock->id);
        $this->assertSame(1, $dock->bookings()->count());
    }

    public function test_docks_and_bookings_are_hidden_from_other_branches(): void
    {
        $clerk = User::create([
            'name' => 'QA Nakuru Clerk',
            'email' => 'qa.nakuru.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->branch->id,
        ]);

        $this->actingAs($this->admin);

        $dock = WarehouseDock::create([
            'branch_id' => $this->warehouse->id,
            'name' => 'Dock 1',
        ]);

        DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_OUTBOUND,
            'starts_at' => now(),
            'ends_at' => now()->addHour(),
        ]);

        $this->actingAs($clerk);

        $this->assertSame(0, WarehouseDock::count());
        $this->assertSame(0, DockBooking::count());

        $this->actingAs($this->admin);

        $this->assertSame(1, WarehouseDock::count());
        $this->assertSame(1, DockBooking::count());
    }

    public function test_tasks_link_an_assignee_and_a_source(): void
    {
        $this->actingAs($this->admin);

        $session = StockCountSession::create([
            'branch_id' => $this->warehouse->id,
            'scope' => StockCountSession::SCOPE_PRODUCT,
            'created_by_id' => $this->admin->id,
        ]);

        $task = WarehouseTask::create([
            'branch_id' => $this->warehouse->id,
            'type' => WarehouseTask::TYPE_COUNT,
            'title' => 'Count every line in bin B-2',
            'source_type' => $session->getMorphClass(),
            'source_id' => $session->id,
            'assigned_to_id' => $this->admin->id,
            'due_at' => '2026-12-03',
            'priority' => WarehouseTask::PRIORITY_URGENT,
            'created_by_id' => $this->admin->id,
        ]);

        $fresh = $task->fresh();

        $this->assertSame(WarehouseTask::STATUS_OPEN, $fresh->status);
        $this->assertSame(WarehouseTask::PRIORITY_URGENT, $fresh->priority);
        $this->assertSame('2026-12-03', $fresh->due_at->toDateString());
        $this->assertSame($this->admin->id, $fresh->assignedTo->id);
        $this->assertInstanceOf(StockCountSession::class, $fresh->source);
        $this->assertSame($session->id, $fresh->source->id);
    }

    public function test_dock_and_task_permissions_are_seeded_for_the_super_administrator(): void
    {
        $names = [
            'access-docks',
            'book-dock-slots',
            'manage-docks',
            'access-tasks',
            'manage-tasks',
            'perform-tasks',
        ];

        foreach ($names as $name) {
            $this->assertTrue(
                Permission::where('name', $name)->where('module', 'warehousing')->exists(),
                "Permission [{$name}] should be seeded under warehousing.",
            );

            $this->assertTrue(
                $this->admin->hasPermissionTo($name),
                "Super administrator should hold [{$name}].",
            );
        }
    }

    public function test_task_board_manifest_covers_the_supported_types_and_statuses(): void
    {
        $this->assertSame(['general', 'putaway', 'count', 'dispatch'], WarehouseTask::TYPES);
        $this->assertSame(
            ['open', 'in_progress', 'done', 'cancelled'],
            WarehouseTask::STATUSES,
        );
        $this->assertSame(['booked', 'checked_in', 'completed', 'cancelled'], DockBooking::STATUSES);
    }
}
