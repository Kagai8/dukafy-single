<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;

/**
 * App\Models\Invoice
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property int $user_id
 * @property int $customer_id
 * @property string $invoice_number
 * @property Carbon $invoice_date
 * @property Carbon|null $due_date
 * @property float $sub_total
 * @property float $tax_amount
 * @property float $discount_amount
 * @property float $total_amount
 * @property float $paid_amount
 * @property string $status
 * @property string $payment_status
 * @property string|null $payment_arrangement
 * @property Carbon|null $voided_at
 * @property string|null $void_reason
 * @property string|null $notes
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property Carbon|null $deleted_at
 * @property int|null $void_requested_by
 * @property int|null $voided_by
 * @property Carbon|null $refunded_at
 * @property int|null $refunded_by
 * @property int|null $quotation_id
 * @property-read Customer|null $customer
 * @property-read Sale|null $sale
 * @property-read User|null $refunder
 * @property-read User|null $user
 * @property-read User|null $voidApprover
 * @property-read User|null $voidRequester
 * @property-read Collection<int, InvoiceItem> $items
 * @property-read Collection<int, Payment> $payments
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Invoice create(array $attributes = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> latest(?string $column = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereNotIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> withoutGlobalScopes(array $scopes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Invoice extends Model
{
    use LogsActivity;
    use SoftDeletes;

    protected $fillable = [
        // Context
        'user_id',
        'customer_id',
        'quotation_id',

        // Data
        'invoice_number',
        'invoice_date',
        'due_date',

        // Financials
        'sub_total',
        'tax_amount',
        'discount_amount',
        'total_amount',
        'paid_amount',

        // Status & Logic
        'status',               // draft, posted, void, refunded
        'payment_status',       // unpaid, partial, paid
        'payment_arrangement',  // full, partial

        // Void Logic
        'void_requested_by',
        'voided_by',
        'voided_at',
        'void_reason',

        // 🟢 Refund Logic (New Fields)
        'refunded_at',
        'refunded_by',

        'notes',
    ];

    protected $casts = [
        'invoice_date' => 'date',
        'due_date' => 'date',
        'voided_at' => 'datetime',
        'refunded_at' => 'datetime', // 🟢 Cast to datetime
        'sub_total' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'paid_amount' => 'decimal:2',
    ];

    protected static function booted()
    {
        static::creating(function ($model) {
            $user = Auth::user();
            if ($user) {
                if (empty($model->user_id)) {
                    $model->user_id = $user->id;
                }
            }
        });
    }

    // --- Relationships ---

    /**
     * @return HasMany<InvoiceItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(InvoiceItem::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function voidRequester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'void_requested_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function voidApprover(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voided_by');
    }

    // 🟢 Refund Relationship
    /**
     * @return BelongsTo<User, $this>
     */
    public function refunder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'refunded_by');
    }

    /**
     * @return MorphOne<Sale, $this>
     */
    public function sale(): MorphOne
    {
        return $this->morphOne(Sale::class, 'source');
    }

    /**
     * @return HasOne<Delivery, $this>
     */
    public function delivery(): HasOne
    {
        return $this->hasOne(Delivery::class);
    }
}
