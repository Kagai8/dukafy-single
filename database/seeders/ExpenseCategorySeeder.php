<?php

namespace Database\Seeders;

use App\Models\ExpenseCategory;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class ExpenseCategorySeeder extends Seeder
{
    /**
     * Everyday operating expense heads. The business can add its own; these are
     * only the starting set so the register is useful on day one.
     */
    public const CATEGORIES = [
        ['name' => 'Fuel & Transport', 'description' => 'Fuel, deliveries, matatu and courier costs'],
        ['name' => 'Rent & Premises', 'description' => 'Shop rent, storage and service charges'],
        ['name' => 'Salaries & Wages', 'description' => 'Payroll, casual labour and staff advances'],
        ['name' => 'Repairs & Maintenance', 'description' => 'Equipment, vehicle and building repairs'],
        ['name' => 'Utilities', 'description' => 'Electricity, water, internet and airtime'],
        ['name' => 'Supplies & Packaging', 'description' => 'Bags, receipts, cleaning and small supplies'],
        ['name' => 'Marketing', 'description' => 'Advertising, promotions and branding'],
        ['name' => 'Licences & Fees', 'description' => 'Permits, licences and professional fees'],
        ['name' => 'Other', 'description' => 'Anything that does not fit the heads above'],
    ];

    public function run(): void
    {
        foreach (self::CATEGORIES as $category) {
            ExpenseCategory::updateOrCreate(
                ['slug' => Str::slug($category['name'])],
                [
                    'name' => $category['name'],
                    'description' => $category['description'],
                    'is_active' => true,
                ]
            );
        }
    }
}
