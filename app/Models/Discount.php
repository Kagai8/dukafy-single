<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Discount extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_EXPIRED = 'expired';

    public const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'label',
        'type',
        'value',
        'starts_at',
        'ends_at',
        'status',
        'note',
        'reject_reason',
        'created_by',
        'approved_by',
        'approved_at',
    ];

    protected $casts = [
        'value' => 'decimal:2',
        'starts_at' => 'datetime',
        'ends_at' => 'datetime',
        'approved_at' => 'datetime',
    ];

    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'discount_products')->withTimestamps();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function scopeApproved(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_APPROVED);
    }

    /** Approved and inside its date window right now. */
    public function scopeLive(Builder $query): Builder
    {
        $now = now();

        return $query->approved()
            ->where(fn (Builder $q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn (Builder $q) => $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now));
    }

    public function isLive(): bool
    {
        if ($this->status !== self::STATUS_APPROVED) {
            return false;
        }

        $now = now();

        return (! $this->starts_at || $this->starts_at <= $now)
            && (! $this->ends_at || $this->ends_at >= $now);
    }

    public function unitPriceFor(float $retail): float
    {
        $price = $this->type === 'percent'
            ? $retail - ($retail * (float) $this->value / 100)
            : $retail - (float) $this->value;

        return round(max(0, $price), 2);
    }

    public function savingsFor(float $retail): float
    {
        return round($retail - $this->unitPriceFor($retail), 2);
    }

    public function valueLabel(): string
    {
        return $this->type === 'percent'
            ? rtrim(rtrim(number_format((float) $this->value, 2), '0'), '.').'% off'
            : 'KES '.number_format((float) $this->value, 2).' off';
    }

    /** Flip approved offers whose end date has passed to expired. */
    public static function expireStale(): int
    {
        return static::where('status', self::STATUS_APPROVED)
            ->whereNotNull('ends_at')
            ->where('ends_at', '<', now())
            ->update([
                'status' => self::STATUS_EXPIRED,
                'updated_at' => now(),
            ]);
    }
}
