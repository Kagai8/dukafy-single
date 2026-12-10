@php
    $cards = $payload['cards'] ?? [];
    $tables = collect($payload['tables'] ?? [])->filter(fn ($table) => count($table['rows'] ?? []) > 0);
    $docTitle = ($payload['title'] ?? 'Report').' — '.($payload['period_label'] ?? '');
    $fmt = function ($value, $format = null) {
        if ($value === null || $value === '') {
            return '—';
        }
        if ($format === 'money') {
            return number_format((float) $value, 2);
        }
        if ($format === 'percent') {
            return number_format((float) $value, 1).'%';
        }
        if ($format === 'number') {
            return number_format((float) $value, ((float) $value == (int) $value) ? 0 : 2);
        }
        if ($format === 'date' && is_string($value)) {
            try {
                return \Illuminate\Support\Carbon::parse($value)->format('d M Y');
            } catch (\Throwable $e) {
                return $value;
            }
        }
        return (string) $value;
    };
@endphp

<x-pdf-layout :doc-title="$docTitle" :doc-ref="'RPT-' . now()->format('Ymd-His')" :compact="count($cards) > 6">
    <table class="info-table" style="margin-bottom: 12px;">
        <tr>
            <th style="width: 20%;">Report</th>
            <td>{{ $payload['title'] ?? 'Report' }}</td>
            <th style="width: 15%;">Period</th>
            <td>{{ $payload['period_label'] ?? '' }}</td>
            <th style="width: 15%;">Store</th>
            <td>{{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</td>
        </tr>
    </table>

    @if(count($cards) > 0)
        <div class="section-title" style="margin-bottom: 6px;">Key figures</div>
        <table class="data-table" style="margin-bottom: 14px;">
            <thead>
                <tr>
                    @foreach($cards as $card)
                        <th>{{ $card['label'] }}</th>
                    @endforeach
                </tr>
            </thead>
            <tbody>
                <tr>
                    @foreach($cards as $card)
                        <td class="text-right amount">{{ $fmt($card['value'] ?? null, $card['format'] ?? null) }}</td>
                    @endforeach
                </tr>
                <tr>
                    @foreach($cards as $card)
                        <td style="font-size: 7px; color: #777;">{{ $card['hint'] ?? '' }}</td>
                    @endforeach
                </tr>
            </tbody>
        </table>
    @endif

    @forelse($tables as $table)
        <div class="section-title">{{ $table['title'] }}</div>
        <table class="data-table">
            <thead>
                <tr>
                    @foreach($table['columns'] as $column)
                        <th class="{{ in_array($column['format'] ?? null, ['money', 'number', 'percent'], true) ? 'text-right' : '' }}">
                            {{ $column['label'] }}
                        </th>
                    @endforeach
                </tr>
            </thead>
            <tbody>
                @foreach($table['rows'] as $row)
                    <tr>
                        @foreach($table['columns'] as $column)
                            <td class="{{ in_array($column['format'] ?? null, ['money', 'number', 'percent'], true) ? 'text-right amount' : '' }}">
                                {{ $fmt($row[$column['key']] ?? null, $column['format'] ?? null) }}
                            </td>
                        @endforeach
                    </tr>
                @endforeach
            </tbody>
        </table>
    @empty
        <div class="empty">No records matched the selected filters.</div>
    @endforelse

    @if(! empty($payload['notes']))
        <div style="margin-top: 16px; font-size: 8px; color: #555;">
            @foreach($payload['notes'] as $note)
                <div style="margin-bottom: 3px;">{{ $note }}</div>
            @endforeach
        </div>
    @endif
</x-pdf-layout>
