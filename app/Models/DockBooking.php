<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A reserved window on a dock for one inbound or outbound vehicle movement.
 * Status flow: booked -> checked_in -> completed, or booked -> cancelled.
 */
class DockBooking extends Model
{
    public const DIRECTION_INBOUND = 'inbound';

    public const DIRECTION_OUTBOUND = 'outbound';

    public const DIRECTIONS = [self::DIRECTION_INBOUND, self::DIRECTION_OUTBOUND];

    public const STATUS_BOOKED = 'booked';

    public const STATUS_CHECKED_IN = 'checked_in';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUSES = [
        self::STATUS_BOOKED,
        self::STATUS_CHECKED_IN,
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
    ];

    public const CLOSED_STATUSES = [self::STATUS_COMPLETED, self::STATUS_CANCELLED];

    protected $fillable = [
        'branch_id',
        'warehouse_dock_id',
        'direction',
        'starts_at',
        'ends_at',
        'status',
        'vehicle_id',
        'supplier_delivery_schedule_id',
        'purchase_order_id',
        'stock_transfer_id',
        'created_by_id',
        'checked_in_at',
        'completed_at',
        'notes',
    ];

    protected $casts = [
        'starts_at' => 'datetime',
        'ends_at' => 'datetime',
        'checked_in_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function dock(): BelongsTo
    {
        return $this->belongsTo(WarehouseDock::class, 'warehouse_dock_id');
    }

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    public function schedule(): BelongsTo
    {
        return $this->belongsTo(SupplierDeliverySchedule::class, 'supplier_delivery_schedule_id');
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function stockTransfer(): BelongsTo
    {
        return $this->belongsTo(StockTransfer::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    /**
     * Close any live booking attached to a work document once that work is
     * done, so a received truck never lingers on the dock board all day.
     */
    public static function completeForSource(string $column, int $sourceId): int
    {
        return self::closeForSource($column, $sourceId, self::STATUS_COMPLETED);
    }

    /**
     * Drop live bookings when their source document is cancelled or deleted.
     */
    public static function releaseForSource(string $column, int $sourceId): int
    {
        return self::closeForSource($column, $sourceId, self::STATUS_CANCELLED);
    }

    private static function closeForSource(string $column, int $sourceId, string $status): int
    {
        if (! in_array($column, ['purchase_order_id', 'stock_transfer_id', 'supplier_delivery_schedule_id'], true)) {
            throw new \InvalidArgumentException("Unsupported dock source column [{$column}].");
        }

        return self::withoutGlobalScopes()
            ->where($column, $sourceId)
            ->whereIn('status', [self::STATUS_BOOKED, self::STATUS_CHECKED_IN])
            ->update([
                'status' => $status,
                'completed_at' => $status === self::STATUS_COMPLETED ? now() : null,
                'updated_at' => now(),
            ]);
    }
}
