<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupplierDeliveryScheduleItem extends Model
{
    protected $fillable = [
        'supplier_delivery_schedule_id',
        'product_id',
        'quantity',
        'unit_cost',
    ];

    protected $casts = [
        'quantity' => 'float',
        'unit_cost' => 'decimal:2',
    ];

    public function schedule(): BelongsTo
    {
        return $this->belongsTo(SupplierDeliverySchedule::class, 'supplier_delivery_schedule_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
