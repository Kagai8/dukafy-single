<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Notifications\SystemAlert;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Foundation\Validation\ValidatesRequests; // 🟢 Import this
use Illuminate\Routing\Controller as BaseController;
use Illuminate\Support\Facades\Notification; // 🟢 Import this

class Controller extends BaseController
{
    use AuthorizesRequests, ValidatesRequests;

    /**
     * Send a notification to every active user holding a permission, so shops
     * can route requests to whoever carries the approval ability. When a branch
     * is given, only holders who can see that branch are notified.
     */
    protected function notifyPermissionHolders(string $permission, string $title, string $message, ?string $actionUrl = null, ?int $branchId = null)
    {
        $recipients = User::permission($permission)->where('is_active', true)->get();

        if ($branchId !== null) {
            $recipients = $recipients->filter(
                fn (User $user) => $user->isGlobal() || (int) $user->branch_id === $branchId
            );
        }

        if ($recipients->isEmpty()) {
            return;
        }

        Notification::send($recipients, new SystemAlert($title, $message, $actionUrl));
    }

    /**
     * Send a notification to everyone in a specific branch (plus Super Admins).
     */
    protected function notifyBranch($branchId, $title, $message, $actionUrl = null)
    {
        // 1. Find staff in that branch
        $branchUsers = User::where('branch_id', $branchId)->where('is_active', true)->get();

        // 2. Find Super Admins (Global view)
        // 🟢 FIX: Use 'whereHas' instead of 'role()' to avoid the conflict
        $admins = User::whereHas('roles', function ($q) {
            $q->where('name', 'super-administrator');
        })->get();

        // 3. Combine them (unique users only)
        $recipients = $branchUsers->merge($admins)->unique('id');

        // 4. Send!
        if ($recipients->count() > 0) {
            Notification::send($recipients, new SystemAlert($title, $message, $actionUrl));
        }
    }
}
