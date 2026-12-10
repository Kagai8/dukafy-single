<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Clamp the client-supplied page size so a crafted ?perPage=1000000 cannot
 * force the server to materialise an entire table into memory.
 */
class CapPerPage
{
    public const MAX = 200;

    public function handle(Request $request, Closure $next): Response
    {
        foreach (['perPage', 'per_page'] as $key) {
            $value = $request->query($key);

            if (! is_string($value) || ! is_numeric($value)) {
                continue;
            }

            $int = (int) $value;

            // -1 is the explicit "all rows" contract used by report exports.
            $request->query->set($key, $int === -1 ? -1 : min($int, self::MAX));
        }

        return $next($request);
    }
}
