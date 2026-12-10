<x-pdf-layout doc-title="Categories Master List" :doc-ref="'CAT-EXP-' . now()->timestamp">
    <x-slot:styles>
        .logo-thumb { width: 38px; height: 38px; border: 1px solid #e2e8f0; border-radius: 3px; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="6%">#</th>
                <th width="12%">Logo</th>
                <th width="20%">Name</th>
                <th width="15%">Slug</th>
                <th width="32%">Description</th>
                <th width="15%">Created Date</th>
            </tr>
        </thead>
        <tbody>
            @foreach($categories as $category)
                @php
                    $categoryLogo = null;
                    if ($category->logo) {
                        foreach ([storage_path('app/public/' . $category->logo), public_path('storage/' . $category->logo)] as $path) {
                            if (is_file($path)) { $categoryLogo = $path; break; }
                        }
                    }
                @endphp
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>
                        @if($categoryLogo)
                            <img class="logo-thumb" src="{{ $categoryLogo }}" alt="{{ $category->name }}">
                        @else
                            <span style="color:#999; font-style:italic;">No logo</span>
                        @endif
                    </td>
                    <td class="font-bold">{{ $category->name ?? '—' }}</td>
                    <td class="code-cell">{{ $category->slug ?? '—' }}</td>
                    <td>{{ $category->description ?: 'No description provided' }}</td>
                    <td>{{ $category->created_at ? $category->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Categories Listed:</strong> {{ count($categories) }}
    </div>
</x-pdf-layout>
