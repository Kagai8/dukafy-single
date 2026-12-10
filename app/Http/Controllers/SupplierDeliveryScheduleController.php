<?php

namespace App\Http\Controllers;

use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\SupplierDeliverySchedule;
use App\Support\Quantity;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SupplierDeliveryScheduleController extends Controller
{
    public function store(Request $request)
    {
        $data = $this->validated($request);
        $this->assertBranchInScope($request, (int) $data['branch_id']);

        DB::beginTransaction();

        try {
            $schedule = SupplierDeliverySchedule::create([
                'branch_id' => $data['branch_id'],
                'supplier_id' => $data['supplier_id'],
                'cadence_type' => $data['cadence_type'],
                'interval_days' => $data['cadence_type'] === SupplierDeliverySchedule::CADENCE_INTERVAL
                    ? $data['interval_days'] : null,
                'weekday' => $data['cadence_type'] === SupplierDeliverySchedule::CADENCE_WEEKLY
                    ? $data['weekday'] : null,
                'next_expected_date' => $data['next_expected_date'],
                'is_active' => (bool) ($data['is_active'] ?? true),
                'notes' => $data['notes'] ?? null,
                'created_by_id' => Auth::id(),
            ]);

            $this->syncItems($schedule, $data['items'] ?? []);

            DB::commit();

            return back()->with('flash.success', 'Delivery schedule created.');
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Could not save the schedule: '.$e->getMessage());
        }
    }

    public function update(Request $request, SupplierDeliverySchedule $schedule)
    {
        $data = $this->validated($request);
        $this->assertBranchInScope($request, (int) $data['branch_id']);

        DB::beginTransaction();

        try {
            $schedule->update([
                'branch_id' => $data['branch_id'],
                'supplier_id' => $data['supplier_id'],
                'cadence_type' => $data['cadence_type'],
                'interval_days' => $data['cadence_type'] === SupplierDeliverySchedule::CADENCE_INTERVAL
                    ? $data['interval_days'] : null,
                'weekday' => $data['cadence_type'] === SupplierDeliverySchedule::CADENCE_WEEKLY
                    ? $data['weekday'] : null,
                'next_expected_date' => $data['next_expected_date'],
                'is_active' => (bool) ($data['is_active'] ?? true),
                'notes' => $data['notes'] ?? null,
            ]);

            if ($request->has('items')) {
                $schedule->items()->delete();
                $this->syncItems($schedule, $data['items'] ?? []);
            }

            DB::commit();

            return back()->with('flash.success', 'Delivery schedule updated.');
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Could not update the schedule: '.$e->getMessage());
        }
    }

    public function destroy(SupplierDeliverySchedule $schedule)
    {
        $schedule->delete();

        return back()->with('flash.success', 'Delivery schedule removed.');
    }

    public function skip(SupplierDeliverySchedule $schedule)
    {
        $next = $schedule->cadenceAfter($schedule->next_expected_date->copy());

        while ($next->lte(Carbon::today())) {
            $next = $schedule->cadenceAfter($next);
        }

        $schedule->update(['next_expected_date' => $next]);

        return back()->with('flash.success', 'Cycle skipped — next expected '.$next->format('d M Y').'.');
    }

    public function generate(SupplierDeliverySchedule $schedule)
    {
        if (! $schedule->is_active) {
            return back()->with('flash.error', 'This schedule is paused. Resume it before generating a purchase order.');
        }

        $schedule->load('items.product');

        if ($schedule->items->isEmpty()) {
            return back()->with('flash.error', 'Add products to the schedule first, or create a one-off purchase order.');
        }

        $open = $schedule->purchaseOrders()
            ->whereIn('status', ['draft', 'ordered', 'partial'])
            ->exists();

        if ($open) {
            return back()->with('flash.error', 'This cycle already has an open purchase order. Receive it before generating another.');
        }

        $expected = $schedule->next_expected_date->copy();
        if ($expected->lt(Carbon::today())) {
            $expected = Carbon::today();
        }

        $items = [];
        $total = 0.0;

        foreach ($schedule->items as $item) {
            $cost = $item->unit_cost !== null
                ? (float) $item->unit_cost
                : (float) ($item->product?->buying_price ?? 0);
            $lineTotal = $cost * Quantity::normalize($item->quantity);
            $total += $lineTotal;

            $items[] = new PurchaseOrderItem([
                'product_id' => $item->product_id,
                'quantity_ordered' => Quantity::normalize($item->quantity),
                'quantity_received' => 0,
                'unit_cost' => $cost,
                'total_cost' => $lineTotal,
            ]);
        }

        DB::beginTransaction();

        try {
            $poNumber = PurchaseOrder::nextNumber();

            $po = PurchaseOrder::withoutGlobalScope(\App\Models\Scopes\BranchScope::class)->create([
                'po_number' => $poNumber,
                'supplier_id' => $schedule->supplier_id,
                'branch_id' => $schedule->branch_id,
                'supplier_delivery_schedule_id' => $schedule->id,
                'user_id' => Auth::id(),
                'requested_by_id' => Auth::id(),
                'order_date' => Carbon::today(),
                'expected_delivery_date' => $expected,
                'total_amount' => $total,
                'status' => 'draft',
                'notes' => 'Generated from the '.$schedule->cadenceLabel().' delivery schedule. Awaiting supplier confirmation.',
            ]);

            $po->items()->saveMany($items);

            DB::commit();

            return back()->with('flash.success', "Purchase order {$poNumber} generated from the schedule.");
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Could not generate the purchase order: '.$e->getMessage());
        }
    }

    /**
     * @return array<string, mixed>
     */
    protected function validated(Request $request): array
    {
        return $request->validate([
            'branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($query) => $query->where('receives_supplier_deliveries', true)
                        ->where('is_active', true)
                        ->whereNull('deleted_at')
                ),
            ],
            'supplier_id' => 'required|exists:suppliers,id',
            'cadence_type' => ['required', Rule::in(array_keys(SupplierDeliverySchedule::CADENCES))],
            'interval_days' => 'required_if:cadence_type,interval|nullable|integer|min:1|max:60',
            'weekday' => 'required_if:cadence_type,weekly|nullable|integer|min:0|max:6',
            'next_expected_date' => 'required|date',
            'is_active' => 'nullable|boolean',
            'notes' => 'nullable|string|max:2000',
            'items' => 'nullable|array',
            'items.*.product_id' => 'required_with:items|exists:products,id',
            'items.*.quantity' => 'required_with:items|numeric|min:0.001',
            'items.*.unit_cost' => 'nullable|numeric|min:0',
        ]);
    }

    protected function assertBranchInScope(Request $request, int $branchId): void
    {
        $user = $request->user();

        if (! $user->isGlobal() && (int) $user->branch_id !== $branchId) {
            abort(403, 'You can only schedule deliveries for your own branch.');
        }
    }

    /**
     * @param  array<int, array{product_id: int|string, quantity: int|string, unit_cost?: mixed}>  $items
     */
    protected function syncItems(SupplierDeliverySchedule $schedule, array $items): void
    {
        $rows = [];

        foreach ($items as $item) {
            $product = Product::query()->with('unit')->find((int) $item['product_id']);

            if (! $product) {
                continue;
            }

            $quantity = Quantity::normalize($item['quantity']);
            Quantity::guardProduct($product, $quantity, 'items', $product->name);

            $rows[(int) $item['product_id']] = [
                'product_id' => (int) $item['product_id'],
                'quantity' => $quantity,
                'unit_cost' => $item['unit_cost'] !== null && $item['unit_cost'] !== ''
                    ? (float) $item['unit_cost']
                    : null,
            ];
        }

        if ($rows === []) {
            return;
        }

        $schedule->items()->createMany(array_values($rows));
    }
}
