<?php

namespace Database\Seeders;

use App\Models\User;
// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. Run the Roles and Permissions Seeder first
        $this->call([
            RolesAndPermissionsSeeder::class,
        ]);

        // 2. 🟢 NEW: System master data (Walk-In Customer, etc.)
        $this->call([
            CustomerSeeder::class,
        ]);

        // 3. 🟢 NEW: Default company profile (so PDFs have a header out of the box)
        $this->call([
            CompanySettingsSeeder::class,
        ]);

        // 4. Standard units (units live inside the product wizard now)
        $this->call([
            UnitSeeder::class,
        ]);
        // User::factory(10)->create();

        User::firstOrCreate(
            ['email' => 'test@example.com'],
            [
                'name' => 'Test User',
                'password' => Hash::make('password'),
                'email_verified_at' => now(),
            ]
        );
    }
}
