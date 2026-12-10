<?php

namespace Database\Seeders;

use App\Models\Unit;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class UnitSeeder extends Seeder
{
    /**
     * The standard unit list. Units are no longer a standalone module, but the
     * product wizard still needs a fixed vocabulary so "sold by weight" works.
     */
    public function run(): void
    {
        $units = [
            ['name' => 'Packets', 'code' => 'PKT', 'sold_by' => Unit::SOLD_BY_COUNT],
            ['name' => 'Pieces', 'code' => 'PCS', 'sold_by' => Unit::SOLD_BY_COUNT],
            ['name' => 'Kilogram', 'code' => 'KGS', 'sold_by' => Unit::SOLD_BY_MEASURE],
            ['name' => 'Gram', 'code' => 'G(s)', 'sold_by' => Unit::SOLD_BY_MEASURE],
            ['name' => 'Litre', 'code' => 'L(s)', 'sold_by' => Unit::SOLD_BY_MEASURE],
            ['name' => 'Millilitre', 'code' => 'Ml(s)', 'sold_by' => Unit::SOLD_BY_MEASURE],
            ['name' => 'Boxes', 'code' => 'BSX', 'sold_by' => Unit::SOLD_BY_COUNT],
        ];

        foreach ($units as $unit) {
            Unit::updateOrCreate(
                ['code' => $unit['code']],
                [
                    'name' => $unit['name'],
                    'slug' => Str::slug($unit['name']),
                    'sold_by' => $unit['sold_by'],
                ],
            );
        }
    }
}
