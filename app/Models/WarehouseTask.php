<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * A warehouse chore with an owner: putaway, counting, and later loading.
 * Completing a task records the assignment as done; stock still moves through
 * the putaway or count flows it points at.
 */
class WarehouseTask extends Model
{
    public const TYPE_PUTAWAY = 'putaway';

    public const TYPE_COUNT = 'count';

    public const TYPE_DISPATCH = 'dispatch';

    public const TYPE_GENERAL = 'general';

    public const TYPES = [
        self::TYPE_GENERAL,
        self::TYPE_PUTAWAY,
        self::TYPE_COUNT,
        self::TYPE_DISPATCH,
    ];

    public const TYPE_LABELS = [
        self::TYPE_GENERAL => 'General',
        self::TYPE_PUTAWAY => 'Putaway',
        self::TYPE_COUNT => 'Cycle count',
        self::TYPE_DISPATCH => 'Dispatch load',
    ];

    public const STATUS_OPEN = 'open';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_DONE = 'done';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUSES = [
        self::STATUS_OPEN,
        self::STATUS_IN_PROGRESS,
        self::STATUS_DONE,
        self::STATUS_CANCELLED,
    ];

    public const PRIORITY_NORMAL = 'normal';

    public const PRIORITY_URGENT = 'urgent';

    public const PRIORITIES = [self::PRIORITY_NORMAL, self::PRIORITY_URGENT];

    /** Live statuses a task can still be worked from. */
    public const LIVE_STATUSES = [self::STATUS_OPEN, self::STATUS_IN_PROGRESS];

    /** Closed statuses kept as read-only evidence. */
    public const CLOSED_STATUSES = [self::STATUS_DONE, self::STATUS_CANCELLED];

    protected $fillable = [
        'branch_id',
        'type',
        'title',
        'instructions',
        'warehouse_location_id',
        'product_id',
        'quantity',
        'source_type',
        'source_id',
        'assigned_to_id',
        'due_at',
        'priority',
        'status',
        'created_by_id',
        'started_at',
        'completed_at',
        'completed_by_id',
    ];

    protected $casts = [
        'quantity' => 'float',
        'due_at' => 'date',
        'started_at' => 'datetime',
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

    public function location(): BelongsTo
    {
        return $this->belongsTo(WarehouseLocation::class, 'warehouse_location_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function source(): MorphTo
    {
        return $this->morphTo();
    }

    public function assignedTo(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function completedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by_id');
    }
}
