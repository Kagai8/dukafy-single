<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Profiles are presets, not behaviour: the ability flags stay authoritative.
     * Office/HQ and Online join Shop and Warehouse as selectable starting points.
     */
    public function up(): void
    {
        DB::statement('ALTER TABLE branches DROP CONSTRAINT stores_type_check');
        DB::statement("ALTER TABLE branches ADD CONSTRAINT branches_type_check CHECK (type IN ('retail', 'warehouse', 'office', 'online'))");
    }

    public function down(): void
    {
        DB::statement("UPDATE branches SET type = 'retail' WHERE type IN ('office', 'online')");
        DB::statement('ALTER TABLE branches DROP CONSTRAINT branches_type_check');
        DB::statement("ALTER TABLE branches ADD CONSTRAINT stores_type_check CHECK (type IN ('warehouse', 'retail'))");
    }
};
