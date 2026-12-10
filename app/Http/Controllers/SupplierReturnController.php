<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\Branch;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\SupplierReturn;
use App\Models\SupplierReturnItem;
use App\Support\Quantity;
use App\Support\StockLedger;
use App\Support\SupplierReturnRegister;
use App\Support\WarehouseScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

/**
 * Supplier returns: goods going back out to a supplier, against a purchase
 * order or as a standalone write-off, with the expected credit tracked until
 * the supplier confirms it.
 */
class SupplierReturnController extends Controller
{
    public function index(Request $request): Response|\Illuminate\Http\RedirectResponse
    {
        // Warehouse-console users work the register inside the board, where
        // the Returns tab keeps it next to inbound and dispatch.
        if (
            WarehouseScope::replacesTransferScreens($request->user())
            && $request->user()->can('access-supplier-returns')
        ) {
            return redirect('/warehousing?tab=returns');
        }

        return Inertia::render('supplier-returns/index', SupplierReturnRegister::payload($request));
    }

    /**
     * Find the purchase order the goods came in on.
     */
    public function lookup(Request $request)
    {
        $data = $request->validate([
            'q' => ['required', 'string', 'min:1', 'max:60'],
            'branch_id' => ['nullable', 'integer'],
        ]);

        $orders = PurchaseOrder::query()
            ->with(['supplier:id,name', 'items.product:id,name,sku'])
            ->where('po_number', 'ilike', '%'.trim($data['q']).'%')
            ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
            ->when($data['branch_id'] ?? null, fn ($query, $branch) => $query->where('branch_id', $branch))
            ->orderByDesc('order_date')
            ->limit(8)
            ->get();

        return $orders->map(function (PurchaseOrder $order) {
            $returned = SupplierReturnItem::query()
                ->whereHas('supplierReturn', fn ($query) => $query->where('status', SupplierReturn::STATUS_ACTIVE))
                ->whereIn('purchase_order_item_id', $order->items->pluck('id'))
                ->selectRaw('purchase_order_item_id, SUM(quantity) as qty')
                ->groupBy('purchase_order_item_id')
                ->pluck('qty', 'purchase_order_item_id');

            return [
                'id' => $order->id,
                'reference' => $order->po_number,
                'date' => $order->order_date?->format('Y-m-d'),
                'supplier' => $order->supplier?->name,
                'total' => (float) $order->total_amount,
                'items' => $order->items
                    ->filter(fn (PurchaseOrderItem $item) => Quantity::normalize($item->quantity_received) > 0)
                    ->map(fn (PurchaseOrderItem $item) => [
                        'item_id' => $item->id,
                        'product_id' => $item->product_id,
                        'name' => $item->product?->name ?? 'Product',
                        'sku' => $item->product?->sku,
                        'quantity' => Quantity::normalize($item->quantity_received),
                        'returnable' => max(0, Quantity::normalize((float) $item->quantity_received - Quantity::normalize($returned[$item->id] ?? 0))),
                        'unit_cost' => (float) $item->unit_cost,
                    ])
                    ->values(),
            ];
        })->values();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'branch_id' => ['required', 'integer'],
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
            'purchase_order_id' => ['nullable', 'integer'],
            'reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.po_item_id' => ['nullable', 'integer'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001', 'max:100000'],
            'items.*.unit_cost' => ['nullable', 'numeric', 'min:0'],
        ]);

        $branch = $this->entitledBranch($request, (int) $data['branch_id']);
        $order = null;

        if (! empty($data['purchase_order_id'])) {
            $order = PurchaseOrder::query()->with('items.product')->find((int) $data['purchase_order_id']);
            abort_unless($order && (int) $order->branch_id === (int) $branch->id, 403, 'That purchase order belongs to another branch.');
            abort_unless(
                in_array($order->status, [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED], true),
                422,
                'Only received or partly received purchase orders can be returned against.',
            );
        }

        $lines = $this->resolveLines($data['items'], $order);
        $total = round(array_sum(array_column($lines, 'amount')), 2);

        try {
            $return = DB::transaction(function () use ($request, $data, $branch, $order, $lines, $total) {
                $reason = AdjustmentReason::where('slug', 'supplier-return')->first();

                $return = SupplierReturn::create([
                    'branch_id' => $branch->id,
                    'supplier_id' => $order?->supplier_id ?? $data['supplier_id'] ?? null,
                    'user_id' => $request->user()->id,
                    'purchase_order_id' => $order?->id,
                    'return_number' => SupplierReturn::nextNumber(),
                    'return_date' => now()->toDateString(),
                    'source_reference' => $order?->po_number,
                    'reason' => $data['reason'] ?? null,
                    'credit_status' => SupplierReturn::CREDIT_PENDING,
                    'total_amount' => $total,
                    'notes' => $data['notes'] ?? null,
                ]);

                foreach ($lines as $line) {
                    SupplierReturnItem::create([
                        'supplier_return_id' => $return->id,
                        'product_id' => $line['product_id'],
                        'purchase_order_item_id' => $line['po_item_id'],
                        'quantity' => $line['quantity'],
                        'unit_cost' => $line['unit_cost'],
                        'amount' => $line['amount'],
                    ]);

                    StockLedger::post(
                        (int) $line['product_id'],
                        (int) $branch->id,
                        -1 * Quantity::normalize($line['quantity']),
                        StockLedger::SUPPLIER_RETURN,
                        $return,
                        $reason?->id,
                        "Return to supplier {$return->return_number}",
                        (int) $request->user()->id,
                    );
                }

                return $return;
            });
        } catch (RuntimeException $exception) {
            // StockLedger refuses to go below zero; surface it as a form error
            // instead of a 500 so the quantities can be corrected in place.
            throw ValidationException::withMessages(['items' => $exception->getMessage()]);
        }

        $units = collect($lines)->sum('quantity');

        return back()->with(
            'success',
            "Return {$return->return_number} recorded — ".Quantity::format($units).' unit'.(Quantity::isWhole($units) && (int) $units === 1 ? '' : 's').' sent back, credit expected from '.($return->supplier?->name ?? 'the supplier').'.',
        );
    }

    public function cancel(Request $request, SupplierReturn $supplierReturn)
    {
        $this->entitledBranch($request, (int) $supplierReturn->branch_id);

        abort_unless(
            $supplierReturn->status === SupplierReturn::STATUS_ACTIVE,
            422,
            'Only an active return can be cancelled.',
        );

        try {
            $units = DB::transaction(function () use ($request, $supplierReturn) {
                $reason = AdjustmentReason::where('slug', 'supplier-return')->first();

                $supplierReturn->load('items');
                $units = 0.0;

                foreach ($supplierReturn->items as $item) {
                    StockLedger::post(
                        (int) $item->product_id,
                        (int) $supplierReturn->branch_id,
                        Quantity::normalize($item->quantity),
                        StockLedger::SUPPLIER_RETURN_CANCELLED,
                        $supplierReturn,
                        $reason?->id,
                        "Cancelled return {$supplierReturn->return_number}",
                        (int) $request->user()->id,
                    );
                    $units += Quantity::normalize($item->quantity);
                }

                $supplierReturn->update(['status' => SupplierReturn::STATUS_CANCELLED]);

                return $units;
            });
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with(
            'success',
            "Return {$supplierReturn->return_number} cancelled — ".Quantity::format($units).' unit'.(Quantity::isWhole($units) && (int) $units === 1 ? '' : 's').' put back into stock.',
        );
    }

    /**
     * Mark the supplier's credit as settled, with the reference they sent.
     */
    public function receiveCredit(Request $request, SupplierReturn $supplierReturn)
    {
        $this->entitledBranch($request, (int) $supplierReturn->branch_id);

        abort_unless(
            $supplierReturn->status === SupplierReturn::STATUS_ACTIVE
                && $supplierReturn->credit_status === SupplierReturn::CREDIT_PENDING,
            422,
            'Only a pending credit on an active return can be marked received.',
        );

        $data = $request->validate([
            'credit_reference' => ['required', 'string', 'max:60'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $supplierReturn->update([
            'credit_status' => SupplierReturn::CREDIT_RECEIVED,
            'credit_reference' => $data['credit_reference'],
            'credit_received_at' => now(),
            'notes' => $data['notes'] ?? $supplierReturn->notes,
        ]);

        return back()->with(
            'success',
            "Credit for {$supplierReturn->return_number} marked received.",
        );
    }

    /**
     * @return array<int, array{product_id: int, po_item_id: ?int, quantity: float, unit_cost: float, amount: float}>
     */
    private function resolveLines(array $inputs, ?PurchaseOrder $order): array
    {
        $orderItems = $order?->items->keyBy('id');
        $returned = collect();

        if ($order) {
            $returned = SupplierReturnItem::query()
                ->whereHas('supplierReturn', fn ($query) => $query->where('status', SupplierReturn::STATUS_ACTIVE))
                ->whereIn('purchase_order_item_id', $orderItems->keys())
                ->selectRaw('purchase_order_item_id, SUM(quantity) as qty')
                ->groupBy('purchase_order_item_id')
                ->pluck('qty', 'purchase_order_item_id');
        }

        $requested = collect($inputs)->groupBy(fn ($line) => (int) ($line['po_item_id'] ?? 0));
        $lines = [];
        $errors = [];

        foreach ($requested as $itemId => $group) {
            $quantity = Quantity::normalize($group->sum('quantity'));

            if ($order) {
                $item = $orderItems->get((int) $itemId);
                if (! $item) {
                    $errors['items'] = 'One of the lines is not part of this purchase order.';

                    continue;
                }

                $available = max(0, Quantity::normalize((float) $item->quantity_received - Quantity::normalize($returned[$item->id] ?? 0)));
                if ($quantity > $available + 0.0005) {
                    $errors['items'] = 'Only '.Quantity::format($available).' of '.($item->product?->name ?? 'that product').' can still be returned.';

                    continue;
                }

                Quantity::guardProductId((int) $item->product_id, $quantity, 'items', $item->product?->name ?? 'Product');

                $lines[] = [
                    'product_id' => (int) $item->product_id,
                    'po_item_id' => (int) $item->id,
                    'quantity' => $quantity,
                    'unit_cost' => round((float) $item->unit_cost, 2),
                    'amount' => round((float) $item->unit_cost * $quantity, 2),
                ];

                continue;
            }

            $product = Product::query()->with('unit')->whereKey((int) $group->first()['product_id'])->first();
            if (! $product) {
                $errors['items'] = 'Choose products that exist.';

                continue;
            }

            Quantity::guardProduct($product, $quantity, 'items', $product->name);

            $unitCost = round((float) ($group->first()['unit_cost'] ?? $product->buying_price), 2);

            $lines[] = [
                'product_id' => (int) $product->id,
                'po_item_id' => null,
                'quantity' => $quantity,
                'unit_cost' => $unitCost,
                'amount' => round($unitCost * $quantity, 2),
            ];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        if ($order) {
            // Grouped above, so a single PO line may only appear once.
            return $lines;
        }

        return $lines;
    }

    private function entitledBranch(Request $request, int $branchId): Branch
    {
        $query = Branch::query()->whereKey($branchId);

        if (! $request->user()->isGlobal()) {
            $query->whereKey($request->user()->branch_id ?? 0);
        }

        $branch = $query->first();

        abort_unless(
            $branch && $branch->holds_stock,
            403,
            'Supplier returns need a branch that holds stock.',
        );

        return $branch;
    }
}
