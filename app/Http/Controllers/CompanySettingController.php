<?php

namespace App\Http\Controllers;

use App\Models\CompanySetting;
use App\Support\Tax;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class CompanySettingController extends Controller
{
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));

        $query = CompanySetting::query();

        if ($search) {
            $query->where('name', 'ilike', "%{$search}%")
                ->orWhere('phone', 'ilike', "%{$search}%")
                ->orWhere('email', 'ilike', "%{$search}%");
        }

        // 🟢 STATS
        $stats = [
            'total_profiles' => CompanySetting::count(),
            'has_default' => CompanySetting::where('is_default', true)->exists(),
            'last_updated' => CompanySetting::latest('updated_at')->value('updated_at')?->format('d M Y') ?? '-',
        ];

        $totalCount = CompanySetting::count();
        $filteredCount = $query->count();

        $settings = $query->latest()->paginate($perPage)->withQueryString()->through(fn ($item) => [
            'id' => $item->id,
            'name' => $item->name,
            'phone' => $item->phone ?? '-',
            'email' => $item->email ?? '-',
            'address' => $item->address,
            'city' => $item->city,
            'tax_pin' => $item->tax_pin,
            'is_default' => $item->is_default,
            'logo_url' => $item->logo_url,
            'receipt_footer' => $item->receipt_footer,
            'slogan' => $item->slogan,
            'website' => $item->website,
            'mail_from_name' => $item->mail_from_name,
            'mail_from_address' => $item->mail_from_address,
            'mail_reply_to' => $item->mail_reply_to,
        ]);

        return Inertia::render('company-settings/index', [
            'settings' => $settings,
            'filters' => $request->only(['search', 'perPage']),
            'stats' => $stats,
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'modules' => CompanySetting::moduleStates(),
            'scale' => CompanySetting::scaleSettings(),
            'tax' => CompanySetting::taxSettings(),
            'taxClasses' => Tax::options(),
        ]);
    }

    public function updateTax(Request $request)
    {
        $validated = $request->validate([
            'tax_enabled' => ['required', 'boolean'],
            'vat_registered' => ['required', 'boolean'],
            'vat_number' => ['nullable', 'string', 'max:50'],
            'default_tax_class' => ['required', Rule::in(Tax::classNames())],
            'prices_include_tax' => ['required', 'boolean'],
        ]);

        CompanySetting::setTaxSettings([
            'tax_enabled' => (bool) $validated['tax_enabled'],
            'vat_registered' => (bool) $validated['vat_registered'],
            'vat_number' => $validated['vat_number'] ?? null,
            'default_tax_class' => $validated['default_tax_class'],
            'prices_include_tax' => (bool) $validated['prices_include_tax'],
        ]);

        $company = CompanySetting::active()?->name ?? 'This company';
        $defaultLabel = Tax::labelFor($validated['default_tax_class']);

        $message = $validated['tax_enabled']
            ? "{$company} tax tracking enabled — new products default to {$defaultLabel} and prices ".($validated['prices_include_tax'] ? 'include' : 'exclude').' tax.'
            : "{$company} tax tracking disabled — products, sales and documents will not show tax.";

        return redirect()->back()->with('success', $message);
    }

    public function updateModules(Request $request)
    {
        $validated = $request->validate([
            'module' => ['required', 'string', Rule::in(CompanySetting::MODULES)],
            'enabled' => ['required', 'boolean'],
        ]);

        CompanySetting::setModule($validated['module'], (bool) $validated['enabled']);

        $label = str($validated['module'])->headline();
        $state = $validated['enabled'] ? 'enabled' : 'disabled';

        return redirect()->back()->with('success', "{$label} {$state}.");
    }

    public function updateScale(Request $request)
    {
        $validated = $request->validate([
            'value_mode' => ['required', Rule::in(CompanySetting::SCALE_MODES)],
            'minimum_charge' => ['required', 'numeric', 'min:0', 'max:1000000'],
        ]);

        $profile = CompanySetting::active();

        if (! $profile) {
            $profile = CompanySetting::create([
                'name' => 'My company',
                'is_default' => true,
            ]);
        }

        $profile->update([
            'scale_value_mode' => $validated['value_mode'],
            'scale_minimum_charge' => $validated['minimum_charge'],
        ]);

        $encodes = $validated['value_mode'] === CompanySetting::SCALE_MODE_PRICE
            ? 'the total price'
            : 'the weight';

        $minimum = number_format((float) $validated['minimum_charge'], 2);

        return redirect()->back()->with(
            'success',
            "Scale labels now encode {$encodes}, with a minimum charge of KES {$minimum}."
        );
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slogan' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'email' => 'nullable|email',
            'address' => 'nullable|string',
            'city' => 'nullable|string',
            'tax_pin' => 'nullable|string',
            'receipt_footer' => 'nullable|string',
            'mail_from_name' => 'nullable|string|max:255',
            'mail_from_address' => 'nullable|email',
            'mail_reply_to' => 'nullable|email',
            'logo' => 'nullable|image|max:2048', // 2MB Max
        ]);

        if ($request->hasFile('logo')) {
            $path = $request->file('logo')->store('company_logos', 'public');
            $validated['logo_path'] = $path;
        }

        // If it's the first setting, make it default automatically
        if (CompanySetting::count() === 0) {
            $validated['is_default'] = true;
        }

        CompanySetting::create($validated);

        return redirect()->back()->with('success', 'Company profile created successfully.');
    }

    public function update(Request $request, CompanySetting $companySetting)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slogan' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'email' => 'nullable|email',
            'address' => 'nullable|string',
            'city' => 'nullable|string',
            'tax_pin' => 'nullable|string',
            'receipt_footer' => 'nullable|string',
            'mail_from_name' => 'nullable|string|max:255',
            'mail_from_address' => 'nullable|email',
            'mail_reply_to' => 'nullable|email',
            'logo' => 'nullable|image|max:2048', // 2MB Max
            'remove_logo' => 'nullable|boolean',
        ]);

        if ($request->hasFile('logo')) {
            $path = $request->file('logo')->store('company_logos', 'public');
            $validated['logo_path'] = $path;
        } elseif ($request->boolean('remove_logo')) {
            if ($companySetting->logo_path) {
                Storage::disk('public')->delete($companySetting->logo_path);
            }
            $validated['logo_path'] = null;
        }

        unset($validated['remove_logo']);

        $companySetting->update($validated);

        return redirect()->back()->with('success', 'Company profile updated.');
    }

    public function setDefault(CompanySetting $companySetting)
    {
        // Unset other defaults
        CompanySetting::where('id', '!=', $companySetting->id)->update(['is_default' => false]);

        $companySetting->update(['is_default' => true]);

        return redirect()->back()->with('success', "{$companySetting->name} is now the default profile.");
    }

    public function destroy(CompanySetting $companySetting)
    {
        if (CompanySetting::count() <= 1) {
            return redirect()->back()->with('error', 'At least one company profile must remain.');
        }

        if ($companySetting->is_default) {
            return redirect()->back()->with('error', 'Cannot delete the default profile. Make another profile the default first.');
        }

        if ($companySetting->logo_path) {
            Storage::disk('public')->delete($companySetting->logo_path);
        }

        $companySetting->delete();

        return redirect()->back()->with('success', 'Profile deleted.');
    }
}
