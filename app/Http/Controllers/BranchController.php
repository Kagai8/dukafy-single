<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\CompanySetting;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class BranchController extends Controller
{
    // Helper to generate a sequential and unique branch code
    protected function generateUniqueBranchCode()
    {
        // Base the next code on every id ever used (including soft-deleted rows)
        // so a soft-deleted branch's code can never be handed out again.
        $next = ((int) Branch::withTrashed()->max('id')) + 1;

        do {
            $code = 'BR-'.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
            $next++;
        } while (Branch::withTrashed()->where('code', $code)->exists());

        return $code;
    }

    /**
     * Resolve the location's abilities. When the request omits a flag
     * (imports, older clients), fall back to the type's defaults.
     *
     * @return array{receives_supplier_deliveries: bool, sells_to_customers: bool, holds_stock: bool}
     */
    protected function resolveCapabilities(array $validated): array
    {
        $defaults = Branch::capabilityDefaults($validated['type']);

        return [
            'receives_supplier_deliveries' => array_key_exists('receives_supplier_deliveries', $validated)
                ? (bool) $validated['receives_supplier_deliveries']
                : $defaults['receives_supplier_deliveries'],
            'sells_to_customers' => array_key_exists('sells_to_customers', $validated)
                ? (bool) $validated['sells_to_customers']
                : $defaults['sells_to_customers'],
            'holds_stock' => array_key_exists('holds_stock', $validated)
                ? (bool) $validated['holds_stock']
                : $defaults['holds_stock'],
        ];
    }

    /**
     * Resolve the branch's machinery pack. A pack only makes sense for a
     * branch that receives deliveries and holds stock, so anything else
     * collapses to None (the form hides the picker in that case anyway).
     * A custom pack keeps the per-key selection; an empty selection is None.
     *
     * @param  array{receives_supplier_deliveries: bool, sells_to_customers: bool, holds_stock: bool}  $capabilities
     * @return array{warehouse_pack: string, warehouse_features: array<string, bool>}
     */
    protected function resolveWarehousePack(array $validated, array $capabilities, ?Branch $branch = null): array
    {
        $pack = $validated['warehouse_pack'] ?? $branch?->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE;

        if (! in_array($pack, Branch::WAREHOUSE_PACKS, true)) {
            $pack = Branch::WAREHOUSE_PACK_NONE;
        }

        if (! $capabilities['receives_supplier_deliveries'] || ! $capabilities['holds_stock']) {
            $pack = Branch::WAREHOUSE_PACK_NONE;
        }

        if ($pack === Branch::WAREHOUSE_PACK_CUSTOM) {
            $features = Branch::resolveFeatureSelection(
                $validated['warehouse_features'] ?? [],
                $branch?->warehouse_features
            );

            if (! in_array(true, $features, true)) {
                $pack = Branch::WAREHOUSE_PACK_NONE;
            }
        } else {
            $features = Branch::warehousePackFeatures($pack);
        }

        return [
            'warehouse_pack' => $pack,
            'warehouse_features' => $features,
        ];
    }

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
        $type = $request->input('type');
        $abilities = $request->input('abilities');
        $holds = $request->input('holds');
        $pack = $request->input('pack');

        $query = Branch::query();

        // 🟢 NEW: Status Filter
        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if (in_array($type, Branch::TYPES, true)) {
            $query->where('type', $type);
        }

        match ($abilities) {
            'sell' => $query->where('sells_to_customers', true),
            'receive' => $query->where('receives_supplier_deliveries', true),
            'both' => $query->where('sells_to_customers', true)->where('receives_supplier_deliveries', true),
            'none' => $query->where('sells_to_customers', false)->where('receives_supplier_deliveries', false),
            default => null,
        };

        if ($holds === 'yes') {
            $query->where('holds_stock', true);
        } elseif ($holds === 'no') {
            $query->where('holds_stock', false);
        }

        if (in_array($pack, Branch::WAREHOUSE_PACKS, true)) {
            $query->where('warehouse_pack', $pack);
        }

        if ($search) {
            // PostgreSQL LIKE is case-sensitive; compare lowercased columns.
            $term = '%'.mb_strtolower($search).'%';
            $query->where(function ($q) use ($term) {
                $q->whereRaw('LOWER(name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(code) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(email) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(town) LIKE ?', [$term]);
            });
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

        $totalCount = Branch::count();
        $filteredCount = $query->count();

        $query->withCount(['users', 'stocks']);

        $transformer = function (Branch $branch) {
            return [
                'id' => $branch->id,
                'name' => $branch->name,
                'type' => $branch->type,
                'code' => $branch->code,
                'phone' => $branch->phone,
                'email' => $branch->email,
                'address' => $branch->address,
                'town' => $branch->town,
                'location' => $branch->town ?: ($branch->address
                    ? (trim(explode("\n", $branch->address)[0]) ?: null)
                    : null),
                'users_count' => (int) $branch->users_count,
                'stocks_count' => (int) $branch->stocks_count,
                'is_active' => (bool) $branch->is_active,
                'receives_supplier_deliveries' => (bool) $branch->receives_supplier_deliveries,
                'sells_to_customers' => (bool) $branch->sells_to_customers,
                'holds_stock' => (bool) $branch->holds_stock,
                'warehouse_pack' => $branch->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE,
                'warehouse_pack_label' => Branch::warehousePackLabels()[$branch->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE] ?? 'None',
                'warehouse_features' => $branch->warehouse_features ?? Branch::warehousePackFeatures(Branch::WAREHOUSE_PACK_NONE),
                'created_at' => $branch->created_at ? $branch->created_at->format('d M Y') : null,
            ];
        };

        if ($perPage === -1) {
            $all = $query->latest()->get()->map($transformer);
            $branches = ['data' => $all, 'total' => $filteredCount, 'per_page' => $perPage, 'from' => $all->count() ? 1 : 0, 'to' => $all->count(), 'links' => []];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transformer);
            $branches = $paginator;
        }

        $stats = [
            'total' => $totalCount,
            'sells' => Branch::where('sells_to_customers', true)->count(),
            'receives' => Branch::where('receives_supplier_deliveries', true)->count(),
            'inactive' => Branch::where('is_active', false)->count(),
            // Stock-holding branches that would sit off the warehousing board.
            'unpacked' => Branch::where('warehouse_pack', Branch::WAREHOUSE_PACK_NONE)
                ->where('receives_supplier_deliveries', true)
                ->where('holds_stock', true)
                ->count(),
        ];

        return Inertia::render('branches/index', [
            'branches' => $branches,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'status', 'type', 'abilities', 'holds', 'pack']),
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
        $validated = $request->validate([
            'name' => 'required|string|max:255|unique:branches,name',
            'type' => ['required', Rule::in(Branch::TYPES)],
            'phone' => 'nullable|string|max:20',
            'email' => 'nullable|email|max:255|unique:branches,email',
            'address' => 'required|string|max:1000',
            'town' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
            'receives_supplier_deliveries' => 'sometimes|boolean',
            'sells_to_customers' => 'sometimes|boolean',
            'holds_stock' => 'sometimes|boolean',
            'warehouse_pack' => ['sometimes', 'nullable', Rule::in(Branch::WAREHOUSE_PACKS)],
            'warehouse_features' => ['sometimes', 'array'],
            'warehouse_features.*' => ['boolean'],
        ]);

        // 🔑 SYSTEM GENERATED: Inject the unique code before creation
        $validated['code'] = $this->generateUniqueBranchCode();
        $capabilities = $this->resolveCapabilities($validated);
        $validated = array_merge($validated, $capabilities, $this->resolveWarehousePack($validated, $capabilities));

        Branch::create($validated);

        return redirect()->route('branches.index')->with('success', 'Branch created successfully.');
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Branch $branch)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('branches')->ignore($branch->id)],
            'type' => ['required', Rule::in(Branch::TYPES)],
            'phone' => 'nullable|string|max:20',
            // Allow null email, but if present, it must be unique and ignore the current branch's ID
            'email' => ['nullable', 'email', 'max:255', Rule::unique('branches')->ignore($branch->id)],
            'address' => 'required|string|max:1000',
            'town' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
            'receives_supplier_deliveries' => 'sometimes|boolean',
            'sells_to_customers' => 'sometimes|boolean',
            'holds_stock' => 'sometimes|boolean',
            'warehouse_pack' => ['sometimes', 'nullable', Rule::in(Branch::WAREHOUSE_PACKS)],
            'warehouse_features' => ['sometimes', 'array'],
            'warehouse_features.*' => ['boolean'],
        ]);

        // 🔑 SYSTEM GENERATED: Ensure 'code' is never updated by user input
        $capabilities = $this->resolveCapabilities($validated);
        $branch->update(array_merge($validated, $capabilities, $this->resolveWarehousePack($validated, $capabilities, $branch)));

        return back()->with('success', 'Branch updated successfully.');
    }

    /**
     * Console mode expects every stock-holding branch to run warehousing, so a
     * branch without a pack would lose its transfer screens. This bulk action
     * moves every eligible branch to Standard; offices and online branches are
     * left alone because they cannot hold a pack.
     */
    public function setAllStandard()
    {
        if (! CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING)) {
            return back()->with('error', 'Warehousing is switched off for this business.');
        }

        $branches = Branch::query()
            ->where('warehouse_pack', Branch::WAREHOUSE_PACK_NONE)
            ->where('receives_supplier_deliveries', true)
            ->where('holds_stock', true)
            ->get();

        foreach ($branches as $target) {
            $target->update([
                'warehouse_pack' => Branch::WAREHOUSE_PACK_STANDARD,
                'warehouse_features' => Branch::warehousePackFeatures(Branch::WAREHOUSE_PACK_STANDARD),
            ]);
        }

        if ($branches->isEmpty()) {
            return back()->with('success', 'Every stock-holding branch already carries a warehouse pack.');
        }

        return back()->with('success', "{$branches->count()} branch(es) switched to the Standard pack.");
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Branch $branch)
    {
        // 1. Check for blockers
        $blockers = $branch->getDeletionBlockers();

        // 2. If there are blockers, abort and send them back to the frontend
        if (! empty($blockers)) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        // 3. Safe to delete (Soft Delete will happen automatically because of the trait)
        $branch->delete();

        return redirect()->back()->with('success', 'Branch deleted successfully');
    }

    /**
     * Remove multiple branches (Bulk Soft Delete).
     */
    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);
        if (empty($ids)) {
            return back()->with('error', 'No branches selected.');
        }

        $branches = Branch::whereIn('id', $ids)->get();
        $allBlockers = [];

        // 1. Check every selected branch for blockers
        foreach ($branches as $branch) {
            $blockers = $branch->getDeletionBlockers();
            if (! empty($blockers)) {
                $allBlockers[$branch->name] = $blockers;
            }
        }

        // 2. If ANY branch has blockers, abort the whole bulk action
        if (! empty($allBlockers)) {
            $errorMessage = 'Cannot delete selected branches. ';
            foreach ($allBlockers as $name => $reasons) {
                $errorMessage .= "[$name]: ".implode('; ', $reasons).' ';
            }

            return back()->with('error', $errorMessage);
        }

        // 3. Safe to delete all
        Branch::whereIn('id', $ids)->delete();

        return back()->with('success', count($ids).' branch(s) deleted successfully.');
    }

    /**
     * Export selected branches to PDF.
     */
    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $branches = Branch::whereIn('id', $ids)->get();
        if ($branches->isEmpty()) {
            return back()->with('error', 'No branches selected for export.');
        }

        // NOTE: Uses 'branches.branch-bulk-pdf' view
        $pdf = Pdf::loadView('branches.branch-bulk-pdf', compact('branches'))->setPaper('a4', 'portrait');

        return $pdf->download('branches_export.pdf');
    }

    /**
     * Export selected branches to Excel.
     */
    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $branches = Branch::whereIn('id', $ids)->get();
        if ($branches->isEmpty()) {
            return back()->with('error', 'No branches selected for export.');
        }

        return Excel::download(
            new class($branches) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $branches;

                public function __construct($branches)
                {
                    $this->branches = $branches;
                }

                public function collection()
                {
                    return $this->branches->map(fn ($branch) => [
                        'ID' => $branch->id,
                        'Name' => $branch->name,
                        'Type' => ucfirst((string) $branch->type),
                        'Receives Deliveries' => $branch->receives_supplier_deliveries ? 'Yes' : 'No',
                        'Sells To Customers' => $branch->sells_to_customers ? 'Yes' : 'No',
                        'Holds Stock' => $branch->holds_stock ? 'Yes' : 'No',
                        'Warehouse Pack' => Branch::warehousePackLabels()[$branch->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE] ?? 'None',
                        'Code' => $branch->code,
                        'Phone' => $branch->phone ? "'".$branch->phone : '',
                        'Email' => $branch->email,
                        'Town' => $branch->town,
                        'Address' => $branch->address,
                        'Active' => $branch->is_active ? 'Yes' : 'No',
                        'Created Date' => optional($branch->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Type', 'Receives Deliveries', 'Sells To Customers', 'Holds Stock', 'Warehouse Pack', 'Code', 'Phone', 'Email', 'Town', 'Address', 'Active', 'Created Date'];
                }
            },
            'branches_export.xlsx'
        );
    }

    /**
     * Export a single branch to PDF.
     */
    public function exportSinglePdf(Branch $branch)
    {
        // NOTE: Uses 'branches.branch-single' view
        $pdf = Pdf::loadView('branches.branch-single', compact('branch'))->setPaper('a4', 'portrait');

        return $pdf->stream("branch_{$branch->id}.pdf");
    }

    /**
     * Export a single branch to Excel.
     */
    public function exportSingleExcel(Branch $branch)
    {
        return Excel::download(
            new class($branch) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $branch;

                public function __construct($branch)
                {
                    $this->branch = $branch;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->branch->id,
                        'Name' => $this->branch->name,
                        'Type' => ucfirst((string) $this->branch->type),
                        'Receives Deliveries' => $this->branch->receives_supplier_deliveries ? 'Yes' : 'No',
                        'Sells To Customers' => $this->branch->sells_to_customers ? 'Yes' : 'No',
                        'Holds Stock' => $this->branch->holds_stock ? 'Yes' : 'No',
                        'Warehouse Pack' => Branch::warehousePackLabels()[$this->branch->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE] ?? 'None',
                        'Code' => $this->branch->code,
                        'Phone' => $this->branch->phone ? "'".$this->branch->phone : '',
                        'Email' => $this->branch->email,
                        'Town' => $this->branch->town,
                        'Address' => $this->branch->address,
                        'Active' => $this->branch->is_active ? 'Yes' : 'No',
                        'Created Date' => optional($this->branch->created_at)->format('d M Y'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Name', 'Type', 'Receives Deliveries', 'Sells To Customers', 'Holds Stock', 'Warehouse Pack', 'Code', 'Phone', 'Email', 'Town', 'Address', 'Active', 'Created Date'];
                }
            },
            "branch_{$branch->id}.xlsx"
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
        $sheet->setCellValue('B1', 'type (retail, warehouse, office or online)');
        $sheet->setCellValue('C1', 'phone');
        $sheet->setCellValue('D1', 'email');
        $sheet->setCellValue('E1', 'town');
        $sheet->setCellValue('F1', 'address');
        $sheet->setCellValue('G1', 'can_receive (yes/no, optional)');
        $sheet->setCellValue('H1', 'can_sell (yes/no, optional)');
        $sheet->setCellValue('I1', 'can_hold (yes/no, optional)');
        $sheet->setCellValue('J1', 'warehouse_pack (none, standard or advanced, optional)');

        // Phone column must stay text so Excel never renders 2547… as 2.5E+11.
        $sheet->getStyle('C')->getNumberFormat()->setFormatCode(
            \PhpOffice\PhpSpreadsheet\Style\NumberFormat::FORMAT_TEXT
        );

        $sheet->setCellValue('A2', 'Sample Retail Branch');
        $sheet->setCellValue('B2', 'retail');
        $sheet->setCellValueExplicit('C2', '254722988486', \PhpOffice\PhpSpreadsheet\Cell\DataType::TYPE_STRING);
        $sheet->setCellValue('D2', 'branch@example.com');
        $sheet->setCellValue('E2', 'Nairobi');
        $sheet->setCellValue('F2', '123 Main Street, Building A');
        // G2–J2 stay blank: the import fills abilities and machinery from the type when omitted.

        foreach (range('A', 'J') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        $writer = new Xlsx($spreadsheet);
        $filename = 'branches_template.xlsx';

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * Import Branches (codes are system-generated per row).
     */
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|mimes:xlsx,csv,txt|max:4096',
        ]);

        $file = $request->file('file');
        $extension = strtolower($file->getClientOriginalExtension());
        $rows = [];

        $normalizeHeader = function ($col) {
            $col = strtolower(trim((string) $col));

            return preg_split('/[\s(]/', $col)[0] ?? '';
        };

        try {
            if ($extension === 'csv' || $extension === 'txt') {
                if (($handle = fopen($file->getRealPath(), 'r')) !== false) {
                    $header = array_map($normalizeHeader, fgetcsv($handle, 1000, ',') ?: []);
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
                $header = array_map($normalizeHeader, $rows[0]);
                unset($rows[0]);
                $rows = array_map(function ($row) use ($header) {
                    if (count($header) !== count($row)) {
                        return [];
                    }

                    return array_combine($header, array_map(fn ($value) => trim((string) $value), $row));
                }, $rows);
            }
        } catch (\Exception $e) {
            return back()->with('error', 'Error reading the file: '.$e->getMessage());
        }

        $imported = 0;
        $errors = [];

        // Returns [valid, bool|null]: blank is valid and means "use the type default".
        $booleanFrom = function ($value): array {
            $normalized = strtolower(trim((string) $value));

            if ($normalized === '') {
                return [true, null];
            }

            if (in_array($normalized, ['1', 'yes', 'y', 'true'], true)) {
                return [true, true];
            }

            if (in_array($normalized, ['0', 'no', 'n', 'false'], true)) {
                return [true, false];
            }

            return [false, null];
        };

        foreach ($rows as $index => $row) {
            if (empty($row)) {
                continue;
            }

            $name = trim((string) ($row['name'] ?? ''));
            if ($name === '') {
                continue;
            }

            $rowNumber = $index + 2;
            $type = strtolower(trim((string) ($row['type'] ?? ''))) ?: 'retail';
            $email = trim((string) ($row['email'] ?? ''));
            $town = trim((string) ($row['town'] ?? ''));
            $address = trim((string) ($row['address'] ?? ''));
            $phone = trim((string) ($row['phone'] ?? ''));
            [$receiveValid, $canReceive] = $booleanFrom($row['can_receive'] ?? '');
            [$sellValid, $canSell] = $booleanFrom($row['can_sell'] ?? '');
            [$holdValid, $canHold] = $booleanFrom($row['can_hold'] ?? '');
            $pack = strtolower(trim((string) ($row['warehouse_pack'] ?? ''))) ?: Branch::WAREHOUSE_PACK_NONE;

            if (! in_array($type, Branch::TYPES, true)) {
                $errors[] = "Row {$rowNumber}: type must be one of ".implode(', ', Branch::TYPES).'.';

                continue;
            }

            if (! $receiveValid) {
                $errors[] = "Row {$rowNumber}: can_receive must be yes or no.";

                continue;
            }

            if (! $sellValid) {
                $errors[] = "Row {$rowNumber}: can_sell must be yes or no.";

                continue;
            }

            if (! $holdValid) {
                $errors[] = "Row {$rowNumber}: can_hold must be yes or no.";

                continue;
            }

            if (! in_array($pack, Branch::PRESET_PACKS, true)) {
                $errors[] = "Row {$rowNumber}: warehouse_pack must be none, standard or advanced.";

                continue;
            }

            if ($address === '') {
                $errors[] = "Row {$rowNumber}: address is required.";

                continue;
            }

            if ($email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $errors[] = "Row {$rowNumber}: '{$email}' is not a valid email.";

                continue;
            }

            $exists = Branch::query()
                ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
                ->when($email !== '', fn ($q) => $q->orWhereRaw('LOWER(email) = ?', [mb_strtolower($email)]))
                ->exists();

            if ($exists) {
                $errors[] = "Row {$rowNumber}: branch '{$name}' already exists.";

                continue;
            }

            try {
                $defaults = Branch::capabilityDefaults($type);
                $capabilities = [
                    'receives_supplier_deliveries' => $canReceive ?? $defaults['receives_supplier_deliveries'],
                    'sells_to_customers' => $canSell ?? $defaults['sells_to_customers'],
                    'holds_stock' => $canHold ?? $defaults['holds_stock'],
                ];

                Branch::create([
                    'name' => $name,
                    'type' => $type,
                    'code' => $this->generateUniqueBranchCode(),
                    'phone' => $phone ?: null,
                    'email' => $email ?: null,
                    'town' => $town ?: null,
                    'address' => $address,
                    'is_active' => true,
                    ...$capabilities,
                    ...$this->resolveWarehousePack(['warehouse_pack' => $pack], $capabilities),
                ]);
                $imported++;
            } catch (\Exception $e) {
                $errors[] = "Row {$rowNumber}: failed ({$e->getMessage()}).";
            }
        }

        if (! empty($errors)) {
            $skipped = implode('; ', array_slice($errors, 0, 6));
            $more = count($errors) > 6 ? ' …' : '';

            if ($imported === 0) {
                return back()->with('error', "No branches imported. {$skipped}{$more}");
            }

            return back()->with('warning', "{$imported} imported, ".count($errors)." skipped: {$skipped}{$more}");
        }

        return back()->with('success', "{$imported} branch(s) imported successfully.");
    }
}
