@props([
    'docTitle' => 'Receipt',
    'branch' => null,
    'footerNote' => null,
])

@php
    $company = $company ?? \App\Models\CompanySetting::active();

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
@endphp
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>{{ $docTitle }}</title>
    <style>
        /** 80mm THERMAL RECEIPT — Dompdf-safe (no flex, monospace type) */
        @page {
            margin: 3mm;
        }

        body {
            font-family: 'Courier New', 'Courier', monospace;
            font-size: 9.5px;
            color: #000;
            line-height: 1.35;
            margin: 0;
        }

        .center { text-align: center; }
        .right { text-align: right; }
        .left { text-align: left; }
        .bold { font-weight: bold; }
        .muted { font-size: 8px; color: #444; }
        .uppercase { text-transform: uppercase; }
        .rule { border-top: 1px dashed #000; margin: 4px 0; }

        .logo { max-width: 46mm; max-height: 15mm; display: block; margin: 0 auto 2mm auto; }
        .biz-name { font-size: 13px; font-weight: bold; letter-spacing: 0.4px; margin: 0; }
        .biz-detail { font-size: 8.5px; color: #222; }
        .branch-line { font-size: 8.5px; margin-top: 2px; }
        .doc-title {
            font-size: 11px;
            font-weight: bold;
            letter-spacing: 1px;
            margin: 5px 0 2px 0;
            text-transform: uppercase;
        }

        table { width: 100%; border-collapse: collapse; }
        .meta td { font-size: 8.5px; padding: 0.5px 0; vertical-align: top; }
        .meta .label { color: #333; }
        .meta .value { text-align: right; font-weight: bold; }

        .items { margin: 2px 0; }
        .items th {
            font-size: 8px;
            text-transform: uppercase;
            border-bottom: 1px dashed #000;
            padding: 2px 0;
            text-align: left;
        }
        .items td { font-size: 9px; padding: 1.5px 0; vertical-align: top; }
        .items .qty { text-align: center; }
        .items .amt { text-align: right; white-space: nowrap; }

        .totals td { font-size: 9px; padding: 1px 0; }
        .totals .label { text-align: left; }
        .totals .value { text-align: right; white-space: nowrap; }
        .totals .grand td { font-size: 11.5px; font-weight: bold; padding-top: 3px; }
        .totals .balance td { font-weight: bold; }
        .refunded { font-weight: bold; text-transform: uppercase; }

        .payment { font-size: 8.5px; }
        .status-stamp {
            display: inline-block;
            border: 1.5px solid #000;
            padding: 1mm 3mm;
            font-size: 10px;
            font-weight: bold;
            letter-spacing: 1px;
            text-transform: uppercase;
            margin: 2mm 0 0 0;
        }

        .footer { font-size: 8.5px; margin-top: 2mm; }
    </style>
    @isset($styles)
    <style>{!! $styles !!}</style>
    @endisset
</head>
<body>
    <div class="center">
        @if($logoPath)
            <img src="{{ $logoPath }}" class="logo" alt="Logo">
        @endif
        <div class="biz-name">{{ $company->name ?? 'Company Name' }}</div>
        <div class="biz-detail">
            @if($company?->address || $company?->city)
                {{ $company->address ?? '' }}@if($company->address && $company->city), @endif{{ $company->city ?? '' }}<br>
            @endif
            @if($company?->phone)
                Tel: {{ $company->phone }}<br>
            @endif
            @if($company?->email)
                {{ $company->email }}<br>
            @endif
            @if($company?->tax_pin)
                <span class="bold">PIN: {{ $company->tax_pin }}</span>
            @endif
        </div>
        @if($branch)
            <div class="branch-line">Served at: <span class="bold">{{ $branch->name }}</span></div>
        @endif
        <div class="doc-title">{{ $docTitle }}</div>
    </div>

    <div class="rule"></div>

    {{ $slot }}

    <div class="rule"></div>

    <div class="center footer">
        <div class="bold">{{ $footerNote ?: ($company?->receipt_footer ?? 'Thank you for your business!') }}</div>
        @if($company?->website)
            <div class="muted">{{ $company->website }}</div>
        @endif
        <div class="muted" style="margin-top: 2mm;">Powered by {{ config('branding.product_name') }}</div>
    </div>
</body>
</html>
