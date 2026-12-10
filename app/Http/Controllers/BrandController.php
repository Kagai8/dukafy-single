<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class BrandController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $usage = $request->input('usage');

        // base query
        $query = Brand::query()->withCount('products');

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('slug', 'ilike', "%{$search}%")
                    ->orWhere('description', 'ilike', "%{$search}%");
            });
        }

        if ($usage === 'in_use') {
            $query->has('products');
        } elseif ($usage === 'unused') {
            $query->doesntHave('products');
        }

        // 🟢 NEW: Apply Date Range Filter (Using 'created_at' column)
        if ($dateFrom || $dateTo) {
            // Parse dates, setting time to start/end of day for accurate range query
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            // If only start date is provided, filter from that day onwards
            if ($start && ! $end) {
                $query->where('created_at', '>=', $start);
            }
            // If only end date is provided, filter up to that day
            elseif (! $start && $end) {
                $query->where('created_at', '<=', $end);
            }
            // If both are provided, use whereBetween
            elseif ($start && $end) {
                $query->whereBetween('created_at', [$start, $end]);
            }
        }
        // END NEW DATE FILTER LOGIC

        // counts for UI
        $totalCount = Brand::count();
        $filteredCount = $query->count();

        // If perPage === -1, return all results as an array (no paginator links)
        if ($perPage === -1) {
            $all = $query->latest()->get()->map(function (Brand $brand) {
                return [
                    'id' => $brand->id,
                    'name' => $brand->name,
                    'slug' => $brand->slug,
                    'description' => $brand->description,
                    // return publicly accessible URL if stored (assumes disk=public)
                    'logo' => $brand->logo ? Storage::disk('public')->url($brand->logo) : null,
                    'created_at' => $brand->created_at ? $brand->created_at->format('d M Y') : null,
                    'products_count' => $brand->products_count ?? 0,
                ];
            });

            $brands = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [], // frontend expects links (empty when showing all)
            ];
        } else {
            // Normal pagination path
            $paginator = $query->latest()->paginate($perPage)->withQueryString();

            // transform items to match frontend shape (format dates, logo url...):
            $paginator->getCollection()->transform(function (Brand $brand) {
                return [
                    'id' => $brand->id,
                    'name' => $brand->name,
                    'slug' => $brand->slug,
                    'description' => $brand->description,
                    'logo' => $brand->logo ? Storage::disk('public')->url($brand->logo) : null,
                    'created_at' => $brand->created_at ? $brand->created_at->format('d M Y') : null,
                    'products_count' => $brand->products_count ?? 0,
                ];
            });

            $brands = $paginator;
        }

        $topBrand = Brand::withCount('products')
            ->orderByDesc('products_count')
            ->first();

        return Inertia::render('brands/index', [
            'brands' => $brands,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'usage']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => [
                'total' => $totalCount,
                'in_use' => Brand::has('products')->count(),
                'unused' => Brand::doesntHave('products')->count(),
                'top_brand' => $topBrand?->name,
                'top_brand_products' => $topBrand?->products_count ?? 0,
            ],
        ]);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        //
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        // ✅ 1. Validate input
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', $this->nameUniqueRule()],
            'description' => 'nullable|string',
            'logo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $validated['name'] = trim($validated['name']);
        if ($validated['name'] === '') {
            return back()->withErrors(['name' => 'The name field is required.']);
        }

        // ✅ 2. Generate slug automatically
        $validated['slug'] = $this->uniqueSlug($validated['name']);

        // ✅ 3. Handle logo upload
        if ($request->hasFile('logo')) {
            $validated['logo'] = $request->file('logo')->store('brands', 'public');
        }

        // ✅ 4. Create brand record
        Brand::create($validated);

        // ✅ 5. Return back with flash success (Inertia expects this)
        return redirect()
            ->route('brands.index')
            ->with('flash.success', "Brand '{$validated['name']}' created successfully.");
    }

    /**
     * Display the specified resource.
     */
    public function show(Brand $brand)
    {
        //
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Brand $brand)
    {
        $validated = $request->validate([
            // 🟢 Enforce uniqueness but ignore the current brand's ID
            'name' => ['required', 'string', 'max:255', $this->nameUniqueRule($brand->id)],
            'description' => 'nullable|string',
            'logo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $validated['name'] = trim($validated['name']);
        if ($validated['name'] === '') {
            return back()->withErrors(['name' => 'The name field is required.']);
        }

        // 🟢 FIX: Remove 'logo' from the array initially.
        // This prevents overwriting the existing DB value with 'null' if no new file is sent.
        unset($validated['logo']);

        if ($request->hasFile('logo')) {
            // 1. Delete old image if it exists
            if ($brand->logo && \Illuminate\Support\Facades\Storage::disk('public')->exists($brand->logo)) {
                \Illuminate\Support\Facades\Storage::disk('public')->delete($brand->logo);
            }

            // 2. Store new image and add key back to array
            $validated['logo'] = $request->file('logo')->store('brands', 'public');
        }

        if ($validated['name'] !== $brand->name) {
            $validated['slug'] = $this->uniqueSlug($validated['name'], $brand->id);
        }

        $brand->update($validated);

        return back()->with('success', "Brand '{$validated['name']}' updated successfully.");
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Brand $brand)
    {
        if ($blockers = $brand->getDeletionBlockers()) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        // Optional: delete the logo file if it exists
        if ($brand->logo && Storage::disk('public')->exists($brand->logo)) {
            Storage::disk('public')->delete($brand->logo);
        }

        $name = $brand->name;
        $brand->delete();

        return redirect()->back()->with('success', "Brand '{$name}' deleted successfully.");
    }

    public function exportSinglePdf(Brand $brand)
    {
        $pdf = Pdf::loadView('brands.brand-single', compact('brand'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("brand_{$brand->id}.pdf");
    }

    public function exportSingleExcel(Brand $brand)
    {
        return Excel::download(
            new class($brand) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $brand;

                public function __construct($brand)
                {
                    $this->brand = $brand;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->brand->id,
                        'Name' => $this->brand->name,
                        'Slug' => $this->brand->slug,
                        'Description' => $this->brand->description,
                        'Created Date' => $this->brand->created_at->format('d M Y'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Slug', 'Description', 'Created Date'];
                }
            },
            "brand_{$brand->id}.xlsx"
        );
    }

    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids)) {
            return back()->with('error', 'No brands selected.');
        }

        $brands = Brand::whereIn('id', $ids)->get();

        $blocked = [];
        foreach ($brands as $brand) {
            if ($reasons = $brand->getDeletionBlockers()) {
                $blocked[$brand->name] = $reasons;
            }
        }

        if ($blocked !== []) {
            $message = 'Cannot delete selected brands. '.collect($blocked)
                ->map(fn (array $reasons, string $name) => "[{$name}]: ".implode('; ', $reasons))
                ->implode(' ');

            return back()->with('error', $message);
        }

        foreach ($brands as $brand) {
            if ($brand->logo && Storage::disk('public')->exists($brand->logo)) {
                Storage::disk('public')->delete($brand->logo);
            }
            $brand->delete();
        }

        $count = $brands->count();
        $names = $brands->take(3)->pluck('name')->map(fn (string $name) => "'{$name}'")->implode(', ');
        $suffix = $count > 3 ? ', …' : '';

        return back()->with('success', "{$count} brand(s) deleted: {$names}{$suffix}.");
    }

    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $brands = Brand::whereIn('id', $ids)->get();

        if ($brands->isEmpty()) {
            return back()->with('error', 'No brands selected for export.');
        }

        $pdf = Pdf::loadView('brands.brand-bulk-pdf', compact('brands'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('brands_export.pdf');
    }

    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $brands = Brand::whereIn('id', $ids)->get();

        if ($brands->isEmpty()) {
            return back()->with('error', 'No brands selected for export.');
        }

        return Excel::download(
            new class($brands) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $brands;

                public function __construct($brands)
                {
                    $this->brands = $brands;
                }

                public function collection()
                {
                    return $this->brands->map(fn ($brand) => [
                        'ID' => $brand->id,
                        'Name' => $brand->name,
                        'Slug' => $brand->slug,
                        'Description' => $brand->description,
                        'Created Date' => optional($brand->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Slug', 'Description', 'Created Date'];
                }
            },
            'brands_export.xlsx'
        );
    }

    // 🧾 Download Excel Template
    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        // Headers only — no sample row, so importing the blank template never
        // creates placeholder brands.
        $sheet->setCellValue('A1', 'name');
        $sheet->setCellValue('B1', 'description');

        // Auto-size columns
        foreach (range('A', 'B') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        // Output file
        $writer = new Xlsx($spreadsheet);
        $filename = 'brands_template.xlsx';

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    // 📥 Import Brands (Excel or CSV)
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|mimes:xlsx,csv,txt|max:4096',
        ], [
            'file.required' => 'Choose a file to import.',
            'file.mimes' => 'That file type is not supported — upload an .xlsx, .csv or .txt file.',
            'file.max' => 'That file is too large — keep it under 4 MB.',
        ]);

        $file = $request->file('file');
        $extension = $file->getClientOriginalExtension();
        $header = [];
        $rows = [];

        // 1. Parse File
        try {
            if ($extension === 'csv' || $extension === 'txt') {
                if (($handle = fopen($file->getRealPath(), 'r')) !== false) {
                    $headerRow = fgetcsv($handle, 1000, ',');
                    $header = $headerRow
                        ? array_map(fn ($col) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $col))), $headerRow)
                        : [];

                    while (($data = fgetcsv($handle, 1000, ',')) !== false) {
                        $rows[] = $data;
                    }
                    fclose($handle);
                }
            } else {
                $sheets = \Maatwebsite\Excel\Facades\Excel::toArray(new \stdClass, $file);
                $rawRows = $sheets[0] ?? [];
                if ($rawRows !== []) {
                    $headerRow = array_shift($rawRows);
                    $header = array_map(fn ($col) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $col))), (array) $headerRow);
                    $rows = array_values($rawRows);
                }
            }
        } catch (\Throwable $e) {
            return back()->with('error', 'Could not read the file. Please upload a valid Excel or CSV file.');
        }

        if (! in_array('name', $header)) {
            return back()->with('error', 'The file must contain a "name" column.');
        }

        $imported = 0;
        $importedNames = [];
        $errors = [];
        $seenNames = []; // Track duplicates within the file itself

        foreach ($rows as $offset => $row) {
            $rowNumber = $offset + 2; // spreadsheet row (header is row 1)

            if (! is_array($row)) {
                $errors[] = "Row {$rowNumber}: The row could not be read";

                continue;
            }

            // Missing trailing cells (common in CSV) are treated as blank
            // instead of rejecting the row.
            $row = array_pad(array_values($row), count($header), '');
            $row = array_slice($row, 0, count($header));

            if (implode('', array_map('strval', $row)) === '') {
                continue;
            }

            $data = array_combine($header, array_map(fn ($value) => trim((string) $value), $row));

            $name = $data['name'] ?? '';

            if ($name === '') {
                $errors[] = "Row {$rowNumber}: Name is required";

                continue;
            }

            $lowerName = mb_strtolower($name);

            // 1. Check duplicates already read from this file
            if (in_array($lowerName, $seenNames, true)) {
                $errors[] = "Row {$rowNumber}: '{$name}' is a duplicate in this file";

                continue;
            }

            // 2. Check DB Existence (case-insensitive)
            if (Brand::whereRaw('LOWER(name) = ?', [$lowerName])->exists()) {
                $errors[] = "Row {$rowNumber}: '{$name}' already exists in database";

                continue;
            }

            $seenNames[] = $lowerName;

            // 3. Create
            try {
                Brand::create([
                    'name' => $name,
                    'slug' => $this->uniqueSlug($name),
                    'description' => ($data['description'] ?? '') !== '' ? $data['description'] : null,
                ]);
                $imported++;
                $importedNames[] = $name;
            } catch (\Exception $e) {
                $errors[] = "Row {$rowNumber}: Failed ({$e->getMessage()})";
            }
        }

        // 4. Feedback
        if (! empty($errors)) {
            $shown = array_slice($errors, 0, 25);
            if (count($errors) > 25) {
                $shown[] = '…and '.(count($errors) - 25).' more problem(s).';
            }

            $message = "Imported {$imported} brand(s). ".count($errors).' row(s) were skipped — the reasons are listed with the row numbers.';

            return back()
                ->with('flash.warning', $message)
                ->with('import_errors', $shown);
        }

        if ($imported === 0) {
            return back()->with('flash.warning', 'No brands were imported — the file had no usable rows.');
        }

        $message = $imported === 1
            ? "Imported brand '{$importedNames[0]}'."
            : "Imported {$imported} brands: ".collect($importedNames)->take(3)->map(fn (string $name) => "'{$name}'")->implode(', ').($imported > 3 ? ', …' : '').'.';

        return back()->with('flash.success', $message);
    }

    /**
     * Case-insensitive uniqueness rule for brand names.
     */
    private function nameUniqueRule(?int $ignoreId = null): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail) use ($ignoreId) {
            $query = Brand::whereRaw('LOWER(name) = ?', [mb_strtolower(trim((string) $value))]);

            if ($ignoreId) {
                $query->where('id', '!=', $ignoreId);
            }

            if ($query->exists()) {
                $fail("A brand named '".trim((string) $value)."' already exists. Choose a different name.");
            }
        };
    }

    /**
     * Slug that is unique across brands, appending a numeric suffix when needed.
     */
    private function uniqueSlug(string $name, ?int $ignoreId = null): string
    {
        $base = \Illuminate\Support\Str::slug($name) ?: 'brand';
        $slug = $base;
        $suffix = 2;

        while (Brand::where('slug', $slug)
            ->when($ignoreId, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->exists()) {
            $slug = "{$base}-{$suffix}";
            $suffix++;
        }

        return $slug;
    }
}
