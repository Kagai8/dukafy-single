<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;

/**
 * Append-only record of who changed which sensitive record and when.
 * Values are stored as JSON; anything listed in a model's activityExcluded()
 * (passwords, tokens) is dropped before writing.
 */
class ActivityLog extends Model
{
    protected $fillable = [
        'user_id',
        'branch_id',
        'event',
        'auditable_type',
        'auditable_id',
        'description',
        'changes',
        'ip_address',
    ];

    protected $casts = [
        'changes' => 'array',
    ];

    public static function record(string $event, Model $model): void
    {
        $excluded = method_exists($model, 'activityExcluded') ? $model->activityExcluded() : [];

        // "created" fires before Eloquent syncs getChanges(), so read the
        // attributes directly; updates only need the dirty set.
        $changes = match ($event) {
            'created' => collect($model->getAttributes())->except($excluded)->all(),
            'updated' => collect($model->getChanges())->except($excluded)->all(),
            default => null,
        };

        if ($event === 'updated' && empty($changes)) {
            return;
        }

        static::create([
            'user_id' => Auth::id(),
            'branch_id' => $model->getAttribute('branch_id'),
            'event' => $event,
            'auditable_type' => $model::class,
            'auditable_id' => $model->getKey(),
            'description' => class_basename($model).' '.$event,
            'changes' => $changes ?: null,
            'ip_address' => app()->runningInConsole() ? null : request()->ip(),
        ]);
    }

    /**
     * @return BelongsTo<\App\Models\User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<\App\Models\Branch, $this>
     */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
