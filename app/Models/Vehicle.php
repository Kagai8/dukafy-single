<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * App\Models\Vehicle
 *
 * A truck, van or bike used for deliveries and transfers. A null branch_id
 * means the vehicle belongs to the company fleet and can serve every branch;
 * a set branch_id scopes it to that branch.
 */
class Vehicle extends Model
{
    public const TYPE_TRUCK = 'truck';

    public const TYPE_VAN = 'van';

    public const TYPE_PICKUP = 'pickup';

    public const TYPE_CAR = 'car';

    public const TYPE_MOTORCYCLE = 'motorcycle';

    public const TYPE_OTHER = 'other';

    public const TYPES = [
        self::TYPE_TRUCK,
        self::TYPE_VAN,
        self::TYPE_PICKUP,
        self::TYPE_CAR,
        self::TYPE_MOTORCYCLE,
        self::TYPE_OTHER,
    ];

    public const TYPE_LABELS = [
        self::TYPE_TRUCK => 'Truck',
        self::TYPE_VAN => 'Van',
        self::TYPE_PICKUP => 'Pickup',
        self::TYPE_CAR => 'Car',
        self::TYPE_MOTORCYCLE => 'Motorcycle',
        self::TYPE_OTHER => 'Other',
    ];

    protected $fillable = [
        'branch_id',
        'name',
        'plate_number',
        'type',
        'capacity_units',
        'is_active',
        'notes',
    ];

    protected $casts = [
        'capacity_units' => 'integer',
        'is_active' => 'boolean',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(VehicleAssignment::class);
    }

    public function fuelEntries(): HasMany
    {
        return $this->hasMany(VehicleFuelEntry::class);
    }

    public function transfers(): HasMany
    {
        return $this->hasMany(StockTransfer::class);
    }

    public static function labelFor(string $type): string
    {
        return self::TYPE_LABELS[$type] ?? 'Other';
    }

    /**
     * Branch users see company-fleet vehicles plus their own branch's; global
     * users see every vehicle.
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->isGlobal()) {
            return $query;
        }

        return $query->where(function (Builder $query) use ($user) {
            $query->whereNull('branch_id');

            if ($user->branch_id) {
                $query->orWhere('branch_id', $user->branch_id);
            }
        });
    }
}
