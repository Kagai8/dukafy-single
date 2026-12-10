<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * App\Models\NewStockEntry
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property int $product_id
 * @property int $supplier_id
 * @property float $quantity_received
 * @property string|null $invoice_number
 * @property int $quantity_transferred
 * @property string $status
 * @property int|null $user_id
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Product|null $product
 * @property-read Supplier|null $supplier
 * @property-read User|null $user
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static int count(string $columns = '*')
 * @method static \App\Models\NewStockEntry create(array $attributes = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> withoutGlobalScopes(array $scopes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class NewStockEntry extends Model
{
    use HasFactory;

    // The name of the table in the database
    protected $table = 'new_stock_entries';

    // Fields that can be mass assigned
    protected $casts = [
        'quantity_received' => 'float',
        'quantity_transferred' => 'float',
    ];

    protected $fillable = [
        'product_id',
        'supplier_id',
        'quantity_received',
        'invoice_number',
        'quantity_transferred',
        'status',
        'user_id',
    ];

    // Status constants for clarity
    public const STATUS_PENDING = 'pending';

    public const STATUS_PARTIALLY_SENT = 'partially_sent';

    public const STATUS_COMPLETED = 'completed';

    // --- Relationships ---

    /**
     * @return BelongsTo<Product, $this>
     */
    /**
     * Get the product associated with the new stock entry.
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /**
     * @return BelongsTo<Supplier, $this>
     */
    /**
     * Get the supplier who provided the goods.
     */
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    /**
     * Get the user who recorded the entry.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    // --- Accessors/Calculations (Flow Logic) ---

    /**
     * Calculate the quantity available for transfer.
     */
    public function getAvailableToTransferAttribute(): int
    {
        return $this->quantity_received - $this->quantity_transferred;
    }
}
