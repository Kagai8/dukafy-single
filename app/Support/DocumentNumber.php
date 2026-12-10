<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Year-scoped, transaction-safe document numbers.
 *
 * A plain "count + 1" collides with soft-deleted rows and races under
 * concurrent checkouts. The advisory lock serialises writers per prefix
 * for the life of the surrounding transaction, and the MAX() read keeps
 * the counter monotonic even when earlier documents were deleted.
 */
class DocumentNumber
{
    public static function next(string $prefix, string $table, string $column, bool $withYear = true): string
    {
        $year = $withYear ? now()->year : null;
        $stem = $year ? "{$prefix}-{$year}" : $prefix;

        DB::select('SELECT pg_advisory_xact_lock(?)', [crc32('document-number:'.$stem)]);

        $last = DB::table($table)
            ->where($column, 'like', $stem.'-%')
            ->orderByDesc($column)
            ->value($column);

        $sequence = $last ? ((int) substr((string) $last, strrpos((string) $last, '-') + 1)) + 1 : 1;

        return $stem.'-'.str_pad((string) $sequence, 6, '0', STR_PAD_LEFT);
    }
}
