<?php

namespace App\Http\Middleware;

use App\Models\Branch;
use App\Models\BranchPaymentSetting;
use App\Models\CompanySetting;
use App\Support\WarehouseScope;
use Illuminate\Foundation\Inspiring;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    protected function warehousingEntitled(Request $request): bool
    {
        $user = $request->user();

        if (! $user) {
            return false;
        }

        if (! CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING)) {
            return false;
        }

        $query = Branch::query()
            ->where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE);

        if (! $user->isGlobal()) {
            $query->whereKey($user->branch_id ?? 0);
        }

        return $query->exists();
    }

    /**
     * Which methods this branch has switched on, plus the card capture mode.
     * Every payment sheet reads this, so a toggle in Payment Settings takes
     * effect everywhere without a redeploy.
     *
     * @return array<string, mixed>
     */
    protected function paymentMethods(Request $request): array
    {
        $user = $request->user();

        if (! $user || ! $user->branch_id) {
            return [
                'methods' => ['cash', 'card', 'mpesa', 'bank_transfer', 'credit_limit'],
                'card_mode' => 'simulated',
                'card_gateway' => null,
                'card_terminal' => null,
                'mpesa_type' => null,
            ];
        }

        $settings = BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->get()
            ->keyBy('method');

        $cash = $settings->get('cash');
        $card = $settings->get('card');
        $mpesa = $settings->get('mpesa');

        $methods = [];
        if (! $cash || $cash->is_active) {
            $methods[] = 'cash';
        }
        if ($card?->is_active) {
            $methods[] = 'card';
        }
        if ($mpesa?->is_active) {
            $methods[] = 'mpesa';
        }

        return [
            'methods' => $methods,
            'card_mode' => $card?->configValue('auth_mode', 'simulated') ?? 'simulated',
            'card_gateway' => $card?->isPesapal()
                ? 'pesapal'
                : ($card?->isEcr() ? 'ecr' : null),
            'card_terminal' => $card?->isEcr() ? [
                'bridge_url' => $card->configValue('bridge_url'),
                'bank_name' => $card->configValue('bank_name'),
                'terminal_id' => $card->configValue('terminal_id'),
                'auth_mode' => $card->configValue('auth_mode', 'simulated'),
            ] : null,
            'mpesa_type' => $mpesa?->type,
            'mpesa_shortcode' => $mpesa?->business_number,
        ];
    }

    public function share(Request $request): array
    {
        [$message, $author] = str(Inspiring::quotes()->random())->explode('-');

        $user = $request->user();

        return [
            ...parent::share($request),
            // 🟢 ADD THIS SECTION: The Bridge for Messages
            // Controllers flash under either key; read both so no success or
            // error message is silently dropped on its way to the UI.
            'flash' => [
                'success' => fn () => $request->session()->get('success')
                    ?? $request->session()->get('flash.success'),
                'error' => fn () => $request->session()->get('error')
                    ?? $request->session()->get('flash.error'),
                'warning' => fn () => $request->session()->get('warning')
                    ?? $request->session()->get('flash.warning'),
                'receipt_data' => fn () => $request->session()->get('receipt_data'),
                'putaway' => fn () => $request->session()->get('putaway'),
                'import_errors' => fn () => $request->session()->get('import_errors'),
            ],
            'name' => config('app.name'),
            'branding' => [
                'product_name' => config('branding.product_name'),
            ],
            'quote' => ['message' => trim($message), 'author' => trim($author)],
            'csrf_token' => csrf_token(),
            'auth' => [
                'user' => $request->user(),
                // Eager load roles to ensure they are available
                'roles' => fn () => $request->user()?->loadMissing('roles')->roles->pluck('name'),
                'permissions' => $request->user()
                                ? $request->user()->getAllPermissions()->pluck('name')->toArray()
                                : [],
            ],
            // 🟢 ADD THIS BLOCK: Now notifications are available on EVERY page load
            'notifications' => $user ? $user->notifications()
                ->latest()
                ->take(10) // Limit to 10 to keep pages fast
                ->get()
                ->map(function ($n) {
                    return [
                        'id' => $n->id,
                        'title' => $n->data['title'] ?? 'System Alert',
                        'message' => $n->data['message'] ?? '',
                        'time' => $n->created_at->diffForHumans(),
                        'read' => ! is_null($n->read_at),
                        'action_url' => $n->data['action_url'] ?? null,
                    ];
                }) : [],
            'inventoryConfig' => $request->user() ? [
                'userContext' => [
                    'branch_id' => $request->user()->branch_id,
                    'branch_name' => $request->user()->loadMissing('branch')->branch?->name,
                    'branch_address' => $request->user()->loadMissing('branch')->branch?->address,

                    // 🟢 THE FIX: Check the ROLE for the access flag
                    'is_global_user' => $request->user()->isGlobal(),
                    'roles' => $request->user()->roles->pluck('name'),
                ],
            ] : ['userContext' => null],
            'supportEmail' => config('mail.from.address'),
            'catalogue' => [
                'products' => fn () => CompanySetting::moduleOn(CompanySetting::MODULE_PRODUCTS),
                'services' => fn () => CompanySetting::moduleOn(CompanySetting::MODULE_SERVICES),
                'recipes' => fn () => CompanySetting::moduleOn(CompanySetting::MODULE_RECIPES),
            ],
            'warehousing' => [
                'enabled' => fn () => CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING),
                'entitled' => fn () => $this->warehousingEntitled($request),
                'pack_only' => fn () => WarehouseScope::packOnlyFor($request->user()),
            ],
            'weighedSales' => [
                'enabled' => fn () => CompanySetting::moduleOn(CompanySetting::MODULE_WEIGHED_SALES),
                'scale' => fn () => CompanySetting::scaleSettings(),
            ],
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
            'paymentMethods' => fn () => $this->paymentMethods($request),
            'appearanceSettings' => function () {
                $brand = CompanySetting::active();

                return [
                    'palette' => $brand?->palette,
                    'radius' => $brand?->corner_radius ?? 50,
                    'density' => $brand?->density ?? 'comfortable',
                    'sidebar' => $brand?->sidebar_style ?? 'expanded',
                ];
            },
        ];
    }
}
