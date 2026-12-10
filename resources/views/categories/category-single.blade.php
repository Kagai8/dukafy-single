<x-pdf-layout doc-title="Category Details" :doc-ref="'CAT-' . str_pad($category->id, 4, '0', STR_PAD_LEFT)">
    <x-slot:styles>
        .logo-frame { text-align: center; margin: 4px 0 16px 0; }
        .logo-frame img { max-width: 110px; max-height: 110px; border: 1px solid #e2e8f0; border-radius: 4px; padding: 4px; }
        .no-logo { color: #999; font-style: italic; font-size: 9px; }
    </x-slot:styles>

    @php
        $categoryLogo = null;
        if ($category->logo) {
            foreach ([storage_path('app/public/' . $category->logo), public_path('storage/' . $category->logo)] as $path) {
                if (is_file($path)) { $categoryLogo = $path; break; }
            }
        }
    @endphp

    <div class="logo-frame">
        @if($categoryLogo)
            <img src="{{ $categoryLogo }}" alt="{{ $category->name }}">
        @else
            <div class="no-logo">No logo uploaded</div>
        @endif
    </div>

    <div class="section-title">Category Identity</div>
    <table class="info-table">
        <tr>
            <th>System ID</th>
            <td>#{{ $category->id }}</td>
        </tr>
        <tr>
            <th>Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $category->name }}</td>
        </tr>
        <tr>
            <th>Slug</th>
            <td class="code-highlight">{{ $category->slug ?? '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{!! nl2br(e($category->description ?? 'No description provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $category->created_at ? $category->created_at->format('d F Y') : '—' }}</td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $category->updated_at ? $category->updated_at->format('d F Y') : '—' }}</td>
        </tr>
    </table>
</x-pdf-layout>
