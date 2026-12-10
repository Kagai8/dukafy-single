<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A single serialised physical unit (IMEI, chassis number, engine number).
 *
 * A unit starts life as `in_stock` when it is registered at intake. Checkout
 * locks it to the sale line and snapshots the warranty that applied that day,
 * so later edits to the product policy never rewrite history. Returns put the
 * unit back on the shelf (or mark it returned/damaged), and warranty claims
 * move it through in_repair and replaced.
 */
class StockSerial extends Model
{
    public const STATUS_IN_STOCK = 'in_stock';

    public const STATUS_SOLD = 'sold';

    public const STATUS_RETURNED = 'returned';

    public const STATUS_IN_REPAIR = 'in_repair';

    public const STATUS_REPLACED = 'replaced';

    public const STATUSES = [
        self::STATUS_IN_STOCK,
        self::STATUS_SOLD,
        self::STATUS_RETURNED,
        self::STATUS_IN_REPAIR,
        self::STATUS_REPLACED,
    ];

    protected $fillable = [
        'product_id',
        'branch_id',
        'serial_no',
        'status',
        'source_type',
        'source_id',
        'sold_at',
        'pos_sale_item_id',
        'last_customer_return_id',
        'warranty_type',
        'warranty_months',
        'warranty_expires_at',
        'claimed_count',
    ];

    protected $casts = [
        'sold_at' => 'datetime',
        'warranty_expires_at' => 'datetime',
        'warranty_months' => 'integer',
        'claimed_count' => 'integer',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function posSaleItem(): BelongsTo
    {
        return $this->belongsTo(PosSaleItem::class);
    }

    public function claims(): HasMany
    {
        return $this->hasMany(WarrantyClaim::class);
    }
}
