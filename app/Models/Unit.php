<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * App\Models\Unit
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string $code
 * @property string $slug
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\Unit> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Unit create(array $attributes = [])
 * @method static int destroy(mixed $ids)
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Unit extends Model
{
    public const SOLD_BY_COUNT = 'count';

    public const SOLD_BY_MEASURE = 'measure';

    protected $fillable = ['name', 'slug', 'code', 'sold_by'];

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }

    public function sellsByMeasure(): bool
    {
        return $this->sold_by === self::SOLD_BY_MEASURE;
    }

    /**
     * How the unit is sold, in words the product wizard can show as a hint.
     */
    public function soldByLabel(): string
    {
        if (! $this->sellsByMeasure()) {
            return 'Sold by count — whole pieces only.';
        }

        return in_array(strtolower((string) $this->code), ['l(s)', 'ml(s)'], true)
            ? 'Sold by volume — weights like 0.75 L are allowed.'
            : 'Sold by weight — weights like 0.75 kg are allowed.';
    }

    /**
     * Reasons this unit cannot be deleted, empty when it is safe.
     *
     * @return array<int, string>
     */
    public function getDeletionBlockers(): array
    {
        $productCount = Product::where('unit_id', $this->id)->count();

        return $productCount > 0
            ? ["{$productCount} product(s) use this unit."]
            : [];
    }
}
