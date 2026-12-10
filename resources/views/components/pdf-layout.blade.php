@props([
    'docTitle' => 'Document',
    'docRef' => null,
    'branch' => null,
    'footerNote' => 'CONFIDENTIAL DOCUMENT',
    'showMeta' => true,
    'compact' => false,
])

@php
    $topMargin = $compact ? 90 : 130;
    $bottomMargin = $compact ? 50 : 60;
    $sideMargin = $compact ? 14 : 20;
    $headerHeight = $compact ? 70 : 110;
    // Keep the header's bottom rule clear of the content area; it previously
    // extended 20px into it and sliced through the audit meta box.
    $headerOffset = $headerHeight + 10;
@endphp
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>{{ $docTitle }}</title>
    <style>
        /** DOMPDF COMPATIBILITY — one shell for every printout */
        @page {
            margin: {{ $topMargin }}px {{ $sideMargin }}px {{ $bottomMargin }}px {{ $sideMargin }}px;
        }

        body {
            font-family: 'Helvetica', 'Arial', sans-serif;
            font-size: 10px;
            color: #333;
            line-height: 1.45;
        }

        /* --- FIXED HEADER & FOOTER --- */
        header {
            position: fixed;
            top: -{{ $headerOffset }}px;
            left: 0;
            right: 0;
            height: {{ $headerHeight }}px;
            border-bottom: 2px solid #047857;
        }
        footer {
            position: fixed;
            bottom: -40px;
            left: 0;
            right: 0;
            height: 30px;
            border-top: 1px solid #047857;
            font-size: 8px;
            color: #777;
            padding-top: 5px;
        }

        /* --- HEADER TYPOGRAPHY --- */
        .header-table { width: 100%; border-collapse: collapse; }
        .header-table td { vertical-align: top; }
        .company-name { font-size: 14px; font-weight: bold; color: #111; line-height: 1.2; }
        .company-details { font-size: 9px; color: #555; line-height: 1.3; }
        .issued-branch {
            font-size: 8px;
            color: #444;
            margin-top: 4px;
            padding-left: 5px;
            border-left: 2px solid #047857;
        }
        h1 {
            font-size: 18px;
            color: #047857;
            margin: 0;
            text-transform: uppercase;
            font-weight: bold;
            text-align: right;
        }
        .doc-ref { font-size: 9px; color: #555; margin-top: 4px; padding-right: 10px; }

        /* --- AUDIT META BOX --- */
        .meta-box {
            background-color: #ecfdf5;
            border: 1px solid #a7f3d0;
            padding: 8px 10px;
            margin-bottom: 15px;
            font-size: 9px;
            line-height: 1.5;
        }
        .meta-table { width: 100%; border-collapse: collapse; }
        .meta-table td { vertical-align: top; padding: 2px 10px 2px 0; }
        .meta-box strong { color: #047857; display: block; margin-bottom: 1px; }

        /* --- SECTION TITLES --- */
        .section-title {
            font-size: 12px;
            font-weight: bold;
            color: #065f46;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 5px;
            margin-top: 18px;
            margin-bottom: 8px;
            text-transform: uppercase;
        }

        /* --- KEY/VALUE TABLES --- */
        .info-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
        .info-table th {
            text-align: left;
            width: 25%;
            padding: 6px;
            background-color: #f8fafc;
            color: #4a5568;
            border: 1px solid #e2e8f0;
            font-weight: bold;
            font-size: 9px;
        }
        .info-table td {
            padding: 6px;
            border: 1px solid #e2e8f0;
            color: #2d3748;
            font-size: 10px;
        }

        /* --- LIST TABLES --- */
        .data-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .data-table thead { display: table-header-group; }
        .data-table th {
            background-color: #047857;
            color: #ffffff;
            font-weight: bold;
            text-transform: uppercase;
            padding: 7px 5px;
            font-size: 9px;
            border: 1px solid #065f46;
            text-align: left;
        }
        .data-table td {
            border: 1px solid #e2e8f0;
            padding: 6px 5px;
            font-size: 9px;
            color: #2d3748;
            vertical-align: top;
        }
        .data-table tr:nth-child(even) { background-color: #f0fdf4; }
        .data-table tr { page-break-inside: avoid; }

        /* --- STATUS / BADGES --- */
        .badge {
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: bold;
            font-size: 8px;
            text-transform: uppercase;
            display: inline-block;
        }
        .badge-active, .status-active, .status-badge-active {
            color: #15803d;
            font-weight: bold;
            background-color: #dcfce7;
            border: 1px solid #bbf7d0;
        }
        .badge-inactive, .status-inactive, .status-badge-inactive {
            color: #b91c1c;
            font-weight: bold;
            background-color: #fee2e2;
            border: 1px solid #fecaca;
        }

        /* --- VALUE HIGHLIGHTS --- */
        .code-highlight, .code-cell {
            font-family: 'Courier New', monospace;
            font-weight: bold;
            color: #065f46;
        }
        .amount, .credit-cell {
            font-family: 'Courier New', monospace;
            font-weight: bold;
        }

        /* --- UTILITIES --- */
        .w-full { width: 100%; border-collapse: collapse; }
        .text-right { text-align: right; }
        .text-center { text-align: center; }
        .font-bold { font-weight: bold; }
        .uppercase { text-transform: uppercase; }
        .text-red { color: #dc2626; }
        .text-green { color: #16a34a; }
        .text-purple { color: #7e22ce; }
        .empty { padding: 20px; text-align: center; color: #777; }
        .watermark {
            position: fixed;
            top: 30%;
            left: 10%;
            width: 80%;
            text-align: center;
            font-size: 100px;
            color: rgba(200, 200, 200, 0.1);
            transform: rotate(-45deg);
            z-index: -1000;
            font-weight: bold;
            text-transform: uppercase;
        }
        .page-number:before { content: "Page " counter(page); }

        /* --- COMPACT MODE (receipts / A5 / A6) --- */
        @if($compact)
        header { height: 70px; }
        .company-name { font-size: 11px; }
        .company-details { font-size: 7px; }
        h1 { font-size: 13px; }
        .doc-ref { font-size: 8px; }
        .meta-box { font-size: 8px; padding: 5px 7px; margin-bottom: 10px; }
        .info-table th, .info-table td { padding: 4px; font-size: 8px; }
        .data-table th, .data-table td { padding: 4px; font-size: 8px; }
        @endif
    </style>
    @isset($styles)
    <style>{!! $styles !!}</style>
    @endisset
</head>
<body>
    @isset($watermark)
        {!! $watermark !!}
    @endisset

    @include('partials.pdf-header', [
        'docTitle' => $docTitle,
        'docRef' => $docRef,
        'branch' => $branch,
        'compact' => $compact,
    ])

    @include('partials.pdf-footer', [
        'footerNote' => $footerNote,
        'compact' => $compact,
    ])

    <main>
        @if($showMeta)
            @include('partials.pdf-meta-box', ['branch' => $branch])
        @endif

        {{ $slot }}
    </main>
</body>
</html>
