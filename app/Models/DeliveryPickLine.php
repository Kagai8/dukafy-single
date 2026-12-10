<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Pick guidance and evidence: the bin(s) the picker was told to collect from
 * and what was actually collected. This never moves stock.
 */
class DeliveryPickLine extends Model
{
    protected $fillable = [
        'delivery_id',
        'delivery_line_id',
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

    public function delivery(): BelongsTo
    {
        return $this->belongsTo(Delivery::class);
    }

    public function deliveryLine(): BelongsTo
    {
        return $this->belongsTo(DeliveryLine::class);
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
