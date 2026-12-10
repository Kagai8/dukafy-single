<?php

namespace Tests\Feature\Qa;

use App\Models\PurchaseOrder;
use App\Models\User;
use App\Models\WarehouseTask;
use App\Notifications\SystemAlert;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * Phase 13d — the Tasks tab: creating work, claiming and completing it,
 * assignee rules and the auto putaway task.
 */
class TaskWorkflowTest extends QaTestCase
{
    protected function member(array $permissions = ['access-tasks', 'perform-tasks']): User
    {
        $user = User::create([
            'name' => 'QA Tasker '.uniqid(),
            'email' => 'qa.tasker.'.uniqid().'@example.test',
            'password' => bcrypt('Secret-2026'),
        ]);

        $user->givePermissionTo($permissions);

        return $user;
    }

    protected function partialOrder(): PurchaseOrder
    {
        return PurchaseOrder::create([
            'supplier_id' => $this->supplier->id,
            'user_id' => $this->admin->id,
            'requested_by_id' => $this->admin->id,
            'requested_at' => now(),
            'po_number' => 'PO-QA-'.uniqid(),
            'order_date' => now()->subDays(5)->toDateString(),
            'expected_delivery_date' => now()->toDateString(),
            'total_amount' => 5000,
            'status' => PurchaseOrder::STATUS_PARTIAL,
        ]);
    }

    protected function task(array $overrides = []): WarehouseTask
    {
        return WarehouseTask::create(array_merge([
            'type' => WarehouseTask::TYPE_GENERAL,
            'title' => 'Sweep the loading bay',
            'status' => WarehouseTask::STATUS_OPEN,
            'priority' => WarehouseTask::PRIORITY_NORMAL,
            'created_by_id' => $this->admin->id,
        ], $overrides));
    }

    public function test_creating_a_task_notifies_the_assignee_and_lists_it(): void
    {
        Notification::fake();
        $picker = $this->member();

        $this->actingAs($this->admin)
            ->post('/warehousing/tasks', [
                'type' => 'general',
                'title' => 'Label the new shelves',
                'assigned_to_id' => $picker->id,
                'due_at' => now()->addDay()->toDateString(),
                'priority' => 'urgent',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $task = WarehouseTask::withoutGlobalScopes()->firstOrFail();
        $this->assertSame($picker->id, $task->assigned_to_id);
        $this->assertSame(WarehouseTask::STATUS_OPEN, $task->status);

        Notification::assertSentTo($picker, SystemAlert::class, function (SystemAlert $alert) {
            return $alert->title === 'Task assigned';
        });

        $this->actingAs($picker)
            ->get('/warehousing?tab=tasks')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'mine')
                ->has('tasks', 1)
                ->where('tasks.0.title', 'Label the new shelves')
                ->where('tasks.0.assignee', $picker->name)
                ->where('tasks.0.priority', 'urgent')
                ->where('tasks.0.linked', null)
                ->where('taskStats.mine', 1)
                ->where('taskStats.unassigned', 0)
            );
    }

    public function test_a_performer_claims_an_unassigned_task_but_not_someone_elses(): void
    {
        $picker = $this->member();
        $other = $this->member();

        $free = $this->task();
        $owned = $this->task(['assigned_to_id' => $other->id]);

        $this->actingAs($picker)
            ->post("/warehousing/tasks/{$free->id}/start")
            ->assertRedirect();

        $free->refresh();
        $this->assertSame(WarehouseTask::STATUS_IN_PROGRESS, $free->status);
        $this->assertSame($picker->id, $free->assigned_to_id);
        $this->assertNotNull($free->started_at);

        $this->actingAs($picker)
            ->post("/warehousing/tasks/{$owned->id}/start")
            ->assertSessionHasErrors('status');

        $this->assertSame(WarehouseTask::STATUS_OPEN, $owned->fresh()->status);
    }

    public function test_completing_a_task_closes_it_and_notifies_its_creator(): void
    {
        Notification::fake();
        $picker = $this->member();

        $task = $this->task([
            'assigned_to_id' => $picker->id,
            'status' => WarehouseTask::STATUS_IN_PROGRESS,
            'started_at' => now(),
        ]);

        $this->actingAs($picker)
            ->post("/warehousing/tasks/{$task->id}/complete")
            ->assertRedirect()
            ->assertSessionHas('success');

        $task->refresh();
        $this->assertSame(WarehouseTask::STATUS_DONE, $task->status);
        $this->assertSame($picker->id, $task->completed_by_id);
        $this->assertNotNull($task->completed_at);

        Notification::assertSentTo($this->admin, SystemAlert::class, function (SystemAlert $alert) {
            return $alert->title === 'Task completed';
        });

        $this->actingAs($picker)
            ->post("/warehousing/tasks/{$task->id}/complete")
            ->assertSessionHasErrors('status');
    }

    public function test_only_a_manager_can_cancel_and_closed_tasks_land_in_the_done_sub_tab(): void
    {
        $picker = $this->member();

        $open = $this->task();
        $closed = $this->task([
            'status' => WarehouseTask::STATUS_DONE,
            'completed_at' => now()->subHours(2),
            'completed_by_id' => $this->admin->id,
        ]);
        $cancelled = $this->task([
            'status' => WarehouseTask::STATUS_CANCELLED,
            'completed_by_id' => $this->admin->id,
        ]);
        WarehouseTask::withoutGlobalScopes()
            ->whereKey($cancelled->id)
            ->update(['updated_at' => now()->subHour()]);

        $this->actingAs($picker)
            ->post("/warehousing/tasks/{$open->id}/cancel")
            ->assertForbidden();

        $this->actingAs($this->admin)
            ->post("/warehousing/tasks/{$cancelled->id}/cancel")
            ->assertSessionHasErrors('status');

        $live = $this->task(['status' => WarehouseTask::STATUS_DONE]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=tasks&sub=done')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'done')
                ->where('filters.sub', 'done')
                ->where('tasks', null)
                ->where('taskDone.counts.all', 3)
                ->where('taskDone.counts.done', 2)
                ->where('taskDone.counts.cancelled', 1)
                ->has('taskDone.rows', 3)
                ->where('taskDone.rows.0.id', $live->id)
                ->where('taskDone.rows.1.id', $cancelled->id)
                ->where('taskDone.rows.2.id', $closed->id)
            );
    }

    public function test_unknown_sub_tab_falls_back_to_mine_and_linked_work_resolves(): void
    {
        $order = $this->partialOrder();

        $this->task([
            'type' => WarehouseTask::TYPE_PUTAWAY,
            'source_type' => 'purchase_order',
            'source_id' => $order->id,
            'assigned_to_id' => $this->admin->id,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=tasks&sub=bogus')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'mine')
                ->where('filters.sub', 'mine')
                ->has('tasks', 1)
                ->where('tasks.0.linked.label', fn ($label) => str_starts_with($label, $order->po_number))
                ->where('tasks.0.linked.open_url', fn ($url) => str_contains($url, 'tab=inbound&sub=po'))
                ->where('taskOptions.putaway', fn ($rows) => count($rows) === 1)
                ->has('taskOptions.count', 0)
                ->has('taskOptions.dispatch', 0)
                ->has('taskAssignees', 1)
            );
    }

    public function test_global_users_see_everyones_tasks_and_the_team_load(): void
    {
        $picker = $this->member();
        $other = $this->member();

        $this->task(['assigned_to_id' => $picker->id, 'title' => 'Picker work']);
        $this->task([
            'assigned_to_id' => $other->id,
            'title' => 'Other work',
            'due_at' => now()->subDay(),
            'priority' => WarehouseTask::PRIORITY_URGENT,
        ]);
        $this->task(['title' => 'Unclaimed work']);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=tasks&sub=everyone')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'everyone')
                ->where('filters.sub', 'everyone')
                ->where('can.viewEveryoneTasks', true)
                ->has('tasks', 3)
                ->where('taskStats.live', 3)
                ->where('taskTeamLoad', fn ($rows) => collect($rows)->contains(
                    fn ($row) => $row['name'] === $other->name && $row['open'] === 1 && $row['overdue'] === 1
                ) && collect($rows)->contains(
                    fn ($row) => $row['name'] === $picker->name && $row['open'] === 1 && $row['overdue'] === 0
                ))
            );
    }

    public function test_everyones_tasks_need_global_access_or_the_permission(): void
    {
        $visible = $this->member(['access-tasks', 'view-everyones-tasks']);
        $restricted = $this->member();

        $this->task(['assigned_to_id' => $visible->id]);
        $this->task(['assigned_to_id' => $this->admin->id]);

        $this->actingAs($restricted)
            ->get('/warehousing?tab=tasks&sub=everyone')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'mine')
                ->where('filters.sub', 'mine')
                ->where('can.viewEveryoneTasks', false)
                ->where('taskTeamLoad', null)
                ->has('tasks', 0));

        $this->actingAs($visible)
            ->get('/warehousing?tab=tasks&sub=everyone')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('taskSub', 'everyone')
                ->where('can.viewEveryoneTasks', true)
                ->has('tasks', 2)
                ->where('taskTeamLoad', fn ($rows) => collect($rows)->contains(
                    fn ($row) => $row['name'] === $visible->name && $row['open'] === 1
                )));
    }

    public function test_leaving_a_receipt_putaway_creates_one_deduped_task(): void
    {
        $order = $this->partialOrder();

        $payload = [
            'source_type' => 'purchase_order',
            'source_id' => $order->id,
            'items' => [
                ['product_id' => $this->productA->id, 'name' => $this->productA->name, 'quantity' => 4],
            ],
        ];

        $this->actingAs($this->admin)
            ->post('/warehousing/tasks/from-putaway', $payload)
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->actingAs($this->admin)
            ->post('/warehousing/tasks/from-putaway', $payload)
            ->assertRedirect();

        $tasks = WarehouseTask::withoutGlobalScopes()->get();
        $this->assertCount(1, $tasks);

        $task = $tasks->first();
        $this->assertSame(WarehouseTask::TYPE_PUTAWAY, $task->type);
        $this->assertSame('purchase_order', $task->source_type);
        $this->assertSame($order->id, $task->source_id);
        $this->assertStringContainsString($order->po_number, $task->title);
        $this->assertStringContainsString('Received:', (string) $task->instructions);
        $this->assertNull($task->assigned_to_id);
    }

    public function test_a_worker_with_only_perform_tasks_opens_the_tasks_tab(): void
    {
        $worker = User::create([
            'name' => 'QA Van Loader',
            'email' => 'qa.van.loader@example.test',
            'password' => bcrypt('Secret-2026'),
        ]);
        $worker->givePermissionTo('perform-tasks');

        $task = $this->task(['assigned_to_id' => $worker->id]);

        $this->actingAs($worker)
            ->get('/warehousing?tab=tasks')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'tasks')
                ->has('tasks', 1)
                ->where('tasks.0.id', $task->id)
            );

        $this->actingAs($worker)
            ->post("/warehousing/tasks/{$task->id}/complete")
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertSame(WarehouseTask::STATUS_DONE, $task->fresh()->status);
    }

    public function test_only_members_who_can_open_tasks_can_be_assigned(): void
    {
        $outsider = User::create([
            'name' => 'QA Cashier',
            'email' => 'qa.cashier@example.test',
            'password' => bcrypt('Secret-2026'),
        ]);

        $this->actingAs($this->admin)
            ->post('/warehousing/tasks', [
                'type' => 'general',
                'title' => 'Restock the till rolls',
                'assigned_to_id' => $outsider->id,
            ])
            ->assertSessionHasErrors('assigned_to_id');

        $this->assertSame(0, WarehouseTask::withoutGlobalScopes()->count());

        // The picker only offers the admin, not the permission-less cashier.
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=tasks')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('taskAssignees', 1)
                ->where('taskAssignees.0.id', $this->admin->id)
            );
    }
}
