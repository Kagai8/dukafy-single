<x-pdf-layout doc-title="Cycle Count Sheet" :doc-ref="$session->reference" :branch="$branch">
    @php
        $scopeLabel = match ($session->scope) {
            \App\Models\StockCountSession::SCOPE_ZONE => 'Zone — '.($session->location?->path() ?? 'Unknown'),
            \App\Models\StockCountSession::SCOPE_BIN => 'Bin — '.($session->location?->path() ?? 'Unknown'),
            default => 'Whole branch product list',
        };
    @endphp

    <table class="info-table">
        <tr>
            <th>Scope</th>
            <td>{{ $scopeLabel }}</td>
            <th>Lines</th>
            <td>{{ $lines->count() }}</td>
        </tr>
        <tr>
            <th>Opened On</th>
            <td>{{ $session->created_at?->format('d F Y, H:i') ?? '—' }}</td>
            <th>Opened By</th>
            <td>{{ $session->createdBy?->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>Status</th>
            <td>{{ strtoupper($session->status) }}</td>
            <th>Notes</th>
            <td>{{ $session->notes ?: '—' }}</td>
        </tr>
    </table>

    <div class="section-title">Counting Instructions</div>
    <p style="margin: 0 0 6px; color: #4a5568;">
        Walk the lines below and write the physical quantity you actually find in the
        <strong>Counted</strong> column. Leave a line blank only if it was not reachable;
        note the reason under <strong>Remarks</strong>. Do not add new lines — report any
        unlisted stock to the supervisor instead.
    </p>

    <table class="data-table">
        <thead>
            <tr>
                <th style="width: 34px;">#</th>
                <th style="width: 26%;">Location</th>
                <th>Product</th>
                <th style="width: 16%;">SKU</th>
                <th style="width: 12%;" class="text-right">Counted</th>
                <th style="width: 22%;">Remarks</th>
            </tr>
        </thead>
        <tbody>
            @forelse($lines as $index => $line)
                <tr>
                    <td>{{ $index + 1 }}</td>
                    <td class="code-highlight">{{ $line->location?->path() ?? 'Whole branch' }}</td>
                    <td>{{ $line->product?->name ?? 'Unknown product' }}</td>
                    <td class="code-highlight">{{ $line->product?->sku ?? '—' }}</td>
                    <td></td>
                    <td></td>
                </tr>
            @empty
                <tr>
                    <td colspan="6" class="empty">This sheet has no lines.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <table style="width: 100%; border-collapse: collapse; margin-top: 26px;">
        <tr>
            <td style="width: 50%; padding-right: 18px;">
                <div style="border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 8px; color: #64748b;">
                    Counted by (name, signature, date)
                </div>
            </td>
            <td style="width: 50%; padding-left: 18px;">
                <div style="border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 8px; color: #64748b;">
                    Verified by (name, signature, date)
                </div>
            </td>
        </tr>
    </table>
</x-pdf-layout>
