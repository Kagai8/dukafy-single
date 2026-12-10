<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockLot extends Model
{
    protected $fillable = [
        'product_id',
        'branch_id',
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

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
