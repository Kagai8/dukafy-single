<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockLot extends Model
{
    protected $fillable = [
        'product_id',
        'received_at',
        'quantity_received',
        'quantity_remaining',
        'movement_type',
        'source_type',
        'source_id',
        'is_opening',
        'batch_no',
        'expiry_date',
    ];

    protected function casts(): array
    {
        return [
            'received_at' => 'datetime',
            'quantity_received' => 'float',
            'quantity_remaining' => 'float',
            'is_opening' => 'boolean',
            'expiry_date' => 'date',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
