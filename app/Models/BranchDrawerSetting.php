<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class BranchDrawerSetting extends Model
{
    protected $fillable = [
        'branch_id',
        'enabled',
        'trigger',
        'bridge_url',
        'transport',
        'device',
        'baud',
        'secret',
        'last_tested_at',
        'last_test_status',
    ];

    protected $attributes = [
        'enabled' => false,
        'trigger' => 'all',
        'bridge_url' => 'http://127.0.0.1:17890',
        'transport' => 'simulator',
        'baud' => 9600,
    ];

    protected $casts = [
        'enabled' => 'boolean',
        'secret' => 'encrypted',
        'baud' => 'integer',
        'last_tested_at' => 'datetime',
    ];

    protected $hidden = ['secret'];

    protected static function booted(): void
    {
        static::creating(function (self $setting) {
            $setting->secret ??= Str::random(48);
        });
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function openEndpoint(): string
    {
        return rtrim($this->bridge_url, '/').'/drawer/open';
    }

    /**
     * @return array<string, mixed>
     */
    public function toClientArray(): array
    {
        return [
            'enabled' => $this->enabled,
            'trigger' => $this->trigger,
            'bridge_url' => $this->bridge_url,
            'transport' => $this->transport,
            'device' => $this->device,
            'baud' => $this->baud,
            'secret_set' => filled($this->secret),
            'last_tested_at' => $this->last_tested_at?->toIso8601String(),
            'last_test_status' => $this->last_test_status,
        ];
    }
}
