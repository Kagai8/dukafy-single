<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\CompanySetting;
use App\Models\Role;
use App\Models\User;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class UserController extends Controller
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
        $roleId = $request->input('role_id');
        $branchId = $request->input('branch_id');
        $status = $request->input('status');

        $actor = Auth::user();
        $branchScoped = ! $actor->isGlobal();

        // 🟢 FIX 1: Load 'roles' (plural) because Spatie uses a relationship, not a column.
        $query = User::with(['roles', 'branch']);

        if ($branchScoped) {
            $query->where('branch_id', $actor->branch_id);
        }

        if ($roleId) {
            $query->whereHas('roles', fn ($q) => $q->where('id', $roleId));
        }

        if ($branchId === 'unassigned') {
            $query->whereNull('branch_id');
        } elseif ($branchId) {
            $query->where('branch_id', $branchId);
        }

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('email', 'ilike', "%{$search}%")
                  // 🟢 FIX 2: Search inside the 'roles' relationship
                    ->orWhereHas('roles', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('branch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"));
            });
        }

        // Apply Date Range Filter
        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && $end) {
                $query->whereBetween('users.created_at', [$start, $end]);
            }
        }

        // Fetch lookup data for select inputs in the modal. A branch manager
        // must not be offered roles that outrank their own permissions.
        $roles = Role::where('is_active', true)
            ->when(! $actor->hasRole('super-administrator'), function ($q) {
                $q->where('name', '!=', 'super-administrator')
                    ->where('all_branch_access', false);
            })
            ->get(['id', 'name']);
        $branches = Branch::query()
            ->when($branchScoped, fn ($q) => $q->whereKey($actor->branch_id))
            ->get(['id', 'name']);

        $statsQuery = User::query()
            ->when($branchScoped, fn ($q) => $q->where('branch_id', $actor->branch_id));

        $totalCount = (clone $statsQuery)->count();
        $filteredCount = $query->count();

        $stats = [
            'total' => $totalCount,
            'active' => (clone $statsQuery)->where('is_active', true)->count(),
            'assigned' => (clone $statsQuery)->whereNotNull('branch_id')->count(),
            'unassigned' => (clone $statsQuery)->whereNull('branch_id')->count(),
        ];

        // 🟢 FIX 3: Transformation logic to get data from Spatie
        $transform = function (User $user) {
            // Get the first assigned role (Spatie supports multiple, but we usually use one)
            /** @var Role|null $primaryRole */
            $primaryRole = $user->roles->first();

            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,

                // Get ID from the relationship, not the user table column
                'role_id' => $primaryRole ? $primaryRole->id : null,
                'branch_id' => $user->branch_id,

                // Get Name from the relationship
                'role_name' => $primaryRole ? $primaryRole->name : 'N/A',
                'branch_name' => $user->branch->name ?? 'N/A',

                'email_verified_at' => $user->email_verified_at ? $user->email_verified_at->format('d M Y h:i A') : null,
                'is_active' => (bool) $user->is_active,
                'warehouse_console' => (bool) $user->warehouse_console,
                'created_at' => $user->created_at?->format('d M Y h:i A'),
            ];
        };

        if ($perPage === -1) {
            $all = $query->latest()->get()->map($transform);
            $users = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $users = $paginator;
        }

        return Inertia::render('users/index', [
            'users' => $users,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'role_id', 'branch_id', 'status']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'lookupData' => compact('roles', 'branches'),
            'currentUserId' => Auth::id(),
            'stats' => $stats,
            'warehouseAvailable' => CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING)
                && Branch::where('warehouse_pack', '!=', Branch::WAREHOUSE_PACK_NONE)->exists(),
        ]);
    }

    public function store(Request $request)
    {
        // 1. Sanitize "null" strings
        if ($request->input('role_id') === 'null') {
            $request->merge(['role_id' => null]);
        }
        if ($request->input('branch_id') === 'null') {
            $request->merge(['branch_id' => null]);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users,email',
            'password' => 'required|string|min:8|confirmed',
            'role_id' => 'required|exists:roles,id', // Required for logic, not for user table
            'branch_id' => 'nullable|exists:branches,id',
            'warehouse_console' => 'sometimes|boolean',
        ]);

        $role = Role::find($validated['role_id']);
        if (! Auth::user()->isGlobal()) {
            $validated['branch_id'] = Auth::user()->branch_id;
        }
        $this->assertCanManageUser(null, $role, $validated['branch_id'] ?? null);

        $warehouseConsole = $role?->name === 'super-administrator'
            || (bool) ($validated['warehouse_console'] ?? false);

        // 🟢 FIX: Create User WITHOUT role_id
        // We do not pass role_id here because the column does not exist in the users table.
        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => Hash::make($validated['password']),
            'branch_id' => $validated['branch_id'] ?? null,
            'warehouse_console' => $warehouseConsole,
        ]);

        // 2. Assign the Role (Spatie Relationship)
        // We use the ID from validation to find the Role Model and sync it.
        if ($role) {
            $user->syncRoles($role->name);
        }

        return redirect()
            ->route('users.index')
            ->with('success', 'User created successfully and role assigned.')
            ->with('warning', $this->warehouseConsoleWarning($user));
    }

    public function update(Request $request, User $user)
    {
        // 1. Sanitize "null" strings
        if ($request->input('role_id') === 'null') {
            $request->merge(['role_id' => null]);
        }
        if ($request->input('branch_id') === 'null') {
            $request->merge(['branch_id' => null]);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => 'nullable|string|min:8|confirmed',
            'role_id' => 'required|exists:roles,id',
            'branch_id' => 'nullable|exists:branches,id',
            'warehouse_console' => 'sometimes|boolean',
        ]);

        // Handle Password
        $passwordChanged = ! empty($validated['password']);
        if (! $passwordChanged) {
            unset($validated['password']);
        } else {
            $validated['password'] = Hash::make($validated['password']);
        }

        // 🟢 FIX: Extract role_id and UNSET it immediately
        // We save it to $newRoleId for Spatie, but remove it from $validated so User::update doesn't crash.
        $newRoleId = $validated['role_id'] ?? null;
        unset($validated['role_id']);

        $newRole = $newRoleId ? Role::find($newRoleId) : null;
        if (! Auth::user()->isGlobal()) {
            $validated['branch_id'] = Auth::user()->branch_id;
        }
        $this->assertCanManageUser($user, $newRole, $validated['branch_id'] ?? $user->branch_id);

        // Never let a super administrator be demoted, including by themselves.
        if ($user->hasRole('super-administrator') && $newRole && $newRole->name !== 'super-administrator') {
            return back()->with('error', 'Super Administrator accounts must keep that role.');
        }

        $validated['warehouse_console'] = $newRole?->name === 'super-administrator'
            || (bool) ($validated['warehouse_console'] ?? $user->warehouse_console);

        // Security: Super Admin Logic
        $isSuperAdmin = $user->id === 1;
        $skipRoleSync = false;

        if ($isSuperAdmin) {
            // Prevent changing Branch for Super Admin
            unset($validated['branch_id']);

            // Check if Super Admin is trying to change their own role (Dangerous)
            // We force skip the sync to keep them as Super Admin
            $skipRoleSync = true;
        }

        // 2. Update User Table (Safe now, role_id is gone)
        $user->update($validated);

        // A password reset must not leave the old session alive on another device.
        if ($passwordChanged) {
            DB::table('sessions')
                ->where('user_id', $user->id)
                ->when(session()->getId(), fn ($q) => $q->where('id', '!=', session()->getId()))
                ->delete();
        }

        // 3. Sync Spatie Role
        if (! $skipRoleSync && $newRole) {
            $user->syncRoles($newRole->name);
        }

        return back()
            ->with('success', 'User updated successfully.')
            ->with('warning', $this->warehouseConsoleWarning($user->fresh()));
    }

    /**
     * Guard every user-management action against privilege escalation.
     *
     * Super administrators may manage anyone. Everyone else may only reach
     * users they outrank: same branch (unless they hold all-branch access),
     * no super administrators, and only roles whose permissions they already
     * hold themselves.
     */
    protected function assertCanManageUser(?User $target = null, ?Role $role = null, ?int $branchId = null): void
    {
        $actor = Auth::user();

        if ($actor->hasRole('super-administrator')) {
            return;
        }

        $actorPermissions = $actor->getAllPermissions()->pluck('name');

        if ($target) {
            if ($target->hasRole('super-administrator')) {
                abort(403, 'Only a Super Administrator can manage another Super Administrator.');
            }

            if (! $actor->isGlobal() && (int) $target->branch_id !== (int) $actor->branch_id) {
                abort(403, 'You can only manage users in your own branch.');
            }

            foreach ($target->roles as $targetRole) {
                if ($targetRole->getAttribute('all_branch_access') && ! $actor->isGlobal()) {
                    abort(403, 'You cannot manage users who hold cross-branch access.');
                }
                if ($targetRole->permissions->pluck('name')->diff($actorPermissions)->isNotEmpty()) {
                    abort(403, 'You cannot manage a user whose role grants permissions you do not hold.');
                }
            }
        }

        if ($role) {
            if ($role->name === 'super-administrator') {
                abort(403, 'Only a Super Administrator can assign that role.');
            }
            if ($role->getAttribute('all_branch_access') && ! $actor->isGlobal()) {
                abort(403, 'You cannot assign a role with cross-branch access.');
            }
            if ($role->permissions->pluck('name')->diff($actorPermissions)->isNotEmpty()) {
                abort(403, 'You cannot assign a role with permissions you do not hold.');
            }
        }

        if ($branchId !== null && ! $actor->isGlobal() && (int) $branchId !== (int) $actor->branch_id) {
            abort(403, 'You can only assign users to your own branch.');
        }
    }

    /**
     * Warn when a warehousing console user sits on a branch that runs no
     * warehousing — the board simply will not appear for them.
     */
    protected function warehouseConsoleWarning(User $user): ?string
    {
        if (! $user->warehouse_console || $user->isGlobal()) {
            return null;
        }

        $branch = $user->branch;

        if (! $branch || $branch->warehouse_pack !== Branch::WAREHOUSE_PACK_NONE) {
            return null;
        }

        return "{$user->name} works in Warehousing, but {$branch->name} runs no warehousing — the Warehousing board will not appear for them until that branch gets a warehouse feature set.";
    }

    public function destroy(User $user)
    {
        $this->assertCanManageUser($user);

        if ($user->hasRole('super-administrator')) {
            return back()->with('error', 'Super Administrator users cannot be deleted.');
        }
        if ($user->id === Auth::id()) {
            return back()->with('error', 'You cannot delete yourself.');
        }
        $user->delete();

        return redirect()->back()->with('success', 'User deleted successfully');
    }

    /**
     * Handle bulk deletion.
     */
    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids)) {
            return back()->with('error', 'No users selected.');
        }

        // 🛑 SECURITY: Protect every super administrator, yourself, and users
        // outside the actor's branch.
        $ids = array_diff($ids, [Auth::id()]);
        $ids = User::whereIn('id', $ids)
            ->whereDoesntHave('roles', fn ($q) => $q->where('name', 'super-administrator'))
            ->when(! Auth::user()->isGlobal(), fn ($q) => $q->where('branch_id', Auth::user()->branch_id))
            ->pluck('id')
            ->all();

        if (count($ids) === 0) {
            return back()->with('error', 'Cannot perform bulk delete on protected user accounts.');
        }

        DB::beginTransaction();
        try {
            $deletedCount = User::whereIn('id', $ids)->delete();
            DB::commit();

            return back()->with('success', $deletedCount.' user(s) deleted successfully.');
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('error', 'Failed to delete users.');
        }
    }

    // --- Export Methods ---

    public function exportSinglePdf(User $user)
    {
        $this->assertCanManageUser($user);
        $user->load(['role', 'branch']);
        $pdf = Pdf::loadView('users.user-single-pdf', compact('user'))->setPaper('a4', 'portrait');

        return $pdf->stream("user_{$user->id}.pdf");
    }

    public function exportSingleExcel(User $user)
    {
        $this->assertCanManageUser($user);
        $user->load(['role', 'branch']);

        return Excel::download(new class($user) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $user;

            public function __construct($user)
            {
                $this->user = $user;
            }

            public function collection()
            {
                return collect([[
                    $this->user->id,
                    $this->user->name,
                    $this->user->email,
                    $this->user->role->name ?? 'N/A',
                    $this->user->branch->name ?? 'N/A',
                    $this->user->created_at?->format('d M Y'),
                ]]);
            }

            public function headings(): array
            {
                return ['ID', 'Name', 'Email', 'Role', 'Branch', 'Created Date'];
            }
        }, "user_{$user->id}.xlsx");
    }

    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $users = User::whereIn('id', $ids)
            ->when(! Auth::user()->isGlobal(), fn ($q) => $q->where('branch_id', Auth::user()->branch_id))
            ->with(['role', 'branch'])
            ->get();
        if ($users->isEmpty()) {
            return back()->with('error', 'No users selected.');
        }

        $pdf = Pdf::loadView('users.users-bulk-pdf', compact('users'))->setPaper('a4', 'portrait');

        return $pdf->download('users_export.pdf');
    }

    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $users = User::whereIn('id', $ids)
            ->when(! Auth::user()->isGlobal(), fn ($q) => $q->where('branch_id', Auth::user()->branch_id))
            ->with(['role', 'branch'])
            ->get();
        if ($users->isEmpty()) {
            return back()->with('error', 'No users selected.');
        }

        return Excel::download(new class($users) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $users;

            public function __construct($users)
            {
                $this->users = $users;
            }

            public function collection()
            {
                return $this->users->map(fn ($user) => [
                    $user->id, $user->name, $user->email, $user->role->name ?? 'N/A', $user->branch->name ?? 'N/A', $user->is_active ? 'Yes' : 'No', optional($user->created_at)->format('d M Y'),
                ]);
            }

            public function headings(): array
            {
                return ['ID', 'Name', 'Email', 'Role', 'Branch', 'Active', 'Created Date'];
            }
        }, 'users_export.xlsx');
    }

    // --- Import Methods ---

    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setCellValue('A1', 'name');
        $sheet->setCellValue('B1', 'email');
        $sheet->setCellValue('C1', 'password');
        $sheet->setCellValue('D1', 'role_name');
        $sheet->setCellValue('E1', 'branch_name');

        $writer = new Xlsx($spreadsheet);

        return response()->streamDownload(fn () => $writer->save('php://output'), 'users_template.xlsx');
    }

    public function import(Request $request)
    {
        $request->validate(['file' => 'required|mimes:xlsx,csv|max:4096']);

        $actor = Auth::user();
        $isSuper = $actor->hasRole('super-administrator');
        $global = $actor->isGlobal();
        $actorPermissions = $actor->getAllPermissions()->pluck('name')->all();

        // Importers may only hand out roles and branches they could assign by hand.
        $roles = Role::with('permissions')
            ->get()
            ->reject(fn (Role $r) => ! $isSuper && (
                $r->name === 'super-administrator'
                || ($r->getAttribute('all_branch_access') && ! $global)
                || $r->permissions->pluck('name')->diff($actorPermissions)->isNotEmpty()
            ))
            ->keyBy(fn ($r) => Str::lower($r->name));

        $branches = ($global ? Branch::all() : Branch::where('id', $actor->branch_id)->get())
            ->keyBy(fn ($b) => Str::lower($b->name));

        $defaultRoleId = $roles->first()?->id;
        $defaultBranchId = $global ? Branch::first()?->id : $actor->branch_id;

        if (! $defaultRoleId) {
            return back()->with('error', 'You do not have permission to assign any role.');
        }

        $errors = [];
        $imported = 0;

        DB::beginTransaction();
        try {
            Excel::import(new class($roles, $branches, $errors, $defaultRoleId, $defaultBranchId, $imported) implements \Maatwebsite\Excel\Concerns\ToCollection
            {
                private $roles;

                private $branches;

                private $errors;

                private $defaultRoleId;

                private $defaultBranchId;

                private $imported;

                public function __construct($roles, $branches, &$errors, $defaultRoleId, $defaultBranchId, &$imported)
                {
                    $this->roles = $roles;
                    $this->branches = $branches;
                    $this->errors = &$errors;
                    $this->defaultRoleId = $defaultRoleId;
                    $this->defaultBranchId = $defaultBranchId;
                    $this->imported = &$imported;
                }

                public function collection(\Illuminate\Support\Collection $rows)
                {
                    foreach ($rows->skip(1) as $rowIndex => $row) {
                        $data = [
                            'name' => trim($row[0] ?? ''), 'email' => trim($row[1] ?? ''),
                            'password' => trim($row[2] ?? ''), 'role_name' => trim($row[3] ?? ''), 'branch_name' => trim($row[4] ?? ''),
                        ];
                        $rowNum = $rowIndex + 1;
                        $rowErrors = [];

                        if (empty($data['name'])) {
                            $rowErrors[] = 'Name required.';
                        }
                        if (empty($data['email'])) {
                            $rowErrors[] = 'Email required.';
                        }
                        if (empty($data['password'])) {
                            $rowErrors[] = 'Password required.';
                        }
                        if (User::where('email', $data['email'])->exists()) {
                            $rowErrors[] = 'Email exists.';
                        }

                        $matchedRole = $data['role_name'] !== ''
                            ? $this->roles->get(Str::lower($data['role_name']))
                            : null;
                        if ($data['role_name'] !== '' && ! $matchedRole) {
                            $rowErrors[] = 'Role not allowed.';
                        }

                        $matchedBranch = $data['branch_name'] !== ''
                            ? $this->branches->get(Str::lower($data['branch_name']))
                            : null;
                        if ($data['branch_name'] !== '' && ! $matchedBranch) {
                            $rowErrors[] = 'Branch not allowed.';
                        }

                        if (! empty($rowErrors)) {
                            $this->errors[$rowNum] = $rowErrors;

                            continue;
                        }

                        $role = $matchedRole instanceof Role ? $matchedRole : Role::find($this->defaultRoleId);
                        $branchId = $matchedBranch instanceof Branch ? $matchedBranch->id : $this->defaultBranchId;

                        try {
                            $user = User::create([
                                'name' => $data['name'],
                                'email' => $data['email'],
                                'password' => bcrypt($data['password']),
                                'branch_id' => $branchId,
                            ]);
                            $user->syncRoles($role->name);
                            $this->imported++;
                        } catch (\Exception $e) {
                            $this->errors[$rowNum] = ['DB Error: '.$e->getMessage()];
                        }
                    }
                }
            }, $request->file('file'));

            if (! empty($errors)) {
                DB::rollBack();

                return back()->with('error', 'Import failed on '.count($errors).' rows.');
            }

            DB::commit();

            return back()->with('success', "{$imported} users imported.");

        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('error', 'Import error: '.$e->getMessage());
        }
    }
}
