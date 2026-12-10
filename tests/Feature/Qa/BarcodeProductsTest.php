<?php

namespace Tests\Feature\Qa;

use App\Models\Product;
use App\Models\User;
use App\Support\Code128;
use Illuminate\Http\UploadedFile;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

/**
 * QA: product barcode generation, capture, import, labels and PDF rendering.
 */
class BarcodeProductsTest extends QaTestCase
{
    private function importFile(array $rows): UploadedFile
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        $sheet->fromArray([
            'name', 'buying_price', 'retail_price', 'wholesale_price', 'special_price',
            'category_name', 'brand_name', 'supplier_name', 'unit_name', 'description', 'barcode',
        ], null, 'A1');

        $sheet->fromArray($rows, null, 'A2');

        $path = tempnam(sys_get_temp_dir(), 'qa-products').'.xlsx';
        (new Xlsx($spreadsheet))->save($path);

        return new UploadedFile(
            $path,
            'products.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            null,
            true
        );
    }

    public function test_generate_endpoint_returns_unique_200_prefixed_codes(): void
    {
        $codes = [];

        for ($i = 0; $i < 3; $i++) {
            $response = $this->actingAs($this->admin)
                ->postJson(route('products.barcode.generate'))
                ->assertOk();

            $code = (string) $response->json('barcode');
            $this->assertMatchesRegularExpression('/^200\d{9}$/', $code);
            $codes[] = $code;
        }

        $this->assertCount(3, array_unique($codes), 'Generated codes must not repeat.');
    }

    public function test_bulk_generate_fills_only_blank_products(): void
    {
        $this->productB->update(['barcode' => '6001234567890']);

        $this->actingAs($this->admin)
            ->post(route('products.barcodes.generate'), [
                'ids' => [$this->productA->id, $this->productB->id],
            ])
            ->assertRedirect();

        $this->assertMatchesRegularExpression(
            '/^200\d{9}$/',
            (string) $this->productA->fresh()->barcode,
            'Blank products must receive a generated code.'
        );
        $this->assertSame(
            '6001234567890',
            $this->productB->fresh()->barcode,
            'Existing supplier codes must be left alone.'
        );
        $this->assertStringContainsString(
            'QA Widget A',
            (string) session('flash.success')
        );
    }

    public function test_bulk_generate_reports_when_every_selected_product_already_has_a_code(): void
    {
        $this->productA->update(['barcode' => '6000000000001']);
        $this->productB->update(['barcode' => '6000000000002']);

        $this->actingAs($this->admin)
            ->post(route('products.barcodes.generate'), [
                'ids' => [$this->productA->id, $this->productB->id],
            ])
            ->assertRedirect();

        $this->assertSame('6000000000001', $this->productA->fresh()->barcode);
        $this->assertStringContainsString(
            'already have barcodes',
            (string) session('flash.error')
        );
    }

    public function test_store_trims_a_scanned_barcode_before_saving(): void
    {
        $this->actingAs($this->admin)->post(route('products.store'), [
            'name' => 'QA Scanned Widget',
            'barcode' => '  6001112223334  ',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 120,
            'special_price' => 120,
            'wholesale_price' => 100,
            'buying_price' => 80,
            'is_active' => true,
            'is_purchasable' => true,
        ])->assertRedirect(route('products.index'));

        $this->assertSame(
            '6001112223334',
            Product::where('name', 'QA Scanned Widget')->value('barcode')
        );
    }

    public function test_store_rejects_a_barcode_already_used_by_another_product(): void
    {
        $this->productA->update(['barcode' => '6001112223334']);

        $this->actingAs($this->admin)->post(route('products.store'), [
            'name' => 'QA Duplicate Barcode Widget',
            'barcode' => '6001112223334',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 120,
            'is_active' => true,
            'is_purchasable' => true,
        ])->assertSessionHasErrors('barcode');

        $this->assertNull(Product::where('name', 'QA Duplicate Barcode Widget')->first());
    }

    public function test_store_allows_clearing_a_barcode(): void
    {
        $this->productA->update(['barcode' => '6001112223334']);

        $this->actingAs($this->admin)->put(route('products.update', $this->productA), [
            'name' => $this->productA->name,
            'barcode' => '',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 100,
            'special_price' => 100,
            'wholesale_price' => 80,
            'buying_price' => 60,
            'is_active' => true,
            'is_purchasable' => true,
        ])->assertRedirect();

        $this->assertNull($this->productA->fresh()->barcode);
    }

    public function test_import_accepts_the_barcode_column(): void
    {
        $file = $this->importFile([
            ['QA Imported Barcode', 90, 110, 100, 105, 'QA Category', 'QA Brand', 'QA Supplier', 'Pieces', 'From file', '6001234567890'],
        ]);

        $this->actingAs($this->admin)
            ->post(route('products.import'), ['file' => $file])
            ->assertRedirect();

        $this->assertSame(
            '6001234567890',
            Product::where('name', 'QA Imported Barcode')->value('barcode')
        );
    }

    public function test_import_reports_a_barcode_that_is_already_taken(): void
    {
        $this->productA->update(['barcode' => '6009999999999']);

        $file = $this->importFile([
            ['QA Clashing Barcode', 90, 110, 100, 105, 'QA Category', 'QA Brand', 'QA Supplier', 'Pieces', 'From file', '6009999999999'],
        ]);

        $this->actingAs($this->admin)
            ->post(route('products.import'), ['file' => $file])
            ->assertRedirect();

        $this->assertNull(Product::where('name', 'QA Clashing Barcode')->first());
        $this->assertSame('6009999999999', $this->productA->fresh()->barcode);
        $this->assertStringContainsString(
            '1 row(s) were skipped',
            (string) session('error')
        );
        $this->assertStringContainsString(
            'Row 2',
            (string) (session('import_errors')[0] ?? '')
        );
    }

    public function test_labels_page_renders_barcode_markers_for_selected_products(): void
    {
        $this->productA->update(['barcode' => '200000000001']);

        $this->actingAs($this->admin)
            ->get(route('products.labels', ['ids' => [$this->productA->id, $this->productB->id]]))
            ->assertOk()
            ->assertSee('data-barcode="200000000001"', false)
            ->assertSee($this->productA->name)
            ->assertSee($this->productB->name);
    }

    public function test_labels_page_shows_an_empty_state_without_ids(): void
    {
        $this->actingAs($this->admin)
            ->get(route('products.labels'))
            ->assertOk()
            ->assertSee('Select products on the catalogue page');
    }

    public function test_bulk_generate_requires_edit_permission(): void
    {
        $outsider = User::create([
            'name' => 'QA Barcode Outsider',
            'email' => 'qa.barcode.outsider@example.test',
            'password' => bcrypt('secret'),
            'branch_id' => $this->warehouse->id,
        ]);

        $this->actingAs($outsider)
            ->post(route('products.barcodes.generate'), ['ids' => [$this->productA->id]])
            ->assertForbidden();

        $this->assertNull($this->productA->fresh()->barcode);
    }

    public function test_code128_svg_encodes_ascii_codes(): void
    {
        $svg = Code128::svg('200123456789');

        $this->assertNotNull($svg);
        $this->assertStringContainsString('<svg', $svg);
        $this->assertGreaterThan(10, substr_count($svg, '<rect'));
        $this->assertNull(Code128::svg(''));
        $this->assertNull(Code128::svg('café'));
    }

    public function test_code128_png_is_a_real_png_for_pdf_embedding(): void
    {
        $uri = Code128::png('34521987');

        $this->assertNotNull($uri);
        $this->assertStringStartsWith('data:image/png;base64,', $uri);

        $bytes = base64_decode(substr($uri, strlen('data:image/png;base64,')), true);

        $this->assertIsString($bytes);
        $this->assertSame("\x89PNG", substr((string) $bytes, 0, 4));
    }
}
