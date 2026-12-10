<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\CompanySetting;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AppearanceController extends Controller
{
    public function edit(Request $request): Response
    {
        $brand = CompanySetting::active();
        $canManageBranding = $request->user()?->can('access-company-settings') ?? false;

        return Inertia::render('settings/appearance', [
            'brand' => $brand ? [
                'id' => $brand->id,
                'name' => $brand->name,
                'slogan' => $brand->slogan,
                'logo_url' => $brand->logo_url,
                'tax_pin' => $brand->tax_pin,
                'city' => $brand->city,
                'phone' => $brand->phone,
            ] : null,
            'appearance' => [
                'palette' => $brand?->palette,
                'radius' => $brand?->corner_radius ?? 50,
                'density' => $brand?->density ?? 'comfortable',
                'sidebar' => $brand?->sidebar_style ?? 'expanded',
            ],
            'canManageBranding' => $canManageBranding,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        abort_unless(
            $request->user()?->can('access-company-settings'),
            403,
            'You do not have permission to change the shared appearance.'
        );

        $validated = $request->validate([
            'palette' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'radius' => ['required', 'integer', 'min:0', 'max:100'],
            'density' => ['required', 'in:comfortable,compact'],
            'sidebar' => ['required', 'in:expanded,rail'],
        ]);

        $brand = CompanySetting::active();

        if (! $brand) {
            return redirect()->back()->with('error', 'Add a company profile before sharing appearance settings.');
        }

        $brand->update([
            'palette' => $validated['palette'],
            'corner_radius' => $validated['radius'],
            'density' => $validated['density'],
            'sidebar_style' => $validated['sidebar'],
        ]);

        return redirect()->back()->with('success', 'Appearance updated for everyone.');
    }
}
