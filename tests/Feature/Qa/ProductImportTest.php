<?php

namespace Tests\Feature\Qa;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\Supplier;
use App\Models\Unit;
use Illuminate\Http\UploadedFile;

/**
 * QA: product spreadsheet import — compulsory relations fall back to
 * General/Pieces, and skipped rows are explained on the page.
 */
class ProductImportTest extends QaTestCase
{
    private function csv(array $rows, bool $header = true): UploadedFile
    {
        $lines = [];

        if ($header) {
            $lines[] = 'name,buying_price,retail_price,wholesale_price,special_price,category_name,brand_name,supplier_name,unit_name,description,barcode';
        }

        foreach ($rows as $row) {
            $lines[] = implode(',', $row);
        }

        return UploadedFile::fake()->createWithContent(
            'products.csv',
            implode("\n", $lines)."\n",
        );
    }

    private function import(UploadedFile $file)
    {
        return $this->actingAs($this->admin)->post(route('products.import'), [
            'file' => $file,
        ]);
    }

    public function test_blank_relations_fall_back_to_general_and_pieces(): void
    {
        $this->assertNull(Brand::where('name', 'General')->first());
        $this->assertNull(Category::where('name', 'General')->first());

        $response = $this->import($this->csv([[
            'Imported Widget', '1000', '1500', '1400', '1350',
            '', '', '', 'Pcs', 'Imported without relations', '6900000000001',
        ]]));

        $response->assertRedirect()->assertSessionHasNoErrors();
        $response->assertSessionHas('success');

        $product = Product::where('name', 'Imported Widget')->firstOrFail();

        $this->assertSame(Category::where('name', 'General')->value('id'), $product->category_id);
        $this->assertSame(Brand::where('name', 'General')->value('id'), $product->brand_id);
        $this->assertSame($this->unit->id, $product->unit_id, 'Pcs resolves to the Pieces unit.');
        $this->assertSame(Supplier::where('name', 'General')->value('id'), $product->supplier_id);
    }

    public function test_skipped_rows_report_the_reason_instead_of_pointing_at_logs(): void
    {
        $existing = $this->makeProduct('Existing Barcoded Item', 100, 80, 60);
        $existing->update(['barcode' => '6900000000099']);

        $response = $this->import($this->csv([[
            'Clashing Product', '1000', '1500', '1400', '1350',
            'QA Category', 'QA Brand', 'QA Supplier', 'Pieces', 'Same barcode', '6900000000099',
        ]]));

        $response->assertRedirect();
        $response->assertSessionHas('error', function (string $message) {
            return str_contains($message, 'skipped') && ! str_contains($message, 'logs');
        });

        $reasons = session('import_errors');

        $this->assertIsArray($reasons);
        $this->assertStringContainsString('Row 2', $reasons[0]);
        $this->assertStringContainsString('already used by Existing Barcoded Item', $reasons[0]);

        $this->assertFalse(Product::where('name', 'Clashing Product')->exists());
    }

    public function test_general_and_pieces_are_created_only_when_missing(): void
    {
        $this->import($this->csv([[
            'First Widget', '100', '150', '140', '135',
            '', '', '', '', '', '6900000000011',
        ]]));
        $this->import($this->csv([[
            'Second Widget', '100', '150', '140', '135',
            '', '', '', '', '', '6900000000012',
        ]]));

        $this->assertSame(1, Category::where('name', 'General')->count());
        $this->assertSame(1, Brand::where('name', 'General')->count());
        $this->assertSame(1, Supplier::where('name', 'General')->count());
        $this->assertSame(1, Unit::where('name', 'Pieces')->count());
    }

    public function test_a_file_without_product_rows_says_so(): void
    {
        $response = $this->import($this->csv([]));

        $response->assertRedirect();
        $response->assertSessionHas('error', function (string $message) {
            return str_contains($message, 'No product rows');
        });
    }
}
