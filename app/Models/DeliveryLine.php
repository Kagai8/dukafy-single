<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One product line on a delivery. The name and SKU are snapshots so the load
 * still reads correctly if the catalogue entry is renamed later.
 */
class DeliveryLine extends Model
{
    protected $fillable = [
        'delivery_id',
        'product_id',
        'product_name',
        'product_sku',
        'quantity',
    ];

    protected $casts = [
        'quantity' => 'float',
    ];

    public function delivery(): BelongsTo
    {
        return $this->belongsTo(Delivery::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function pickLines(): HasMany
    {
        return $this->hasMany(DeliveryPickLine::class);
    }
}
