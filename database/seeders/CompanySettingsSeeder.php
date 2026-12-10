<?php

namespace Database\Seeders;

use App\Models\CompanySetting;
use Illuminate\Database\Seeder;

class CompanySettingsSeeder extends Seeder
{
    public function run(): void
    {
        // Seeds ONE default profile so fresh installs render a header out of the box.
        // The client later adds their own row and flips is_default via the UI button.
        CompanySetting::firstOrCreate(
            ['is_default' => true],
            [
                'name' => 'Test Company',
                'slogan' => 'Your trusted inventory partner',
                'address' => '123 Industrial Area, Enterprise Road',
                'city' => 'Nairobi, Kenya 00100',
                'phone' => '+254 700 000 000',
                'email' => 'test@test.com',
                'website' => null,
                'tax_pin' => null,
                'logo_path' => null,
                'receipt_footer' => 'Thank you for your business.',
                'is_default' => true,
                'modules' => [\App\Models\CompanySetting::MODULE_WAREHOUSING => true],
            ]
        );

        echo "✅ Default company profile ensured.\n";
    }
}
