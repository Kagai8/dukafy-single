<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A loading bay at the store. Docks schedule vehicles; they never hold stock.
 */
class WarehouseDock extends Model
{
    protected $fillable = [
        'name',
        'capacity',
        'is_active',
        'sort_order',
        'notes',
    ];

    protected $casts = [
        'capacity' => 'integer',
        'is_active' => 'boolean',
        'sort_order' => 'integer',
    ];

    /**
     * @param  Builder<WarehouseDock>  $query
     */
    public function scopeActive(Builder $query): void
    {
        $query->where('is_active', true);
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(DockBooking::class, 'warehouse_dock_id');
    }
}
