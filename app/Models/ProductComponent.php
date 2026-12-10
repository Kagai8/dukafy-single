<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One ingredient line on a bill of materials / recipe.
 *
 * Quantity is expressed in the component's base stock unit, the same unit the
 * stock ledger counts in. Selling one parent deducts quantity * parentQty from
 * the component's branch stock.
 */
class ProductComponent extends Model
{
    protected $fillable = [
        'parent_product_id',
        'component_product_id',
        'quantity',
        'is_addon',
        'addon_price',
    ];

    protected $casts = [
        'quantity' => 'float',
        'is_addon' => 'boolean',
        'addon_price' => 'decimal:2',
    ];

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'parent_product_id');
    }

    public function component(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'component_product_id');
    }
}
