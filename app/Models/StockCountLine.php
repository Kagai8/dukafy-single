<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One product on a count sheet. `system_qty` is the snapshot taken when the
 * session opened; `counted_qty` stays null until someone physically counts it.
 */
class StockCountLine extends Model
{
    protected $fillable = [
        'stock_count_session_id',
        'product_id',
        'warehouse_location_id',
        'system_qty',
        'counted_qty',
        'counted_by_id',
        'counted_at',
    ];

    protected $casts = [
        'system_qty' => 'float',
        'counted_qty' => 'float',
        'counted_at' => 'datetime',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(StockCountSession::class, 'stock_count_session_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(WarehouseLocation::class, 'warehouse_location_id');
    }

    public function countedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'counted_by_id');
    }
}
