<?php

use App\Http\Middleware\CapPerPage;
use App\Http\Middleware\EnsureModuleEnabled;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        // 🟢 1. REGISTER SPATIE ALIASES HERE
        $middleware->alias([
            'role' => RoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
            'module' => EnsureModuleEnabled::class,
        ]);

        // 🟢 2. Your existing settings...
        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);

        // Hosts that terminate TLS in front of the app (Render, Koyeb, Railway,
        // Fly) must be trusted or the app sees plain HTTP and proxy IPs. Set
        // TRUSTED_PROXIES=* on a PaaS; leave it unset when Apache faces the
        // internet directly, otherwise X-Forwarded-* headers can be spoofed.
        if ($proxies = env('TRUSTED_PROXIES')) {
            $middleware->trustProxies(at: $proxies);
        }

        $middleware->validateCsrfTokens(except: [
            'mpesa/*',
            'api/mpesa/*',
            'card/pesapal/ipn/*',
            'card/pesapal/return/*',
        ]);

        $middleware->web(append: [
            HandleAppearance::class,
            EnsureUserIsActive::class,
            CapPerPage::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
