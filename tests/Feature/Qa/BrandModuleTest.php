<?php

namespace Tests\Feature\Qa;

use App\Models\Brand;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class BrandModuleTest extends QaTestCase
{
    private function xlsx(array $rows): string
    {
        $spreadsheet = new Spreadsheet;
        $spreadsheet->getActiveSheet()->fromArray($rows);
        $path = tempnam(sys_get_temp_dir(), 'brands').'.xlsx';
        (new Xlsx($spreadsheet))->save($path);

        return $path;
    }

    public function test_logo_upload_is_stored_and_replaced(): void
    {
        Storage::fake('public');

        $this->actingAs($this->admin)
            ->post(route('brands.store'), [
                'name' => 'Logo Brand',
                'logo' => UploadedFile::fake()->image('logo.png'),
            ])
            ->assertRedirect(route('brands.index'));

        $brand = Brand::where('name', 'Logo Brand')->firstOrFail();
        $this->assertNotNull($brand->logo);
        Storage::disk('public')->assertExists($brand->logo);
        $firstLogo = $brand->logo;

        $this->actingAs($this->admin)
            ->put(route('brands.update', $brand->id), [
                'name' => 'Logo Brand',
                'logo' => UploadedFile::fake()->image('logo-2.png'),
            ]);

        $brand->refresh();
        $this->assertNotSame($firstLogo, $brand->logo);
        Storage::disk('public')->assertMissing($firstLogo);
        Storage::disk('public')->assertExists($brand->logo);
    }

    public function test_deleting_a_brand_removes_its_logo_file(): void
    {
        Storage::fake('public');

        $brand = Brand::create([
            'name' => 'Disposable Brand',
            'slug' => 'disposable-brand',
            'logo' => 'brands/disposable.png',
        ]);
        Storage::disk('public')->put($brand->logo, 'x');

        $this->actingAs($this->admin)
            ->delete(route('brands.destroy', $brand->id))
            ->assertRedirect();

        $this->assertDatabaseMissing('brands', ['id' => $brand->id]);
        Storage::disk('public')->assertMissing('brands/disposable.png');
    }

    public function test_brand_names_are_unique_case_insensitively(): void
    {
        $this->actingAs($this->admin)
            ->post(route('brands.store'), ['name' => 'qa brand'])
            ->assertSessionHasErrors('name');

        $this->actingAs($this->admin)
            ->put(route('brands.update', $this->brand->id), ['name' => 'QA BRAND'])
            ->assertSessionHasNoErrors();
    }

    public function test_csv_import_skips_duplicates_with_row_level_feedback(): void
    {
        $csv = implode("\n", [
            'name,description',
            'qA bRaNd,duplicate of existing in another case',
            ',missing name',
            'Fresh Import Brand,valid',
            'fresh import brand,duplicate within the file',
        ]);

        $this->actingAs($this->admin)
            ->post(route('brands.import'), [
                'file' => UploadedFile::fake()->createWithContent('brands.csv', $csv),
            ]);

        $message = session('flash.warning');
        $this->assertSame(
            'Imported 1 brand(s). 3 row(s) were skipped — the reasons are listed with the row numbers.',
            $message,
        );

        $reasons = session('import_errors');
        $this->assertIsArray($reasons);
        $this->assertContains("Row 2: 'qA bRaNd' already exists in database", $reasons);
        $this->assertContains('Row 3: Name is required', $reasons);
        $this->assertContains("Row 5: 'fresh import brand' is a duplicate in this file", $reasons);

        $this->assertDatabaseHas('brands', ['name' => 'Fresh Import Brand', 'slug' => 'fresh-import-brand']);
        $this->assertDatabaseMissing('brands', ['name' => 'qA bRaNd']);
    }

    public function test_xlsx_import_reports_spreadsheet_row_numbers(): void
    {
        $path = $this->xlsx([
            ['name', 'description'],
            ['Xlsx Fresh Brand', 'valid'],
            ['', 'blank name'],
            ['Samsung Case Clash', 'valid'],
        ]);

        Brand::create(['name' => 'Samsung Case Clash', 'slug' => 'samsung-case-clash']);

        $this->actingAs($this->admin)
            ->post(route('brands.import'), [
                'file' => new UploadedFile($path, 'brands.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true),
            ]);

        $message = session('flash.warning');
        $this->assertSame(
            'Imported 1 brand(s). 2 row(s) were skipped — the reasons are listed with the row numbers.',
            $message,
        );

        $reasons = session('import_errors');
        $this->assertIsArray($reasons);
        $this->assertContains('Row 3: Name is required', $reasons);
        $this->assertContains("Row 4: 'Samsung Case Clash' already exists in database", $reasons);

        unlink($path);
    }

    public function test_csv_rows_with_only_a_name_are_accepted(): void
    {
        $this->actingAs($this->admin)
            ->post(route('brands.import'), [
                'file' => UploadedFile::fake()->createWithContent(
                    'brands.csv',
                    "name,description\nOnly A Name\n"
                ),
            ]);

        $this->assertNull(session('import_errors'));
        $this->assertDatabaseHas('brands', ['name' => 'Only A Name']);
    }

    public function test_an_exported_brand_sheet_can_be_imported_again(): void
    {
        $path = $this->xlsx([
            ['ID', 'Name', 'Slug', 'Description', 'Created Date'],
            [99, 'Brand From Export', 'brand-from-export', 'Round trip', '03 Dec 2026'],
        ]);

        $this->actingAs($this->admin)
            ->post(route('brands.import'), [
                'file' => new UploadedFile($path, 'brands_export.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true),
            ]);

        $this->assertNull(session('import_errors'));
        $this->assertDatabaseHas('brands', [
            'name' => 'Brand From Export',
            'description' => 'Round trip',
        ]);

        unlink($path);
    }

    public function test_bulk_excel_export_opens_with_its_rows(): void
    {
        $response = $this->actingAs($this->admin)
            ->get(route('brands.bulk-export-excel', ['ids' => (string) $this->brand->id]));

        $response->assertOk();

        $sheet = IOFactory::load(
            $response->baseResponse->getFile()->getPathname()
        )->getActiveSheet()->toArray();

        $this->assertSame('ID', $sheet[0][0]);
        $this->assertSame('Name', $sheet[0][1]);
        $this->assertSame($this->brand->name, $sheet[1][1]);
    }

    public function test_importing_the_blank_template_reports_no_usable_rows(): void
    {
        $this->actingAs($this->admin)
            ->post(route('brands.import'), [
                'file' => UploadedFile::fake()->createWithContent('brands.csv', "name,description\n"),
            ]);

        $this->assertSame(
            'No brands were imported — the file had no usable rows.',
            session('flash.warning'),
        );
    }

    public function test_downloaded_template_contains_headers_only(): void
    {
        $response = $this->actingAs($this->admin)->get(route('brands.download-template'));

        $path = tempnam(sys_get_temp_dir(), 'template').'.xlsx';
        file_put_contents($path, $response->streamedContent());

        $sheet = IOFactory::load($path)->getActiveSheet();
        $this->assertSame('name', $sheet->getCell('A1')->getValue());
        $this->assertSame('description', $sheet->getCell('B1')->getValue());
        $this->assertSame(1, $sheet->getHighestDataRow());

        unlink($path);
    }
}
