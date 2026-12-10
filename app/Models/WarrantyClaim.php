<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A warranty service record for one sold serialised unit. A repair keeps the
 * unit and returns it to the customer; a replacement swaps it for an in-stock
 * unit and carries the original expiry forward instead of restarting it.
 */
class WarrantyClaim extends Model
{
    public const TYPE_REPAIR = 'repair';

    public const TYPE_REPLACEMENT = 'replacement';

    public const TYPES = [self::TYPE_REPAIR, self::TYPE_REPLACEMENT];

    public const STATUS_IN_REPAIR = 'in_repair';

    public const STATUS_RESOLVED = 'resolved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUSES = [
        self::STATUS_IN_REPAIR,
        self::STATUS_RESOLVED,
        self::STATUS_REJECTED,
    ];

    public static function nextNumber(): string
    {
        $prefix = 'WC-'.now()->format('Ymd').'-';
        $today = static::query()->where('claim_number', 'like', $prefix.'%')->count();

        return $prefix.str_pad((string) ($today + 1), 3, '0', STR_PAD_LEFT);
    }

    protected $fillable = [
        'branch_id',
        'customer_id',
        'product_id',
        'stock_serial_id',
        'replacement_serial_id',
        'pos_sale_id',
        'sale_id',
        'opened_by',
        'claim_number',
        'type',
        'status',
        'opened_at',
        'closed_at',
        'warranty_expires_at',
        'notes',
    ];

    protected $casts = [
        'opened_at' => 'datetime',
        'closed_at' => 'datetime',
        'warranty_expires_at' => 'datetime',
    ];

    public function serial(): BelongsTo
    {
        return $this->belongsTo(StockSerial::class, 'stock_serial_id');
    }

    public function replacement(): BelongsTo
    {
        return $this->belongsTo(StockSerial::class, 'replacement_serial_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function posSale(): BelongsTo
    {
        return $this->belongsTo(PosSale::class);
    }

    public function openedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'opened_by');
    }
}
