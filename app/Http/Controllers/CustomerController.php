<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class CustomerController extends Controller
{
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $hasEmail = $request->input('has_email');
        $minCredit = $request->input('min_credit');
        $maxCredit = $request->input('max_credit');

        $query = Customer::query();

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('number', 'ilike', "%{$search}%")
                    ->orWhere('email', 'ilike', "%{$search}%");
            });
        }

        if ($hasEmail === 'yes') {
            $query->whereNotNull('email')->where('email', '!=', '');
        } elseif ($hasEmail === 'no') {
            $query->where(fn ($q) => $q->whereNull('email')->orWhere('email', ''));
        }

        if (is_numeric($minCredit)) {
            $query->where('credit_limit', '>=', $minCredit);
        }

        if (is_numeric($maxCredit)) {
            $query->where('credit_limit', '<=', $maxCredit);
        }

        // Apply Date Range Filter
        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;
            if ($start && $end) {
                $query->whereBetween('created_at', [$start, $end]);
            } elseif ($start) {
                $query->where('created_at', '>=', $start);
            } elseif ($end) {
                $query->where('created_at', '<=', $end);
            }
        }

        $totalCount = Customer::count();
        $filteredCount = $query->count();

        $transformer = function (Customer $customer) {
            return [
                'id' => $customer->id,
                'name' => $customer->name,
                'number' => $customer->number,
                'email' => $customer->email,
                'credit_limit' => $customer->credit_limit,
                'loyalty_points' => $customer->loyalty_points ?? 0,
                'created_at' => $customer->created_at ? $customer->created_at->format('d M Y') : null,
            ];
        };

        if ($perPage === -1) {
            $all = $query->latest()->get()->map($transformer);
            $customers = ['data' => $all, 'total' => $filteredCount, 'per_page' => $perPage, 'from' => $all->count() ? 1 : 0, 'to' => $all->count(), 'links' => []];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transformer);
            $customers = $paginator;
        }

        return Inertia::render('customers/index', [
            'customers' => $customers,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'has_email', 'min_credit', 'max_credit']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => [
                'total' => $totalCount,
                'with_phone' => Customer::whereNotNull('number')->where('number', '!=', '')->count(),
                'credit_accounts' => Customer::where('credit_limit', '>', 0)->count(),
                'outstanding' => (float) \App\Models\CustomerDebt::where('status', 'active')->sum('balance'),
            ],
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255|unique:customers,name',
            // Accepts: 2547..., 07..., 7..., +2547...
            'number' => ['nullable', 'string', 'regex:/^(?:\+?254|0)?7\d{8}$/'],
            'email' => 'nullable|email|max:255|unique:customers,email',
            'credit_limit' => 'nullable|numeric|min:0',
            'loyalty_points' => 'nullable|numeric|min:0',
        ]);

        // 🟢 FORCE 254 FORMAT BEFORE SAVING
        if (! empty($validated['number'])) {
            $num = preg_replace('/[^0-9]/', '', $validated['number']);
            if (str_starts_with($num, '07')) {
                $num = '254'.substr($num, 1);
            } elseif (str_starts_with($num, '7')) {
                $num = '254'.$num;
            } elseif (str_starts_with($num, '25407')) {
                $num = '2547'.substr($num, 4);
            }
            $validated['number'] = $num;
        }

        Customer::create($validated);

        return redirect()->route('customers.index')->with('flash.success', 'Customer created successfully.');
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Customer $customer)
    {
        if ($customer->isSystemRecord()) {
            return back()->with('error', 'The Walk-In Customer is a protected system record and cannot be edited.');
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('customers')->ignore($customer->id)],
            'number' => ['nullable', 'string', 'regex:/^(?:\+?254|0)?[17]\d{8}$/'],
            'email' => ['nullable', 'email', 'max:255', Rule::unique('customers')->ignore($customer->id)],
            'credit_limit' => 'nullable|numeric|min:0',
            'loyalty_points' => 'nullable|numeric|min:0',
        ]);

        // 🟢 FORCE 254 FORMAT BEFORE SAVING
        if (! empty($validated['number'])) {
            $num = preg_replace('/[^0-9]/', '', $validated['number']);
            if (str_starts_with($num, '01') || str_starts_with($num, '07')) {
                $num = '254'.substr($num, 1);
            } elseif (str_starts_with($num, '1') || str_starts_with($num, '7')) {
                $num = '254'.$num;
            } elseif (str_starts_with($num, '25401') || str_starts_with($num, '25407')) {
                $num = '254'.substr($num, 4);
            }
            $validated['number'] = $num;
        }

        $customer->update($validated);

        return back()->with('success', 'Customer updated successfully.');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Customer $customer)
    {
        // 1. Check for blockers
        $blockers = $customer->getDeletionBlockers();

        // 2. If there are blockers, abort and send them back to the frontend
        if (! empty($blockers)) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        // 3. Safe to delete
        $customer->delete();

        return redirect()->back()->with('success', 'Customer deleted successfully');
    }

    // --- Export/Import Logic (Simplified from UnitController) ---

    public function exportSinglePdf(Customer $customer)
    {
        // NOTE: You'll need to create 'customers.customer-single' view
        $pdf = Pdf::loadView('customers.customer-single', compact('customer'))->setPaper('a4', 'portrait');

        return $pdf->stream("customer_{$customer->id}.pdf");
    }

    /**
     * Export a single customer to Excel.
     */
    public function exportSingleExcel(Customer $customer)
    {
        return Excel::download(
            new class($customer) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithColumnFormatting, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $customer;

                public function __construct($customer)
                {
                    $this->customer = $customer;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->customer->id,
                        'Name' => $this->customer->name,
                        'Phone' => $this->customer->number ? "'".$this->customer->number : '',
                        'Email' => $this->customer->email,
                        'Credit Limit' => $this->customer->credit_limit,
                        'Loyalty Points' => $this->customer->loyalty_points ?? 0,
                        'Created Date' => optional($this->customer->created_at)->format('d M Y'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Phone', 'Email', 'Credit Limit', 'Loyalty Points', 'Created Date'];
                }

                public function columnFormats(): array
                {
                    return [
                        'C' => \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT,
                    ];
                }
            },
            "customer_{$customer->id}.xlsx"
        );
    }

    // ----------------------------------------------------------------------
    // 📦 BULK ACTIONS: Delete, Export PDF & Excel
    // ----------------------------------------------------------------------

    /**
     * Remove multiple customers.
     */
    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);
        if (empty($ids)) {
            return back()->with('error', 'No customers selected.');
        }

        $customers = Customer::whereIn('id', $ids)->get();
        $allBlockers = [];

        // 1. Check every selected customer for blockers
        foreach ($customers as $customer) {
            $blockers = $customer->getDeletionBlockers();
            if (! empty($blockers)) {
                $allBlockers[$customer->name] = $blockers;
            }
        }

        // 2. If ANY customer has blockers, abort the whole bulk action
        if (! empty($allBlockers)) {
            $errorMessage = 'Cannot delete selected customers. ';
            foreach ($allBlockers as $name => $reasons) {
                $errorMessage .= "[$name]: ".implode('; ', $reasons).' ';
            }

            return back()->with('error', $errorMessage);
        }

        // 3. Safe to delete all
        Customer::whereIn('id', $ids)->delete();

        return back()->with('success', count($ids).' customer(s) deleted successfully.');
    }

    /**
     * Export selected customers to PDF.
     */
    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $customers = Customer::whereIn('id', $ids)->get();
        if ($customers->isEmpty()) {
            return back()->with('error', 'No customers selected for export.');
        }

        // NOTE: You'll need to create 'customers.customer-bulk-pdf' view
        $pdf = Pdf::loadView('customers.customer-bulk-pdf', compact('customers'))->setPaper('a4', 'portrait');

        return $pdf->download('customers_export.pdf');
    }

    /**
     * Export selected customers to Excel.
     */
    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $customers = Customer::whereIn('id', $ids)->get();
        if ($customers->isEmpty()) {
            return back()->with('error', 'No customers selected for export.');
        }

        return Excel::download(
            new class($customers) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithColumnFormatting, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $customers;

                public function __construct($customers)
                {
                    $this->customers = $customers;
                }

                public function collection()
                {
                    return $this->customers->map(fn ($customer) => [
                        'ID' => $customer->id,
                        'Name' => $customer->name,
                        'Phone' => $customer->number ? "'".$customer->number : '',
                        'Email' => $customer->email,
                        'Credit Limit' => $customer->credit_limit,
                        'Loyalty Points' => $customer->loyalty_points ?? 0,
                        'Created Date' => optional($customer->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Phone', 'Email', 'Credit Limit', 'Loyalty Points', 'Created Date'];
                }

                public function columnFormats(): array
                {
                    return [
                        'C' => \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT,
                    ];
                }
            },
            'customers_export.xlsx'
        );
    }

    // ----------------------------------------------------------------------
    // 📥 IMPORT ACTIONS: Template & Import
    // ----------------------------------------------------------------------

    /**
     * Download Excel Template.
     */
    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setCellValue('A1', 'name');
        $sheet->setCellValue('B1', 'number (e.g., 254722988486)');
        $sheet->setCellValue('C1', 'email');
        $sheet->setCellValue('D1', 'credit_limit');
        $sheet->setCellValue('E1', 'loyalty_points');

        foreach (range('A', 'E') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }
        $writer = new Xlsx($spreadsheet);
        $filename = 'customers_template.xlsx';

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename);
    }

    /**
     * Import Customers (Excel or CSV).
     */
    public function import(Request $request)
    {
        $request->validate(['file' => 'required|mimes:xlsx,csv,txt|max:4096']);

        $file = $request->file('file');
        $extension = $file->getClientOriginalExtension();
        $rows = [];

        try {
            // Use Excel package to read both XLSX and CSV
            $sheets = Excel::toArray(new \stdClass, $file);
            $rows = $sheets[0] ?? [];

            if (empty($rows)) {
                return back()->with('error', 'The file appears to be empty or improperly formatted.');
            }

            // Extract header and map data
            $header = array_map(function ($col) {
                $col = strtolower(trim((string) $col));

                // Strip guidance text like "number (e.g., 254...)" down to the field key
                return preg_split('/[\s(]/', $col)[0];
            }, $rows[0]);
            unset($rows[0]); // Remove header row from data

            // Check if mandatory fields (name) are present
            if (! in_array('name', $header)) {
                return back()->with('error', 'The file must contain a "name" column.');
            }

            $rows = array_map(function ($row) use ($header) {
                if (count($header) !== count($row)) {
                    return [];
                }

                // Combine header with row data
                return array_combine($header, array_map('trim', $row));
            }, $rows);

        } catch (\Exception $e) {
            // Handle file reading errors
            return back()->with('error', 'Error reading the file: '.$e->getMessage());
        }

        $imported = 0;
        $errors = [];

        foreach ($rows as $index => $row) {
            $rowNumber = $index + 1;

            if (empty($row)) {
                $errors[] = "Row {$rowNumber}: Column count does not match the header.";

                continue;
            }

            // Blank rows (e.g. trailing empty lines) are skipped silently
            if (trim(implode('', array_map('strval', $row))) === '') {
                continue;
            }

            $name = trim((string) ($row['name'] ?? ''));
            if ($name === '') {
                $errors[] = "Row {$rowNumber}: Name is required.";

                continue;
            }
            $email = $row['email'] ?? null;
            $number = $row['number'] ?? null;
            $creditLimit = $row['credit_limit'] ?? 0.00;
            $loyaltyPoints = $row['loyalty_points'] ?? 0;

            // 🟢 NORMALIZE PHONE NUMBER FOR IMPORTS
            if ($number) {
                $number = preg_replace('/[^0-9]/', '', (string) $number);
                if (str_starts_with($number, '01') || str_starts_with($number, '07')) {
                    $number = '254'.substr($number, 1);
                } elseif (str_starts_with($number, '1') || str_starts_with($number, '7')) {
                    $number = '254'.$number;
                } elseif (str_starts_with($number, '25401') || str_starts_with($number, '25407')) {
                    $number = '254'.substr($number, 4);
                }

                if (! preg_match('/^254[0-9]{9}$/', $number)) {
                    $errors[] = "Row {$rowNumber}: Invalid phone '{$row['number']}'. Must be 12 digits starting with 254.";

                    continue;
                }
            }

            // --- Validation and Existence Check ---
            try {
                // 1. Check for existing customer by name
                $existingByName = Customer::where('name', $name)->first();
                if ($existingByName) {
                    $errors[] = "Row {$rowNumber}: Customer with name '{$name}' already exists.";

                    continue;
                }

                // 2. Check for existing customer by email (if provided)
                if ($email && Customer::where('email', $email)->exists()) {
                    $errors[] = "Row {$rowNumber}: Customer with email '{$email}' already exists.";

                    continue;
                }

                // --- Insertion ---
                Customer::create([
                    'name' => $name,
                    'number' => $number,
                    'email' => $email,
                    'credit_limit' => is_numeric($creditLimit) ? $creditLimit : 0.00,
                    'loyalty_points' => is_numeric($loyaltyPoints) ? $loyaltyPoints : 0,
                ]);

                $imported++;
            } catch (\Exception $e) {
                $errors[] = "Row {$rowNumber}: Failed to create customer ({$e->getMessage()}).";
            }
        }

        // --- Final Response ---
        if (! empty($errors)) {
            // Single-line summary so the toast can actually display it
            $skipped = implode('; ', array_slice($errors, 0, 6));
            $more = count($errors) > 6 ? ' …' : '';
            $message = "{$imported} imported, ".count($errors)." skipped: {$skipped}{$more}";

            return back()->with('flash.warning', $message);
        }

        return back()->with('flash.success', "{$imported} customer(s) imported successfully.");
    }
}
