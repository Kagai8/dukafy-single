<?php

namespace Database\Seeders;

// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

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

        // 5. Practice data for field trials (staff accounts, catalogue,
        // customers, invoices and purchase orders). Idempotent.
        $this->call([
            DemoDataSeeder::class,
        ]);
    }
}
