<?php

namespace App\Http\Controllers;

use App\Models\BranchDrawerSetting;
use App\Models\BranchPaymentSetting;
use App\Support\PesapalGateway;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class BranchPaymentSettingController extends Controller
{
    /**
     * Display this branch's payment methods. Secrets never leave the server.
     */
    public function index()
    {
        $user = Auth::user();

        $settings = BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->orderByRaw("CASE method WHEN 'cash' THEN 0 WHEN 'card' THEN 1 WHEN 'mpesa' THEN 2 ELSE 3 END")
            ->get()
            ->map(fn (BranchPaymentSetting $setting) => $this->present($setting));

        $drawer = BranchDrawerSetting::query()
            ->where('branch_id', $user->branch_id)
            ->first();

        return Inertia::render('payment-settings/index', [
            'settings' => $settings,
            'drawer' => $drawer?->toClientArray() ?? [
                'enabled' => false,
                'trigger' => 'all',
                'bridge_url' => 'http://127.0.0.1:17890',
                'transport' => 'simulator',
                'device' => null,
                'baud' => 9600,
                'secret_set' => false,
                'last_tested_at' => null,
                'last_test_status' => null,
            ],
            'branch' => [
                'id' => $user->branch_id,
                'name' => $user->branch->name ?? 'This branch',
            ],
        ]);
    }

    /**
     * Create or update this branch's configuration for one method.
     */
    public function store(Request $request)
    {
        $user = Auth::user();

        $existing = BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->where('method', $request->input('method'))
            ->first();

        $validated = $this->validated($request, creating: ! $existing);

        $keepsSecrets = $validated['method'] === 'mpesa'
            || ($validated['method'] === 'card' && $validated['provider'] === 'pesapal');

        if ($existing && $keepsSecrets) {
            foreach (['consumer_key', 'consumer_secret', 'passkey'] as $key) {
                if (empty($validated[$key])) {
                    $validated[$key] = $existing->getCredential($key);
                }
            }
        }

        $attributes = $this->attributes($validated, $existing?->credentials ?? []);

        $setting = BranchPaymentSetting::updateOrCreate(
            ['branch_id' => $user->branch_id, 'method' => $validated['method']],
            $attributes,
        );

        $message = $this->methodLabel($setting->method).' settings saved.';

        if ($setting->method === 'mpesa') {
            $message .= ' Callback URL: '.$setting->callbackUrl();
        }

        if ($setting->isPesapal()) {
            $message .= ' Notifications: '.$setting->cardIpnUrl();
        }

        if ($setting->isEcr()) {
            $message .= ' Terminal bridge: '.$setting->configValue('bridge_url').'.';
        }

        return back()->with('success', $message);
    }

    public function update(Request $request, int $id)
    {
        $setting = $this->scopedSetting($id);

        $validated = $this->validated($request, creating: false);

        // A blank secret means "keep the stored one"; never wipe it by accident.
        $mergedCreds = $setting->credentials;
        foreach (['consumer_key', 'consumer_secret', 'passkey'] as $key) {
            if (! empty($validated[$key])) {
                $mergedCreds[$key] = $validated[$key];
            }
        }

        $setting->update($this->attributes($validated, $mergedCreds));

        $message = $this->methodLabel($setting->method).' settings updated.';

        if ($setting->isPesapal()) {
            $message .= ' Notifications: '.$setting->cardIpnUrl();
        }

        if ($setting->isEcr()) {
            $message .= ' Terminal bridge: '.$setting->configValue('bridge_url').'.';
        }

        return back()->with('success', $message);
    }

    /**
     * Prove the configuration works before the counter relies on it.
     */
    public function test(int $id)
    {
        $setting = $this->scopedSetting($id);

        [$ok, $message] = match ($setting->method) {
            'cash' => [true, 'Cash is always available at the till.'],
            'card' => $this->testCard($setting),
            'mpesa' => $this->testMpesa($setting),
            default => [false, 'Unknown payment method.'],
        };

        $setting->update([
            'last_tested_at' => now(),
            'last_test_status' => $ok ? 'ok' : 'failed',
        ]);

        return back()->with($ok ? 'success' : 'error', $message);
    }

    /**
     * Give the setting a fresh callback address (no redeploy needed).
     */
    public function rotateWebhook(int $id)
    {
        $setting = $this->scopedSetting($id);

        if ($setting->method !== 'mpesa' && ! $setting->isPesapal()) {
            return back()->with('error', 'Only M-Pesa and Pesapal card use a callback URL.');
        }

        $setting->update(['webhook_token' => Str::random(48)]);

        $url = $setting->isPesapal() ? $setting->cardIpnUrl() : $setting->callbackUrl();

        return back()->with('success', 'New notification URL: '.$url);
    }

    /**
     * Turn a method on or off at the counter without opening the form.
     */
    public function toggleActive(int $id)
    {
        $setting = $this->scopedSetting($id);
        $next = ! $setting->is_active;

        if ($next && $setting->method === 'mpesa') {
            $creds = $setting->credentials;
            if (empty($creds['consumer_key']) || empty($creds['consumer_secret']) || empty($creds['passkey']) || ! $setting->business_number) {
                return back()->with('error', 'Finish the M-Pesa details before turning it on.');
            }
        }

        if ($next && $setting->isPesapal()) {
            $creds = $setting->credentials;
            if (empty($creds['consumer_key']) || empty($creds['consumer_secret'])) {
                return back()->with('error', 'Finish the Pesapal key and secret before turning card payments on.');
            }
        }

        if ($next && $setting->isEcr() && ! $setting->configValue('bridge_url')) {
            return back()->with('error', 'Add the ECR bridge URL before turning card payments on.');
        }

        $setting->update(['is_active' => $next]);

        return back()->with(
            'success',
            $this->methodLabel($setting->method).' is now '.($next ? 'available' : 'hidden').' at the counter.'
        );
    }

    public function destroy(int $id)
    {
        $this->scopedSetting($id)->delete();

        return back()->with('success', 'Payment method removed.');
    }

    private function scopedSetting(int $id): BranchPaymentSetting
    {
        return BranchPaymentSetting::where('branch_id', Auth::user()->branch_id)
            ->whereKey($id)
            ->firstOrFail();
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request, bool $creating): array
    {
        $method = $request->input('method');

        $rules = [
            'method' => 'required|in:cash,card,mpesa',
            'is_active' => 'boolean',
            'environment' => 'nullable|in:sandbox,production',
            'provider' => 'nullable|string|max:40',
        ];

        if ($method === 'mpesa') {
            $rules += [
                'type' => 'required|in:paybill,till',
                'business_number' => 'required|string|max:20',
                'account_number' => 'required_if:type,paybill|nullable|string|max:40',
                'consumer_key' => ($creating ? 'required' : 'nullable').'|string|max:255',
                'consumer_secret' => ($creating ? 'required' : 'nullable').'|string|max:255',
                'passkey' => ($creating ? 'required' : 'nullable').'|string|max:255',
                'callback_url' => 'nullable|url|max:255',
            ];
        }

        if ($method === 'card') {
            $rules += [
                'provider' => 'required|in:card,pesapal,ecr',
                'bank_name' => 'nullable|string|max:80',
                'terminal_id' => 'nullable|string|max:80',
                'auth_mode' => 'nullable|in:simulated,live',
                'bridge_url' => 'required_if:provider,ecr|nullable|url:http,https|max:255',
                'consumer_key' => ($creating ? 'required_if:provider,pesapal' : 'nullable').'|string|max:255',
                'consumer_secret' => ($creating ? 'required_if:provider,pesapal' : 'nullable').'|string|max:255',
            ];
        }

        $validated = $request->validate($rules);

        if ($method === 'mpesa') {
            $type = $validated['type'];
            if (($validated['callback_url'] ?? null) && ! str_starts_with($validated['callback_url'], 'https://')) {
                throw ValidationException::withMessages([
                    'callback_url' => 'Safaricom only calls back over public HTTPS.',
                ]);
            }
            $validated['provider'] = 'mpesa';
            $validated['environment'] = $validated['environment'] ?? 'sandbox';
            $validated['account_number'] = $type === 'till' ? null : ($validated['account_number'] ?? null);
        }

        if ($method === 'card') {
            $validated['provider'] = $validated['provider'] ?? 'card';
            $validated['environment'] = $validated['environment'] ?? 'sandbox';
            $validated['type'] = null;
            $validated['business_number'] = null;
            $validated['account_number'] = null;

            if ($validated['provider'] === 'pesapal') {
                $validated['auth_mode'] = 'live';
            } else {
                $validated['auth_mode'] = $validated['auth_mode'] ?? 'simulated';

                if ($validated['provider'] === 'ecr') {
                    $validated['bridge_url'] = rtrim(trim((string) ($validated['bridge_url'] ?? '')), '/');

                    if ($validated['bridge_url'] === '') {
                        throw ValidationException::withMessages([
                            'bridge_url' => 'The ECR bridge URL is required, for example http://127.0.0.1:17890.',
                        ]);
                    }
                }

                if ($validated['auth_mode'] === 'live' && empty($validated['terminal_id'])) {
                    throw ValidationException::withMessages([
                        'terminal_id' => 'Live card mode needs a terminal ID from the bank.',
                    ]);
                }
            }
        }

        if ($method === 'cash') {
            $validated['provider'] = 'cash';
            $validated['environment'] = 'live';
            $validated['type'] = null;
            $validated['business_number'] = null;
            $validated['account_number'] = null;
        }

        return $validated;
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $credentials
     * @return array<string, mixed>
     */
    private function attributes(array $validated, array $credentials): array
    {
        $config = [];

        if ($validated['method'] === 'mpesa') {
            $config['callback_url'] = $validated['callback_url'] ?? null;
            $credentials = array_filter([
                'consumer_key' => $validated['consumer_key'] ?? ($credentials['consumer_key'] ?? null),
                'consumer_secret' => $validated['consumer_secret'] ?? ($credentials['consumer_secret'] ?? null),
                'passkey' => $validated['passkey'] ?? ($credentials['passkey'] ?? null),
            ]);
        }

        if ($validated['method'] === 'card') {
            if (($validated['provider'] ?? 'card') === 'pesapal') {
                $config = ['auth_mode' => 'live'];
                $credentials = array_filter([
                    'consumer_key' => $validated['consumer_key'] ?? ($credentials['consumer_key'] ?? null),
                    'consumer_secret' => $validated['consumer_secret'] ?? ($credentials['consumer_secret'] ?? null),
                ]);
            } else {
                $config = [
                    'bank_name' => $validated['bank_name'] ?? null,
                    'terminal_id' => $validated['terminal_id'] ?? null,
                    'auth_mode' => $validated['auth_mode'] ?? 'simulated',
                ];

                if (($validated['provider'] ?? 'card') === 'ecr') {
                    $config['bridge_url'] = $validated['bridge_url'] ?? null;
                }

                $credentials = [];
            }
        }

        if ($validated['method'] === 'cash') {
            $credentials = [];
        }

        return [
            'provider' => $validated['provider'],
            'type' => $validated['type'] ?? null,
            'environment' => $validated['environment'] ?? 'sandbox',
            'business_number' => $validated['business_number'] ?? null,
            'account_number' => $validated['account_number'] ?? null,
            'config' => $config,
            'credentials' => $credentials,
            'is_active' => (bool) ($validated['is_active'] ?? true),
        ];
    }

    /**
     * @return array{0: bool, 1: string}
     */
    private function testMpesa(BranchPaymentSetting $setting): array
    {
        $key = $setting->getCredential('consumer_key');
        $secret = $setting->getCredential('consumer_secret');

        if (! $key || ! $secret || ! $setting->getCredential('passkey')) {
            return [false, 'M-Pesa needs a consumer key, secret and passkey before testing.'];
        }

        try {
            $response = Http::timeout(15)
                ->withBasicAuth($key, $secret)
                ->get($setting->mpesaBaseUrl().'/oauth/v1/generate?grant_type=client_credentials');

            if ($response->successful() && $response->json('access_token')) {
                $message = 'Daraja '.$setting->environment.' login succeeded.';

                if ($problem = $setting->callbackProblem()) {
                    if ($setting->environment === 'sandbox') {
                        return [true, $message.' Sandbox callback '.$problem
                            .'; the till confirms by querying Safaricom directly, so no public URL is needed.'];
                    }

                    return [true, $message.' But the callback URL '.$problem
                        .', so STK requests will be rejected until a public HTTPS URL is set.'];
                }

                return [true, $message.' Callback: '.$setting->callbackUrl()];
            }

            return [false, 'Daraja rejected the credentials: '.($response->json('errorMessage') ?? 'HTTP '.$response->status())];
        } catch (\Throwable $e) {
            return [false, 'Could not reach Daraja: '.$e->getMessage()];
        }
    }

    /**
     * Pesapal is verified live; a manual terminal verifies the captured
     * approval fields; an ECR bridge can only be exercised from the till,
     * because the shop network is not reachable from the server.
     *
     * @return array{0: bool, 1: string}
     */
    private function testCard(BranchPaymentSetting $setting): array
    {
        if ($setting->isPesapal()) {
            $token = PesapalGateway::token($setting);

            if (! $token) {
                return [false, 'Pesapal rejected the consumer key and secret. Check them and try again.'];
            }

            if (! PesapalGateway::ipnId($setting)) {
                return [true, 'Pesapal '.$setting->environment.' login succeeded, but the notification URL was not registered. Card payments still confirm automatically by status check.'];
            }

            return [true, 'Pesapal '.$setting->environment.' login succeeded. Notifications: '.$setting->cardIpnUrl()];
        }

        if ($setting->isEcr()) {
            $bridgeUrl = $setting->configValue('bridge_url');
            $mode = $setting->configValue('auth_mode', 'simulated');

            if (! $bridgeUrl) {
                return [false, 'Add the ECR bridge URL so the till can reach the terminal.'];
            }

            if ($mode === 'live' && ! $setting->configValue('terminal_id')) {
                return [false, 'Live ECR mode needs a terminal ID from the bank.'];
            }

            return [true, 'ECR bridge saved at '.$bridgeUrl.' ('.($mode === 'live' ? 'live' : 'simulated').'). '
                .'Run a test charge from the till: this server cannot reach the shop network.'];
        }

        $mode = $setting->configValue('auth_mode', 'simulated');

        if ($mode === 'live' && ! $setting->configValue('terminal_id')) {
            return [false, 'Live card mode needs a terminal ID from the bank.'];
        }

        $label = $setting->provider === 'card' ? 'Card' : $setting->provider;

        return [true, $label.' terminal ready ('.($mode === 'live' ? 'live' : 'simulated').'). '
            .'The till will ask for the approval code and last four digits.'];
    }

    private function methodLabel(string $method): string
    {
        return match ($method) {
            'cash' => 'Cash',
            'card' => 'Card',
            'mpesa' => 'M-Pesa',
            default => ucfirst($method),
        };
    }

    /**
     * @return array<string, mixed>
     */
    private function present(BranchPaymentSetting $setting): array
    {
        $data = $setting->toClientArray();
        $credentials = $setting->credentials;

        return $data + [
            'webhook_token' => $setting->webhook_token,
            'has_credentials' => $credentials !== [],
            'account_type' => $setting->type,
            'bank_name' => $setting->configValue('bank_name'),
            'terminal_id' => $setting->configValue('terminal_id'),
            'bridge_url' => $setting->configValue('bridge_url'),
            'auth_mode' => $setting->configValue('auth_mode', 'simulated'),
            'card_return_url' => $setting->isPesapal() ? $setting->cardReturnUrl() : null,
            'card_ipn_url' => $setting->isPesapal() ? $setting->cardIpnUrl() : null,
        ];
    }
}
