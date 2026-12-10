<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use App\Models\Scopes\TransferScope;
use App\Support\StockLedger;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * App\Models\StockTransfer
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property int $source_branch_id
 * @property int $destination_branch_id
 * @property string $status
 * @property \Illuminate\Support\Carbon|null $transfer_date
 * @property string|null $reference
 * @property string|null $notes
 * @property int $user_id
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 * @property string $approved_status
 * @property int|null $approved_by_id
 * @property \Illuminate\Support\Carbon|null $approved_at
 * @property int|null $received_by_id
 * @property \Illuminate\Support\Carbon|null $received_at
 * @property string|null $delivery_type
 * @property int|null $assigned_to_user_id
 * @property string|null $carrier_name
 * @property string|null $contact_number
 * @property string|null $tracking_reference
 * @property \Illuminate\Support\Carbon|null $delivery_time
 * @property-read \App\Models\Product|null $product
 * @property-read \App\Models\Branch|null $destinationBranch
 * @property-read \App\Models\Branch|null $sourceBranch
 * @property-read \App\Models\User|null $approvedBy
 * @property-read \App\Models\User|null $assignedToUser
 * @property-read \App\Models\User|null $receivedBy
 * @property-read \App\Models\User|null $user
 * @property-read \Illuminate\Database\Eloquent\Collection<int, \App\Models\StockTransferItem> $items
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\StockTransfer> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\StockTransfer create(array $attributes = [])
 * @method static \App\Models\StockTransfer first(array|string $columns = ['*'])
 * @method static mixed max(string $column)
 * @method static \Illuminate\Database\Eloquent\Builder<static> select(mixed $columns = ['*'])
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> withoutGlobalScopes(array $scopes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class StockTransfer extends Model
{
    use HasFactory, LogsActivity;

    protected $fillable = [
        'source_branch_id',
        'destination_branch_id',
        'status',
        'transfer_date',
        'reference',
        'notes',
        'user_id', // Initiated By

        // 🟢 NEW: For Approval Workflow
        'approved_by_id',
        'approved_status',
        'approved_at',

        // 🟢 NEW: For Receipt Workflow
        'received_by_id', // Add this
        'received_at',    // Add this

        // ✅ DELIVERY FIELDS (ADD THESE)
        'delivery_type',
        'assigned_to_user_id',
        'carrier_name',
        'contact_number',
        'tracking_reference',
        'delivery_time',
        'vehicle_id',
        'driver_id',
        'delivery_cost',
        'delivery_cost_paid',
        'delivery_payment_timing',

        // Pick & pack (outbound preparation on the warehousing board)
        'picked_at',
        'picked_by_id',
        'packed_at',
        'packed_by_id',
        'pack_boxes',
        'pack_sealed',
        'pack_notes',
    ];

    protected $casts = [
        'transfer_date' => 'date',
        // 🛑 CRITICAL FIX: Cast the timestamp columns to 'datetime'
        'approved_at' => 'datetime',
        'received_at' => 'datetime',
        'delivery_time' => 'date',
        'delivery_cost' => 'decimal:2',
        'delivery_cost_paid' => 'boolean',
        'picked_at' => 'datetime',
        'packed_at' => 'datetime',
        'pack_boxes' => 'integer',
        'pack_sealed' => 'boolean',
    ];

    public const TIMING_BEFORE_DEPARTURE = 'before_departure';

    public const TIMING_ON_ARRIVAL = 'on_arrival';

    public const PAYMENT_TIMINGS = [self::TIMING_BEFORE_DEPARTURE, self::TIMING_ON_ARRIVAL];

    public static function timingLabel(?string $timing): ?string
    {
        return match ($timing) {
            self::TIMING_BEFORE_DEPARTURE => 'Paid before departure',
            self::TIMING_ON_ARRIVAL => 'Paid on arrival',
            default => null,
        };
    }

    /**
     * Close a sent transfer: post every line into the destination ledger and
     * stamp the receipt. Callers guard the status and notify both branches.
     */
    public function receiveInto(int $userId): void
    {
        $this->loadMissing('items');

        $reason = AdjustmentReason::firstOrCreate(
            ['name' => 'Transfer'],
            ['name' => 'Transfer', 'slug' => 'transfer', 'description' => 'Stock movement between branches.']
        );

        DB::transaction(function () use ($reason, $userId) {
            foreach ($this->items as $item) {
                StockLedger::post(
                    (int) $item->product_id,
                    (int) $this->destination_branch_id,
                    \App\Support\Quantity::normalize($item->quantity),
                    StockLedger::TRANSFER_IN,
                    $this,
                    $reason->id,
                    "Stock Transfer IN (Reference: {$this->reference})",
                    $userId,
                    $this->id,
                );
            }

            $this->update([
                'status' => 'received',
                'received_by_id' => $userId,
                'received_at' => now(),
            ]);
        });
    }

    // Relationships

    /**
     * @return BelongsTo<\App\Models\Branch, $this>
     */
    public function sourceBranch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'source_branch_id');
    }

    /**
     * @return BelongsTo<\App\Models\Branch, $this>
     */
    public function destinationBranch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'destination_branch_id');
    }

    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return HasMany<\App\Models\StockTransferItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(StockTransferItem::class);
    }

    /**
     * @return HasMany<\App\Models\StockTransferPickLine, $this>
     */
    public function pickLines(): HasMany
    {
        return $this->hasMany(StockTransferPickLine::class);
    }

    /**
     * Pick and pack are ready when both stamps exist; the board gates the
     * send button on them for branches that run bins.
     */
    public function isPickPacked(): bool
    {
        return $this->picked_at !== null && $this->packed_at !== null;
    }

    // 🟢 NEW: Relationship for the user who approved the transfer
    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_id');
    }

    // 🟢 NEW: Relationship for the user who received the transfer
    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by_id');
    }

    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function assignedToUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to_user_id');
    }

    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function pickedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'picked_by_id');
    }

    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function packedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'packed_by_id');
    }

    /**
     * @return BelongsTo<\App\Models\Vehicle, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    protected static function booted(): void
    {
        // 1. READ ACCESS: Applies the custom dual-ID scope (source OR destination)
        static::addGlobalScope(new TransferScope);

        // 2. WRITE ACCESS: Forces restricted users to use their branch as the source
        static::creating(function ($model) {
            $user = Auth::user();

            // Only force the ID if the user is logged in AND does NOT have global access
            // 🛑 FIX: isGlobalUser() changed to the property access: is_global_user
            if ($user && ! $user->is_global_user) {
                // Set the source branch and the user ID for auditing
                $model->source_branch_id = $user->branch_id;
                $model->user_id = $user->id;
            }
            // Note: Global users must supply both source_branch_id and destination_branch_id via the request.
        });
    }

    /**
     * @return BelongsTo<\App\Models\Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
