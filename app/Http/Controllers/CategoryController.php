<?php

namespace App\Http\Controllers;

use App\Models\Category;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class CategoryController extends Controller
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

        // 🟢 FIX 1: Add withCount('products') for Smart Delete
        $query = Category::query()->withCount('products');

        if ($usage === 'in_use') {
            $query->has('products');
        } elseif ($usage === 'unused') {
            $query->doesntHave('products');
        }

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('slug', 'ilike', "%{$search}%")
                    ->orWhere('description', 'ilike', "%{$search}%");
            });
        }

        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && ! $end) {
                $query->where('created_at', '>=', $start);
            } elseif (! $start && $end) {
                $query->where('created_at', '<=', $end);
            } elseif ($start && $end) {
                $query->whereBetween('created_at', [$start, $end]);
            }
        }

        $totalCount = Category::count();
        $filteredCount = $query->count();

        $topCategory = Category::withCount('products')
            ->orderByDesc('products_count')
            ->first();

        $stats = [
            'total' => $totalCount,
            'in_use' => Category::has('products')->count(),
            'unused' => Category::doesntHave('products')->count(),
            'top_category' => $topCategory?->name,
            'top_category_products' => $topCategory?->products_count ?? 0,
        ];

        if ($perPage === -1) {
            $all = $query->latest()->get()->map(function (Category $category) {
                return [
                    'id' => $category->id,
                    'name' => $category->name,
                    'slug' => $category->slug,
                    'description' => $category->description,
                    'logo' => $category->logo ? Storage::disk('public')->url($category->logo) : null,
                    'created_at' => $category->created_at ? $category->created_at->format('d M Y') : null,
                    'products_count' => $category->products_count, // 🟢 Return count
                ];
            });

            $categories = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();

            $paginator->getCollection()->transform(function (Category $category) {
                return [
                    'id' => $category->id,
                    'name' => $category->name,
                    'slug' => $category->slug,
                    'description' => $category->description,
                    'logo' => $category->logo ? Storage::disk('public')->url($category->logo) : null,
                    'created_at' => $category->created_at ? $category->created_at->format('d M Y') : null,
                    'products_count' => $category->products_count, // 🟢 Return count
                ];
            });

            $categories = $paginator;
        }

        // 🟢 NOTE: Ensure your React Page is expecting 'categories' prop, not 'brands'
        return Inertia::render('categories/index', [
            'categories' => $categories,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'usage']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats,
        ]);
    }

    public function create()
    {
        //
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', $this->nameUniqueRule()],
            'description' => 'nullable|string',
            'logo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $validated['name'] = trim($validated['name']);
        if ($validated['name'] === '') {
            return back()->withErrors(['name' => 'The name field is required.']);
        }

        $validated['slug'] = $this->uniqueSlug($validated['name']);

        if ($request->hasFile('logo')) {
            $validated['logo'] = $request->file('logo')->store('categories', 'public');
        }

        Category::create($validated);

        return redirect()
            ->route('categories.index')
            ->with('success', "Category '{$validated['name']}' created successfully.");
    }

    public function show(Category $category)
    {
        //
    }

    public function edit(Category $category)
    {
        //
    }

    public function update(Request $request, Category $category)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', $this->nameUniqueRule($category->id)],
            'description' => 'nullable|string',
            'logo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $validated['name'] = trim($validated['name']);
        if ($validated['name'] === '') {
            return back()->withErrors(['name' => 'The name field is required.']);
        }

        unset($validated['logo']);

        if ($request->hasFile('logo')) {
            if ($category->logo && Storage::disk('public')->exists($category->logo)) {
                Storage::disk('public')->delete($category->logo);
            }
            $validated['logo'] = $request->file('logo')->store('categories', 'public');
        }

        if ($validated['name'] !== $category->name) {
            $validated['slug'] = $this->uniqueSlug($validated['name'], $category->id);
        }

        $category->update($validated);

        return back()->with('success', "Category '{$validated['name']}' updated successfully.");
    }

    public function destroy(Category $category)
    {
        if ($blockers = $category->getDeletionBlockers()) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        if ($category->logo && Storage::disk('public')->exists($category->logo)) {
            Storage::disk('public')->delete($category->logo);
        }

        $name = $category->name;
        $category->delete();

        return redirect()->back()->with('success', "Category '{$name}' deleted successfully.");
    }

    // ... Export methods (unchanged) ...
    public function exportSinglePdf(Category $category)
    {
        $pdf = Pdf::loadView('categories.category-single', compact('category'))->setPaper('a4', 'portrait');

        return $pdf->stream("category_{$category->id}.pdf");
    }

    public function exportSingleExcel(Category $category)
    {
        return Excel::download(new class($category) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $category;

            public function __construct($category)
            {
                $this->category = $category;
            }

            public function collection()
            {
                return collect([['ID' => $this->category->id, 'Name' => $this->category->name, 'Slug' => $this->category->slug, 'Description' => $this->category->description, 'Created Date' => $this->category->created_at->format('d M Y')]]);
            }

            public function headings(): array
            {
                return ['ID', 'Name', 'Slug', 'Description', 'Created Date'];
            }
        }, "category_{$category->id}.xlsx");
    }

    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);
        if (empty($ids)) {
            return back()->with('error', 'No categories selected.');
        }

        $categories = Category::whereIn('id', $ids)->get();

        $blocked = [];
        foreach ($categories as $category) {
            if ($reasons = $category->getDeletionBlockers()) {
                $blocked[$category->name] = $reasons;
            }
        }

        if ($blocked !== []) {
            $message = 'Cannot delete selected categories. '.collect($blocked)
                ->map(fn (array $reasons, string $name) => "[{$name}]: ".implode('; ', $reasons))
                ->implode(' ');

            return back()->with('error', $message);
        }

        foreach ($categories as $category) {
            if ($category->logo && Storage::disk('public')->exists($category->logo)) {
                Storage::disk('public')->delete($category->logo);
            }
            $category->delete();
        }

        $count = $categories->count();
        $names = $categories->take(3)->pluck('name')->map(fn (string $name) => "'{$name}'")->implode(', ');
        $suffix = $count > 3 ? ', …' : '';

        return back()->with('success', "{$count} category(s) deleted: {$names}{$suffix}.");
    }

    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $categories = Category::whereIn('id', $ids)->get();
        if ($categories->isEmpty()) {
            return back()->with('error', 'No categories selected.');
        }
        $pdf = Pdf::loadView('categories.category-bulk-pdf', compact('categories'))->setPaper('a4', 'portrait');

        return $pdf->download('categories_export.pdf');
    }

    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $categories = Category::whereIn('id', $ids)->get();
        if ($categories->isEmpty()) {
            return back()->with('error', 'No categories selected.');
        }

        return Excel::download(new class($categories) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $categories;

            public function __construct($categories)
            {
                $this->categories = $categories;
            }

            public function collection()
            {
                return $this->categories->map(fn ($category) => ['ID' => $category->id, 'Name' => $category->name, 'Slug' => $category->slug, 'Description' => $category->description, 'Created Date' => optional($category->created_at)->format('d M Y')]);
            }

            public function headings(): array
            {
                return ['ID', 'Name', 'Slug', 'Description', 'Created Date'];
            }
        }, 'categories_export.xlsx');
    }

    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        // Headers only — no sample row, so importing the blank template never
        // creates placeholder categories.
        $sheet->setCellValue('A1', 'name');
        $sheet->setCellValue('B1', 'description');

        foreach (range('A', 'B') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        $writer = new Xlsx($spreadsheet);

        return response()->streamDownload(fn () => $writer->save('php://output'), 'categories_template.xlsx', [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    // 📥 Import Categories (Excel or CSV)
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

            // 2. Check DB existence (case-insensitive)
            if (Category::whereRaw('LOWER(name) = ?', [$lowerName])->exists()) {
                $errors[] = "Row {$rowNumber}: '{$name}' already exists in database";

                continue;
            }

            $seenNames[] = $lowerName;

            // 3. Create
            try {
                Category::create([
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

            $message = "Imported {$imported} category(s). ".count($errors).' row(s) were skipped — the reasons are listed with the row numbers.';

            return back()
                ->with('flash.warning', $message)
                ->with('import_errors', $shown);
        }

        if ($imported === 0) {
            return back()->with('flash.warning', 'No categories were imported — the file had no usable rows.');
        }

        $message = $imported === 1
            ? "Imported category '{$importedNames[0]}'."
            : "Imported {$imported} categories: ".collect($importedNames)->take(3)->map(fn (string $name) => "'{$name}'")->implode(', ').($imported > 3 ? ', …' : '').'.';

        return back()->with('flash.success', $message);
    }

    /**
     * Case-insensitive uniqueness rule for category names.
     */
    private function nameUniqueRule(?int $ignoreId = null): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail) use ($ignoreId) {
            $query = Category::whereRaw('LOWER(name) = ?', [mb_strtolower(trim((string) $value))]);

            if ($ignoreId) {
                $query->where('id', '!=', $ignoreId);
            }

            if ($query->exists()) {
                $fail("A category named '".trim((string) $value)."' already exists. Choose a different name.");
            }
        };
    }

    /**
     * Slug that is unique across categories, appending a numeric suffix when needed.
     */
    private function uniqueSlug(string $name, ?int $ignoreId = null): string
    {
        $base = \Illuminate\Support\Str::slug($name) ?: 'category';
        $slug = $base;
        $suffix = 2;

        while (Category::where('slug', $slug)
            ->when($ignoreId, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->exists()) {
            $slug = "{$base}-{$suffix}";
            $suffix++;
        }

        return $slug;
    }
}
