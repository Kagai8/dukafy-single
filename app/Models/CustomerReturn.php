<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class CustomerReturn extends Model
{
    public const SETTLEMENT_REFUND = 'refund';

    public const SETTLEMENT_CREDIT = 'credit_note';

    public const SETTLEMENTS = [self::SETTLEMENT_REFUND, self::SETTLEMENT_CREDIT];

    public const DISPOSITION_RESTORE = 'restore';

    public const DISPOSITION_DAMAGED = 'damaged';

    public const DISPOSITIONS = [self::DISPOSITION_RESTORE, self::DISPOSITION_DAMAGED];

    public const REFUND_METHODS = ['cash', 'mpesa', 'card', 'bank'];

    public const STATUS_ACTIVE = 'active';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUSES = [self::STATUS_ACTIVE, self::STATUS_CANCELLED];

    /** Prefilled reasons; the form falls back to free text via "Other". */
    public const REASONS = [
        'Wrong size or fit',
        'Wrong item delivered',
        'Faulty or not working',
        'Damaged on arrival',
        'Changed mind',
        'Not as described',
    ];

    protected $fillable = [
        'branch_id',
        'customer_id',
        'user_id',
        'return_number',
        'return_date',
        'source_type',
        'source_id',
        'source_reference',
        'reason',
        'settlement',
        'refund_method',
        'refund_reference',
        'credit_note_number',
        'total_amount',
        'refunded_amount',
        'debt_reduced_amount',
        'notes',
        'status',
    ];

    protected $casts = [
        'return_date' => 'date',
        'total_amount' => 'decimal:2',
        'refunded_amount' => 'decimal:2',
        'debt_reduced_amount' => 'decimal:2',
    ];

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);
    }

    /**
     * Next free CR number for the year, ignoring branch scope so two branches
     * never mint the same reference.
     */
    public static function nextNumber(?string $year = null): string
    {
        $year ??= date('Y');
        $prefix = 'CR-'.$year.'-';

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

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(CustomerReturnItem::class);
    }

    public function source(): MorphTo
    {
        return $this->morphTo();
    }
}
