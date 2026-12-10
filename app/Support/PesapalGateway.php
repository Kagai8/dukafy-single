<?php

namespace App\Support;

use App\Models\BranchPaymentSetting;
use App\Models\PaymentAttempt;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Pesapal card gateway (API 3.0). Card payments become automatic: the till
 * opens Pesapal's hosted card page, and the payment is confirmed by polling
 * Pesapal's transaction status — no callback delivery is required.
 */
class PesapalGateway
{
    public const PROVIDER = 'pesapal';

    public static function settingFor(int $branchId): ?BranchPaymentSetting
    {
        $setting = BranchPaymentSetting::query()
            ->where('branch_id', $branchId)
            ->where('method', 'card')
            ->where('is_active', true)
            ->first();

        return $setting?->isPesapal() ? $setting : null;
    }

    public static function token(BranchPaymentSetting $setting): ?string
    {
        $credentials = $setting->credentials;

        if (empty($credentials['consumer_key']) || empty($credentials['consumer_secret'])) {
            return null;
        }

        $key = 'pesapal.token.'.$setting->id.'.'.($setting->updated_at?->timestamp ?? 0);

        return Cache::remember($key, 240, function () use ($setting, $credentials) {
            try {
                $response = Http::timeout(20)->acceptJson()
                    ->post($setting->pesapalBaseUrl().'/api/Auth/RequestToken', [
                        'consumer_key' => $credentials['consumer_key'],
                        'consumer_secret' => $credentials['consumer_secret'],
                    ]);

                $token = $response->json('token');

                return is_string($token) && $token !== '' ? $token : null;
            } catch (\Throwable $e) {
                Log::warning('Pesapal token failed: '.$e->getMessage());

                return null;
            }
        });
    }

    public static function ipnId(BranchPaymentSetting $setting): ?string
    {
        $key = 'pesapal.ipn.'.$setting->id.'.'.($setting->updated_at?->timestamp ?? 0);

        $cached = Cache::get($key);

        if (is_string($cached) && $cached !== '') {
            return $cached;
        }

        $token = self::token($setting);

        if (! $token) {
            return null;
        }

        try {
            $response = Http::withToken($token)->timeout(20)->acceptJson()
                ->post($setting->pesapalBaseUrl().'/api/URLSetup/RegisterIPN', [
                    'url' => $setting->cardIpnUrl(),
                    'ipn_notification_type' => 'GET',
                ]);

            $ipnId = $response->json('ipn_id');

            if (is_string($ipnId) && $ipnId !== '') {
                Cache::put($key, $ipnId, 86400);

                return $ipnId;
            }

            Log::warning('Pesapal IPN registration rejected', ['status' => $response->status()]);
        } catch (\Throwable $e) {
            Log::warning('Pesapal IPN registration failed: '.$e->getMessage());
        }

        return null;
    }

    /**
     * Create the Pesapal payment order and return the attempt holding the
     * hosted-page URL the till sends the customer to.
     */
    public static function initiate(
        BranchPaymentSetting $setting,
        float $amount,
        string $reference,
        ?string $description = null,
    ): PaymentAttempt {
        $token = self::token($setting);

        if (! $token) {
            throw new \RuntimeException('Pesapal rejected the login. Check the consumer key and secret in Payment Settings.');
        }

        $ipnId = self::ipnId($setting);

        if (! $ipnId) {
            throw new \RuntimeException('Pesapal could not register the payment notification URL.');
        }

        $payload = [
            'id' => $reference,
            'currency' => 'KES',
            'amount' => round($amount, 2),
            'description' => $description ?: 'Card payment',
            'callback_url' => $setting->cardReturnUrl(),
            'notification_id' => $ipnId,
            'billing_address' => [
                'email_address' => '',
                'phone_number' => '',
                'country_code' => 'KE',
                'first_name' => '',
                'middle_name' => '',
                'last_name' => '',
                'line_1' => '',
                'line_2' => '',
                'city' => '',
                'state' => '',
                'postal_code' => '',
                'zip_code' => '',
            ],
        ];

        $attempt = PaymentAttempt::create([
            'branch_id' => $setting->branch_id,
            'branch_payment_setting_id' => $setting->id,
            'method' => 'card',
            'provider' => self::PROVIDER,
            'amount' => round($amount, 2),
            'currency' => 'KES',
            'status' => 'initiated',
            'reference' => $reference,
            'request_payload' => $payload,
            'user_id' => auth()->id(),
        ]);

        try {
            $response = Http::withToken($token)->timeout(25)->acceptJson()
                ->post($setting->pesapalBaseUrl().'/api/Transactions/SubmitOrderRequest', $payload);

            $data = (array) $response->json();
        } catch (\Throwable $e) {
            $attempt->update(['status' => 'failed', 'result_desc' => $e->getMessage()]);

            throw new \RuntimeException('Could not reach Pesapal. Check the connection and try again.');
        }

        if (! empty($data['redirect_url']) && ! empty($data['order_tracking_id'])) {
            $attempt->update([
                'status' => 'pending',
                'checkout_request_id' => $data['order_tracking_id'],
                'merchant_request_id' => $data['merchant_reference'] ?? null,
                'result_desc' => 'Awaiting card payment',
                'response_payload' => $data,
            ]);

            return $attempt;
        }

        $message = self::errorMessage($data) ?? 'Pesapal rejected the payment request.';
        $attempt->update(['status' => 'failed', 'result_desc' => $message, 'response_payload' => $data]);

        throw new \RuntimeException($message);
    }

    /**
     * Ask Pesapal for the current status. Safe to call while the cashier waits:
     * pending attempts only, throttled per attempt.
     */
    public static function refresh(PaymentAttempt $attempt): PaymentAttempt
    {
        if ($attempt->status !== 'pending' || ! $attempt->checkout_request_id) {
            return $attempt;
        }

        $setting = BranchPaymentSetting::find($attempt->branch_payment_setting_id);

        if (! $setting?->isPesapal()) {
            return $attempt;
        }

        if (! Cache::add('pesapal.query.'.$attempt->id, true, 4)) {
            return $attempt;
        }

        $token = self::token($setting);

        if (! $token) {
            return $attempt;
        }

        try {
            $response = Http::withToken($token)->timeout(15)->acceptJson()
                ->get($setting->pesapalBaseUrl().'/api/Transactions/GetTransactionStatus', [
                    'orderTrackingId' => $attempt->checkout_request_id,
                ]);

            $data = (array) $response->json();
        } catch (\Throwable $e) {
            Log::warning('Pesapal status query failed: '.$e->getMessage());

            return $attempt;
        }

        if (! isset($data['status_code'])) {
            return $attempt;
        }

        $status = match ((int) $data['status_code']) {
            1 => 'completed',
            2, 3 => 'failed',
            default => null,
        };

        if ($status === null) {
            return $attempt;
        }

        $paid = isset($data['amount']) ? (float) $data['amount'] : null;

        if ($status === 'completed' && $paid !== null && abs($paid - (float) $attempt->amount) > 0.01) {
            $status = 'failed';
            $data['payment_status_description'] = 'Pesapal reported KES '.number_format($paid, 2)
                .' but the till requested KES '.number_format((float) $attempt->amount, 2).'.';
        }

        $attempt->update([
            'status' => $status,
            'result_desc' => $data['payment_status_description'] ?? $data['description'] ?? null,
            'response_payload' => $data,
        ]);

        return $attempt->fresh() ?? $attempt;
    }

    /**
     * Single-use claim at checkout: one confirmed card payment settles exactly
     * one sale, invoice or debt repayment in this branch.
     */
    public static function claim(int $branchId, ?string $reference, float $amount): ?PaymentAttempt
    {
        if ($reference === null || trim($reference) === '') {
            return null;
        }

        return DB::transaction(function () use ($branchId, $reference, $amount) {
            $attempt = PaymentAttempt::query()
                ->where('branch_id', $branchId)
                ->where('method', 'card')
                ->where('provider', self::PROVIDER)
                ->where('reference', $reference)
                ->where('status', 'completed')
                ->whereNull('claimed_at')
                ->lockForUpdate()
                ->first();

            if (! $attempt || abs((float) $attempt->amount - $amount) > 0.01) {
                return null;
            }

            $attempt->update(['claimed_at' => now()]);

            return $attempt;
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private static function errorMessage(array $data): ?string
    {
        $error = $data['error'] ?? null;

        if (is_array($error)) {
            return $error['message'] ?? $error['code'] ?? null;
        }

        if (is_string($error) && $error !== '') {
            return $error;
        }

        return $data['message'] ?? null;
    }
}
