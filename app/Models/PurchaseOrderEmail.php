<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * App\Models\PurchaseOrderEmail
 *
 * One attempt to email a purchase order to its supplier. Rows are kept as
 * evidence: status is `sent` or `failed`, and failures carry the reason.
 */
class PurchaseOrderEmail extends Model
{
    protected $fillable = [
        'purchase_order_id',
        'sent_to',
        'sent_by_id',
        'status',
        'provider_message_id',
        'error',
    ];

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function sentBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_id');
    }
}
