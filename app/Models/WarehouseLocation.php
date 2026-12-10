<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * App\Models\WarehouseLocation
 *
 * A physical storage position inside a branch: a zone, an optional rack, or a
 * bin (the only kind that holds stock allocations). Racks are optional so
 * floor positions can be bins directly under a zone.
 *
 * @property int $id
 * @property int $branch_id
 * @property int|null $parent_id
 * @property string $kind
 * @property string $code
 * @property string|null $name
 * @property int|null $capacity
 * @property bool $is_quarantine
 * @property int $sort_order
 * @property bool $is_active
 */
class WarehouseLocation extends Model
{
    public const KIND_ZONE = 'zone';

    public const KIND_RACK = 'rack';

    public const KIND_BIN = 'bin';

    public const KINDS = [self::KIND_ZONE, self::KIND_RACK, self::KIND_BIN];

    protected $fillable = [
        'branch_id',
        'parent_id',
        'kind',
        'code',
        'name',
        'capacity',
        'is_quarantine',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'capacity' => 'integer',
        'is_quarantine' => 'boolean',
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id')->orderBy('kind')->orderBy('sort_order')->orderBy('code');
    }

    public function allocations(): HasMany
    {
        return $this->hasMany(StockLocationAllocation::class);
    }

    public function scopeBins(Builder $query): Builder
    {
        return $query->where('kind', self::KIND_BIN);
    }

    public function isBin(): bool
    {
        return $this->kind === self::KIND_BIN;
    }

    /**
     * Human path through the map, e.g. "A / R1 / B-01".
     */
    public function path(): string
    {
        $parts = [$this->code];
        $parent = $this->parent;
        $depth = 0;

        while ($parent && $depth++ < 10) {
            array_unshift($parts, $parent->code);
            $parent = $parent->parent;
        }

        return implode(' / ', $parts);
    }
}
