<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\StockTransfer;
use App\Support\DispatchPickList;
use App\Support\Quantity;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Pick & pack for outbound loads (stock transfers) on the warehousing board.
 *
 * The flow is: generate the pick list from bin allocations, confirm every
 * unit was collected, then record the packing checklist. Sending the transfer
 * is still the only step that moves stock, so nothing here touches the ledger.
 */
class DispatchPickPackController extends Controller
{
    public function start(Request $request, StockTransfer $stockTransfer)
    {
        $this->guard($request, $stockTransfer);

        if ($stockTransfer->picked_at) {
            throw ValidationException::withMessages([
                'transfer' => 'This pick list is already confirmed. It is kept as evidence.',
            ]);
        }

        $count = DispatchPickList::generate($stockTransfer, $request->boolean('regenerate'));

        return back()->with(
            'flash.success',
            $count === 1 ? 'Pick list ready — 1 bin line to collect.' : "Pick list ready — {$count} bin lines to collect."
        );
    }

    public function confirm(Request $request, StockTransfer $stockTransfer)
    {
        $this->guard($request, $stockTransfer);

        if ($stockTransfer->picked_at) {
            throw ValidationException::withMessages([
                'transfer' => 'This pick list is already confirmed. It is kept as evidence.',
            ]);
        }

        $data = $request->validate([
            'lines' => ['required', 'array'],
            'lines.*.id' => ['required', 'integer'],
            'lines.*.picked_quantity' => ['required', 'numeric', 'min:0'],
        ]);

        $lines = $stockTransfer->pickLines()->with('product.unit')->get();

        if ($lines->isEmpty()) {
            throw ValidationException::withMessages([
                'lines' => 'Generate the pick list before confirming it.',
            ]);
        }

        $submitted = collect($data['lines'])->keyBy('id');
        $shortfalls = [];
        $updates = [];

        foreach ($lines as $line) {
            $picked = Quantity::normalize($submitted->get($line->id)['picked_quantity'] ?? 0);
            $needed = Quantity::normalize($line->quantity);

            if ($line->product) {
                Quantity::guardProduct($line->product, $picked, 'lines', $line->product->name);
            }

            if ($picked > $needed + 0.0005) {
                throw ValidationException::withMessages([
                    'lines' => ($line->product?->name ?? 'Product').': cannot pick more than the '.Quantity::format($needed).' on the list.',
                ]);
            }

            if (abs($picked - $needed) >= 0.0005) {
                $shortfalls[] = ($line->product?->name ?? 'Product').' ('.Quantity::format($picked).' of '.Quantity::format($needed).')';
            }

            $updates[$line->id] = $picked;
        }

        if ($shortfalls !== []) {
            throw ValidationException::withMessages([
                'lines' => 'Every unit must be picked before confirming. Short: '.implode(', ', $shortfalls).'.',
            ]);
        }

        foreach ($updates as $id => $picked) {
            $stockTransfer->pickLines()->whereKey($id)->update(['picked_quantity' => $picked]);
        }

        $stockTransfer->update([
            'picked_at' => now(),
            'picked_by_id' => $request->user()->id,
        ]);

        return back()->with('flash.success', 'Picks confirmed — the load can be packed.');
    }

    public function pack(Request $request, StockTransfer $stockTransfer)
    {
        $this->guard($request, $stockTransfer);

        if (! $stockTransfer->picked_at) {
            throw ValidationException::withMessages([
                'pack' => 'Confirm the picks before packing this load.',
            ]);
        }

        if ($stockTransfer->packed_at) {
            throw ValidationException::withMessages([
                'transfer' => 'This load is already packed.',
            ]);
        }

        $data = $request->validate([
            'boxes' => ['required', 'integer', 'min:1', 'max:9999'],
            'sealed' => ['required', 'boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        if (! (bool) $data['sealed']) {
            throw ValidationException::withMessages([
                'sealed' => 'Seal the packages before marking this load packed.',
            ]);
        }

        $stockTransfer->update([
            'packed_at' => now(),
            'packed_by_id' => $request->user()->id,
            'pack_boxes' => (int) $data['boxes'],
            'pack_sealed' => true,
            'pack_notes' => isset($data['notes']) && $data['notes'] !== '' ? $data['notes'] : null,
        ]);

        return back()->with('flash.success', 'Load packed — it is ready to send.');
    }

    /**
     * The load must belong to a branch this user can run, and that branch
     * must run the bins capability (otherwise there is nothing to pick from).
     */
    protected function guard(Request $request, StockTransfer $stockTransfer): Branch
    {
        $query = Branch::query()
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE)
            ->whereKey($stockTransfer->source_branch_id);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->first();

        abort_unless(
            $branch && $branch->hasWarehouseFeature('bins'),
            403,
            'Pick and pack is not enabled for this branch.',
        );

        if ($stockTransfer->status !== 'accepted') {
            throw ValidationException::withMessages([
                'transfer' => 'Only loads that are ready to send can be picked and packed.',
            ]);
        }

        return $branch;
    }
}
