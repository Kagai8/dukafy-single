<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * App\Models\PosSaleItem
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property int $pos_sale_id
 * @property int $product_id
 * @property int $quantity
 * @property float $unit_price
 * @property float $sub_total
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 * @property-read \App\Models\Product|null $product
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \App\Models\PosSaleItem create(array $attributes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class PosSaleItem extends Model
{
    protected $fillable = [
        'pos_sale_id', 'product_id', 'product_name', 'product_sku', 'price_category',
        'quantity', 'unit_price', 'discount_id', 'discount_amount', 'sub_total',
        'tax_class', 'tax_rate', 'tax_amount', 'addons',
        'serials', 'warranty_type', 'warranty_months', 'warranty_expires_at',
    ];

    protected $casts = [
        'quantity' => 'float',
        'unit_price' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'sub_total' => 'decimal:2',
        'tax_rate' => 'float',
        'tax_amount' => 'decimal:2',
        'addons' => 'array',
        'serials' => 'array',
        'warranty_expires_at' => 'datetime',
        'warranty_months' => 'integer',
    ];

    /**
     * @return BelongsTo<\App\Models\Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /**
     * @return BelongsTo<\App\Models\PosSale, $this>
     */
    public function posSale(): BelongsTo
    {
        return $this->belongsTo(PosSale::class);
    }

    public function discount(): BelongsTo
    {
        return $this->belongsTo(Discount::class);
    }
}
