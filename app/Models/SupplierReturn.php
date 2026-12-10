<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SupplierReturn extends Model
{
    public const CREDIT_PENDING = 'pending';

    public const CREDIT_RECEIVED = 'received';

    public const CREDIT_STATUSES = [self::CREDIT_PENDING, self::CREDIT_RECEIVED];

    public const STATUS_ACTIVE = 'active';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUSES = [self::STATUS_ACTIVE, self::STATUS_CANCELLED];

    /** Prefilled reasons; the form falls back to free text via "Other". */
    public const REASONS = [
        'Faulty batch',
        'Damaged in transit',
        'Wrong item delivered',
        'Expired or short shelf life',
        'Overstock / excess stock',
        'Supplier recall',
        'Quality rejected on receipt',
    ];

    protected $fillable = [
        'branch_id',
        'supplier_id',
        'user_id',
        'purchase_order_id',
        'purchase_order_receipt_id',
        'return_number',
        'return_date',
        'source_reference',
        'reason',
        'credit_status',
        'credit_reference',
        'credit_received_at',
        'total_amount',
        'notes',
        'status',
    ];

    protected $casts = [
        'return_date' => 'date',
        'credit_received_at' => 'datetime',
        'total_amount' => 'decimal:2',
    ];

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);
    }

    /**
     * Next free RS number for the year across every branch.
     */
    public static function nextNumber(?string $year = null): string
    {
        $year ??= date('Y');
        $prefix = 'RS-'.$year.'-';

        $highest = static::withoutGlobalScopes()
            ->where('return_number', 'like', $prefix.'%')
            ->pluck('return_number')
            ->map(fn (string $number) => (int) substr($number, strlen($prefix)))
            ->max() ?? 0;

        return $prefix.str_pad((string) ($highest + 1), 5, '0', STR_PAD_LEFT);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function receipt(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrderReceipt::class, 'purchase_order_receipt_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(SupplierReturnItem::class);
    }
}
