<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Product;
use App\Support\CatalogueScope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GlobalSearchController extends Controller
{
    private const LIMIT = 5;

    public function index(Request $request): JsonResponse
    {
        $term = trim((string) $request->query('q', ''));

        if (mb_strlen($term) < 2) {
            return response()->json([
                'products' => [],
                'customers' => [],
                'invoices' => [],
            ]);
        }

        $like = '%'.addcslashes($term, '%_\\').'%';
        $user = $request->user();

        $products = [];
        if ($user->can('access-products')) {
            // Only catalogues whose module is switched on are searchable; an
            // item whose screen is disabled must never surface a dead link.
            $types = CatalogueScope::sellableTypes();

            if ($types !== []) {
                $products = Product::query()
                    ->withSum('stocks as total_stock', 'current_stock')
                    ->whereIn('item_type', $types)
                    ->where(fn ($q) => $q
                        ->whereLike('name', $like, caseSensitive: false)
                        ->orWhereLike('sku', $like, caseSensitive: false)
                        ->orWhereLike('barcode', $like, caseSensitive: false))
                    ->orderBy('name')
                    ->limit(self::LIMIT)
                    ->get(['id', 'name', 'sku', 'item_type', 'has_bom'])
                    ->map(function (Product $product) use ($term) {
                        $type = match (true) {
                            $product->isService() => 'service',
                            $product->isRecipe() => 'dish',
                            default => 'product',
                        };
                        $base = match ($type) {
                            'service' => '/services',
                            'dish' => '/cafe',
                            default => '/products',
                        };
                        $label = match ($type) {
                            'service' => 'Service',
                            'dish' => 'Dish',
                            default => 'Product',
                        };

                        return [
                            'id' => $product->id,
                            'title' => $product->name,
                            'subtitle' => filled($product->sku) ? 'SKU '.$product->sku : $label,
                            'type' => $type,
                            'stock' => $type === 'product' ? (int) ($product->total_stock ?? 0) : null,
                            'url' => $base.'?search='.urlencode($term),
                        ];
                    })
                    ->all();
            }
        }

        $customers = [];
        if ($user->can('access-customers')) {
            $customers = Customer::query()
                ->where(fn ($q) => $q
                    ->whereLike('name', $like, caseSensitive: false)
                    ->orWhereLike('number', $like, caseSensitive: false)
                    ->orWhereLike('email', $like, caseSensitive: false))
                ->orderBy('name')
                ->limit(self::LIMIT)
                ->get(['id', 'name', 'number', 'email'])
                ->map(fn (Customer $customer) => [
                    'id' => $customer->id,
                    'title' => $customer->name,
                    'subtitle' => collect([$customer->number, $customer->email])
                        ->filter()
                        ->implode(' · ') ?: 'Customer',
                    'url' => '/customers?search='.urlencode($term),
                ])
                ->all();
        }

        $invoices = [];
        if ($user->can('access-invoices')) {
            $invoices = Invoice::query()
                ->with('customer:id,name')
                ->where(fn ($q) => $q
                    ->whereLike('invoice_number', $like, caseSensitive: false)
                    ->orWhereHas('customer', fn ($c) => $c->whereLike('name', $like, caseSensitive: false)))
                ->latest('invoice_date')
                ->limit(self::LIMIT)
                ->get(['id', 'invoice_number', 'customer_id', 'total_amount', 'status', 'payment_status', 'invoice_date'])
                ->map(fn (Invoice $invoice) => [
                    'id' => $invoice->id,
                    'title' => $invoice->invoice_number,
                    'subtitle' => collect([
                        $invoice->customer?->name,
                        $invoice->invoice_date?->format('M j, Y'),
                    ])->filter()->implode(' · '),
                    'amount' => (float) $invoice->total_amount,
                    'status' => (string) ($invoice->payment_status ?: $invoice->status),
                    'url' => '/invoices/'.$invoice->id,
                ])
                ->all();
        }

        return response()->json([
            'products' => $products,
            'customers' => $customers,
            'invoices' => $invoices,
        ]);
    }
}
