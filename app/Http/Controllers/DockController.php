<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\DockBooking;
use App\Models\PurchaseOrder;
use App\Models\StockTransfer;
use App\Models\SupplierDeliverySchedule;
use App\Models\WarehouseDock;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Docks are loading bays: the bay registry, reservations on those bays and the
 * check-in -> complete / cancel lifecycle. No stock is ever written here.
 */
class DockController extends Controller
{
    public function storeDock(Request $request)
    {
        $data = $this->validateDock($request);
        $branch = $this->entitledBranch($request, (int) $data['branch_id']);

        $dock = WarehouseDock::create([
            'branch_id' => $branch->id,
            'name' => $data['name'],
            'capacity' => $data['capacity'] ?? 1,
            'is_active' => $data['is_active'] ?? true,
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', "Dock {$dock->name} added.");
    }

    public function updateDock(Request $request, WarehouseDock $warehouseDock)
    {
        $this->entitledBranch($request, $warehouseDock->branch_id);

        $data = $this->validateDock($request, $warehouseDock);

        $warehouseDock->update([
            'name' => $data['name'],
            'capacity' => $data['capacity'] ?? $warehouseDock->capacity,
            'is_active' => $data['is_active'] ?? $warehouseDock->is_active,
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', "Dock {$warehouseDock->name} updated.");
    }

    public function destroyDock(Request $request, WarehouseDock $warehouseDock)
    {
        $this->entitledBranch($request, $warehouseDock->branch_id);

        if ($warehouseDock->bookings()->exists()) {
            return back()->with(
                'error',
                "Dock {$warehouseDock->name} has booking history — deactivate it instead of deleting.",
            );
        }

        $name = $warehouseDock->name;
        $warehouseDock->delete();

        return back()->with('success', "Dock {$name} removed.");
    }

    public function storeBooking(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'warehouse_dock_id' => ['required', 'integer'],
            'direction' => ['required', Rule::in(DockBooking::DIRECTIONS)],
            'starts_at' => ['required', 'date_format:Y-m-d H:i'],
            'ends_at' => ['required', 'date_format:Y-m-d H:i', 'after:starts_at'],
            'vehicle_id' => ['nullable', 'integer', 'exists:vehicles,id'],
            'source_type' => ['nullable', Rule::in(['schedule', 'purchase_order', 'stock_transfer'])],
            'source_id' => ['nullable', 'integer', 'required_with:source_type'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'ends_at.after' => 'The booking must end after it starts.',
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);

        $booking = DB::transaction(function () use ($data, $branch, $request) {
            $dock = WarehouseDock::query()
                ->where('branch_id', $branch->id)
                ->lockForUpdate()
                ->findOrFail((int) $data['warehouse_dock_id']);

            if (! $dock->is_active) {
                throw ValidationException::withMessages([
                    'warehouse_dock_id' => "Dock {$dock->name} is inactive — reactivate it before booking.",
                ]);
            }

            $overlapping = DockBooking::query()
                ->where('warehouse_dock_id', $dock->id)
                ->where('status', '!=', DockBooking::STATUS_CANCELLED)
                ->where('starts_at', '<', $data['ends_at'])
                ->where('ends_at', '>', $data['starts_at'])
                ->count();

            if ($overlapping >= $dock->capacity) {
                throw ValidationException::withMessages([
                    'starts_at' => $dock->capacity === 1
                        ? "Dock {$dock->name} is already booked in that window — pick another slot or bay."
                        : "Dock {$dock->name} already holds {$overlapping} vehicle(s) in that window.",
                ]);
            }

            $source = $this->resolveSource(
                $branch,
                $data['direction'],
                $data['source_type'] ?? null,
                isset($data['source_id']) ? (int) $data['source_id'] : null,
            );

            return DockBooking::create([
                'branch_id' => $branch->id,
                'warehouse_dock_id' => $dock->id,
                'direction' => $data['direction'],
                'starts_at' => $data['starts_at'],
                'ends_at' => $data['ends_at'],
                'status' => DockBooking::STATUS_BOOKED,
                'vehicle_id' => $data['vehicle_id'] ?? null,
                'created_by_id' => $request->user()->id,
                'notes' => $data['notes'] ?? null,
                ...$source,
            ])->load('dock');
        });

        return back()->with(
            'success',
            "Dock {$booking->dock->name} booked {$booking->starts_at->format('H:i')}–{$booking->ends_at->format('H:i')} ({$booking->direction}).",
        );
    }

    public function setBookingStatus(Request $request, DockBooking $dockBooking)
    {
        $this->entitledBranch($request, $dockBooking->branch_id);

        $data = $request->validate([
            'status' => ['required', Rule::in([
                DockBooking::STATUS_CHECKED_IN,
                DockBooking::STATUS_COMPLETED,
                DockBooking::STATUS_CANCELLED,
            ])],
        ]);

        $current = $dockBooking->status;
        $target = $data['status'];

        $allowed = match ($target) {
            DockBooking::STATUS_CHECKED_IN => $current === DockBooking::STATUS_BOOKED,
            DockBooking::STATUS_COMPLETED => in_array($current, [DockBooking::STATUS_BOOKED, DockBooking::STATUS_CHECKED_IN], true),
            default => in_array($current, [DockBooking::STATUS_BOOKED, DockBooking::STATUS_CHECKED_IN], true),
        };

        if (! $allowed) {
            throw ValidationException::withMessages([
                'status' => "This booking is {$current} and cannot move to {$target}.",
            ]);
        }

        $dockBooking->update([
            'status' => $target,
            'checked_in_at' => $target === DockBooking::STATUS_CHECKED_IN ? now() : $dockBooking->checked_in_at,
            'completed_at' => $target === DockBooking::STATUS_COMPLETED ? now() : null,
        ]);

        $dockBooking->load('dock');
        $dockName = $dockBooking->dock->name;

        if ($target === DockBooking::STATUS_CHECKED_IN) {
            $this->notifyBranch(
                $dockBooking->branch_id,
                'Vehicle checked in',
                "A vehicle checked in at {$dockName} ({$dockBooking->direction}).",
                route('warehousing.index', ['tab' => 'docks', 'branch' => $dockBooking->branch_id])
            );
        }

        $message = match ($target) {
            DockBooking::STATUS_CHECKED_IN => "Vehicle checked in at {$dockName}.",
            DockBooking::STATUS_COMPLETED => "Booking at {$dockName} completed.",
            default => "Booking at {$dockName} cancelled.",
        };

        return back()->with('success', $message);
    }

    /**
     * Map an optional "attach to work" pick onto the booking's source columns.
     * The document must belong to this branch and match the visit direction.
     *
     * @return array<string, int|null>
     */
    private function resolveSource(Branch $branch, string $direction, ?string $type, ?int $id): array
    {
        $columns = [
            'supplier_delivery_schedule_id' => null,
            'purchase_order_id' => null,
            'stock_transfer_id' => null,
        ];

        if ($type === null || $id === null) {
            return $columns;
        }

        if ($type === 'schedule') {
            $schedule = SupplierDeliverySchedule::query()
                ->where('branch_id', $branch->id)
                ->where('is_active', true)
                ->find($id);

            if (! $schedule) {
                throw ValidationException::withMessages([
                    'source_id' => 'That supplier delivery is not active at this branch.',
                ]);
            }

            if ($direction !== DockBooking::DIRECTION_INBOUND) {
                throw ValidationException::withMessages([
                    'source_id' => 'A supplier delivery is an inbound visit — set the direction to inbound.',
                ]);
            }

            $columns['supplier_delivery_schedule_id'] = $schedule->id;

            return $columns;
        }

        if ($type === 'purchase_order') {
            $order = PurchaseOrder::query()
                ->where('branch_id', $branch->id)
                ->whereIn('status', [
                    PurchaseOrder::STATUS_DRAFT,
                    PurchaseOrder::STATUS_ORDERED,
                    PurchaseOrder::STATUS_PARTIAL,
                ])
                ->find($id);

            if (! $order) {
                throw ValidationException::withMessages([
                    'source_id' => 'That purchase order is closed or belongs to another branch.',
                ]);
            }

            if ($direction !== DockBooking::DIRECTION_INBOUND) {
                throw ValidationException::withMessages([
                    'source_id' => 'A purchase order delivery is inbound — set the direction to inbound.',
                ]);
            }

            $columns['purchase_order_id'] = $order->id;

            return $columns;
        }

        $outbound = $direction === DockBooking::DIRECTION_OUTBOUND;

        $transfer = StockTransfer::query()
            ->where($outbound ? 'source_branch_id' : 'destination_branch_id', $branch->id)
            ->when($outbound, fn ($query) => $query->whereIn('status', ['accepted', 'sent']))
            ->when(! $outbound, fn ($query) => $query->where('status', 'sent'))
            ->find($id);

        if (! $transfer) {
            throw ValidationException::withMessages([
                'source_id' => $outbound
                    ? 'That load is not an approved or sent transfer from this branch.'
                    : 'That load is not a sent transfer into this branch.',
            ]);
        }

        $columns['stock_transfer_id'] = $transfer->id;

        return $columns;
    }

    /**
     * @return array<string, mixed>
     */
    private function validateDock(Request $request, ?WarehouseDock $dock = null): array
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'name' => [
                'required',
                'string',
                'max:60',
                Rule::unique('warehouse_docks', 'name')
                    ->where('branch_id', (int) $request->input('branch_id'))
                    ->ignore($dock?->id),
            ],
            'capacity' => ['nullable', 'integer', 'min:1', 'max:50'],
            'is_active' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        return $data;
    }

    private function entitledBranch(Request $request, int $branchId): Branch
    {
        $query = Branch::query()
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE)
            ->whereKey($branchId);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->firstOrFail();

        abort_unless(
            $branch->hasWarehouseFeature('dock_slots'),
            403,
            'Dock scheduling is not enabled for this branch.',
        );

        return $branch;
    }
}
