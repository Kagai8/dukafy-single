<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SupplierBill extends Model
{
    public const STATUS_UNPAID = 'unpaid';

    public const STATUS_PARTIAL = 'partial';

    public const STATUS_PAID = 'paid';

    protected $fillable = [
        'branch_id',
        'supplier_id',
        'user_id',
        'reference',
        'bill_date',
        'due_date',
        'amount',
        'paid_amount',
        'status',
        'notes',
    ];

    protected $casts = [
        'bill_date' => 'date',
        'due_date' => 'date',
        'amount' => 'decimal:2',
        'paid_amount' => 'decimal:2',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(SupplierBillPayment::class);
    }

    public function balance(): float
    {
        return round((float) $this->amount - (float) $this->paid_amount, 2);
    }

    /**
     * Recompute paid_amount/status from the payment rows.
     */
    public function recalculate(): self
    {
        $paid = round((float) $this->payments()->sum('amount'), 2);
        $amount = round((float) $this->amount, 2);

        $this->paid_amount = $paid;
        $this->status = $paid <= 0
            ? self::STATUS_UNPAID
            : ($paid + 0.009 >= $amount ? self::STATUS_PAID : self::STATUS_PARTIAL);
        $this->save();

        return $this;
    }
}
