<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DrawerOpen extends Model
{
    public const RESULTS = ['issued', 'opened', 'failed'];

    protected $fillable = [
        'branch_id',
        'user_id',
        'pos_sale_id',
        'receipt_number',
        'trigger',
        'result',
        'detail',
        'issued_at',
        'completed_at',
    ];

    protected $casts = [
        'issued_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function posSale(): BelongsTo
    {
        return $this->belongsTo(PosSale::class);
    }
}
