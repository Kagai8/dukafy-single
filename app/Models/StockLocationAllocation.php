<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * App\Models\StockLocationAllocation
 *
 * Quantity of a product put away into a specific bin. The branch-level
 * `stocks.current_stock` stays authoritative; allocations are a finer layer
 * that can never exceed it (see App\Support\BinAllocations).
 *
 * @property int $id
 * @property int $branch_id
 * @property int $warehouse_location_id
 * @property int $product_id
 * @property int $quantity
 */
class StockLocationAllocation extends Model
{
    protected $fillable = [
        'branch_id',
        'warehouse_location_id',
        'product_id',
        'quantity',
    ];

    protected $casts = [
        'quantity' => 'float',
    ];

    public function location(): BelongsTo
    {
        return $this->belongsTo(WarehouseLocation::class, 'warehouse_location_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
