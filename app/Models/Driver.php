<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * App\Models\Driver
 *
 * A driver on the company payroll. Drivers have no login; the dispatcher
 * records assignments, fuel issues and anything else on their behalf.
 */
class Driver extends Model
{
    protected $fillable = [
        'name',
        'phone',
        'license_number',
        'is_active',
        'notes',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    public function assignments(): HasMany
    {
        return $this->hasMany(VehicleAssignment::class);
    }
}
