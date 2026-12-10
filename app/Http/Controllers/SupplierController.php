<?php

namespace App\Http\Controllers;

use App\Models\Supplier;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon; // 🟢 Use the correct Model
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class SupplierController extends Controller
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
        $status = $request->input('status');
        $contact = $request->input('contact');

        // base query
        $query = Supplier::query(); // 🟢 Use Supplier Model

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if ($contact === 'with_contact') {
            $query->whereNotNull('contact_person')->where('contact_person', '!=', '');
        } elseif ($contact === 'without_contact') {
            $query->where(function ($q) {
                $q->whereNull('contact_person')->orWhere('contact_person', '');
            });
        }

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('slug', 'ilike', "%{$search}%")
                  // 🟢 Include new searchable fields
                    ->orWhere('contact_person', 'ilike', "%{$search}%")
                    ->orWhere('email', 'ilike', "%{$search}%");
            });
        }

        // Apply Date Range Filter (Logic remains the same)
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

        // counts for UI
        $totalCount = Supplier::count(); // 🟢 Use Supplier Model
        $filteredCount = $query->count();

        // If perPage === -1, return all results as an array (no paginator links)
        if ($perPage === -1) {
            $all = $query->latest()->get()->map(function (Supplier $supplier) { // 🟢 Use Supplier Model
                return [
                    'id' => $supplier->id,
                    'name' => $supplier->name,
                    'slug' => $supplier->slug,
                    'contact_person' => $supplier->contact_person, // 🟢 New Field
                    'phone' => $supplier->phone,                   // 🟢 New Field
                    'email' => $supplier->email,                   // 🟢 New Field
                    'address' => $supplier->address,               // 🟢 New Field
                    'is_active' => $supplier->is_active,
                    'created_at' => $supplier->created_at ? $supplier->created_at->format('d M Y') : null,
                ];
            });

            $suppliers = [ // 🟢 Rename variable
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            // Normal pagination path
            $paginator = $query->latest()->paginate($perPage)->withQueryString();

            // transform items to match frontend shape
            $paginator->getCollection()->transform(function (Supplier $supplier) { // 🟢 Use Supplier Model
                return [
                    'id' => $supplier->id,
                    'name' => $supplier->name,
                    'slug' => $supplier->slug,
                    'contact_person' => $supplier->contact_person, // 🟢 New Field
                    'phone' => $supplier->phone,                   // 🟢 New Field
                    'email' => $supplier->email,                   // 🟢 New Field
                    'address' => $supplier->address,               // 🟢 New Field
                    'is_active' => $supplier->is_active,
                    'created_at' => $supplier->created_at ? $supplier->created_at->format('d M Y') : null,
                ];
            });

            $suppliers = $paginator; // 🟢 Rename variable
        }

        $stats = [
            'total' => $totalCount,
            'active' => Supplier::where('is_active', true)->count(),
            'inactive' => Supplier::where('is_active', false)->count(),
            'with_contact' => Supplier::whereNotNull('contact_person')
                ->where('contact_person', '!=', '')
                ->count(),
        ];

        return Inertia::render('suppliers/index', [ // 🟢 Correct Inertia path
            'suppliers' => $suppliers, // 🟢 Rename variable
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'status', 'contact']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats,
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        // ✅ 1. Validate input
        // 🟢 Normalize phone number before validation (User friendly!)
        if ($request->has('phone') && ! empty($request->input('phone'))) {
            $num = preg_replace('/[^0-9]/', '', $request->input('phone'));
            if (str_starts_with($num, '01') || str_starts_with($num, '07')) {
                $num = '254'.substr($num, 1);
            } elseif (str_starts_with($num, '1') || str_starts_with($num, '7')) {
                $num = '254'.$num;
            }
            $request->merge(['phone' => $num]);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255|unique:suppliers,name',
            'contact_person' => 'nullable|string|max:255',
            'phone' => ['nullable', 'string', 'regex:/^254[0-9]{9}$/'],
            'email' => 'nullable|email|unique:suppliers,email',
            'address' => 'nullable|string',
            'is_active' => 'boolean',
        ], [
            'phone.regex' => 'Please insert a valid number (12 digits starting with 254).',
            'email.email' => 'Please insert correct email format.',
        ]);

        // ✅ 2. Generate slug automatically
        $validated['slug'] = \Str::slug($validated['name']);

        // ❌ Removed Logo Handling (Steps 3 & 4)

        // ✅ 3. Create supplier record
        Supplier::create($validated); // 🟢 Use Supplier Model

        // ✅ 4. Return back with flash success (Inertia expects this)
        return redirect()
            ->route('suppliers.index') // 🟢 Correct route
            ->with('flash.success', 'Supplier created successfully.');
    }

    /**
     * Display the specified resource.
     */
    public function show(Supplier $supplier) // 🟢 Use Supplier Model
    {
        //
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Supplier $supplier) // 🟢 Use Supplier Model
    {
        // 🟢 FIX: Add unique rule, ignoring the current supplier's ID
        // 🟢 Normalize phone number before validation
        if ($request->has('phone') && ! empty($request->input('phone'))) {
            $num = preg_replace('/[^0-9]/', '', $request->input('phone'));
            if (str_starts_with($num, '01') || str_starts_with($num, '07')) {
                $num = '254'.substr($num, 1);
            } elseif (str_starts_with($num, '1') || str_starts_with($num, '7')) {
                $num = '254'.$num;
            }
            $request->merge(['phone' => $num]);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255|unique:suppliers,name,'.$supplier->id,
            'contact_person' => 'nullable|string|max:255',
            'phone' => ['nullable', 'string', 'regex:/^254[0-9]{9}$/'],
            'email' => ['nullable', 'email', 'unique:suppliers,email,'.$supplier->id],
            'address' => 'nullable|string',
            'is_active' => 'boolean',
        ], [
            'phone.regex' => 'Please insert a valid number (12 digits starting with 254).',
            'email.email' => 'Please insert correct email format.',
        ]);

        // 🟢 FIX: Generate the new slug from the validated name
        $validated['slug'] = Str::slug($validated['name']);

        // ❌ Removed Logo Handling

        $supplier->update($validated); // 🟢 Use Supplier Model

        return back()->with('success', 'Supplier updated successfully.');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Supplier $supplier)
    {
        // 1. Check for blockers
        $blockers = $supplier->getDeletionBlockers();

        // 2. If there are blockers, abort and send them back to the frontend
        if (! empty($blockers)) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        // 3. Safe to delete
        $supplier->delete();

        return redirect()->back()->with('success', 'Supplier deleted successfully');
    }

    public function exportSinglePdf(Supplier $supplier) // 🟢 Use Supplier Model
    {

        $pdf = Pdf::loadView('suppliers.supplier-single', compact('supplier')) // 🟢 Correct view
            ->setPaper('a4', 'portrait');

        return $pdf->stream("supplier_{$supplier->id}.pdf"); // 🟢 Correct file name
    }

    public function exportSingleExcel(Supplier $supplier)
    {
        return Excel::download(
            new class($supplier) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithColumnFormatting, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $supplier;

                public function __construct($supplier)
                {
                    $this->supplier = $supplier;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->supplier->id,
                        'Name' => $this->supplier->name,
                        'Slug' => $this->supplier->slug,
                        'Contact Person' => $this->supplier->contact_person,
                        'Email' => $this->supplier->email,
                        // 🟢 Prepend apostrophe to force text format in Excel
                        'Phone' => $this->supplier->phone ? "'".$this->supplier->phone : '',
                        'Address' => $this->supplier->address,
                        'Active' => $this->supplier->is_active ? 'Yes' : 'No',
                        'Created Date' => optional($this->supplier->created_at)->format('d M Y'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Slug', 'Contact Person', 'Email', 'Phone', 'Address', 'Active', 'Created Date'];
                }

                public function columnFormats(): array
                {
                    return [
                        'F' => \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT,
                    ];
                }
            },
            "supplier_{$supplier->id}.xlsx"
        );
    }

    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids)) {
            return back()->with('error', 'No suppliers selected.');
        }

        $suppliers = Supplier::whereIn('id', $ids)->get();
        $allBlockers = [];

        // 1. Check every selected supplier for blockers
        foreach ($suppliers as $supplier) {
            $blockers = $supplier->getDeletionBlockers();
            if (! empty($blockers)) {
                $allBlockers[$supplier->name] = $blockers;
            }
        }

        // 2. If ANY supplier has blockers, abort the whole bulk action
        if (! empty($allBlockers)) {
            $errorMessage = 'Cannot delete selected suppliers. ';
            foreach ($allBlockers as $name => $reasons) {
                $errorMessage .= "[$name]: ".implode('; ', $reasons).' ';
            }

            return back()->with('error', $errorMessage);
        }

        // 3. Safe to delete all
        Supplier::whereIn('id', $ids)->delete();

        return back()->with('success', count($ids).' supplier(s) deleted successfully.');
    }

    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $suppliers = Supplier::whereIn('id', $ids)->get(); // 🟢 Use Supplier Model

        if ($suppliers->isEmpty()) {
            return back()->with('error', 'No suppliers selected for export.'); // 🟢 Correct message
        }

        $pdf = Pdf::loadView('suppliers.supplier-bulk-pdf', compact('suppliers')) // 🟢 Correct view
            ->setPaper('a4', 'portrait');

        return $pdf->download('suppliers_export.pdf'); // 🟢 Correct file name
    }

    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $suppliers = Supplier::whereIn('id', $ids)->get();

        if ($suppliers->isEmpty()) {
            return back()->with('error', 'No suppliers selected for export.');
        }

        return Excel::download(
            new class($suppliers) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithColumnFormatting, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $suppliers;

                public function __construct($suppliers)
                {
                    $this->suppliers = $suppliers;
                }

                public function collection()
                {
                    return $this->suppliers->map(fn ($supplier) => [
                        'ID' => $supplier->id,
                        'Name' => $supplier->name,
                        'Slug' => $supplier->slug,
                        'Contact Person' => $supplier->contact_person,
                        'Email' => $supplier->email,
                        // 🟢 Prepend apostrophe to force text format in Excel
                        'Phone' => $supplier->phone ? "'".$supplier->phone : '',
                        'Address' => $supplier->address,
                        'Active' => $supplier->is_active ? 'Yes' : 'No',
                        'Created Date' => optional($supplier->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Slug', 'Contact Person', 'Email', 'Phone', 'Address', 'Active', 'Created Date'];
                }

                public function columnFormats(): array
                {
                    return [
                        'F' => \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT,
                    ];
                }
            },
            'suppliers_export.xlsx'
        );
    }

    // 🧾 Download Excel Template
    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        // Headers
        $sheet->setCellValue('A1', 'name');
        $sheet->setCellValue('B1', 'contact_person');
        $sheet->setCellValue('C1', 'phone (e.g., 254722988486)'); // 🟢 Added guidance
        $sheet->setCellValue('D1', 'email');
        $sheet->setCellValue('E1', 'address');

        // 🟢 Force the whole phone column to TEXT so Excel never shows 2.54712E+11
        $sheet->getStyle('C')->getNumberFormat()->setFormatCode(
            \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT
        );

        // Example Row
        $sheet->setCellValue('A2', 'Sample Supplier Co');
        $sheet->setCellValue('B2', 'John Smith');
        // Explicit STRING write: stops PhpSpreadsheet auto-converting to a number
        $sheet->setCellValueExplicit('C2', '254712345678', \PhpOffice\PhpSpreadsheet\Cell\DataType::TYPE_STRING);
        $sheet->setCellValue('D2', 'contact@supplier.com');
        $sheet->setCellValue('E2', '123 Main St, City');

        // Auto-size columns
        foreach (range('A', 'E') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        // Output file
        $writer = new Xlsx($spreadsheet);
        $filename = 'suppliers_template.xlsx'; // 🟢 Correct file name

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename);
    }

    // 📥 Import Suppliers (Excel or CSV)
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|mimes:xlsx,csv,txt|max:4096',
        ]);

        $file = $request->file('file');
        $extension = $file->getClientOriginalExtension();
        $rows = [];

        try {
            if ($extension === 'csv' || $extension === 'txt') {
                if (($handle = fopen($file->getRealPath(), 'r')) !== false) {
                    $headerRaw = fgetcsv($handle, 1000, ',');
                    $header = array_map(function ($col) {
                        $col = strtolower(trim((string) $col));

                        return preg_split('/[\s(]/', $col)[0];
                    }, $headerRaw);

                    while (($data = fgetcsv($handle, 1000, ',')) !== false) {
                        if (count($header) === count($data)) {
                            $rows[] = array_combine($header, $data);
                        }
                    }
                    fclose($handle);
                }
            } else {
                $sheets = Excel::toArray(new \stdClass, $file);
                $rows = $sheets[0] ?? [];
                if (empty($rows)) {
                    return back()->with('error', 'The file appears to be empty.');
                }
                $header = array_map(function ($col) {
                    $col = strtolower(trim((string) $col));

                    return preg_split('/[\s(]/', $col)[0];
                }, $rows[0]);
                unset($rows[0]);
                $rows = array_map(function ($r) use ($header) {
                    if (count($header) !== count($r)) {
                        return [];
                    }

                    return array_combine($header, array_map('trim', $r));
                }, $rows);
            }
        } catch (\Exception $e) {
            return back()->with('error', 'Error reading the file: '.$e->getMessage());
        }

        $imported = 0;
        $errors = [];

        foreach ($rows as $index => $row) {
            if (empty($row)) {
                continue;
            }

            $name = trim($row['name'] ?? '');
            if (empty($name)) {
                continue;
            }

            $email = trim($row['email'] ?? '');
            $phone = $row['phone'] ?? null;

            // 🟢 NORMALIZE PHONE NUMBER FOR IMPORTS
            if ($phone) {
                $phone = preg_replace('/[^0-9]/', '', (string) $phone);
                if (str_starts_with($phone, '01') || str_starts_with($phone, '07')) {
                    $phone = '254'.substr($phone, 1);
                } elseif (str_starts_with($phone, '1') || str_starts_with($phone, '7')) {
                    $phone = '254'.$phone;
                } elseif (str_starts_with($phone, '25401') || str_starts_with($phone, '25407')) {
                    $phone = '254'.substr($phone, 4);
                }

                if (! preg_match('/^254[0-9]{9}$/', $phone)) {
                    $errors[] = 'Row '.($index + 2).": Invalid phone '{$row['phone']}'. Must be 12 digits starting with 254.";

                    continue;
                }
            }

            $baseSlug = Str::slug($name);
            $slug = $baseSlug;

            // Check existence by name, slug, or email
            $exists = Supplier::where('slug', $slug)
                ->orWhere('name', $name)
                ->orWhere('email', $email)
                ->exists();

            if ($exists) {
                $errors[] = 'Row '.($index + 2).": Supplier '{$name}' already exists.";

                continue;
            }

            try {
                Supplier::create([
                    'name' => $name,
                    'slug' => $slug,
                    'contact_person' => $row['contact_person'] ?? null,
                    'phone' => $phone,
                    'email' => $email ?: null,
                    'address' => $row['address'] ?? null,
                    'is_active' => true,
                ]);
                $imported++;
            } catch (\Exception $e) {
                $errors[] = 'Row '.($index + 2).": Failed ({$e->getMessage()}).";
            }
        }

        // --- Final Response ---
        if (! empty($errors)) {
            $skipped = implode('; ', array_slice($errors, 0, 6));
            $more = count($errors) > 6 ? ' …' : '';
            $message = "{$imported} imported, ".count($errors)." skipped: {$skipped}{$more}";

            return back()->with('flash.warning', $message);
        }

        return back()->with('flash.success', "{$imported} supplier(s) imported successfully.");
    }
}
