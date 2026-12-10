@php
    $company  = $company ?? \App\Models\CompanySetting::active();
    $docTitle = $docTitle ?? 'Document';
    $docRef   = $docRef   ?? null;
    $branch    = $branch    ?? null;
    $compact  = $compact  ?? false;

    // DOMPDF needs a real filesystem path; try the storage disk and the public
    // symlink so the header works identically in dev mounts and the baked image.
    $logoPath = null;
    if ($company && $company->logo_path) {
        foreach ([
            storage_path('app/public/' . $company->logo_path),
            public_path('storage/' . $company->logo_path),
        ] as $candidate) {
            if (is_file($candidate)) {
                $logoPath = $candidate;
                break;
            }
        }
    }

    $logoMaxHeight = $compact ? 36 : 60;
    $logoMaxWidth  = $compact ? 70 : 100;

    // The header is fixed and short: never print a multi-line address here.
    $branchLocation = null;
    if ($branch) {
        $branchLocation = $branch->town ?? null;
        if (! $branchLocation && $branch->address) {
            $branchLocation = trim((string) (preg_split('/\r\n|\r|\n/', $branch->address)[0] ?? ''));
        }
        $branchLocation = $branchLocation ? \Illuminate\Support\Str::limit($branchLocation, 60) : null;
    }
@endphp

<header>
    <table class="header-table">
        <tr>
            <td width="62%" style="vertical-align: top;">
                @if($logoPath)
                    {{-- LOGO EXISTS: logo left, company text right --}}
                    <table width="100%" style="border-collapse: collapse;">
                        <tr>
                            <td width="1%" style="vertical-align: top; padding-right: 10px; white-space: nowrap;">
                                <img src="{{ $logoPath }}" style="max-height: {{ $logoMaxHeight }}px; max-width: {{ $logoMaxWidth }}px;" alt="Logo">
                            </td>
                            <td style="vertical-align: top;">
                                <div class="company-name">{{ $company->name ?? 'Company Name' }}</div>
                                @if($company?->slogan)
                                    <div class="company-details" style="font-style: italic; margin-bottom: 2px;">{{ $company->slogan }}</div>
                                @endif
                                <div class="company-details">
                                    @if($company?->address || $company?->city)
                                        {{ $company->address ?? '' }}@if($company->address && $company->city), @endif{{ $company->city ?? '' }}<br>
                                    @endif
                                    @if($company?->website)
                                        {{ $company->website }}<br>
                                    @endif
                                    @if($company?->email || $company?->phone)
                                        {{ $company->email ?? '' }}@if($company->email && $company->phone) | @endif{{ $company->phone ?? '' }}<br>
                                    @endif
                                    @if($company?->tax_pin)
                                        <span style="font-weight: bold;">PIN: {{ $company->tax_pin }}</span>
                                    @endif
                                </div>
                                @if($branch)
                                    <div class="issued-branch">
                                        Issued by: <strong>{{ $branch->name }}</strong>
                                        @if($branchLocation) — {{ $branchLocation }} @endif
                                        @if($branch->phone) | {{ $branch->phone }} @endif
                                    </div>
                                @endif
                            </td>
                        </tr>
                    </table>
                @else
                    {{-- NO LOGO: text uses the full width --}}
                    <div class="company-name">{{ $company->name ?? 'Company Name' }}</div>
                    @if($company?->slogan)
                        <div class="company-details" style="font-style: italic; margin-bottom: 2px;">{{ $company->slogan }}</div>
                    @endif
                    <div class="company-details">
                        @if($company?->address || $company?->city)
                            {{ $company->address ?? '' }}@if($company->address && $company->city), @endif{{ $company->city ?? '' }}<br>
                        @endif
                        @if($company?->website)
                            {{ $company->website }}<br>
                        @endif
                        @if($company?->email || $company?->phone)
                            {{ $company->email ?? '' }}@if($company->email && $company->phone) | @endif{{ $company->phone ?? '' }}<br>
                        @endif
                        @if($company?->tax_pin)
                            <span style="font-weight: bold;">PIN: {{ $company->tax_pin }}</span>
                        @endif
                    </div>
                    @if($branch)
                        <div class="issued-branch">
                            Issued by: <strong>{{ $branch->name }}</strong>
                            @if($branchLocation) — {{ $branchLocation }} @endif
                            @if($branch->phone) | {{ $branch->phone }} @endif
                        </div>
                    @endif
                @endif
            </td>
            <td width="38%" align="right" style="vertical-align: top;">
                <h1 style="margin-top: 10px;">{{ $docTitle }}</h1>
                @if($docRef)
                    <div class="doc-ref">Ref: {{ $docRef }}</div>
                @endif
            </td>
        </tr>
    </table>
</header>
