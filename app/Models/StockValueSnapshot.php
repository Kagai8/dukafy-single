<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class StockValueSnapshot extends Model
{
    protected $fillable = [
        'snapshot_date',
        'total_quantity',
        'total_value',
    ];

    protected $casts = [
        'snapshot_date' => 'date',
        'total_quantity' => 'decimal:3',
        'total_value' => 'decimal:2',
    ];
}
