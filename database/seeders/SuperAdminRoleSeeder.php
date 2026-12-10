<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

class SuperAdminRoleSeeder extends Seeder
{
    public function run(): void
    {
        $role = Role::firstOrCreate(
            ['name' => 'super-administrator'],
            [
                'label' => 'Super Administrator',
                'guard_name' => 'web',
                'full_store_access' => true,
                'is_active' => true,
                'description' => 'Role with full permissions across the whole store.',
            ]
        );

        $role->syncPermissions(Permission::all());

        $this->command?->info('Super Administrator role synced with '.Permission::count().' permissions.');
    }
}
