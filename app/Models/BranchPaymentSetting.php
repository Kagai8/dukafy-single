<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

class BranchPaymentSetting extends Model
{
    protected $fillable = [
        'branch_id',
        'method',
        'provider',
        'type',
        'environment',
        'business_number',
        'account_number',
        'config',
        'credentials',
        'credentials_encrypted',
        'webhook_token',
        'is_active',
        'last_tested_at',
        'last_test_status',
    ];

    protected $attributes = [
        'is_active' => true,
    ];

    protected $casts = [
        'config' => 'array',
        'is_active' => 'boolean',
        'last_tested_at' => 'datetime',
    ];

    protected $hidden = ['credentials', 'credentials_encrypted', 'webhook_token'];

    protected static function booted(): void
    {
        static::creating(function (self $setting) {
            $setting->webhook_token ??= Str::random(48);
        });
    }

    /**
     * Secrets are encrypted at rest. Legacy rows (plain JSON in `credentials`)
     * remain readable until the setting is saved again.
     */
    public function getCredentialsAttribute(): array
    {
        $encrypted = $this->attributes['credentials_encrypted'] ?? null;

        if (is_string($encrypted) && $encrypted !== '') {
            try {
                return json_decode(Crypt::decryptString($encrypted), true) ?: [];
            } catch (\Throwable) {
                return [];
            }
        }

        $legacy = $this->attributes['credentials'] ?? null;

        if (is_string($legacy)) {
            return json_decode($legacy, true) ?: [];
        }

        return is_array($legacy) ? $legacy : [];
    }

    public function setCredentialsAttribute(?array $value): void
    {
        $this->attributes['credentials_encrypted'] = Crypt::encryptString(json_encode($value ?? []));
        $this->attributes['credentials'] = null;
    }

    public function getCredential(string $key, mixed $default = null): mixed
    {
        return $this->credentials[$key] ?? $default;
    }

    /**
     * Cash exists unless a branch explicitly hides it. Card and M-Pesa exist
     * only after the branch configures and switches them on.
     */
    public static function assertEnabled(int $branchId, string $method): void
    {
        if (! in_array($method, ['cash', 'card', 'mpesa'], true)) {
            return;
        }

        $setting = static::where('branch_id', $branchId)
            ->where('method', $method)
            ->first();

        $enabled = $method === 'cash'
            ? (! $setting || $setting->is_active)
            : ($setting?->is_active === true);

        if (! $enabled) {
            throw new \RuntimeException(
                ($method === 'mpesa' ? 'M-Pesa' : ucfirst($method))
                .' is switched off at this branch. Turn it on in Payment Settings.'
            );
        }
    }

    public function configValue(string $key, mixed $default = null): mixed
    {
        return ($this->config ?? [])[$key] ?? $default;
    }

    public function callbackUrl(): string
    {
        $override = $this->configValue('callback_url');

        if (is_string($override) && $override !== '') {
            return $override;
        }

        return url('/mpesa/callback/'.$this->webhook_token);
    }

    /**
     * Safaricom rejects callbacks it cannot reach from the internet. Explain
     * the exact misconfiguration so the cashier sees why STK will not work.
     */
    public function callbackProblem(): ?string
    {
        $parts = parse_url($this->callbackUrl());
        $host = strtolower($parts['host'] ?? '');

        if (($parts['scheme'] ?? '') !== 'https') {
            return 'is not HTTPS';
        }

        if ($host === '' || in_array($host, ['localhost', '0.0.0.0', '::1', '[::1]'], true)) {
            return 'points to localhost';
        }

        if (str_ends_with($host, '.local')) {
            return 'uses a local-only hostname';
        }

        $ip = filter_var(trim($host, '[]'), FILTER_VALIDATE_IP);

        if ($ip && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
            return 'uses a private network address';
        }

        return null;
    }

    public function mpesaBaseUrl(): string
    {
        return $this->environment === 'production'
            ? 'https://api.safaricom.co.ke'
            : 'https://sandbox.safaricom.co.ke';
    }

    /**
     * Pesapal card gateway. The callback identifies the branch through the
     * saved token, so no code changes when credentials rotate.
     */
    public function cardReturnUrl(): string
    {
        return url('/card/pesapal/return/'.$this->webhook_token);
    }

    public function cardIpnUrl(): string
    {
        return url('/card/pesapal/ipn/'.$this->webhook_token);
    }

    public function pesapalBaseUrl(): string
    {
        return $this->environment === 'production'
            ? 'https://pay.pesapal.com/v3'
            : 'https://cybqa.pesapal.com/pesapalv3';
    }

    public function isPesapal(): bool
    {
        return $this->method === 'card' && $this->provider === 'pesapal';
    }

    public function isEcr(): bool
    {
        return $this->method === 'card' && $this->provider === 'ecr';
    }

    /**
     * Capability-driven options the POS uses to render payment methods.
     *
     * @return array<string, mixed>
     */
    public function toClientArray(): array
    {
        return [
            'id' => $this->id,
            'branch_id' => $this->branch_id,
            'method' => $this->method,
            'provider' => $this->provider,
            'type' => $this->type,
            'environment' => $this->environment,
            'business_number' => $this->business_number,
            'account_number' => $this->account_number,
            'is_active' => $this->is_active,
            'config' => $this->config ?? [],
            'callback_url' => $this->callbackUrl(),
            'last_tested_at' => $this->last_tested_at?->toIso8601String(),
            'last_test_status' => $this->last_test_status,
        ];
    }

    /**
     * @return BelongsTo<Branch, $this>
     */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
