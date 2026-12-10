<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A recurring supplier delivery for a branch: "QA Foods delivers every
 * 7 days" with an optional standing basket of products. One-off purchase
 * orders are simply POs without a schedule.
 */
class SupplierDeliverySchedule extends Model
{
    public const CADENCE_INTERVAL = 'interval';

    public const CADENCE_WEEKLY = 'weekly';

    public const CADENCES = [
        self::CADENCE_INTERVAL => 'Every N days',
        self::CADENCE_WEEKLY => 'Weekly',
    ];

    public const WEEKDAYS = [
        0 => 'Sunday',
        1 => 'Monday',
        2 => 'Tuesday',
        3 => 'Wednesday',
        4 => 'Thursday',
        5 => 'Friday',
        6 => 'Saturday',
    ];

    protected $fillable = [
        'branch_id',
        'supplier_id',
        'cadence_type',
        'interval_days',
        'weekday',
        'next_expected_date',
        'is_active',
        'notes',
        'created_by_id',
    ];

    protected $casts = [
        'next_expected_date' => 'date',
        'is_active' => 'boolean',
        'interval_days' => 'integer',
        'weekday' => 'integer',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(SupplierDeliveryScheduleItem::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function purchaseOrders(): HasMany
    {
        return $this->hasMany(PurchaseOrder::class, 'supplier_delivery_schedule_id');
    }

    public function cadenceLabel(): string
    {
        if ($this->cadence_type === self::CADENCE_WEEKLY) {
            return 'Every '.self::WEEKDAYS[$this->weekday ?? 1];
        }

        $days = max(1, (int) $this->interval_days);

        return 'Every '.$days.($days === 1 ? ' day' : ' days');
    }

    public function cadenceAfter(CarbonInterface $date): CarbonInterface
    {
        if ($this->cadence_type === self::CADENCE_WEEKLY) {
            $weekday = (int) ($this->weekday ?? 1);
            $days = (7 + $weekday - $date->dayOfWeek) % 7;
            $days = $days === 0 ? 7 : $days;

            return $date->copy()->addDays($days)->startOfDay();
        }

        return $date->copy()->addDays(max(1, (int) $this->interval_days))->startOfDay();
    }

    /**
     * Move the schedule to the first cycle after today. Anchored on the
     * planned date so cadence stays stable when a delivery is late.
     */
    public function advancePast(CarbonInterface $today): void
    {
        $next = $this->cadenceAfter($this->next_expected_date->copy());

        while ($next->lte($today)) {
            $next = $this->cadenceAfter($next);
        }

        $this->update(['next_expected_date' => $next]);
    }
}
