<?php

namespace App\Http\Middleware;

use App\Models\CompanySetting;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Hides a switched-off catalogue module at the route level, not just in the
 * sidebar, so a bookmarked URL cannot open a module the business disabled.
 */
class EnsureModuleEnabled
{
    public function handle(Request $request, Closure $next, string $module): Response
    {
        abort_unless(CompanySetting::moduleOn($module), 404);

        return $next($request);
    }
}
