<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('warehouse_console')->default(false)->after('branch_id');
        });

        // Super administrators work from the Warehousing board by default.
        $superAdminIds = DB::table('model_has_roles')
            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('roles.name', 'super-administrator')
            ->whereIn('model_has_roles.model_type', [
                'App\\Models\\User',
                (new User)->getMorphClass(),
            ])
            ->pluck('model_has_roles.model_id');

        if ($superAdminIds->isNotEmpty()) {
            DB::table('users')
                ->whereIn('id', $superAdminIds->all())
                ->update(['warehouse_console' => true]);
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('warehouse_console');
        });
    }
};
