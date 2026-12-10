<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Product;
use App\Models\Stock;
use App\Models\Supplier;
use App\Models\SupplierReturn;
use App\Models\SupplierReturnItem;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * The supplier-return register payload. Both the standalone page and the
 * Warehousing board tab render the same component, so the query and prop
 * shaping live here rather than in either controller.
 */
class SupplierReturnRegister
{
    /**
     * @return array<string, mixed>
     */
    public static function payload(Request $request, ?Branch $branch = null): array
    {
        $user = $request->user();

        $branches = $branch
            ? collect([[
                'id' => $branch->id,
                'name' => $branch->name,
                'code' => $branch->code,
            ]])
            : self::branchOptions($user);

        $branchId = $branch?->id
            ?: (int) ($request->input('branch_id') ?: ($user->isGlobal() ? 0 : $user->branch_id));

        if ($branchId && ! $branches->pluck('id')->contains($branchId)) {
            $branchId = 0;
        }

        $query = SupplierReturn::query()
            ->with(['branch:id,name,code', 'supplier:id,name', 'user:id,name', 'items.product:id,name,sku']);

        if ($branchId) {
            $query->where('branch_id', $branchId);
        }

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($inner) use ($search) {
                $inner->where('return_number', 'ilike', "%{$search}%")
                    ->orWhere('source_reference', 'ilike', "%{$search}%")
                    ->orWhereHas('supplier', fn ($q) => $q->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($dateFrom = $request->input('date_from')) {
            $query->whereDate('return_date', '>=', $dateFrom);
        }

        if ($dateTo = $request->input('date_to')) {
            $query->whereDate('return_date', '<=', $dateTo);
        }

        if ($credit = $request->input('credit_status')) {
            if (in_array($credit, SupplierReturn::CREDIT_STATUSES, true)) {
                $query->where('credit_status', $credit);
            }
        }

        if ($status = $request->input('status')) {
            if (in_array($status, SupplierReturn::STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        $baseStats = (clone $query)
            ->where('status', SupplierReturn::STATUS_ACTIVE)
            ->whereDate('return_date', '>=', now()->subDays(30)->toDateString());

        $stats = [
            'returns' => (clone $baseStats)->count(),
            'units_out' => (int) SupplierReturnItem::query()
                ->whereIn('supplier_return_id', (clone $baseStats)->select('id'))
                ->sum('quantity'),
            'pending_total' => (float) (clone $baseStats)->where('credit_status', SupplierReturn::CREDIT_PENDING)->sum('total_amount'),
            'pending_count' => (clone $baseStats)->where('credit_status', SupplierReturn::CREDIT_PENDING)->count(),
            'received_total' => (float) (clone $baseStats)->where('credit_status', SupplierReturn::CREDIT_RECEIVED)->sum('total_amount'),
        ];

        $returns = $query
            ->orderByDesc('return_date')
            ->orderByDesc('id')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (SupplierReturn $return) => self::row($return));

        return [
            'returns' => $returns,
            'stats' => $stats,
            'branches' => $branches,
            'suppliers' => Supplier::query()
                ->orderBy('name')
                ->limit(300)
                ->get(['id', 'name']),
            'products' => Product::query()
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'sku', 'buying_price'])
                ->map(fn (Product $product) => [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'cost_price' => (float) $product->buying_price,
                ]),
            'reasons' => SupplierReturn::REASONS,
            // Sparse on-hand map so the form can warn before submitting.
            'branch_stocks' => Stock::withoutGlobalScopes()
                ->whereIn('branch_id', $branches->pluck('id'))
                ->where('current_stock', '>', 0)
                ->get(['branch_id', 'product_id', 'current_stock'])
                ->map(fn (Stock $row) => [
                    'branch_id' => (int) $row->branch_id,
                    'product_id' => (int) $row->product_id,
                    'current_stock' => \App\Support\Quantity::normalize($row->current_stock),
                ])
                ->values(),
            'filters' => [
                'search' => $request->input('search'),
                'date_from' => $request->input('date_from'),
                'date_to' => $request->input('date_to'),
                'credit_status' => $request->input('credit_status'),
                'status' => $request->input('status'),
                'branch_id' => $branchId ?: null,
            ],
            'can' => [
                'process' => $user->can('process-supplier-returns'),
            ],
        ];
    }

    /**
     * @return Collection<int, array{id: int, name: string, code: string|null}>
     */
    private static function branchOptions(User $user): Collection
    {
        $query = Branch::query()
            ->where('is_active', true)
            ->where('holds_stock', true)
            ->orderBy('name');

        if (! $user->isGlobal()) {
            $query->whereKey($user->branch_id ?? 0);
        }

        return $query->get(['id', 'name', 'code'])
            ->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'code' => $branch->code,
            ]);
    }

    /**
     * @return array<string, mixed>
     */
    private static function row(SupplierReturn $return): array
    {
        return [
            'id' => $return->id,
            'return_number' => $return->return_number,
            'return_date' => $return->return_date?->format('Y-m-d'),
            'branch' => $return->branch?->name,
            'branch_code' => $return->branch?->code,
            'supplier' => $return->supplier?->name ?? 'No supplier',
            'source_reference' => $return->source_reference,
            'reason' => $return->reason,
            'credit_status' => $return->credit_status,
            'credit_reference' => $return->credit_reference,
            'credit_received_at' => $return->credit_received_at?->format('Y-m-d'),
            'total_amount' => (float) $return->total_amount,
            'notes' => $return->notes,
            'status' => $return->status,
            'processed_by' => $return->user?->name,
            'units_out' => \App\Support\Quantity::normalize($return->items->sum('quantity')),
            'items' => $return->items->map(fn (SupplierReturnItem $item) => [
                'product' => $item->product?->name ?? 'Product',
                'sku' => $item->product?->sku,
                'quantity' => \App\Support\Quantity::normalize($item->quantity),
                'unit_cost' => (float) $item->unit_cost,
                'amount' => (float) $item->amount,
            ])->values(),
        ];
    }
}
