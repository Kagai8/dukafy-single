<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * App\Models\StockTransferPickLine
 *
 * One bin instruction on a load's pick list. `quantity` is what the bin held
 * when the list was generated; `picked_quantity` is what the picker confirmed.
 * The location label is snapshotted so the evidence survives a renamed bin.
 */
class StockTransferPickLine extends Model
{
    protected $fillable = [
        'stock_transfer_id',
        'stock_transfer_item_id',
        'product_id',
        'warehouse_location_id',
        'location_label',
        'quantity',
        'picked_quantity',
    ];

    protected $casts = [
        'quantity' => 'float',
        'picked_quantity' => 'float',
    ];

    public function transfer(): BelongsTo
    {
        return $this->belongsTo(StockTransfer::class, 'stock_transfer_id');
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(StockTransferItem::class, 'stock_transfer_item_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(WarehouseLocation::class, 'warehouse_location_id');
    }
}
