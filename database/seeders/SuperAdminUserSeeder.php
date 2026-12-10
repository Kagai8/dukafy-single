<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class SuperAdminUserSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Branch::firstWhere('code', 'BR-0001') ?? Branch::first();
        $role = Role::firstWhere('name', 'super-administrator');

        $user = User::firstOrCreate(
            ['email' => 'quincykagai@gmail.com'],
            [
                'name' => 'Quincy Kagai',
                'password' => Hash::make('Njoroge@88'),
                'branch_id' => $branch?->id,
                'is_active' => true,
                'warehouse_console' => true,
                'email_verified_at' => now(),
            ]
        );

        if ($role) {
            $user->assignRole($role);
        }

        $this->command?->info('Super Administrator user ready at branch: '.($branch?->name ?? 'none').'.');
    }
}
