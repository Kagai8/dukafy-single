<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\PurchaseOrder;
use App\Models\StockCountSession;
use App\Models\StockTransfer;
use App\Models\User;
use App\Models\WarehouseTask;
use App\Notifications\SystemAlert;
use App\Support\Quantity;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Tasks are the human coordination layer of the warehouse: who was asked to do
 * what, and is it done. Completing a task never moves stock — the putaway,
 * count or dispatch flow it points at does that.
 */
class WarehouseTaskController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'type' => ['required', Rule::in(WarehouseTask::TYPES)],
            'title' => ['required', 'string', 'max:160'],
            'instructions' => ['nullable', 'string', 'max:2000'],
            'assigned_to_id' => ['nullable', 'integer'],
            'due_at' => ['nullable', 'date'],
            'priority' => ['nullable', Rule::in(WarehouseTask::PRIORITIES)],
            'source_id' => ['nullable', 'integer'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);
        $source = $this->resolveSource(
            $branch,
            $data['type'],
            isset($data['source_id']) ? (int) $data['source_id'] : null,
        );
        $assignee = $this->branchMember($branch, $data['assigned_to_id'] ?? null);

        $task = WarehouseTask::create([
            'branch_id' => $branch->id,
            'type' => $data['type'],
            'title' => $data['title'],
            'instructions' => $data['instructions'] ?? null,
            'assigned_to_id' => $assignee?->id,
            'due_at' => $data['due_at'] ?? null,
            'priority' => $data['priority'] ?? WarehouseTask::PRIORITY_NORMAL,
            'status' => WarehouseTask::STATUS_OPEN,
            'created_by_id' => $request->user()->id,
            ...$source,
        ]);

        if ($assignee) {
            $this->notifyUser(
                $assignee,
                'Task assigned',
                "{$task->title} · due ".($task->due_at?->format('j M') ?? 'anytime').'.',
                $branch,
            );
        }

        return back()->with('success', "Task “{$task->title}” created.");
    }

    public function assign(Request $request, WarehouseTask $warehouseTask)
    {
        $this->entitledBranch($request, $warehouseTask->branch_id);

        $data = $request->validate([
            'assigned_to_id' => ['nullable', 'integer'],
        ]);

        $assignee = $this->branchMember(
            $warehouseTask->branch,
            $data['assigned_to_id'] ?? null,
        );

        $previous = $warehouseTask->assigned_to_id;
        $warehouseTask->update(['assigned_to_id' => $assignee?->id]);

        if ($assignee && $assignee->id !== $previous) {
            $this->notifyUser(
                $assignee,
                'Task assigned',
                "{$warehouseTask->title} is now yours.",
                $warehouseTask->branch,
            );
        }

        return back()->with(
            'success',
            $assignee
                ? "Task assigned to {$assignee->name}."
                : 'Task is now unassigned.',
        );
    }

    public function start(Request $request, WarehouseTask $warehouseTask)
    {
        $this->entitledBranch($request, $warehouseTask->branch_id);

        if ($warehouseTask->status !== WarehouseTask::STATUS_OPEN) {
            throw ValidationException::withMessages([
                'status' => 'Only open tasks can be started.',
            ]);
        }

        $user = $request->user();

        if (! $user->can('manage-tasks')) {
            if ($warehouseTask->assigned_to_id !== null && $warehouseTask->assigned_to_id !== $user->id) {
                throw ValidationException::withMessages([
                    'status' => 'This task belongs to someone else — its owner or a manager can start it.',
                ]);
            }
        }

        $warehouseTask->update([
            'status' => WarehouseTask::STATUS_IN_PROGRESS,
            'assigned_to_id' => $warehouseTask->assigned_to_id ?? $user->id,
            'started_at' => now(),
        ]);

        return back()->with('success', "Task “{$warehouseTask->title}” started.");
    }

    public function complete(Request $request, WarehouseTask $warehouseTask)
    {
        $this->entitledBranch($request, $warehouseTask->branch_id);

        if (! in_array($warehouseTask->status, WarehouseTask::LIVE_STATUSES, true)) {
            throw ValidationException::withMessages([
                'status' => 'This task is already closed.',
            ]);
        }

        $user = $request->user();

        if (! $user->can('manage-tasks')
            && $warehouseTask->assigned_to_id !== null
            && $warehouseTask->assigned_to_id !== $user->id) {
            throw ValidationException::withMessages([
                'status' => 'Only the assignee or a manager can complete this task.',
            ]);
        }

        $warehouseTask->update([
            'status' => WarehouseTask::STATUS_DONE,
            'completed_at' => now(),
            'completed_by_id' => $user->id,
        ]);

        $creator = $warehouseTask->createdBy;

        if ($creator && $creator->id !== $user->id) {
            $this->notifyUser(
                $creator,
                'Task completed',
                "{$warehouseTask->title} was completed by {$user->name}.",
                $warehouseTask->branch,
            );
        }

        return back()->with('success', "Task “{$warehouseTask->title}” completed.");
    }

    public function cancel(Request $request, WarehouseTask $warehouseTask)
    {
        $this->entitledBranch($request, $warehouseTask->branch_id);

        if (! in_array($warehouseTask->status, WarehouseTask::LIVE_STATUSES, true)) {
            throw ValidationException::withMessages([
                'status' => 'This task is already closed.',
            ]);
        }

        $warehouseTask->update([
            'status' => WarehouseTask::STATUS_CANCELLED,
            'completed_at' => null,
            'completed_by_id' => $request->user()->id,
        ]);

        return back()->with('success', "Task “{$warehouseTask->title}” cancelled.");
    }

    /**
     * Called when the receiver dismisses the post-receipt putaway prompt: the
     * work becomes a visible task instead of quietly staying unassigned stock.
     */
    public function fromPutaway(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'source_type' => ['required', Rule::in(['purchase_order', 'stock_transfer'])],
            'source_id' => ['required', 'integer'],
            'items' => ['nullable', 'array'],
            'items.*.product_id' => ['required_with:items', 'integer'],
            'items.*.name' => ['nullable', 'string', 'max:160'],
            'items.*.quantity' => ['required_with:items', 'numeric', 'min:0.001'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id'], requireTasks: false);

        if (! $branch->hasWarehouseFeature('team_tasks')) {
            return back();
        }

        [$source, $reference] = $this->putawaySource($branch, $data['source_type'], (int) $data['source_id']);

        $exists = WarehouseTask::query()
            ->where('branch_id', $branch->id)
            ->where('type', WarehouseTask::TYPE_PUTAWAY)
            ->where('source_type', $source)
            ->where('source_id', (int) $data['source_id'])
            ->whereIn('status', WarehouseTask::LIVE_STATUSES)
            ->exists();

        if ($exists) {
            return back();
        }

        $items = collect($data['items'] ?? []);
        $summary = $items
            ->take(6)
            ->map(fn (array $item) => ($item['name'] ?? 'Item').' × '.Quantity::format($item['quantity']))
            ->implode(' · ');

        WarehouseTask::create([
            'branch_id' => $branch->id,
            'type' => WarehouseTask::TYPE_PUTAWAY,
            'title' => "Put away goods from {$reference}",
            'instructions' => $summary !== ''
                ? 'Received: '.$summary.($items->count() > 6 ? ' · …' : '')
                : null,
            'due_at' => now()->toDateString(),
            'priority' => WarehouseTask::PRIORITY_NORMAL,
            'status' => WarehouseTask::STATUS_OPEN,
            'source_type' => $source,
            'source_id' => (int) $data['source_id'],
            'created_by_id' => $request->user()->id,
        ]);

        return back()->with('success', 'Putaway task created — assign it from the Tasks tab.');
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function putawaySource(Branch $branch, string $type, int $id): array
    {
        if ($type === 'purchase_order') {
            $order = PurchaseOrder::query()
                ->where('branch_id', $branch->id)
                ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
                ->find($id);

            if (! $order) {
                throw ValidationException::withMessages([
                    'source_id' => 'That purchase order has no received goods at this branch.',
                ]);
            }

            return ['purchase_order', $order->po_number];
        }

        $transfer = StockTransfer::query()
            ->where('destination_branch_id', $branch->id)
            ->where('status', 'received')
            ->find($id);

        if (! $transfer) {
            throw ValidationException::withMessages([
                'source_id' => 'That transfer was not received into this branch.',
            ]);
        }

        return ['stock_transfer', $transfer->reference ?? 'transfer'];
    }

    /**
     * Map the task type onto the work it belongs to.
     *
     * @return array{source_type: string|null, source_id: int|null}
     */
    private function resolveSource(Branch $branch, string $type, ?int $id): array
    {
        if ($type === WarehouseTask::TYPE_GENERAL) {
            return ['source_type' => null, 'source_id' => null];
        }

        if ($id === null) {
            throw ValidationException::withMessages([
                'source_id' => 'Pick the work this task is for.',
            ]);
        }

        if ($type === WarehouseTask::TYPE_PUTAWAY) {
            $order = PurchaseOrder::query()
                ->where('branch_id', $branch->id)
                ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
                ->find($id);

            if ($order) {
                return ['source_type' => 'purchase_order', 'source_id' => $order->id];
            }

            $transfer = StockTransfer::query()
                ->where('destination_branch_id', $branch->id)
                ->where('status', 'received')
                ->find($id);

            if (! $transfer) {
                throw ValidationException::withMessages([
                    'source_id' => 'Pick a received purchase order or transfer at this branch.',
                ]);
            }

            return ['source_type' => 'stock_transfer', 'source_id' => $transfer->id];
        }

        if ($type === WarehouseTask::TYPE_COUNT) {
            $session = StockCountSession::query()
                ->where('branch_id', $branch->id)
                ->where('status', StockCountSession::STATUS_OPEN)
                ->find($id);

            if (! $session) {
                throw ValidationException::withMessages([
                    'source_id' => 'That count sheet is not open at this branch.',
                ]);
            }

            return ['source_type' => 'stock_count_session', 'source_id' => $session->id];
        }

        $transfer = StockTransfer::query()
            ->where('source_branch_id', $branch->id)
            ->whereIn('status', ['accepted', 'sent'])
            ->find($id);

        if (! $transfer) {
            throw ValidationException::withMessages([
                'source_id' => 'That load is not an approved or sent transfer from this branch.',
            ]);
        }

        return ['source_type' => 'stock_transfer', 'source_id' => $transfer->id];
    }

    private function branchMember(Branch $branch, ?int $userId): ?User
    {
        if ($userId === null) {
            return null;
        }

        $user = User::query()
            ->where('branch_id', $branch->id)
            ->where('is_active', true)
            ->find($userId);

        if (! $user || ! $user->canAny(['access-tasks', 'manage-tasks', 'perform-tasks'])) {
            throw ValidationException::withMessages([
                'assigned_to_id' => 'Pick someone who works at this branch and can open the Tasks tab.',
            ]);
        }

        return $user;
    }

    private function notifyUser(User $user, string $title, string $message, Branch $branch): void
    {
        Notification::send($user, new SystemAlert(
            $title,
            $message." · {$branch->name}",
            "/warehousing?branch={$branch->id}&tab=tasks",
        ));
    }

    private function entitledBranch(Request $request, int $branchId, bool $requireTasks = true): Branch
    {
        $query = Branch::query()
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE)
            ->whereKey($branchId);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->firstOrFail();

        if ($requireTasks) {
            abort_unless(
                $branch->hasWarehouseFeature('team_tasks'),
                403,
                'Team tasks are not enabled for this branch.',
            );
        }

        return $branch;
    }
}
