<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\CompanySetting;
use App\Models\User;

/**
 * Decides whether the warehousing board replaces the standalone transfer
 * screens for a user. The user opts in with their `warehouse_console` flag, and
 * it only takes effect when the board is actually reachable: they hold a board
 * permission and at least one branch in their scope runs a warehouse pack.
 */
class WarehouseScope
{
    /** Permissions that open /warehousing (mirrors routes/web.php). */
    public const BOARD_PERMISSIONS = [
        'access-general-stock',
        'access-stock-transfers',
        'access-purchase-orders',
        'access-supplier-returns',
        'access-warehousing',
        'access-cycle-counts',
        'access-docks',
        'access-tasks',
        'book-dock-slots',
        'manage-docks',
        'manage-tasks',
        'perform-tasks',
    ];

    public static function packOnlyFor(?User $user): bool
    {
        if (! $user || ! $user->warehouse_console) {
            return false;
        }

        if (! CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING)) {
            return false;
        }

        $query = Branch::query()
            ->where('is_active', true)
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE);

        if (! $user->isGlobal()) {
            $query->whereKey($user->branch_id ?? 0);
        }

        return $query->exists();
    }

    public static function replacesTransferScreens(?User $user): bool
    {
        return $user !== null
            && $user->canAny(self::BOARD_PERMISSIONS)
            && self::packOnlyFor($user);
    }
}
