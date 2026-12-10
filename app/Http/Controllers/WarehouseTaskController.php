<?php

namespace App\Http\Controllers;

use App\Models\Delivery;
use App\Models\PurchaseOrder;
use App\Models\StockCountSession;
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
            'type' => ['required', Rule::in(WarehouseTask::TYPES)],
            'title' => ['required', 'string', 'max:160'],
            'instructions' => ['nullable', 'string', 'max:2000'],
            'assigned_to_id' => ['nullable', 'integer'],
            'due_at' => ['nullable', 'date'],
            'priority' => ['nullable', Rule::in(WarehouseTask::PRIORITIES)],
            'source_id' => ['nullable', 'integer'],
        ]);

        $source = $this->resolveSource(
            $data['type'],
            isset($data['source_id']) ? (int) $data['source_id'] : null,
        );
        $assignee = $this->taskMember($data['assigned_to_id'] ?? null);

        $task = WarehouseTask::create([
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
            );
        }

        return back()->with('success', "Task “{$task->title}” created.");
    }

    public function assign(Request $request, WarehouseTask $warehouseTask)
    {
        $data = $request->validate([
            'assigned_to_id' => ['nullable', 'integer'],
        ]);

        $assignee = $this->taskMember($data['assigned_to_id'] ?? null);

        $previous = $warehouseTask->assigned_to_id;
        $warehouseTask->update(['assigned_to_id' => $assignee?->id]);

        if ($assignee && $assignee->id !== $previous) {
            $this->notifyUser(
                $assignee,
                'Task assigned',
                "{$warehouseTask->title} is now yours.",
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
            );
        }

        return back()->with('success', "Task “{$warehouseTask->title}” completed.");
    }

    public function cancel(Request $request, WarehouseTask $warehouseTask)
    {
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
            'source_type' => ['required', Rule::in(['purchase_order'])],
            'source_id' => ['required', 'integer'],
            'items' => ['nullable', 'array'],
            'items.*.product_id' => ['required_with:items', 'integer'],
            'items.*.name' => ['nullable', 'string', 'max:160'],
            'items.*.quantity' => ['required_with:items', 'numeric', 'min:0.001'],
        ]);

        [$source, $reference] = $this->putawaySource($data['source_type'], (int) $data['source_id']);

        $exists = WarehouseTask::query()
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
    private function putawaySource(string $type, int $id): array
    {
        if ($type === 'purchase_order') {
            $order = PurchaseOrder::query()
                ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
                ->find($id);

            if (! $order) {
                throw ValidationException::withMessages([
                    'source_id' => 'That purchase order has no received goods.',
                ]);
            }

            return ['purchase_order', $order->po_number];
        }

        throw ValidationException::withMessages([
            'source_id' => 'Pick a received purchase order.',
        ]);
    }

    /**
     * Map the task type onto the work it belongs to.
     *
     * @return array{source_type: string|null, source_id: int|null}
     */
    private function resolveSource(string $type, ?int $id): array
    {
        if (! in_array($type, [WarehouseTask::TYPE_PUTAWAY, WarehouseTask::TYPE_COUNT, WarehouseTask::TYPE_DISPATCH], true)) {
            return ['source_type' => null, 'source_id' => null];
        }

        if ($id === null) {
            throw ValidationException::withMessages([
                'source_id' => 'Pick the work this task is for.',
            ]);
        }

        if ($type === WarehouseTask::TYPE_DISPATCH) {
            $delivery = Delivery::query()
                ->whereIn('status', [Delivery::STATUS_PENDING, Delivery::STATUS_PICKED, Delivery::STATUS_PACKED])
                ->find($id);

            if (! $delivery) {
                throw ValidationException::withMessages([
                    'source_id' => 'That delivery is already on its way.',
                ]);
            }

            return ['source_type' => 'delivery', 'source_id' => $delivery->id];
        }

        if ($type === WarehouseTask::TYPE_PUTAWAY) {
            $order = PurchaseOrder::query()
                ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
                ->find($id);

            if (! $order) {
                throw ValidationException::withMessages([
                    'source_id' => 'Pick a received purchase order.',
                ]);
            }

            return ['source_type' => 'purchase_order', 'source_id' => $order->id];
        }

        $session = StockCountSession::query()
            ->where('status', StockCountSession::STATUS_OPEN)
            ->find($id);

        if (! $session) {
            throw ValidationException::withMessages([
                'source_id' => 'That count sheet is not open.',
            ]);
        }

        return ['source_type' => 'stock_count_session', 'source_id' => $session->id];
    }

    private function taskMember(?int $userId): ?User
    {
        if ($userId === null) {
            return null;
        }

        $user = User::query()
            ->where('is_active', true)
            ->find($userId);

        if (! $user || ! $user->canAny(['access-tasks', 'manage-tasks', 'perform-tasks'])) {
            throw ValidationException::withMessages([
                'assigned_to_id' => 'Pick someone who can open the Tasks tab.',
            ]);
        }

        return $user;
    }

    private function notifyUser(User $user, string $title, string $message): void
    {
        Notification::send($user, new SystemAlert(
            $title,
            $message,
            '/warehousing?tab=tasks',
        ));
    }
}
