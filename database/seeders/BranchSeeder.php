<?php

namespace Database\Seeders;

use App\Models\Branch;
use Illuminate\Database\Seeder;

class BranchSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Branch::firstOrCreate(
            ['code' => 'BR-0001'],
            [
                'name' => 'Warehouse',
                'type' => 'warehouse',
                'email' => 'admin@warehouse.com',
                'address' => 'Headquarters',
                'phone' => '000-000-0000',
                'receives_supplier_deliveries' => true,
                'sells_to_customers' => false,
            ]
        );

        $this->command?->info("Branch '{$branch->name}' ready (ID: {$branch->id}).");
    }
}
