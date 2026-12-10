<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Product;
use App\Models\Stock;
use App\Models\StockLocationAllocation;
use App\Models\WarehouseLocation;
use App\Support\BinAllocations;
use App\Support\Quantity;
use App\Support\StockLedger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Zones, racks and bins for a branch, plus the putaway/release movements that
 * place stock into bins. Bin quantities are a finer layer above
 * `stocks.current_stock`; they can never exceed it.
 */
class WarehouseLocationController extends Controller
{
    public function store(Request $request)
    {
        $data = $this->validated($request);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);
        $parent = $this->resolveParent($data, $branch, null);

        WarehouseLocation::create([
            'branch_id' => $branch->id,
            'parent_id' => $parent?->id,
            'kind' => $data['kind'],
            'code' => trim($data['code']),
            'name' => $data['name'] ?? null,
            'capacity' => $data['kind'] === WarehouseLocation::KIND_BIN ? ($data['capacity'] ?? null) : null,
            'is_quarantine' => $data['kind'] === WarehouseLocation::KIND_BIN && (bool) ($data['is_quarantine'] ?? false),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);

        return back()->with('success', 'Location created.');
    }

    public function update(Request $request, WarehouseLocation $warehouseLocation)
    {
        $branch = $this->entitledBranch($request, (int) $warehouseLocation->branch_id);

        $data = $this->validated($request, $warehouseLocation);

        $parent = $this->resolveParent($data, $branch, $warehouseLocation);

        $capacity = $warehouseLocation->isBin() ? ($data['capacity'] ?? null) : null;

        $quarantine = $warehouseLocation->isBin()
            ? (bool) ($data['is_quarantine'] ?? $warehouseLocation->is_quarantine)
            : false;

        if ($quarantine && ! $warehouseLocation->is_quarantine) {
            $held = Quantity::normalize($warehouseLocation->allocations()->sum('quantity'));

            if ($held > 0) {
                throw ValidationException::withMessages([
                    'is_quarantine' => 'This bin still holds '.Quantity::format($held).' unit(s). Release them before marking it as quarantine.',
                ]);
            }
        }

        if ($capacity !== null) {
            $used = Quantity::normalize($warehouseLocation->allocations()->sum('quantity'));

            if ($used > $capacity) {
                throw ValidationException::withMessages([
                    'capacity' => 'This bin already holds '.Quantity::format($used).' unit(s); capacity cannot be lower than that.',
                ]);
            }
        }

        $warehouseLocation->update([
            'parent_id' => $parent?->id,
            'code' => trim($data['code']),
            'name' => $data['name'] ?? null,
            'capacity' => $capacity,
            'is_quarantine' => $quarantine,
            'sort_order' => (int) ($data['sort_order'] ?? $warehouseLocation->sort_order),
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);

        return back()->with('success', 'Location updated.');
    }

    public function destroy(Request $request, WarehouseLocation $warehouseLocation)
    {
        $this->entitledBranch($request, (int) $warehouseLocation->branch_id);

        if ($warehouseLocation->children()->exists()) {
            return back()->with('error', 'Move or delete the racks and bins inside this location first.');
        }

        if ($warehouseLocation->allocations()->where('quantity', '>', 0)->exists()) {
            return back()->with('error', 'This bin still holds stock. Release it back to unassigned before deleting.');
        }

        $warehouseLocation->delete();

        return back()->with('success', 'Location deleted.');
    }

    public function putaway(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'warehouse_location_id' => ['required', 'integer'],
            'product_id' => ['required', 'integer'],
            'quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);

        $bin = WarehouseLocation::query()
            ->where('branch_id', $branch->id)
            ->whereKey($data['warehouse_location_id'])
            ->where('kind', WarehouseLocation::KIND_BIN)
            ->first();

        if (! $bin) {
            throw ValidationException::withMessages(['warehouse_location_id' => 'Pick a bin that belongs to this branch.']);
        }

        if ($bin->is_quarantine) {
            throw ValidationException::withMessages(['warehouse_location_id' => 'Quarantine bins hold damaged returns and cannot take putaway.']);
        }

        $quantity = Quantity::normalize($data['quantity']);
        $productId = (int) $data['product_id'];

        $product = Product::query()->with('unit')->find($productId);
        if ($product) {
            Quantity::guardProduct($product, $quantity, 'quantity', $product->name);
        }

        DB::transaction(function () use ($branch, $bin, $productId, $quantity) {
            $stock = Stock::withoutGlobalScopes()
                ->where('branch_id', $branch->id)
                ->where('product_id', $productId)
                ->lockForUpdate()
                ->first();

            $unassigned = $stock
                ? max(0, Quantity::normalize((float) $stock->current_stock - BinAllocations::allocated($branch->id, $productId)))
                : 0.0;

            if ($quantity > $unassigned + 0.0005) {
                throw ValidationException::withMessages([
                    'quantity' => 'Only '.Quantity::format($unassigned).' unit(s) of this product are unassigned.',
                ]);
            }

            $lockedBin = WarehouseLocation::query()->whereKey($bin->id)->lockForUpdate()->first();
            $used = Quantity::normalize(StockLocationAllocation::query()
                ->where('warehouse_location_id', $lockedBin->id)
                ->sum('quantity'));

            if ($lockedBin->capacity !== null && $used + $quantity > (float) $lockedBin->capacity + 0.0005) {
                $free = max(0, Quantity::normalize((float) $lockedBin->capacity - $used));

                throw ValidationException::withMessages([
                    'warehouse_location_id' => 'This bin has room for '.Quantity::format($free).' more unit(s).',
                ]);
            }

            $allocation = StockLocationAllocation::query()
                ->where('warehouse_location_id', $lockedBin->id)
                ->where('product_id', $productId)
                ->lockForUpdate()
                ->first();

            if ($allocation) {
                $allocation->increment('quantity', $quantity);
            } else {
                StockLocationAllocation::create([
                    'branch_id' => $branch->id,
                    'warehouse_location_id' => $lockedBin->id,
                    'product_id' => $productId,
                    'quantity' => $quantity,
                ]);
            }

            StockLedger::recordPlacement(
                $productId,
                $branch->id,
                'in',
                'Put away '.Quantity::format($quantity)." unit(s): unassigned → {$lockedBin->path()}",
            );
        });

        return back()->with('success', Quantity::format($quantity)." unit(s) put away into {$bin->code}.");
    }

    /**
     * Place several receipt lines into bins in one pass (the post-receipt
     * prompt). Every line is checked against unassigned stock and bin capacity
     * inside a single transaction.
     */
    public function putawayBatch(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.warehouse_location_id' => ['required', 'integer'],
            'items.*.product_id' => ['required', 'integer'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);

        $items = collect($data['items']);
        $binIds = $items->pluck('warehouse_location_id')->unique()->values();
        $products = Product::query()
            ->with('unit')
            ->whereIn('id', $items->pluck('product_id')->unique()->values())
            ->get()
            ->keyBy('id');

        $bins = WarehouseLocation::query()
            ->where('branch_id', $branch->id)
            ->whereIn('id', $binIds)
            ->where('kind', WarehouseLocation::KIND_BIN)
            ->get()
            ->keyBy('id');

        if ($bins->count() !== $binIds->count()) {
            throw ValidationException::withMessages(['items' => 'Every item must target a bin of this branch.']);
        }

        if ($bins->contains(fn (WarehouseLocation $bin) => $bin->is_quarantine)) {
            throw ValidationException::withMessages(['items' => 'Quarantine bins hold damaged returns and cannot take putaway.']);
        }

        $placed = 0.0;

        DB::transaction(function () use ($branch, $items, $products, &$placed) {
            foreach ($items->groupBy('product_id') as $productId => $lines) {
                $productId = (int) $productId;
                $requested = Quantity::normalize($lines->sum('quantity'));

                $product = $products->get($productId);
                if ($product) {
                    Quantity::guardProduct($product, $requested, 'items', $product->name);
                }

                $stock = Stock::withoutGlobalScopes()
                    ->where('branch_id', $branch->id)
                    ->where('product_id', $productId)
                    ->lockForUpdate()
                    ->first();

                $unassigned = $stock
                    ? max(0, Quantity::normalize((float) $stock->current_stock - BinAllocations::allocated($branch->id, $productId)))
                    : 0.0;

                if ($requested > $unassigned + 0.0005) {
                    throw ValidationException::withMessages([
                        'items' => 'Only '.Quantity::format($unassigned).' unit(s) of that product are unassigned.',
                    ]);
                }

                foreach ($lines as $line) {
                    $quantity = Quantity::normalize($line['quantity']);

                    $lockedBin = WarehouseLocation::query()
                        ->whereKey((int) $line['warehouse_location_id'])
                        ->lockForUpdate()
                        ->first();

                    $used = Quantity::normalize(StockLocationAllocation::query()
                        ->where('warehouse_location_id', $lockedBin->id)
                        ->sum('quantity'));

                    if ($lockedBin->capacity !== null && $used + $quantity > (float) $lockedBin->capacity + 0.0005) {
                        $free = max(0, Quantity::normalize((float) $lockedBin->capacity - $used));

                        throw ValidationException::withMessages([
                            'items' => "Bin {$lockedBin->code} has room for ".Quantity::format($free).' more unit(s).',
                        ]);
                    }

                    $allocation = StockLocationAllocation::query()
                        ->where('warehouse_location_id', $lockedBin->id)
                        ->where('product_id', $productId)
                        ->lockForUpdate()
                        ->first();

                    if ($allocation) {
                        $allocation->increment('quantity', $quantity);
                    } else {
                        StockLocationAllocation::create([
                            'branch_id' => $branch->id,
                            'warehouse_location_id' => $lockedBin->id,
                            'product_id' => $productId,
                            'quantity' => $quantity,
                        ]);
                    }

                    $placed += $quantity;

                    StockLedger::recordPlacement(
                        $productId,
                        $branch->id,
                        'in',
                        'Put away '.Quantity::format($quantity)." unit(s): unassigned → {$lockedBin->path()}",
                    );
                }
            }
        });

        return back()->with('success', Quantity::format($placed).' unit(s) put away.');
    }

    public function release(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'allocation_id' => ['required', 'integer'],
            'quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);

        DB::transaction(function () use ($branch, $data) {
            $allocation = StockLocationAllocation::query()
                ->where('branch_id', $branch->id)
                ->whereKey($data['allocation_id'])
                ->lockForUpdate()
                ->first();

            if (! $allocation) {
                throw ValidationException::withMessages(['allocation_id' => 'That bin stock record no longer exists.']);
            }

            $quantity = Quantity::normalize($data['quantity']);
            Quantity::guardProductId((int) $allocation->product_id, $quantity, 'quantity', 'This product');

            if ($quantity > Quantity::normalize($allocation->quantity) + 0.0005) {
                throw ValidationException::withMessages([
                    'quantity' => 'Only '.Quantity::format($allocation->quantity).' unit(s) are in this bin.',
                ]);
            }

            if (abs($quantity - Quantity::normalize($allocation->quantity)) < 0.0005) {
                $allocation->delete();
            } else {
                $allocation->decrement('quantity', $quantity);
            }

            $bin = WarehouseLocation::query()->whereKey($allocation->warehouse_location_id)->first();

            StockLedger::recordPlacement(
                $allocation->product_id,
                $branch->id,
                'out',
                'Released '.Quantity::format($quantity).' unit(s): '.($bin?->path() ?? 'bin').' → unassigned',
            );
        });

        return back()->with('success', 'Stock released back to unassigned.');
    }

    /**
     * Relocate units already sitting in a bin to another bin of the same
     * branch. Branch stock is untouched; the move is written to the ledger so
     * it appears in the History tab.
     */
    public function move(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'allocation_id' => ['required', 'integer'],
            'warehouse_location_id' => ['required', 'integer'],
            'quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);
        $quantity = Quantity::normalize($data['quantity']);

        DB::transaction(function () use ($branch, $data, $quantity) {
            $allocation = StockLocationAllocation::query()
                ->where('branch_id', $branch->id)
                ->whereKey($data['allocation_id'])
                ->lockForUpdate()
                ->first();

            if (! $allocation) {
                throw ValidationException::withMessages(['allocation_id' => 'That bin stock record no longer exists.']);
            }

            Quantity::guardProductId((int) $allocation->product_id, $quantity, 'quantity', 'This product');

            if ($quantity > Quantity::normalize($allocation->quantity) + 0.0005) {
                throw ValidationException::withMessages([
                    'quantity' => 'Only '.Quantity::format($allocation->quantity).' unit(s) are in this bin.',
                ]);
            }

            $destination = WarehouseLocation::query()
                ->where('branch_id', $branch->id)
                ->whereKey((int) $data['warehouse_location_id'])
                ->where('kind', WarehouseLocation::KIND_BIN)
                ->lockForUpdate()
                ->first();

            if (! $destination) {
                throw ValidationException::withMessages(['warehouse_location_id' => 'Pick a bin that belongs to this branch.']);
            }

            if (! $destination->is_active) {
                throw ValidationException::withMessages(['warehouse_location_id' => 'That bin is paused; resume it before moving stock in.']);
            }

            if ($destination->is_quarantine) {
                throw ValidationException::withMessages(['warehouse_location_id' => 'Quarantine bins hold damaged returns and cannot take putaway.']);
            }

            if ($destination->id === $allocation->warehouse_location_id) {
                throw ValidationException::withMessages(['warehouse_location_id' => 'This stock already sits in that bin.']);
            }

            $used = Quantity::normalize(StockLocationAllocation::query()
                ->where('warehouse_location_id', $destination->id)
                ->sum('quantity'));

            if ($destination->capacity !== null && $used + $quantity > (float) $destination->capacity + 0.0005) {
                $free = max(0, Quantity::normalize((float) $destination->capacity - $used));

                throw ValidationException::withMessages([
                    'warehouse_location_id' => 'This bin has room for '.Quantity::format($free).' more unit(s).',
                ]);
            }

            $source = WarehouseLocation::query()->whereKey($allocation->warehouse_location_id)->first();
            $productId = (int) $allocation->product_id;

            if (abs($quantity - Quantity::normalize($allocation->quantity)) < 0.0005) {
                $allocation->delete();
            } else {
                $allocation->decrement('quantity', $quantity);
            }

            $target = StockLocationAllocation::query()
                ->where('warehouse_location_id', $destination->id)
                ->where('product_id', $productId)
                ->lockForUpdate()
                ->first();

            if ($target) {
                $target->increment('quantity', $quantity);
            } else {
                StockLocationAllocation::create([
                    'branch_id' => $branch->id,
                    'warehouse_location_id' => $destination->id,
                    'product_id' => $productId,
                    'quantity' => $quantity,
                ]);
            }

            StockLedger::recordPlacement(
                $productId,
                $branch->id,
                'in',
                'Moved '.Quantity::format($quantity).' unit(s): '.($source?->path() ?? 'bin')." → {$destination->path()}",
            );
        });

        return back()->with('success', Quantity::format($quantity).' unit(s) moved to the new bin.');
    }

    /**
     * @return array<string, mixed>
     */
    protected function validated(Request $request, ?WarehouseLocation $location = null): array
    {
        $branchId = $location?->branch_id ?? (int) $request->input('branch_id');

        // References are short shelf codes (A, R1, B-01); store them in one case
        // so "b-01" and "B-01" cannot become two different locations.
        $request->merge([
            'code' => Str::upper(trim((string) $request->input('code'))),
        ]);

        $data = $request->validate([
            'branch_id' => $location ? ['nullable'] : ['required', 'integer'],
            'kind' => $location
                ? ['nullable', Rule::in(WarehouseLocation::KINDS)]
                : ['required', Rule::in(WarehouseLocation::KINDS)],
            'parent_id' => ['nullable', 'integer'],
            'code' => [
                'required',
                'string',
                'max:40',
                Rule::unique('warehouse_locations', 'code')
                    ->where(fn ($query) => $query->where('branch_id', $branchId))
                    ->ignore($location?->id),
            ],
            'name' => ['nullable', 'string', 'max:255'],
            'capacity' => ['nullable', 'integer', 'min:1'],
            'is_quarantine' => ['nullable', 'boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        // Legacy rows may hold lowercase references; compare case-insensitively
        // so normalising on save never creates a near-duplicate.
        $duplicate = WarehouseLocation::query()
            ->where('branch_id', $branchId)
            ->when($location?->id, fn ($query) => $query->whereKeyNot($location->id))
            ->whereRaw('UPPER(code) = ?', [$data['code']])
            ->exists();

        if ($duplicate) {
            throw ValidationException::withMessages([
                'code' => 'That reference is already used in this branch.',
            ]);
        }

        return $data;
    }

    protected function entitledBranch(Request $request, int $branchId): Branch
    {
        $query = Branch::query()
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE)
            ->whereKey($branchId);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->first();

        abort_unless(
            $branch && $branch->hasWarehouseFeature('bins'),
            403,
            'Warehousing locations are not enabled for this branch.',
        );

        return $branch;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    protected function resolveParent(array $data, Branch $branch, ?WarehouseLocation $location): ?WarehouseLocation
    {
        $kind = $location?->kind ?? ($data['kind'] ?? null);
        $parentId = $data['parent_id'] ?? null;

        if ($kind === WarehouseLocation::KIND_ZONE) {
            if ($parentId) {
                throw ValidationException::withMessages(['parent_id' => 'A zone sits at the top level.']);
            }

            return null;
        }

        if ($kind === WarehouseLocation::KIND_RACK) {
            if (! $parentId) {
                throw ValidationException::withMessages(['parent_id' => 'A rack must sit inside a zone.']);
            }

            $parent = WarehouseLocation::query()
                ->where('branch_id', $branch->id)
                ->whereKey($parentId)
                ->where('kind', WarehouseLocation::KIND_ZONE)
                ->first();

            if (! $parent) {
                throw ValidationException::withMessages(['parent_id' => 'Pick a zone from this branch.']);
            }

            return $parent;
        }

        // Bins hang under a zone (floor position) or a rack.
        if (! $parentId) {
            throw ValidationException::withMessages(['parent_id' => 'A bin must sit inside a zone or rack.']);
        }

        $parent = WarehouseLocation::query()
            ->where('branch_id', $branch->id)
            ->whereKey($parentId)
            ->whereIn('kind', [WarehouseLocation::KIND_ZONE, WarehouseLocation::KIND_RACK])
            ->first();

        if (! $parent) {
            throw ValidationException::withMessages(['parent_id' => 'Pick a zone or rack from this branch.']);
        }

        if ($location && $parent->id === $location->id) {
            throw ValidationException::withMessages(['parent_id' => 'A location cannot sit inside itself.']);
        }

        return $parent;
    }
}
