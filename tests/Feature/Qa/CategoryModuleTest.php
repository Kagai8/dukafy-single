<?php

namespace Tests\Feature\Qa;

use App\Models\Category;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class CategoryModuleTest extends QaTestCase
{
    private function xlsx(array $rows): string
    {
        $spreadsheet = new Spreadsheet;
        $spreadsheet->getActiveSheet()->fromArray($rows);
        $path = tempnam(sys_get_temp_dir(), 'categories').'.xlsx';
        (new Xlsx($spreadsheet))->save($path);

        return $path;
    }

    public function test_logo_upload_is_stored_and_replaced(): void
    {
        Storage::fake('public');

        $this->actingAs($this->admin)
            ->post(route('categories.store'), [
                'name' => 'Logo Category',
                'logo' => UploadedFile::fake()->image('logo.png'),
            ])
            ->assertRedirect(route('categories.index'))
            ->assertSessionHas('success', "Category 'Logo Category' created successfully.");

        $category = Category::where('name', 'Logo Category')->firstOrFail();
        $this->assertNotNull($category->logo);
        Storage::disk('public')->assertExists($category->logo);
        $firstLogo = $category->logo;

        $this->actingAs($this->admin)
            ->put(route('categories.update', $category->id), [
                'name' => 'Logo Category',
                'logo' => UploadedFile::fake()->image('logo-2.png'),
            ])
            ->assertSessionHas('success', "Category 'Logo Category' updated successfully.");

        $category->refresh();
        $this->assertNotSame($firstLogo, $category->logo);
        Storage::disk('public')->assertMissing($firstLogo);
        Storage::disk('public')->assertExists($category->logo);
    }

    public function test_deleting_a_category_removes_its_logo_file(): void
    {
        Storage::fake('public');

        $category = Category::create([
            'name' => 'Disposable Category',
            'slug' => 'disposable-category',
            'logo' => 'categories/disposable.png',
        ]);
        Storage::disk('public')->put($category->logo, 'x');

        $this->actingAs($this->admin)
            ->delete(route('categories.destroy', $category->id))
            ->assertRedirect()
            ->assertSessionHas('success', "Category 'Disposable Category' deleted successfully.");

        $this->assertDatabaseMissing('categories', ['id' => $category->id]);
        Storage::disk('public')->assertMissing('categories/disposable.png');
    }

    public function test_bulk_delete_names_the_removed_categories(): void
    {
        $one = Category::create(['name' => 'Bulk One', 'slug' => 'bulk-one']);
        $two = Category::create(['name' => 'Bulk Two', 'slug' => 'bulk-two']);

        $this->actingAs($this->admin)
            ->post(route('categories.bulk-delete'), ['ids' => [$one->id, $two->id]])
            ->assertSessionHas('success', "2 category(s) deleted: 'Bulk One', 'Bulk Two'.");

        $this->assertDatabaseMissing('categories', ['id' => $one->id]);
        $this->assertDatabaseMissing('categories', ['id' => $two->id]);
    }

    public function test_category_names_are_unique_case_insensitively(): void
    {
        $this->actingAs($this->admin)
            ->post(route('categories.store'), ['name' => 'qa category'])
            ->assertSessionHasErrors('name');

        $this->actingAs($this->admin)
            ->put(route('categories.update', $this->category->id), ['name' => 'QA CATEGORY'])
            ->assertSessionHasNoErrors();

        $this->assertSame('qa-category', $this->category->fresh()->slug);
    }

    public function test_csv_import_skips_duplicates_with_row_level_feedback(): void
    {
        $csv = implode("\n", [
            'name,description',
            'qA cAtEgOrY,duplicate of existing in another case',
            ',missing name',
            'Fresh Import Category,valid',
            'fresh import category,duplicate within the file',
        ]);

        $this->actingAs($this->admin)
            ->post(route('categories.import'), [
                'file' => UploadedFile::fake()->createWithContent('categories.csv', $csv),
            ]);

        $message = session('flash.warning');
        $this->assertSame(
            'Imported 1 category(s). 3 row(s) were skipped — the reasons are listed with the row numbers.',
            $message,
        );

        $reasons = session('import_errors');
        $this->assertIsArray($reasons);
        $this->assertContains("Row 2: 'qA cAtEgOrY' already exists in database", $reasons);
        $this->assertContains('Row 3: Name is required', $reasons);
        $this->assertContains("Row 5: 'fresh import category' is a duplicate in this file", $reasons);

        $this->assertDatabaseHas('categories', ['name' => 'Fresh Import Category', 'slug' => 'fresh-import-category']);
        $this->assertDatabaseMissing('categories', ['name' => 'qA cAtEgOrY']);
    }

    public function test_xlsx_import_reports_spreadsheet_row_numbers(): void
    {
        $path = $this->xlsx([
            ['name', 'description'],
            ['Xlsx Fresh Category', 'valid'],
            ['', 'blank name'],
            ['Existing Category Clash', 'valid'],
        ]);

        Category::create(['name' => 'Existing Category Clash', 'slug' => 'existing-category-clash']);

        $this->actingAs($this->admin)
            ->post(route('categories.import'), [
                'file' => new UploadedFile($path, 'categories.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true),
            ]);

        $message = session('flash.warning');
        $this->assertSame(
            'Imported 1 category(s). 2 row(s) were skipped — the reasons are listed with the row numbers.',
            $message,
        );

        $reasons = session('import_errors');
        $this->assertIsArray($reasons);
        $this->assertContains('Row 3: Name is required', $reasons);
        $this->assertContains("Row 4: 'Existing Category Clash' already exists in database", $reasons);

        unlink($path);
    }

    public function test_csv_rows_with_only_a_name_are_accepted(): void
    {
        $this->actingAs($this->admin)
            ->post(route('categories.import'), [
                'file' => UploadedFile::fake()->createWithContent(
                    'categories.csv',
                    "name,description\nOnly A Category\n"
                ),
            ]);

        $this->assertNull(session('import_errors'));
        $this->assertDatabaseHas('categories', ['name' => 'Only A Category']);
    }

    public function test_an_exported_category_sheet_can_be_imported_again(): void
    {
        $path = $this->xlsx([
            ['ID', 'Name', 'Slug', 'Description', 'Created Date'],
            [99, 'Category From Export', 'category-from-export', 'Round trip', '03 Dec 2026'],
        ]);

        $this->actingAs($this->admin)
            ->post(route('categories.import'), [
                'file' => new UploadedFile($path, 'categories_export.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true),
            ]);

        $this->assertNull(session('import_errors'));
        $this->assertDatabaseHas('categories', [
            'name' => 'Category From Export',
            'description' => 'Round trip',
        ]);

        unlink($path);
    }

    public function test_bulk_excel_export_opens_with_its_rows(): void
    {
        $response = $this->actingAs($this->admin)
            ->get(route('categories.bulk-export-excel', ['ids' => (string) $this->category->id]));

        $response->assertOk();

        $sheet = IOFactory::load(
            $response->baseResponse->getFile()->getPathname()
        )->getActiveSheet()->toArray();

        $this->assertSame('ID', $sheet[0][0]);
        $this->assertSame('Name', $sheet[0][1]);
        $this->assertSame($this->category->name, $sheet[1][1]);
    }

    public function test_importing_the_blank_template_reports_no_usable_rows(): void
    {
        $this->actingAs($this->admin)
            ->post(route('categories.import'), [
                'file' => UploadedFile::fake()->createWithContent('categories.csv', "name,description\n"),
            ]);

        $this->assertSame(
            'No categories were imported — the file had no usable rows.',
            session('flash.warning'),
        );
    }

    public function test_downloaded_template_contains_headers_only(): void
    {
        $response = $this->actingAs($this->admin)->get(route('categories.download-template'));

        $path = tempnam(sys_get_temp_dir(), 'template').'.xlsx';
        file_put_contents($path, $response->streamedContent());

        $sheet = IOFactory::load($path)->getActiveSheet();
        $this->assertSame('name', $sheet->getCell('A1')->getValue());
        $this->assertSame('description', $sheet->getCell('B1')->getValue());
        $this->assertSame(1, $sheet->getHighestDataRow());

        unlink($path);
    }
}
