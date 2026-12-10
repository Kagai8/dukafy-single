<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockValueSnapshot extends Model
{
    protected $fillable = [
        'snapshot_date',
        'branch_id',
        'total_quantity',
        'total_value',
    ];

    protected $casts = [
        'snapshot_date' => 'date',
        'total_quantity' => 'decimal:3',
        'total_value' => 'decimal:2',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
