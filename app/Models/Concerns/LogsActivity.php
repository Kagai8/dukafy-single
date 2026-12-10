<?php

namespace App\Models\Concerns;

use App\Models\ActivityLog;

trait LogsActivity
{
    public static function bootLogsActivity(): void
    {
        foreach (['created', 'updated', 'deleted'] as $event) {
            static::{$event}(function ($model) use ($event) {
                ActivityLog::record($event, $model);
            });
        }
    }

    /**
     * Attributes that must never reach the audit log.
     *
     * @return list<string>
     */
    public function activityExcluded(): array
    {
        return [];
    }
}
