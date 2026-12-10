<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class SuperAdminUserSeeder extends Seeder
{
    public function run(): void
    {
        $role = Role::firstWhere('name', 'super-administrator');

        $user = User::firstOrCreate(
            ['email' => 'quinckagai@gmail.com'],
            [
                'name' => 'Quincy Kagai',
                'password' => Hash::make('Njoroge@88'),
                'is_active' => true,
                'warehouse_console' => true,
                'email_verified_at' => now(),
            ]
        );

        if ($role) {
            $user->assignRole($role);
        }

        $this->command?->info('Super Administrator user ready.');
    }
}
