<?php

namespace App\Models;

use App\Support\BinAllocations;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * App\Models\Stock
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property int $product_id
 * @property float $current_stock
 * @property float $reorder_level
 * @property float $reorder_quantity
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Product|null $product
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Stock create(array $attributes = [])
 * @method static \App\Models\Stock firstOrCreate(array $attributes = [], array $values = [])
 * @method static \App\Models\Stock firstOrNew(array $attributes = [], array $values = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> join(string $table, string $first, ?string $operator = null, ?string $second = null, string $type = 'inner', bool $where = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> select(mixed $columns = ['*'])
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereColumn(string|array $first, ?string $operator = null, ?string $second = null, ?string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> withoutGlobalScopes(array $scopes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Stock extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'current_stock',
        'opening_stock',
        'reorder_level',
        'reorder_quantity',
    ];

    protected $casts = [
        'current_stock' => 'float',
        'opening_stock' => 'float',
        'reorder_level' => 'float',
        'reorder_quantity' => 'float',
    ];

    // Relationships

    /**
     * @return BelongsTo<Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    // Helper: Checks if the stock level is below the defined reorder threshold
    public function needsReorder(): bool
    {
        return $this->current_stock <= $this->reorder_level && $this->reorder_level > 0;
    }

    protected static function booted(): void
    {
        // BIN CONSISTENCY: whatever flow moved the stock (sale, adjustment),
        // allocations may never hold more than the new total.
        static::updated(function (Stock $stock) {
            if ($stock->wasChanged('current_stock')) {
                BinAllocations::reconcile($stock);
            }
        });
    }
}
