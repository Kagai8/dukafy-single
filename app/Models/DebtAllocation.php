<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DebtAllocation extends Model
{
    protected $fillable = [
        'debt_repayment_id',
        'customer_debt_id',
        'amount',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
    ];

    public function repayment(): BelongsTo
    {
        return $this->belongsTo(DebtRepayment::class, 'debt_repayment_id');
    }

    public function debt(): BelongsTo
    {
        return $this->belongsTo(CustomerDebt::class, 'customer_debt_id');
    }
}
