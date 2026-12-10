<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class PaymentAttempt extends Model
{
    protected $fillable = [
        'branch_id',
        'branch_payment_setting_id',
        'method',
        'provider',
        'amount',
        'currency',
        'status',
        'reference',
        'phone',
        'checkout_request_id',
        'merchant_request_id',
        'payable_type',
        'payable_id',
        'request_payload',
        'response_payload',
        'result_desc',
        'claimed_at',
        'user_id',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'request_payload' => 'array',
        'response_payload' => 'array',
        'claimed_at' => 'datetime',
    ];

    public function setting(): BelongsTo
    {
        return $this->belongsTo(BranchPaymentSetting::class, 'branch_payment_setting_id');
    }

    public function payable(): MorphTo
    {
        return $this->morphTo();
    }
}
