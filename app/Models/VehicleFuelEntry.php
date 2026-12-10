<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * App\Models\VehicleFuelEntry
 *
 * The vehicle's fuel money: start amounts and top-ups are money issued,
 * change is money handed back. Fuel cost for a day is issued - returned.
 */
class VehicleFuelEntry extends Model
{
    public const TYPE_START_AMOUNT = 'start_amount';

    public const TYPE_TOP_UP = 'top_up';

    public const TYPE_CHANGE = 'change';

    public const TYPES = [self::TYPE_START_AMOUNT, self::TYPE_TOP_UP, self::TYPE_CHANGE];

    public const TYPE_LABELS = [
        self::TYPE_START_AMOUNT => 'Start amount',
        self::TYPE_TOP_UP => 'Top-up',
        self::TYPE_CHANGE => 'Change received',
    ];

    public const PAYMENT_METHODS = [
        'cash' => 'Cash',
        'card' => 'Company card',
        'mpesa' => 'M-Pesa',
        'other' => 'Other',
    ];

    /** @return array<int, string> */
    public static function paymentMethodKeys(): array
    {
        return array_keys(self::PAYMENT_METHODS);
    }

    public static function paymentMethodLabel(?string $method): ?string
    {
        return $method === null ? null : (self::PAYMENT_METHODS[$method] ?? 'Other');
    }

    protected $fillable = [
        'vehicle_id',
        'user_id',
        'entry_type',
        'paid_via',
        'entry_date',
        'amount',
        'litres',
        'odometer',
        'receipt_number',
        'notes',
    ];

    protected $casts = [
        'entry_date' => 'date',
        'amount' => 'float',
        'litres' => 'float',
        'odometer' => 'integer',
    ];

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function labelFor(string $type): string
    {
        return self::TYPE_LABELS[$type] ?? 'Entry';
    }
}
