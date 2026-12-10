<?php

namespace App\Models;

use App\Models\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One counting run over a bin, a zone or the whole branch.
 *
 * Lines hold the blind snapshot taken when the sheet was printed; posting
 * writes each difference through the stock ledger and stamps posted_at.
 */
class StockCountSession extends Model
{
    public const SCOPE_BIN = 'bin';

    public const SCOPE_ZONE = 'zone';

    public const SCOPE_PRODUCT = 'product';

    public const SCOPES = [self::SCOPE_BIN, self::SCOPE_ZONE, self::SCOPE_PRODUCT];

    public const STATUS_OPEN = 'open';

    public const STATUS_POSTED = 'posted';

    public const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'branch_id',
        'reference',
        'scope',
        'warehouse_location_id',
        'status',
        'created_by_id',
        'posted_by_id',
        'posted_at',
        'notes',
    ];

    protected $casts = [
        'posted_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::addGlobalScope(new BranchScope);

        static::creating(function (StockCountSession $session) {
            $session->reference ??= static::nextReference();
        });
    }

    /**
     * Next free count reference for the year, ignoring branch scope so two
     * branches counting at once cannot be handed the same sheet number.
     */
    public static function nextReference(?string $year = null): string
    {
        $year ??= date('Y');
        $prefix = 'CNT-'.$year.'-';

        $highest = static::withoutGlobalScopes()
            ->where('reference', 'like', $prefix.'%')
            ->pluck('reference')
            ->map(fn (string $reference) => (int) substr($reference, strlen($prefix)))
            ->max() ?? 0;

        return $prefix.str_pad((string) ($highest + 1), 5, '0', STR_PAD_LEFT);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(WarehouseLocation::class, 'warehouse_location_id');
    }

    public function lines(): HasMany
    {
        return $this->hasMany(StockCountLine::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function postedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'posted_by_id');
    }
}
