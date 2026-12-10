<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Spatie\Permission\PermissionRegistrar;

class RolesAndPermissionsSeeder extends Seeder
{
    /**
     * Seeds master data and access control in dependency order.
     */
    public function run(): void
    {
        app()[PermissionRegistrar::class]->forgetCachedPermissions();

        $this->call([
            BranchSeeder::class,
            PermissionsSeeder::class,
            AdjustmentReasonSeeder::class,
            ExpenseCategorySeeder::class,
            SuperAdminRoleSeeder::class,
            SuperAdminUserSeeder::class,
        ]);
    }
}
