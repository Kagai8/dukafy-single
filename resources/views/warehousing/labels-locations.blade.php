@php
    $grid = ['small' => 4, 'medium' => 3, 'large' => 2][$size];
    $gap = $size === 'small' ? '2mm' : '3mm';
    $height = ['small' => '15mm', 'medium' => '20mm', 'large' => '28mm'][$size];
    $padding = $size === 'small' ? '2mm 2.5mm' : '2.5mm 3.5mm';
    $codeSize = ['small' => '12px', 'medium' => '16px', 'large' => '22px'][$size];
    $chipSize = ['small' => '7px', 'medium' => '8px', 'large' => '9px'][$size];
    $pathSize = ['small' => '7.5px', 'medium' => '9px', 'large' => '10.5px'][$size];
    $kindColor = [
        'zone' => ['background' => '#ecfdf5', 'color' => '#047857'],
        'rack' => ['background' => '#eff6ff', 'color' => '#1d4ed8'],
        'bin' => ['background' => '#fffbeb', 'color' => '#b45309'],
    ];
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Location labels — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</title>
    <style>
        * { box-sizing: border-box; }
        body {
            margin: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: #f3f4f6;
            color: #111827;
        }
        .toolbar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 12px;
            padding: 16px 20px;
            background: #ffffff;
            border-bottom: 1px solid #e5e7eb;
        }
        .toolbar h1 { margin: 0; font-size: 15px; font-weight: 600; }
        .toolbar p { margin: 2px 0 0; font-size: 12px; color: #6b7280; }
        .toolbar .spacer { flex: 1; }
        .toolbar a, .toolbar button {
            border: 1px solid #d1d5db;
            background: #ffffff;
            color: #111827;
            border-radius: 8px;
            padding: 7px 12px;
            font-size: 12px;
            font-weight: 500;
            text-decoration: none;
            cursor: pointer;
        }
        .toolbar .primary { background: #059669; border-color: #059669; color: #ffffff; }
        .toolbar .active { border-color: #059669; color: #059669; }
        .sheet {
            margin: 20px auto;
            padding: 10mm;
            background: #ffffff;
            width: 210mm;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
        }
        .grid {
            display: grid;
            grid-template-columns: repeat({{ $grid }}, 1fr);
            gap: {{ $gap }};
        }
        .strip {
            border: 1px dashed #d1d5db;
            border-radius: 5px;
            padding: {{ $padding }};
            height: {{ $height }};
            display: flex;
            align-items: center;
            gap: 6px;
            overflow: hidden;
        }
        .kind {
            flex: 0 0 auto;
            font-size: {{ $chipSize }};
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            padding: 2px 5px;
            border-radius: 3px;
        }
        .code-wrap {
            flex: 1;
            min-width: 0;
        }
        .code {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: {{ $codeSize }};
            font-weight: 700;
            letter-spacing: 0.02em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .path {
            font-size: {{ $pathSize }};
            color: #6b7280;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .capacity {
            flex: 0 0 auto;
            font-size: {{ $pathSize }};
            font-weight: 600;
            color: #374151;
            white-space: nowrap;
        }
        .capacity span {
            display: block;
            font-size: {{ $chipSize }};
            font-weight: 500;
            color: #9ca3af;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            text-align: right;
        }
        .empty {
            padding: 60px 20px;
            text-align: center;
            color: #6b7280;
            font-size: 13px;
        }
        @media print {
            body { background: #ffffff; }
            .toolbar { display: none; }
            .sheet {
                margin: 0;
                padding: 0;
                width: auto;
                box-shadow: none;
            }
            @page { size: A4 portrait; margin: 6mm; }
            .strip { border-color: #e5e7eb; break-inside: avoid; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div>
            <h1>Location labels — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</h1>
            <p>{{ count($labels) }} location{{ count($labels) === 1 ? '' : 's' }} · {{ ucfirst($size) }} strip</p>
        </div>
        <div class="spacer"></div>
        <a href="?type=locations&size=small" class="{{ $size === 'small' ? 'active' : '' }}">Small</a>
        <a href="?type=locations&size=medium" class="{{ $size === 'medium' ? 'active' : '' }}">Medium</a>
        <a href="?type=locations&size=large" class="{{ $size === 'large' ? 'active' : '' }}">Large</a>
        <button type="button" class="primary" onclick="window.print()">Print</button>
    </div>

    <div class="sheet">
        @if (empty($labels))
            <div class="empty">No active zones, racks or bins to label for {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}.</div>
        @else
            <div class="grid">
                @foreach ($labels as $label)
                    @php($tone = $kindColor[$label['level']] ?? ['background' => '#f3f4f6', 'color' => '#374151'])
                    <div class="strip">
                        <span class="kind" style="background: {{ $tone['background'] }}; color: {{ $tone['color'] }};">{{ $label['kind'] }}</span>
                        <div class="code-wrap">
                            <div class="code">{{ $label['code'] }}</div>
                            @if ($label['path'] !== '')
                                <div class="path">{{ $label['path'] }}</div>
                            @endif
                        </div>
                        @if ($label['capacity'])
                            <div class="capacity">{{ $label['capacity'] }}<span>cap</span></div>
                        @endif
                    </div>
                @endforeach
            </div>
        @endif
    </div>
</body>
</html>
