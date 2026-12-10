@php
    $grid = ['small' => 2, 'medium' => 2, 'large' => 1][$size];
    $gap = $size === 'large' ? '4mm' : '3mm';
    $height = ['small' => '50mm', 'medium' => '75mm', 'large' => '133mm'][$size];
    $padding = ['small' => '5mm', 'medium' => '7mm', 'large' => '12mm'][$size];
    $nameSize = ['small' => '26px', 'medium' => '38px', 'large' => '64px'][$size];
    $subSize = ['small' => '10px', 'medium' => '13px', 'large' => '18px'][$size];
    $metaSize = ['small' => '8px', 'medium' => '10px', 'large' => '13px'][$size];
    $arrowSize = ['small' => '26px', 'medium' => '36px', 'large' => '58px'][$size];
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Dock signage — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</title>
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
        .sign {
            border: 1px dashed #d1d5db;
            border-top: 7px solid #059669;
            border-radius: 8px;
            padding: {{ $padding }};
            height: {{ $height }};
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            overflow: hidden;
        }
        .top {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 8px;
        }
        .name {
            font-size: {{ $nameSize }};
            font-weight: 800;
            letter-spacing: -0.02em;
            line-height: 1;
        }
        .arrow {
            color: #059669;
            font-size: {{ $arrowSize }};
            line-height: 1;
        }
        .sub {
            margin-top: 6px;
            font-size: {{ $subSize }};
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #047857;
        }
        .meta {
            font-size: {{ $metaSize }};
            color: #6b7280;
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
            @page { size: A4 portrait; margin: 5mm; }
            .sign { break-inside: avoid; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div>
            <h1>Dock signage — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</h1>
            <p>{{ $docks->count() }} dock{{ $docks->count() === 1 ? '' : 's' }} · {{ ucfirst($size) }} sign</p>
        </div>
        <div class="spacer"></div>
        <a href="?type=docks&size=small" class="{{ $size === 'small' ? 'active' : '' }}">Small</a>
        <a href="?type=docks&size=medium" class="{{ $size === 'medium' ? 'active' : '' }}">Medium</a>
        <a href="?type=docks&size=large" class="{{ $size === 'large' ? 'active' : '' }}">Large</a>
        <button type="button" class="primary" onclick="window.print()">Print</button>
    </div>

    <div class="sheet">
        @if ($docks->isEmpty())
            <div class="empty">No active docks to sign for {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}.</div>
        @else
            <div class="grid">
                @foreach ($docks as $dock)
                    <div class="sign">
                        <div>
                            <div class="top">
                                <div class="name">{{ $dock->name }}</div>
                                <div class="arrow">&rarr;</div>
                            </div>
                            <div class="sub">Receiving &amp; dispatch</div>
                        </div>
                        <div class="meta">
                            {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}
                            @if ($dock->capacity && $dock->capacity > 1)
                                &nbsp;·&nbsp; {{ $dock->capacity }} vehicles
                            @endif
                        </div>
                    </div>
                @endforeach
            </div>
        @endif
    </div>
</body>
</html>
