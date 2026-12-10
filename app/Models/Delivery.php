<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A customer delivery load. Stock left the shelves when the sale was posted,
 * so the delivery record only tracks logistics: pick evidence, packing,
 * driver/vehicle assignment and proof of delivery.
 */
class Delivery extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_PICKED = 'picked';

    public const STATUS_PACKED = 'packed';

    public const STATUS_DELIVERED = 'delivered';

    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_PICKED,
        self::STATUS_PACKED,
        self::STATUS_DELIVERED,
    ];

    public const STATUS_LABELS = [
        self::STATUS_PENDING => 'Pending',
        self::STATUS_PICKED => 'Picked',
        self::STATUS_PACKED => 'Packed',
        self::STATUS_DELIVERED => 'Delivered',
    ];

    protected $fillable = [
        'delivery_number',
        'customer_id',
        'sale_id',
        'invoice_id',
        'status',
        'delivery_address',
        'contact_name',
        'contact_phone',
        'scheduled_for',
        'notes',
        'picked_at',
        'picked_by_id',
        'packed_at',
        'packed_by_id',
        'pack_boxes',
        'pack_sealed',
        'pack_notes',
        'driver_id',
        'vehicle_id',
        'delivered_at',
        'delivered_by_id',
        'created_by_id',
    ];

    protected $casts = [
        'scheduled_for' => 'date',
        'picked_at' => 'datetime',
        'packed_at' => 'datetime',
        'delivered_at' => 'datetime',
        'pack_boxes' => 'integer',
        'pack_sealed' => 'boolean',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(Sale::class);
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(DeliveryLine::class)->orderBy('id');
    }

    public function pickLines(): HasMany
    {
        return $this->hasMany(DeliveryPickLine::class)->orderBy('id');
    }

    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    public function pickedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'picked_by_id');
    }

    public function packedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'packed_by_id');
    }

    public function deliveredBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'delivered_by_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function statusLabel(): string
    {
        return self::STATUS_LABELS[$this->status] ?? ucfirst((string) $this->status);
    }
}
