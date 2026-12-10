<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property string $reference
 * @property int $branch_id
 * @property int $expense_category_id
 * @property int|null $user_id
 * @property \Illuminate\Support\Carbon $expense_date
 * @property string|null $payee
 * @property string $payment_method
 * @property string|null $payment_reference
 * @property float $amount
 * @property string|null $notes
 */
class Expense extends Model
{
    use LogsActivity;
    use SoftDeletes;

    public const METHODS = ['cash', 'mpesa', 'card', 'bank_transfer', 'other'];

    /** System records that post their own spend into the register. */
    public const SOURCE_LABELS = [
        'fuel_entry' => 'Fleet fuel log',
        'purchase_order' => 'Purchase order',
        'stock_transfer' => 'Stock transfer',
    ];

    protected $fillable = [
        'reference',
        'branch_id',
        'expense_category_id',
        'user_id',
        'expense_date',
        'payee',
        'payment_method',
        'payment_reference',
        'amount',
        'notes',
        'source_type',
        'source_id',
    ];

    protected $casts = [
        'expense_date' => 'date',
        'amount' => 'decimal:2',
    ];

    protected $appends = ['is_auto', 'source_label'];

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);

        static::creating(function (self $expense) {
            $user = Auth::user();

            if ($user) {
                if (empty($expense->branch_id) && ! $user->isGlobal()) {
                    $expense->branch_id = $user->branch_id;
                }

                if (empty($expense->user_id)) {
                    $expense->user_id = $user->id;
                }
            }

            if (empty($expense->reference)) {
                $expense->reference = static::nextReference();
            }
        });
    }

    public static function nextReference(): string
    {
        do {
            $reference = 'EXP-'.now()->format('ymd').'-'.strtoupper(Str::random(5));
        } while (static::withTrashed()->where('reference', $reference)->exists());

        return $reference;
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(ExpenseCategory::class, 'expense_category_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function isAuto(): bool
    {
        return $this->source_type !== null;
    }

    public function sourceLabel(): ?string
    {
        return $this->source_type
            ? (self::SOURCE_LABELS[$this->source_type] ?? 'System record')
            : null;
    }

    public function getIsAutoAttribute(): bool
    {
        return $this->isAuto();
    }

    public function getSourceLabelAttribute(): ?string
    {
        return $this->sourceLabel();
    }
}
