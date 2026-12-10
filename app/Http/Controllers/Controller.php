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
     * Send a notification to every active user holding a permission.
     */
    protected function notifyPermissionHolders(string $permission, string $title, string $message, ?string $actionUrl = null): void
    {
        $recipients = User::permission($permission)->where('is_active', true)->get();

        if ($recipients->isEmpty()) {
            return;
        }

        Notification::send($recipients, new SystemAlert($title, $message, $actionUrl));
    }

    /**
     * Send a notification to everyone on the store's staff (active users).
     */
    protected function notifyAllStaff(string $title, string $message, ?string $actionUrl = null): void
    {
        $recipients = User::where('is_active', true)->get();

        if ($recipients->isEmpty()) {
            return;
        }

        Notification::send($recipients, new SystemAlert($title, $message, $actionUrl));
    }
}
