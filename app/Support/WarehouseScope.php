<?php

namespace App\Support;

use App\Models\CompanySetting;
use App\Models\User;

/**
 * Decides whether the warehousing board is available to a user. The user opts
 * in with their `warehouse_console` flag, and it only takes effect when the
 * warehousing module is switched on.
 */
class WarehouseScope
{
    /** Permissions that open /warehousing (mirrors routes/web.php). */
    public const BOARD_PERMISSIONS = [
        'access-general-stock',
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

        return CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING);
    }
}
