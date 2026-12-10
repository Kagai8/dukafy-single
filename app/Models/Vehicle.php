<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * App\Models\Vehicle
 *
 * A truck, van or bike used for deliveries.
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

    public function assignments(): HasMany
    {
        return $this->hasMany(VehicleAssignment::class);
    }

    public function fuelEntries(): HasMany
    {
        return $this->hasMany(VehicleFuelEntry::class);
    }

    public static function labelFor(string $type): string
    {
        return self::TYPE_LABELS[$type] ?? 'Other';
    }

    /**
     * Every caller sees the whole fleet in a single store.
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $query;
    }
}
