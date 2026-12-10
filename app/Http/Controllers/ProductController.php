<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\CompanySetting;
use App\Models\Discount;
use App\Models\Product;
use App\Models\Stock;
use App\Models\StockSerial;
use App\Models\Supplier;
use App\Models\Unit;
use App\Support\BarcodeGenerator;
use App\Support\OfferPricing;
use App\Support\ProductCosting;
use App\Support\Quantity;
use App\Support\StockLedger;
use App\Support\Tax;
use App\Support\WeighCode;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Concerns\FromCollection;
use Maatwebsite\Excel\Concerns\ToCollection;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class ProductController extends Controller
{
    /**
     * A scale code (PLU) only makes sense on an item sold by weight or volume.
     */
    private function guardScaleCode(array $validated): void
    {
        if (blank($validated['plu'] ?? null)) {
            return;
        }

        $unit = Unit::find($validated['unit_id']);

        if ($unit && ! $unit->sellsByMeasure()) {
            throw ValidationException::withMessages([
                'plu' => "{$unit->name} is sold by count, so it cannot carry a scale code. Choose Kilogram, Gram, Litre or Millilitre — or clear the scale code.",
            ]);
        }
    }

    /**
     * Normalise the item capability flags and pull the recipe lines out of the
     * validated payload so they are not written as product columns.
     *
     * @return array<int, array{product_id: int, quantity: float}>
     */
    private function prepareCapabilities(array &$validated): array
    {
        $validated['item_type'] = $validated['item_type'] ?? Product::TYPE_GOODS;

        if ($validated['item_type'] === Product::TYPE_SERVICE && ! CompanySetting::moduleOn(CompanySetting::MODULE_SERVICES)) {
            throw ValidationException::withMessages([
                'item_type' => 'The services module is switched off for this business.',
            ]);
        }

        if ($validated['item_type'] === Product::TYPE_RECIPE && ! CompanySetting::moduleOn(CompanySetting::MODULE_RECIPES)) {
            throw ValidationException::withMessages([
                'item_type' => 'The recipes module is switched off for this business.',
            ]);
        }
        $validated['tracks_serial'] = (bool) ($validated['tracks_serial'] ?? false);
        $validated['tracks_batch'] = (bool) ($validated['tracks_batch'] ?? false);
        $validated['has_bom'] = (bool) ($validated['has_bom'] ?? false);

        if ($validated['item_type'] === Product::TYPE_SERVICE) {
            $validated['tracks_serial'] = false;
            $validated['tracks_batch'] = false;

            // A service may optionally consume stocked goods (hair dye, spare
            // parts). The flag stays as submitted; without it nothing moves.
            if ($validated['has_bom']) {
                $validated['tracks_serial'] = false;
                $validated['tracks_batch'] = false;
            }
        } else {
            if ($validated['item_type'] === Product::TYPE_RECIPE) {
                $validated['has_bom'] = true;
            } elseif ($validated['has_bom']) {
                $validated['item_type'] = Product::TYPE_RECIPE;
            }

            if ($validated['item_type'] === Product::TYPE_RECIPE && $validated['tracks_serial']) {
                throw ValidationException::withMessages([
                    'tracks_serial' => 'A recipe item cannot also be tracked by serial. Serial tracking belongs to individual physical units.',
                ]);
            }

            if ($validated['has_bom']) {
                $validated['tracks_serial'] = false;
                $validated['tracks_batch'] = false;
            }
        }

        $components = $validated['components'] ?? [];
        unset($validated['components']);

        // "Uses stock" without any line means the job is outside use; keep the
        // service lean instead of storing an empty bill of materials.
        if ($this->isService($validated) && $validated['has_bom'] && $components === []) {
            $validated['has_bom'] = false;
        }

        return $components;
    }

    private function isService(array $validated): bool
    {
        return ($validated['item_type'] ?? Product::TYPE_GOODS) === Product::TYPE_SERVICE;
    }

    /**
     * A warranty needs a type and a length; either one without the other is
     * stored as "no warranty" so a later sale cannot snapshot a half policy.
     * Serial/IMEI-tracked units must carry a policy because each sold unit is
     * registered against it.
     */
    private function normalizeWarranty(array &$validated): void
    {
        $months = (int) ($validated['warranty_months'] ?? 0);
        $type = $validated['warranty_type'] ?? Product::WARRANTY_NONE;
        $validType = in_array($type, Product::WARRANTY_TYPES, true) && $type !== Product::WARRANTY_NONE;

        if (($validated['tracks_serial'] ?? false)) {
            if (! $validType) {
                throw ValidationException::withMessages([
                    'warranty_type' => 'Serial/IMEI-tracked products need warranty cover. Choose Store warranty or Manufacturer warranty.',
                ]);
            }

            if ($months <= 0) {
                throw ValidationException::withMessages([
                    'warranty_months' => 'Enter the warranty length in months — it is snapshotted onto every unit sold.',
                ]);
            }
        }

        if (! $validType || $months <= 0) {
            $validated['warranty_type'] = Product::WARRANTY_NONE;
            $validated['warranty_months'] = null;

            return;
        }

        $validated['warranty_months'] = $months;
    }

    /**
     * Validate the scanned opening units. A serial is stored uppercase so the
     * same IMEI cannot exist twice in the business under different casing.
     *
     * @return array<int, string>
     */
    private function prepareOpeningSerials(array &$validated, float $openingQuantity): array
    {
        $serials = array_values(array_filter(
            array_map(
                fn ($serial) => strtoupper(trim((string) $serial)),
                (array) ($validated['opening_serials'] ?? []),
            ),
            fn (string $serial) => $serial !== '',
        ));
        unset($validated['opening_serials']);

        if (! $validated['tracks_serial']) {
            return [];
        }

        if ($openingQuantity <= 0) {
            if ($serials !== []) {
                throw ValidationException::withMessages([
                    'opening_serials' => 'Set the units on hand before recording serial numbers.',
                ]);
            }

            return [];
        }

        if (! Quantity::isWhole($openingQuantity)) {
            throw ValidationException::withMessages([
                'opening_serials' => 'Serial-tracked products are counted in whole units.',
            ]);
        }

        $needed = (int) round($openingQuantity);

        if (count($serials) !== $needed) {
            throw ValidationException::withMessages([
                'opening_serials' => "Scan one serial number for each of the {$needed} unit(s) on hand.",
            ]);
        }

        if (count(array_unique($serials)) !== count($serials)) {
            throw ValidationException::withMessages([
                'opening_serials' => 'The same serial number appears more than once.',
            ]);
        }

        $existing = StockSerial::query()
            ->whereIn(DB::raw('UPPER(stock_serials.serial_no)'), $serials)
            ->value('serial_no');

        if ($existing) {
            throw ValidationException::withMessages([
                'opening_serials' => "Serial {$existing} is already registered to another unit.",
            ]);
        }

        return $serials;
    }

    /**
     * Replace the recipe lines for a product. Only runs when has_bom is on;
     * turning the flag off clears any previous recipe.
     *
     * Dishes may contain other dishes (a burger uses the house sauce), so the
     * only structural rule is that the graph must stay acyclic. Add-on lines
     * carry their own surcharge and stay optional at the till.
     *
     * @param  array<int, array{product_id: int, quantity: float, is_addon?: bool, addon_price?: float}>  $lines
     */
    private function syncRecipe(Product $product, array $lines): void
    {
        $product->components()->delete();

        if (! $product->has_bom) {
            return;
        }

        if ($lines === []) {
            throw ValidationException::withMessages([
                'components' => 'Add at least one ingredient or dish to the bill of materials.',
            ]);
        }

        $ids = array_map(fn ($line) => (int) $line['product_id'], $lines);

        if (in_array((int) $product->id, $ids, true)) {
            throw ValidationException::withMessages([
                'components' => 'An item cannot contain itself in its bill of materials.',
            ]);
        }

        $components = Product::whereIn('id', $ids)->get()->keyBy('id');

        foreach ($lines as $line) {
            $component = $components->get((int) $line['product_id']);

            if (! $component) {
                continue;
            }

            if ($component->isService()) {
                throw ValidationException::withMessages([
                    'components' => "{$component->name} is a service and cannot be part of a bill of materials.",
                ]);
            }

            if ($product->isService() && $component->isRecipe()) {
                throw ValidationException::withMessages([
                    'components' => "{$component->name} is a dish; a service can only consume stocked goods.",
                ]);
            }

            if ($this->bomContains($component, (int) $product->id)) {
                throw ValidationException::withMessages([
                    'components' => "{$component->name} already contains {$product->name}; that would create a loop.",
                ]);
            }
        }

        foreach ($lines as $line) {
            $isAddon = (bool) ($line['is_addon'] ?? false);

            if ($isAddon && $product->isService()) {
                throw ValidationException::withMessages([
                    'components' => 'Extras are only available on cafe dishes, not services.',
                ]);
            }

            $product->components()->create([
                'component_product_id' => (int) $line['product_id'],
                'quantity' => Quantity::normalize($line['quantity']),
                'is_addon' => $isAddon,
                'addon_price' => $isAddon ? round((float) ($line['addon_price'] ?? 0), 2) : null,
            ]);
        }
    }

    /**
     * Whether $root's bill of materials already reaches $targetId.
     */
    private function bomContains(Product $root, int $targetId, array $path = []): bool
    {
        if ((int) $root->id === $targetId) {
            return true;
        }

        if (isset($path[$root->id]) || ! $root->has_bom) {
            return false;
        }

        $path[$root->id] = true;
        $root->loadMissing('components.component');

        foreach ($root->components as $line) {
            $child = $line->component;

            if ($child && $this->bomContains($child, $targetId, $path)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request, ?string $kind = null)
    {
        $kind = in_array($kind, ['products', 'services', 'recipes'], true) ? $kind : null;
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $brandId = $request->input('brand_id');
        $categoryId = $request->input('category_id');
        $supplierId = $request->input('supplier_id');
        $status = $request->input('status');
        $stockStatus = $request->input('stock_status');

        // base query with relationships
        $query = Product::with(['category', 'brand', 'unit', 'supplier', 'suppliers:id,name', 'components.component.unit'])
            ->withSum('stocks', 'current_stock')
            ->withSum('stocks', 'reorder_level');

        $kindOnly = function ($q) use ($kind) {
            match ($kind) {
                'services' => $q->where('item_type', Product::TYPE_SERVICE),
                'recipes' => $q->where('item_type', Product::TYPE_RECIPE),
                default => $q->where('item_type', Product::TYPE_GOODS)->where('has_bom', false),
            };

            return $q;
        };

        $kindOnly($query);

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('products.name', 'ilike', "%{$search}%")
                    ->orWhere('sku', 'ilike', "%{$search}%")
                    ->orWhere('barcode', 'ilike', "%{$search}%")
                    ->orWhereHas('category', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('brand', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('supplier', fn ($sq) => $sq->where('suppliers.name', 'ilike', "%{$search}%"))
                    ->orWhereHas('suppliers', fn ($sq) => $sq->where('suppliers.name', 'ilike', "%{$search}%"));
            });
        }

        if ($brandId) {
            $query->where('products.brand_id', $brandId);
        }

        if ($categoryId) {
            $query->where('products.category_id', $categoryId);
        }

        if ($supplierId) {
            $query->where(function ($sq) use ($supplierId) {
                $sq->where('products.supplier_id', $supplierId)
                    ->orWhereHas('suppliers', fn ($ssq) => $ssq->where('suppliers.id', $supplierId));
            });
        }

        if ($status === 'active') {
            $query->where('products.is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('products.is_active', false);
        }

        // Product-level stock totals keep the list pill, tabs and stat cards in sync.
        $stockSum = '(SELECT COALESCE(SUM(s.current_stock), 0) FROM stocks s WHERE s.product_id = products.id)';
        $reorderSum = '(SELECT COALESCE(SUM(s.reorder_level), 0) FROM stocks s WHERE s.product_id = products.id)';

        if ($stockStatus === 'low') {
            $query->whereRaw("{$stockSum} > 0")
                ->whereRaw("{$stockSum} <= {$reorderSum}")
                ->whereRaw("{$reorderSum} > 0");
        } elseif ($stockStatus === 'out') {
            $query->whereRaw("{$stockSum} <= 0");
        } elseif ($stockStatus === 'in') {
            $query->whereRaw("{$stockSum} > 0");
        }

        // Apply Date Range Filter
        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && ! $end) {
                $query->where('products.created_at', '>=', $start);
            } elseif (! $start && $end) {
                $query->where('products.created_at', '<=', $end);
            } elseif ($start && $end) {
                $query->whereBetween('products.created_at', [$start, $end]);
            }
        }

        // Fetch lookup data for select inputs in the modal
        $categories = Category::all(['id', 'name']);
        $brands = Brand::all(['id', 'name']);
        $units = Unit::all(['id', 'name', 'code', 'sold_by']);
        $suppliers = Supplier::all(['id', 'name']);
        $branches = Branch::query()->holdsStock()->orderBy('name')->get(['id', 'name']);

        $user = $request->user();
        $branchLocked = $user !== null && ! $user->isGlobal();
        $defaultBranchId = $branchLocked
            ? $user->branch_id
            : $branches->first()?->id;

        // counts for UI
        $totalCount = $kindOnly(Product::query())->count();
        $filteredCount = $query->count();

        // Pagination and Transformation logic
        $activeOffers = OfferPricing::activeOffers();

        $transform = function (Product $product) use ($activeOffers) {
            $supplierIds = $product->suppliers->pluck('id')->map(fn ($id) => (int) $id)->all();

            $offer = $activeOffers[(int) $product->id] ?? null;

            if ($product->supplier_id) {
                $supplierIds = array_values(array_unique(array_merge(
                    [(int) $product->supplier_id],
                    $supplierIds,
                )));
            }

            $supplierNames = $product->suppliers->pluck('name');
            $primarySupplier = $product->supplier?->name ?? $supplierNames->first();
            $extraSuppliers = max(0, $supplierNames->count() - ($primarySupplier ? 1 : 0));

            $isDish = $product->isRecipe();
            $foodCost = $isDish ? ProductCosting::unitCost($product) : null;
            $retail = (float) $product->retail_price;
            $marginPercent = $isDish && $retail > 0
                ? round((($retail - $foodCost) / $retail) * 100, 1)
                : null;

            return [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'retail_price' => $product->retail_price,
                'special_price' => $product->special_price,
                'buying_price' => $product->buying_price,
                'tax_class' => $product->tax_class,
                'barcode' => $product->barcode,
                'plu' => $product->plu,
                'weight' => $product->weight,
                'wholesale_price' => $product->wholesale_price,
                'offer' => $offer ? [
                    'id' => $offer->id,
                    'label' => $offer->label,
                    'value_label' => $offer->valueLabel(),
                    'price' => (float) $offer->unitPriceFor((float) $product->retail_price),
                    'ends_at' => $offer->ends_at?->toDateString(),
                ] : null,
                'is_purchasable' => $product->is_purchasable,
                'item_type' => $product->item_type ?? Product::TYPE_GOODS,
                'service_cost' => $product->service_cost,
                'warranty_type' => $product->warranty_type ?? Product::WARRANTY_NONE,
                'warranty_months' => $product->warranty_months,
                'tracks_serial' => (bool) $product->tracks_serial,
                'tracks_batch' => (bool) $product->tracks_batch,
                'has_bom' => (bool) $product->has_bom,
                'food_cost' => $foodCost,
                'margin_percent' => $marginPercent,
                'squeezed' => $marginPercent !== null && $marginPercent < 30,
                'components' => $product->components->map(fn ($component) => [
                    'product_id' => $component->component_product_id,
                    'name' => $component->component?->name,
                    'quantity' => (float) $component->quantity,
                    'unit' => $component->component?->unit?->name,
                    'has_bom' => (bool) $component->component?->has_bom,
                    'is_addon' => (bool) $component->is_addon,
                    'addon_price' => $component->addon_price !== null
                        ? (float) $component->addon_price
                        : null,
                ])->values()->all(),
                'components_count' => $product->components->where('is_addon', false)->count(),
                'addons_count' => $product->components->where('is_addon', true)->count(),
                'category' => $product->category->name ?? 'N/A',
                'brand' => $product->brand->name ?? 'N/A',
                'unit' => $product->unit->name ?? 'N/A',
                'unit_sold_by' => $product->unit->sold_by ?? Unit::SOLD_BY_COUNT,
                'supplier' => $primarySupplier
                    ? $primarySupplier.($extraSuppliers > 0 ? " +{$extraSuppliers}" : '')
                    : 'N/A',
                'suppliers' => $supplierNames->values(),
                'suppliers_count' => $supplierNames->count(),
                'is_active' => $product->is_active,
                // Pass IDs for editing purposes
                'category_id' => $product->category_id,
                'brand_id' => $product->brand_id,
                'unit_id' => $product->unit_id,
                'supplier_id' => $product->supplier_id,
                'supplier_ids' => $supplierIds,
                // Images and metadata
                'main_image' => $product->main_image
                    ? Storage::disk('public')->url($product->main_image)
                    : null,
                // Display URLs are absolute (works with local or S3 storage);
                // multi_images stays as relative paths for the edit form.
                'multi_image_urls' => collect($product->multi_images ?? [])
                    ->map(fn (string $path) => Storage::disk('public')->url($path))
                    ->values()
                    ->all(),
                'multi_images' => $product->multi_images ?? [],
                'colors' => $product->colors,
                'description' => $product->description,
                'created_at' => $product->created_at?->format('d M Y'),
                'updated_at' => $product->updated_at?->toIso8601String(),
                'stock_total' => Quantity::normalize($product->stocks_sum_current_stock ?? 0),
                'reorder_total' => Quantity::normalize($product->stocks_sum_reorder_level ?? 0),
            ];
        };

        if ($perPage === -1) {
            $all = $query->latest()->get()->map($transform);
            $products = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $products = $paginator;
        }

        $canAccessDiscounts = $request->user()?->can('access-discounts') ?? false;
        $showDiscounts = $canAccessDiscounts && $kind === null;

        $discountPayload = [];
        $discountStats = null;
        if ($showDiscounts) {
            $discountPayload = Discount::query()
                ->with(['products:id,name,retail_price', 'creator:id,name', 'approver:id,name'])
                ->latest('created_at')
                ->get()
                ->map(fn (Discount $discount) => [
                    'id' => $discount->id,
                    'label' => $discount->label,
                    'type' => $discount->type,
                    'value' => (float) $discount->value,
                    'value_label' => $discount->valueLabel(),
                    'status' => $discount->status,
                    'starts_at' => $discount->starts_at?->toDateString(),
                    'ends_at' => $discount->ends_at?->toDateString(),
                    'note' => $discount->note,
                    'reject_reason' => $discount->reject_reason,
                    'created_by' => $discount->creator->name ?? 'System',
                    'approved_by' => $discount->approver->name,
                    'approved_at' => $discount->approved_at?->toDateString(),
                    'products' => $discount->products->map(fn (Product $product) => [
                        'id' => $product->id,
                        'name' => $product->name,
                        'retail_price' => (float) $product->retail_price,
                    ])->values(),
                    'products_count' => $discount->products->count(),
                    'product_names' => $discount->products->pluck('name')->join(', '),
                    'is_live' => $discount->isLive(),
                ]);

            $discountStats = [
                'live' => Discount::live()->count(),
                'scheduled' => Discount::approved()->where('starts_at', '>', now())->count(),
                'pending' => Discount::where('status', Discount::STATUS_PENDING)->count(),
                'expired' => Discount::where('status', Discount::STATUS_EXPIRED)->count(),
            ];
        }

        $stats = [
            'total' => $totalCount,
            'active' => $kindOnly(Product::query())->where('is_active', true)->count(),
            'low_stock' => $kindOnly(Product::query())->whereRaw("{$stockSum} > 0")
                ->whereRaw("{$stockSum} <= {$reorderSum}")
                ->whereRaw("{$reorderSum} > 0")
                ->count(),
            'out_of_stock' => $kindOnly(Product::query())->whereRaw("{$stockSum} <= 0")->count(),
            'catalogue_value' => (float) $kindOnly(
                DB::table('stocks')
                    ->join('products', 'products.id', '=', 'stocks.product_id')
            )->sum(DB::raw('GREATEST(stocks.current_stock, 0) * products.retail_price')),
            'categories' => $kindOnly(Product::query())->distinct()->count('category_id'),
            'brands' => $kindOnly(Product::query())->distinct()->count('brand_id'),
            'avg_price' => round((float) $kindOnly(Product::query())->avg('retail_price'), 2),
            'avg_margin' => null,
            'squeezed' => 0,
            'dishes_with_bom' => 0,
            'average_components' => 0,
        ];

        if ($kind === 'recipes') {
            $dishes = Product::query()
                ->where('item_type', Product::TYPE_RECIPE)
                ->with('components.component')
                ->get();

            $margins = $dishes->map(function (Product $dish) {
                $retail = (float) $dish->retail_price;

                return $retail > 0
                    ? (($retail - ProductCosting::unitCost($dish)) / $retail) * 100
                    : null;
            })->filter(fn ($value) => $value !== null);

            $stats['avg_margin'] = $margins->isEmpty() ? null : round((float) $margins->avg(), 1);
            $stats['squeezed'] = $margins->filter(fn ($value) => $value < 30)->count();
            $stats['dishes_with_bom'] = $dishes->filter(fn (Product $dish) => $dish->components->isNotEmpty())->count();
            $stats['average_components'] = $dishes->isEmpty()
                ? 0
                : round($dishes->avg(fn (Product $dish) => $dish->components->where('is_addon', false)->count()), 1);
        }

        $optionQuery = Product::query()
            ->with('unit:id,name')
            ->orderBy('name');

        if ($kind === 'recipes') {
            // A dish may use other dishes (house sauce, burger patty) as well as
            // stocked ingredients. The wizard filters out the dish being edited.
            $optionQuery->where(function ($q) {
                $q->where(fn ($r) => $r->where('item_type', Product::TYPE_GOODS)->where('has_bom', false))
                    ->orWhere('item_type', Product::TYPE_RECIPE);
            });
        } else {
            $optionQuery->where('item_type', Product::TYPE_GOODS)->where('has_bom', false);
        }

        $recipeOptions = $optionQuery
            ->get(['id', 'name', 'unit_id', 'item_type', 'has_bom', 'buying_price', 'service_cost'])
            ->map(fn (Product $product) => [
                'id' => $product->id,
                'name' => $product->name,
                'unit' => $product->unit?->name,
                'type' => $product->has_bom || $product->item_type === Product::TYPE_RECIPE ? 'recipe' : 'goods',
                'cost' => ProductCosting::unitCost($product),
            ])
            ->values();

        $addonOptions = Product::query()
            ->where('item_type', Product::TYPE_GOODS)
            ->where('has_bom', false)
            ->orderBy('name')
            ->get(['id', 'name', 'unit_id', 'buying_price'])
            ->map(fn (Product $product) => [
                'id' => $product->id,
                'name' => $product->name,
                'unit' => $product->unit?->name,
                'cost' => (float) ($product->buying_price ?? 0),
            ])
            ->values();

        $view = match ($kind) {
            'services' => 'services/index',
            'recipes' => 'cafe/index',
            default => 'products/index',
        };

        return Inertia::render($view, [
            'products' => $products,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'brand_id', 'category_id', 'supplier_id', 'status', 'stock_status']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats,
            'lookupData' => compact('categories', 'brands', 'units', 'suppliers', 'branches'),
            'recipeOptions' => $recipeOptions,
            'addonOptions' => $addonOptions,
            'tax' => CompanySetting::taxSettings(),
            'taxClasses' => Tax::options(),
            'defaultBranchId' => $defaultBranchId,
            'branchLocked' => $branchLocked,
            'discounts' => $discountPayload,
            'discountStats' => $discountStats,
            'discountProducts' => $showDiscounts
                ? Product::query()
                    ->orderBy('name')
                    ->get(['id', 'name', 'retail_price'])
                    ->map(fn (Product $product) => [
                        'id' => $product->id,
                        'name' => $product->name,
                        'retail_price' => (float) $product->retail_price,
                        'offer' => isset($activeOffers[(int) $product->id])
                            ? ['value_label' => $activeOffers[(int) $product->id]->valueLabel()]
                            : null,
                    ])
                    ->values()
                : [],
            'tab' => $request->query('tab') === 'discounts' ? 'discounts' : 'catalogue',
            'kind' => $kind,
        ]);
    }

    public function cafe(Request $request)
    {
        return $this->index($request, 'recipes');
    }

    public function services(Request $request)
    {
        return $this->index($request, 'services');
    }

    public function recipes(Request $request)
    {
        return $this->index($request, 'recipes');
    }

    /**
     * Theoretical depletion vs physical counts.
     *
     * Sold dishes are exploded through their bills of materials to get the
     * ingredient usage the menu explains. Posted count sessions in the same
     * window give the shortage actually found on the shelves. The gap is what
     * over-portioning, spoilage, comps or unrecorded staff meals look like.
     */
    public function variance(Request $request)
    {
        $from = Carbon::parse($request->input('from', now()->startOfMonth()->toDateString()))->startOfDay();
        $to = Carbon::parse($request->input('to', now()->toDateString()))->endOfDay();
        $user = $request->user();
        $branchId = (int) ($request->input('branch_id') ?? ($user && ! $user->isGlobal() ? $user->branch_id : 0));

        $dishes = Product::query()
            ->where('item_type', Product::TYPE_RECIPE)
            ->with('components.component')
            ->get(['id', 'name', 'retail_price', 'has_bom', 'item_type', 'buying_price', 'service_cost']);

        $sold = DB::table('pos_sale_items')
            ->join('pos_sales', 'pos_sales.id', '=', 'pos_sale_items.pos_sale_id')
            ->whereIn('pos_sale_items.product_id', $dishes->pluck('id'))
            ->where('pos_sales.status', 'completed')
            ->whereNull('pos_sales.deleted_at')
            ->when($branchId > 0, fn ($q) => $q->where('pos_sales.branch_id', $branchId))
            ->whereBetween('pos_sales.created_at', [$from, $to])
            ->groupBy('pos_sale_items.product_id')
            ->selectRaw('pos_sale_items.product_id, SUM(pos_sale_items.quantity) as qty')
            ->pluck('qty', 'pos_sale_items.product_id');

        $theoretical = [];
        $dishRows = [];

        foreach ($dishes as $dish) {
            $qty = (float) ($sold[$dish->id] ?? 0);
            $cost = ProductCosting::unitCost($dish);
            $retail = (float) $dish->retail_price;

            foreach (ProductCosting::explode($dish) as $ingredientId => $perUnit) {
                $theoretical[$ingredientId] = ($theoretical[$ingredientId] ?? 0.0) + $perUnit * $qty;
            }

            $dishRows[] = [
                'id' => $dish->id,
                'name' => $dish->name,
                'sold' => round($qty, 3),
                'food_cost' => $cost,
                'margin_percent' => $retail > 0 ? round((($retail - $cost) / $retail) * 100, 1) : null,
            ];
        }

        $countDiff = DB::table('stock_count_lines')
            ->join('stock_count_sessions', 'stock_count_sessions.id', '=', 'stock_count_lines.stock_count_session_id')
            ->where('stock_count_sessions.status', 'posted')
            ->whereNotNull('stock_count_lines.counted_qty')
            ->when($branchId > 0, fn ($q) => $q->where('stock_count_sessions.branch_id', $branchId))
            ->whereBetween('stock_count_sessions.posted_at', [$from, $to])
            ->groupBy('stock_count_lines.product_id')
            ->selectRaw('stock_count_lines.product_id, SUM(stock_count_lines.counted_qty - stock_count_lines.system_qty) as diff')
            ->pluck('diff', 'stock_count_lines.product_id');

        $ids = array_values(array_unique(array_merge(
            array_keys($theoretical),
            $countDiff->keys()->map(fn ($id) => (int) $id)->all(),
        )));

        $ingredients = Product::query()
            ->with('unit:id,name')
            ->whereIn('id', $ids)
            ->get(['id', 'name', 'unit_id'])
            ->keyBy('id');

        $rows = collect($ids)
            ->map(function (int $id) use ($theoretical, $countDiff, $ingredients) {
                $product = $ingredients->get($id);
                $used = round((float) ($theoretical[$id] ?? 0), 3);
                $diff = (float) ($countDiff[$id] ?? 0);
                $shortage = round(max(0.0, -$diff), 3);
                $unexplained = round($shortage - $used, 3);
                $counted = $countDiff->has($id);

                return [
                    'product_id' => $id,
                    'name' => $product?->name ?? 'Deleted product',
                    'unit' => $product?->unit?->name,
                    'theoretical_usage' => $used,
                    'count_shortage' => $shortage,
                    'unexplained' => $unexplained,
                    'signal' => ! $counted
                        ? 'no_counts'
                        : ($unexplained > 0.01 ? 'loss' : ($unexplained < -0.01 ? 'count_gain' : 'ok')),
                ];
            })
            ->sortByDesc('unexplained')
            ->values();

        return response()->json([
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'branch_id' => $branchId ?: null,
            'summary' => [
                'theoretical_usage' => round($rows->sum('theoretical_usage'), 3),
                'count_shortage' => round($rows->sum('count_shortage'), 3),
                'unexplained' => round($rows->where('unexplained', '>', 0)->sum('unexplained'), 3),
                'flagged' => $rows->where('signal', 'loss')->count(),
            ],
            'rows' => $rows,
            'dishes' => collect($dishRows)->sortByDesc('sold')->values(),
        ]);
    }

    /**
     * Scale a dish's bill of materials by expected portions and compare the
     * ingredient need with what the branch actually has on hand.
     */
    public function prepPlanner(Request $request)
    {
        $validated = $request->validate([
            'product_id' => 'required|integer|exists:products,id',
            'portions' => 'nullable|numeric|min:0.001|max:100000',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $dish = Product::with('components.component')->findOrFail($validated['product_id']);

        abort_unless($dish->has_bom || $dish->isRecipe(), 422, 'Only dishes with a bill of materials can be planned.');

        $portions = (float) ($validated['portions'] ?? 1);
        $user = $request->user();
        $branchId = (int) ($validated['branch_id'] ?? ($user && ! $user->isGlobal() ? $user->branch_id : 0));

        if (! $branchId) {
            $branchId = (int) (Branch::query()->holdsStock()->orderBy('name')->value('id') ?? 0);
        }

        $usage = ProductCosting::explode($dish);
        $ids = array_keys($usage);

        $onHand = DB::table('stocks')
            ->whereIn('product_id', $ids)
            ->when($branchId > 0, fn ($q) => $q->where('branch_id', $branchId))
            ->groupBy('product_id')
            ->selectRaw('product_id, SUM(current_stock) as qty')
            ->pluck('qty', 'product_id');

        $ingredients = Product::query()
            ->with('unit:id,name')
            ->whereIn('id', $ids)
            ->get(['id', 'name', 'unit_id', 'buying_price'])
            ->keyBy('id');

        $lines = collect($usage)
            ->map(function (float $perPortion, int $id) use ($portions, $onHand, $ingredients) {
                $product = $ingredients->get($id);
                $need = round($perPortion * $portions, 3);
                $stock = round((float) ($onHand[$id] ?? 0), 3);

                return [
                    'product_id' => $id,
                    'name' => $product?->name ?? 'Deleted product',
                    'unit' => $product?->unit?->name,
                    'per_portion' => round($perPortion, 3),
                    'need' => $need,
                    'on_hand' => $stock,
                    'shortfall' => round(max(0.0, $need - $stock), 3),
                    'unit_cost' => round((float) ($product?->buying_price ?? 0), 2),
                    'line_cost' => round($need * (float) ($product?->buying_price ?? 0), 2),
                ];
            })
            ->sortByDesc('shortfall')
            ->values();

        return response()->json([
            'dish' => ['id' => $dish->id, 'name' => $dish->name],
            'portions' => $portions,
            'branch_id' => $branchId ?: null,
            'branch_name' => $branchId ? Branch::find($branchId)?->name : null,
            'food_cost_per_portion' => ProductCosting::unitCost($dish),
            'lines' => $lines,
            'totals' => [
                'need_cost' => round($lines->sum('line_cost'), 2),
                'shortfall_cost' => round($lines->sum(fn ($line) => $line['shortfall'] * $line['unit_cost']), 2),
                'short_lines' => $lines->where('shortfall', '>', 0)->count(),
            ],
        ]);
    }

    /**
     * Ingredients and resources live in the products and stock tables like any
     * other good. The cafe screen filters them so kitchen stock can be managed
     * without opening the full product wizard.
     */
    public function ingredientStock(Request $request)
    {
        $user = $request->user();
        $branchId = (int) ($request->input('branch_id') ?? ($user && ! $user->isGlobal() ? $user->branch_id : 0));
        $search = trim((string) $request->input('search'));

        $stockScope = fn ($query) => $branchId > 0 ? $query->where('branch_id', $branchId) : $query;

        $rows = Product::query()
            ->where('is_ingredient', true)
            ->where('item_type', Product::TYPE_GOODS)
            ->where('has_bom', false)
            ->with(['unit:id,name', 'category:id,name'])
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($inner) use ($search) {
                    $inner->where('name', 'ilike', "%{$search}%")
                        ->orWhere('sku', 'ilike', "%{$search}%");
                });
            })
            ->withSum(['stocks as stock_on_hand' => $stockScope], 'current_stock')
            ->withSum(['stocks as reorder_level_sum' => $stockScope], 'reorder_level')
            ->orderBy('name')
            ->get()
            ->map(function (Product $product) {
                $stock = Quantity::normalize($product->stock_on_hand ?? 0);
                $reorder = Quantity::normalize($product->reorder_level_sum ?? 0);
                $price = (float) ($product->buying_price ?? 0);

                return [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'category' => $product->category?->name ?? '—',
                    'unit' => $product->unit?->name,
                    'buying_price' => $price,
                    'stock' => $stock,
                    'reorder' => $reorder,
                    'value' => round($stock * $price, 2),
                    'status' => $stock <= 0 ? 'out' : ($reorder > 0 && $stock <= $reorder ? 'low' : 'ok'),
                ];
            })
            ->values();

        return response()->json([
            'branch_id' => $branchId ?: null,
            'branches' => Branch::query()->holdsStock()->orderBy('name')->get(['id', 'name']),
            'summary' => [
                'items' => $rows->count(),
                'value' => round($rows->sum('value'), 2),
                'low' => $rows->where('status', 'low')->count(),
                'out' => $rows->where('status', 'out')->count(),
            ],
            'rows' => $rows,
        ]);
    }

    public function storeIngredient(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'category_id' => ['required', 'exists:categories,id'],
            'unit_id' => ['required', 'exists:units,id'],
            'buying_price' => ['required', 'numeric', 'min:0'],
            'reorder_level' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'opening_branch_id' => ['nullable', 'integer', 'exists:branches,id'],
            'opening_quantity' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'opening_ack' => ['nullable', 'boolean'],
        ]);

        $unit = Unit::find($validated['unit_id']);
        $quantity = Quantity::normalize($validated['opening_quantity'] ?? 0);
        $reorder = Quantity::normalize($validated['reorder_level'] ?? 0);

        Quantity::guardUnit($unit, $quantity, 'opening_quantity', 'Opening stock');
        Quantity::guardUnit($unit, $reorder, 'reorder_level', 'Low-stock alert');

        $branchId = (int) ($validated['opening_branch_id'] ?? 0);
        $branch = $branchId ? Branch::find($branchId) : null;
        $errors = [];

        if (($quantity > 0 || $reorder > 0) && ! $branch) {
            $errors['opening_branch_id'] = 'Choose the branch that carries this ingredient.';
        }

        if ($branch) {
            if (! $branch->holds_stock) {
                $errors['opening_branch_id'] = "{$branch->name} does not hold stock. Choose a stock-holding branch.";
            } elseif ($request->user() && ! $request->user()->isGlobal() && (int) $request->user()->branch_id !== $branch->id) {
                $errors['opening_branch_id'] = 'You can only add ingredients to your own branch.';
            }
        }

        if ($quantity > 0 && ! $request->boolean('opening_ack')) {
            $errors['opening_ack'] = 'Confirm that later corrections go through a stock adjustment request.';
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $slug = Str::slug($validated['name']);
        $base = $slug;
        $suffix = 1;
        while (Product::query()->where('slug', $slug)->exists()) {
            $suffix++;
            $slug = $base.'-'.$suffix;
        }

        $product = DB::transaction(function () use ($validated, $slug, $quantity, $reorder, $branchId, $request) {
            $product = Product::create([
                'name' => $validated['name'],
                'slug' => $slug,
                'sku' => 'TEMP-'.Str::uuid()->toString(),
                'category_id' => $validated['category_id'],
                'brand_id' => null,
                'unit_id' => $validated['unit_id'],
                'supplier_id' => null,
                'retail_price' => 0,
                'buying_price' => $validated['buying_price'],
                'is_active' => true,
                'is_purchasable' => true,
                'item_type' => Product::TYPE_GOODS,
                'has_bom' => false,
                'tracks_serial' => false,
                'tracks_batch' => false,
                'is_ingredient' => true,
            ]);

            $product->update(['sku' => 'P-'.str_pad((string) $product->id, 6, '0', STR_PAD_LEFT)]);

            if ($branchId > 0) {
                $stock = StockLedger::post(
                    $product->id,
                    $branchId,
                    $quantity,
                    StockLedger::OPENING_STOCK,
                    null,
                    null,
                    'Opening stock recorded from the cafe ingredient screen.',
                    $request->user()?->id,
                );

                if ($quantity > 0) {
                    $stock->opening_stock = $quantity;
                }

                if ($reorder > 0) {
                    $stock->reorder_level = $reorder;
                }

                $stock->save();
            }

            return $product;
        });

        $message = "Ingredient created — {$product->name} ({$product->sku})";
        $message .= $quantity > 0
            ? ' with '.Quantity::format($quantity).' on hand.'
            : '.';
        if ($reorder > 0) {
            $message .= ' Low-stock alert at '.Quantity::format($reorder).'.';
        }

        return redirect()
            ->route('cafe.index', ['tab' => 'stock'])
            ->with('flash.success', $message);
    }

    public function generateBarcode()
    {
        return response()->json(['barcode' => BarcodeGenerator::generate()]);
    }

    public function generateBarcodes(Request $request)
    {
        $validated = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer|exists:products,id',
        ]);

        $products = Product::whereIn('id', $validated['ids'])->get(['id', 'name', 'barcode']);
        $missing = $products->filter(fn (Product $product) => blank($product->barcode));

        foreach ($missing as $product) {
            $product->update(['barcode' => BarcodeGenerator::generate()]);
        }

        if ($missing->isEmpty()) {
            return back()->with('flash.error', 'The selected products already have barcodes. Nothing was generated.');
        }

        $names = $missing->pluck('name');
        $listed = $names->take(3)->join(', ').($names->count() > 3 ? ' and '.($names->count() - 3).' more' : '');
        $skipped = $products->count() - $missing->count();

        $message = 'Generated barcodes for '.$missing->count().' product'.($missing->count() === 1 ? '' : 's').": {$listed}.";
        if ($skipped > 0) {
            $message .= " {$skipped} already had a barcode.";
        }

        return back()->with('flash.success', $message);
    }

    public function labels(Request $request)
    {
        $ids = collect($request->input('ids', []))
            ->map(fn ($id) => (int) $id)
            ->filter()
            ->unique()
            ->take(200)
            ->values();

        $size = (string) $request->input('size', 'small');

        if (! in_array($size, ['small', 'medium', 'large'], true)) {
            $size = 'small';
        }

        $labels = Product::query()
            ->whereIn('id', $ids)
            ->orderBy('name')
            ->get(['id', 'name', 'sku', 'retail_price', 'barcode'])
            ->map(fn (Product $product) => [
                'name' => $product->name,
                'sku' => $product->sku,
                'barcode' => $product->barcode,
                'price' => (float) $product->retail_price,
            ])
            ->values();

        return response()->view('products.labels', [
            'labels' => $labels,
            'size' => $size,
        ]);
    }

    /**
     * Per-portion labels for measured goods: barcode carries PLU + weight,
     * the price is printed for the entered portion.
     */
    public function scaleLabels(Request $request)
    {
        abort_unless(
            CompanySetting::moduleOn(CompanySetting::MODULE_WEIGHED_SALES),
            403,
            'Weighed sales is turned off in company settings.'
        );

        $ids = collect($request->input('ids', []))
            ->map(fn ($id) => (int) $id)
            ->filter()
            ->unique()
            ->take(200)
            ->values();

        $weights = (array) $request->input('weights', []);
        $size = (string) $request->input('size', 'small');

        if (! in_array($size, ['small', 'medium', 'large'], true)) {
            $size = 'small';
        }

        $scale = CompanySetting::scaleSettings();
        $priceMode = $scale['mode'] === CompanySetting::SCALE_MODE_PRICE;

        $products = Product::with('unit')
            ->whereIn('id', $ids)
            ->orderBy('name')
            ->get(['id', 'name', 'sku', 'plu', 'retail_price', 'unit_id']);

        $labels = [];
        $skipped = [];

        foreach ($products as $product) {
            $unit = $product->unit;

            if (! $unit?->sellsByMeasure()) {
                $skipped[] = $product->name.' is sold by count — no scale label.';

                continue;
            }

            $quantity = Quantity::normalize($weights[$product->id] ?? 1);

            if ($quantity <= 0 || $quantity > 99.999) {
                $skipped[] = $product->name.' needs a portion between 0.001 and 99.999 '.$unit->name.'.';

                continue;
            }

            $unitPrice = (float) $product->retail_price;
            $price = round($unitPrice * $quantity, 2);

            if ($priceMode && $scale['minimum_charge'] > 0) {
                $price = max($price, round($scale['minimum_charge'], 2));
            }

            $plu = preg_replace('/\D/', '', (string) $product->plu);

            if ($plu === '' || strlen($plu) > 5) {
                $skipped[] = $product->name.' needs a 4–5 digit scale code (PLU) before it can be weighed.';

                continue;
            }

            $code = WeighCode::make($product->plu, $priceMode ? $price : $quantity, $scale['mode']);

            if (! $code) {
                $skipped[] = $product->name.' totals more than 9,999.99 — too large for a scale barcode.';

                continue;
            }

            $labels[] = [
                'name' => $product->name,
                'sku' => $product->sku,
                'plu' => str_pad((string) $product->plu, 5, '0', STR_PAD_LEFT),
                'quantity' => $quantity,
                'quantity_label' => Quantity::format($quantity).' '.$unit->name,
                'unit_name' => strtolower($unit->name),
                'unit_price' => $unitPrice,
                'price' => $price,
                'minimum_applied' => $priceMode && $price > round($unitPrice * $quantity, 2),
                'code' => $code,
            ];
        }

        return response()->view('products.scale-labels', [
            'labels' => $labels,
            'skipped' => $skipped,
            'size' => $size,
            'mode' => $scale['mode'],
            'minimum_charge' => $scale['minimum_charge'],
        ]);
    }

    /**
     * CSV of measured products for programming a weighing scale.
     */
    public function pluExport()
    {
        abort_unless(
            CompanySetting::moduleOn(CompanySetting::MODULE_WEIGHED_SALES),
            403,
            'Weighed sales is turned off in company settings.'
        );

        $scale = CompanySetting::scaleSettings();
        $priceMode = $scale['mode'] === CompanySetting::SCALE_MODE_PRICE;

        $products = Product::with('unit')
            ->whereHas('unit', fn ($query) => $query->where('sold_by', Unit::SOLD_BY_MEASURE))
            ->orderBy('name')
            ->get(['id', 'name', 'sku', 'plu', 'retail_price', 'unit_id']);

        $filename = 'scale-plu-'.now()->format('Ymd-His').'.csv';

        return response()->streamDownload(function () use ($products, $scale, $priceMode) {
            $out = fopen('php://output', 'w');
            fputcsv($out, [
                'PLU',
                'Product',
                'SKU',
                'Unit',
                'Price per unit',
                'Barcode value',
                'Minimum charge',
                'Example code (1 unit)',
                'Barcode type',
            ]);

            foreach ($products as $product) {
                $unitPrice = (float) $product->retail_price;
                $exampleValue = $priceMode
                    ? max(round($unitPrice, 2), round((float) $scale['minimum_charge'], 2))
                    : 1.0;

                fputcsv($out, [
                    $product->plu,
                    $product->name,
                    $product->sku,
                    $product->unit?->name,
                    number_format($unitPrice, 2, '.', ''),
                    $priceMode ? 'Total price (cents)' : 'Weight (thousandths of a unit)',
                    $priceMode ? number_format((float) $scale['minimum_charge'], 2, '.', '') : '',
                    WeighCode::make($product->plu, $exampleValue, $scale['mode']) ?? '',
                    'EAN-13 in-store (prefix 2)',
                ]);
            }

            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv']);
    }

    public function store(Request $request)
    {
        $request->merge(['barcode' => filled($request->input('barcode')) ? trim((string) $request->input('barcode')) : null]);
        $request->merge(['plu' => filled($request->input('plu')) ? trim((string) $request->input('plu')) : null]);
        $request->merge(['tax_class' => filled($request->input('tax_class')) ? $request->input('tax_class') : null]);

        // 1. Validation Block
        // NOTE: We MUST still validate using the keys sent from the frontend (new_main_image)
        // to ensure validation errors are correctly linked back to the Inertia form field names.
        $itemType = $request->input('item_type', Product::TYPE_GOODS);
        $isGoods = $itemType === Product::TYPE_GOODS;
        $isRecipe = $itemType !== Product::TYPE_SERVICE
            && ($itemType === Product::TYPE_RECIPE || $request->boolean('has_bom'));

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'barcode' => 'nullable|string|max:100|unique:products,barcode',
            'plu' => 'nullable|digits_between:4,5|unique:products,plu',
            'category_id' => 'required|exists:categories,id',
            'brand_id' => ['nullable', Rule::requiredIf($isGoods), 'exists:brands,id'],
            'unit_id' => ['nullable', Rule::requiredIf($isGoods), 'exists:units,id'],
            'supplier_ids' => [
                Rule::requiredIf($isGoods),
                'array',
            ],
            'supplier_ids.*' => 'integer|exists:suppliers,id',
            'weight' => 'nullable|numeric|min:0',
            'retail_price' => 'required|numeric|min:0',
            'special_price' => 'nullable|numeric|min:0',
            'wholesale_price' => 'nullable|numeric|min:0',
            'buying_price' => 'nullable|numeric|min:0',
            'tax_class' => ['nullable', Rule::in(Tax::classNames())],
            'colors' => 'nullable|array',
            'description' => 'nullable|string',
            'is_active' => 'boolean',
            'is_purchasable' => 'boolean',

            // Item capabilities
            'item_type' => ['nullable', Rule::in(Product::TYPES)],
            'service_cost' => 'nullable|numeric|min:0',
            'warranty_type' => ['nullable', Rule::in(Product::WARRANTY_TYPES)],
            'warranty_months' => 'nullable|integer|min:0|max:600',
            'tracks_serial' => 'boolean',
            'tracks_batch' => 'boolean',
            'has_bom' => 'boolean',
            'components' => ['nullable', 'array', Rule::requiredIf($isRecipe)],
            'components.*.product_id' => 'required_with:components|integer|distinct|exists:products,id',
            'components.*.quantity' => 'required_with:components|numeric|min:0.001',
            'components.*.is_addon' => 'boolean',
            'components.*.addon_price' => 'nullable|numeric|min:0',

            // Opening stock: captured once at creation, one branch per product.
            'opening_branch_id' => 'nullable|integer|exists:branches,id',
            'opening_quantity' => 'nullable|numeric|min:0|max:1000000',
            'opening_ack' => 'nullable|boolean',
            'opening_serials' => 'nullable|array|max:5000',
            'opening_serials.*' => 'nullable|string|max:120',

            // Validation for the names sent from the frontend (to tie errors back)
            'new_main_image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'new_multi_images' => 'nullable|array',
            'new_multi_images.*' => 'nullable|image|mimes:jpg,jpeg,png,webp,svg|max:2048',
        ]);

        $this->guardScaleCode($validated);

        $components = $this->prepareCapabilities($validated);
        $this->normalizeWarranty($validated);

        $supplierIds = array_values(array_unique(array_map('intval', $validated['supplier_ids'] ?? [])));
        $openingQuantity = $this->isService($validated) || ! empty($validated['has_bom'])
            ? 0.0
            : Quantity::normalize($validated['opening_quantity'] ?? 0);
        Quantity::guardUnit(
            Unit::find($validated['unit_id'] ?? null),
            $openingQuantity,
            'opening_quantity',
            'Opening stock'
        );
        $openingSerials = $this->prepareOpeningSerials($validated, $openingQuantity);
        $openingBranchId = $validated['opening_branch_id'] ?? null;
        $openingBranch = null;

        if ($openingQuantity > 0) {
            $errors = [];

            if (! $openingBranchId) {
                $errors['opening_branch_id'] = 'Choose the branch that receives the opening stock.';
            } else {
                $openingBranch = Branch::find($openingBranchId);

                if (! $openingBranch) {
                    $errors['opening_branch_id'] = 'That branch no longer exists. Choose another one.';
                } elseif (! $openingBranch->holds_stock) {
                    $errors['opening_branch_id'] = "{$openingBranch->name} does not hold stock. Choose a stock-holding branch.";
                }

                $user = $request->user();
                if ($openingBranch && $user && ! $user->isGlobal() && (int) $user->branch_id !== (int) $openingBranch->id) {
                    $errors['opening_branch_id'] = 'You can only record opening stock for your own branch.';
                }
            }

            if (! $request->boolean('opening_ack')) {
                $errors['opening_ack'] = 'Confirm that opening stock corrections must go through a stock adjustment request.';
            }

            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
        }

        $validated['supplier_id'] = $supplierIds[0] ?? null;
        unset(
            $validated['supplier_ids'],
            $validated['opening_branch_id'],
            $validated['opening_quantity'],
            $validated['opening_ack'],
        );

        $validated['slug'] = Str::slug($validated['name']);

        unset($validated['new_main_image'], $validated['new_multi_images']);

        // Initialize the DB fields to NULL/empty array
        $validated['main_image'] = null;
        $validated['multi_images'] = [];

        // 2. Handle Main Image Upload (wizard sends new_main_image)
        if ($request->file('new_main_image') && $request->file('new_main_image')->isValid()) {
            $validated['main_image'] = $request->file('new_main_image')->store('products/main', 'public');
        }

        // 3. Handle Multi Images Upload (wizard sends new_multi_images)
        $multiImagePaths = [];

        $files = $request->file('new_multi_images');

        if ($files && is_array($files)) {
            foreach ($files as $file) {
                // Check if $file is a valid uploaded file object before storing
                if ($file->isValid()) {
                    $multiImagePaths[] = $file->store('products/multi', 'public');
                }
            }
        }
        $validated['multi_images'] = $multiImagePaths;

        // 4. SKU Generation (Unchanged)
        $validated['sku'] = 'TEMP-'.Str::uuid()->toString();

        $product = DB::transaction(function () use ($validated, $supplierIds, $components, $openingQuantity, $openingSerials, $openingBranchId, $request) {
            $product = Product::create($validated);

            $finalSku = 'P-'.str_pad((string) $product->id, 6, '0', STR_PAD_LEFT);
            $product->update(['sku' => $finalSku]);

            $product->suppliers()->sync($supplierIds);

            $this->syncRecipe($product, $components);

            if ($openingQuantity > 0) {
                $stock = StockLedger::post(
                    $product->id,
                    (int) $openingBranchId,
                    $openingQuantity,
                    StockLedger::OPENING_STOCK,
                    null,
                    null,
                    "Opening stock recorded when {$finalSku} was created.",
                    $request->user()?->id,
                );

                $stock->opening_stock = $openingQuantity;
                $stock->save();
            }

            foreach ($openingSerials as $serialNo) {
                StockSerial::create([
                    'product_id' => $product->id,
                    'branch_id' => (int) $openingBranchId,
                    'serial_no' => $serialNo,
                    'status' => StockSerial::STATUS_IN_STOCK,
                ]);
            }

            return $product;
        });

        $message = $openingQuantity > 0
            ? "Product created — {$product->name} ({$product->sku}) with ".Quantity::format($openingQuantity)." units opening stock at {$openingBranch->name}."
            : "Product created — {$product->name} ({$product->sku}).";

        return redirect()
            ->route($this->indexRouteFor($product))
            ->with('flash.success', $message);
    }

    /**
     * Registered units for one product/branch, plus how many on-hand units
     * still have no serial attached. Intake never changes stock quantity; it
     * labels units that purchasing or opening stock already delivered.
     */
    public function serials(Request $request, Product $product)
    {
        abort_unless($product->tracks_serial, 404);

        $user = $request->user();
        $branchId = (int) ($request->input('branch_id') ?: $user?->branch_id);
        $branch = $branchId ? Branch::find($branchId) : null;

        if (! $branch) {
            $branch = Branch::where('holds_stock', true)->orderBy('id')->first();
        }

        abort_unless($branch, 422, 'No stock-holding branch exists.');

        $branches = Branch::query()
            ->where('holds_stock', true)
            ->when($user && ! $user->isGlobal(), fn ($query) => $query->whereKey($user->branch_id ?? 0))
            ->orderBy('name')
            ->get(['id', 'name']);

        $units = StockSerial::query()
            ->where('product_id', $product->id)
            ->where('branch_id', $branch->id)
            ->orderByDesc('id')
            ->limit(500)
            ->get(['id', 'serial_no', 'status', 'sold_at', 'warranty_type', 'warranty_months', 'warranty_expires_at']);

        $registeredInStock = $units->where('status', StockSerial::STATUS_IN_STOCK)->count();
        $stockOnHand = (float) (Stock::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $branch->id)
            ->value('current_stock') ?? 0);

        return response()->json([
            'product' => [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
            ],
            'branch_id' => $branch->id,
            'branches' => $branches,
            'stock_on_hand' => $stockOnHand,
            'registered_in_stock' => $registeredInStock,
            'available_to_register' => max(0, (int) floor($stockOnHand) - $registeredInStock),
            'status_counts' => $units->countBy('status'),
            'units' => $units->map(fn (StockSerial $unit) => [
                'id' => $unit->id,
                'serial_no' => $unit->serial_no,
                'status' => $unit->status,
                'sold_at' => $unit->sold_at?->toDateString(),
                'warranty_type' => $unit->warranty_type,
                'warranty_expires_at' => $unit->warranty_expires_at?->toDateString(),
            ])->values(),
        ]);
    }

    /**
     * Attach serial numbers to units already in stock. Scanned values are
     * stored uppercase and checked against every product, so one IMEI cannot
     * exist twice in the business.
     */
    public function storeSerials(Request $request, Product $product)
    {
        abort_unless($product->tracks_serial, 404);

        $validated = $request->validate([
            'branch_id' => ['required', 'integer', 'exists:branches,id'],
            'serials' => ['required', 'array', 'min:1', 'max:5000'],
            'serials.*' => ['required', 'string', 'max:120'],
        ]);

        $branch = Branch::find($validated['branch_id']);
        abort_unless($branch && $branch->holds_stock, 422, 'Choose a branch that holds stock.');

        $user = $request->user();
        if ($user && ! $user->isGlobal() && (int) $user->branch_id !== (int) $branch->id) {
            throw ValidationException::withMessages([
                'branch_id' => 'You can only register units for your own branch.',
            ]);
        }

        $serials = array_values(array_filter(
            array_map(fn ($serial) => strtoupper(trim((string) $serial)), $validated['serials']),
            fn (string $serial) => $serial !== '',
        ));

        if ($serials === []) {
            throw ValidationException::withMessages(['serials' => 'Scan at least one serial number.']);
        }

        if (count(array_unique($serials)) !== count($serials)) {
            throw ValidationException::withMessages(['serials' => 'The same serial number appears more than once.']);
        }

        $existing = StockSerial::query()
            ->whereIn(DB::raw('UPPER(stock_serials.serial_no)'), $serials)
            ->value('serial_no');

        if ($existing) {
            throw ValidationException::withMessages([
                'serials' => "Serial {$existing} is already registered to another unit.",
            ]);
        }

        $stockOnHand = (float) (Stock::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $branch->id)
            ->value('current_stock') ?? 0);
        $registered = StockSerial::query()
            ->where('product_id', $product->id)
            ->where('branch_id', $branch->id)
            ->where('status', StockSerial::STATUS_IN_STOCK)
            ->count();
        $available = max(0, (int) floor($stockOnHand) - $registered);

        if (count($serials) > $available) {
            throw ValidationException::withMessages([
                'serials' => "Only {$available} on-hand unit(s) are unregistered at {$branch->name}.",
            ]);
        }

        DB::transaction(function () use ($product, $branch, $serials) {
            foreach ($serials as $serialNo) {
                StockSerial::create([
                    'product_id' => $product->id,
                    'branch_id' => $branch->id,
                    'serial_no' => $serialNo,
                    'status' => StockSerial::STATUS_IN_STOCK,
                ]);
            }
        });

        return response()->json([
            'message' => count($serials).' serial unit(s) registered.',
            'created' => count($serials),
        ]);
    }

    public function update(Request $request, Product $product)
    {
        $request->merge(['barcode' => filled($request->input('barcode')) ? trim((string) $request->input('barcode')) : null]);
        $request->merge(['plu' => filled($request->input('plu')) ? trim((string) $request->input('plu')) : null]);
        $request->merge(['tax_class' => filled($request->input('tax_class')) ? $request->input('tax_class') : null]);

        // ✅ Validate normal fields (no files yet)
        $itemType = $request->input('item_type', $product->item_type ?? Product::TYPE_GOODS);
        $isGoods = $itemType === Product::TYPE_GOODS;
        $isRecipe = $itemType !== Product::TYPE_SERVICE
            && ($itemType === Product::TYPE_RECIPE || $request->boolean('has_bom'));

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'barcode' => ['nullable', 'string', 'max:100', Rule::unique('products')->ignore($product->id)],
            'plu' => ['nullable', 'digits_between:4,5', Rule::unique('products')->ignore($product->id)],
            'category_id' => 'required|exists:categories,id',
            'brand_id' => ['nullable', Rule::requiredIf($isGoods), 'exists:brands,id'],
            'unit_id' => ['nullable', Rule::requiredIf($isGoods), 'exists:units,id'],
            'supplier_ids' => [
                Rule::requiredIf($isGoods),
                'array',
            ],
            'supplier_ids.*' => 'integer|exists:suppliers,id',
            'retail_price' => 'required|numeric|min:0',
            'special_price' => 'nullable|numeric|min:0',
            'buying_price' => ['nullable', 'numeric', 'min:0', Rule::requiredIf($isGoods)],
            'tax_class' => ['nullable', Rule::in(Tax::classNames())],

            'wholesale_price' => 'nullable|numeric|min:0',
            'weight' => 'nullable|numeric|min:0',

            'colors' => 'nullable|array',
            'description' => 'nullable|string',

            'is_active' => 'boolean',
            'is_purchasable' => 'boolean',

            // Item capabilities
            'item_type' => ['nullable', Rule::in(Product::TYPES)],
            'service_cost' => 'nullable|numeric|min:0',
            'warranty_type' => ['nullable', Rule::in(Product::WARRANTY_TYPES)],
            'warranty_months' => 'nullable|integer|min:0|max:600',
            'tracks_serial' => 'boolean',
            'tracks_batch' => 'boolean',
            'has_bom' => 'boolean',
            'components' => ['nullable', 'array', Rule::requiredIf($isRecipe)],
            'components.*.product_id' => 'required_with:components|integer|distinct|exists:products,id',
            'components.*.quantity' => 'required_with:components|numeric|min:0.001',
            'components.*.is_addon' => 'boolean',
            'components.*.addon_price' => 'nullable|numeric|min:0',

            // ✅ our real file inputs (new_* keys match the create flow)
            'new_main_image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'new_multi_images' => 'nullable|array',
            'new_multi_images.*' => 'nullable|image|mimes:jpg,jpeg,png,webp,svg|max:2048',

            // ✅ metadata from frontend
            'main_image_cleared' => 'boolean',
            'existing_multi_images' => 'nullable|array',
        ]);

        $this->guardScaleCode($validated);

        $components = $this->prepareCapabilities($validated);
        $this->normalizeWarranty($validated);

        // =========================================================
        // ✅ MAIN IMAGE HANDLING
        // =========================================================
        $mainImage = $product->main_image;

        // delete + replace
        if ($request->hasFile('new_main_image')) {
            if ($mainImage && Storage::disk('public')->exists($mainImage)) {
                Storage::disk('public')->delete($mainImage);
            }

            $mainImage = $request->file('new_main_image')->store('products/main', 'public');
        }

        // just delete existing (no new upload)
        elseif ($request->boolean('main_image_cleared')) {

            if ($mainImage && Storage::disk('public')->exists($mainImage)) {
                Storage::disk('public')->delete($mainImage);
            }

            $mainImage = null;
        }

        // =========================================================
        // ✅ MULTI IMAGE HANDLING
        // =========================================================

        $finalMulti = [];

        // keep existing images from frontend
        if ($request->filled('existing_multi_images')) {
            foreach ($request->existing_multi_images as $path) {
                $clean = str_replace('storage/', '', ltrim($path, '/'));
                $finalMulti[] = $clean;
            }
        }

        // delete removed images
        $original = $product->multi_images ?? [];

        foreach ($original as $existing) {
            if (! in_array($existing, $finalMulti)) {
                if (Storage::disk('public')->exists($existing)) {
                    Storage::disk('public')->delete($existing);
                }
            }
        }

        // add new uploaded images
        if ($request->hasFile('new_multi_images')) {
            foreach ($request->file('new_multi_images') as $file) {
                $finalMulti[] = $file->store('products/multi', 'public');
            }
        }

        // =========================================================
        // ✅ FINAL UPDATE
        // =========================================================
        unset($validated['new_main_image'], $validated['new_multi_images']);

        $supplierIds = array_values(array_unique(array_map('intval', $validated['supplier_ids'] ?? [])));
        $validated['supplier_id'] = $supplierIds[0] ?? null;
        unset($validated['supplier_ids']);

        $validated['main_image'] = $mainImage;
        $validated['multi_images'] = $finalMulti;

        $validated['slug'] = Str::slug($validated['name']);

        DB::transaction(function () use ($product, $validated, $supplierIds, $components) {
            $product->update($validated);
            $product->suppliers()->sync($supplierIds);
            $this->syncRecipe($product, $components);
        });

        return back()->with('success', "Product updated — {$product->name} ({$product->sku}).");
    }

    /**
     * Where a saved catalogue record belongs in the sidebar.
     */
    private function indexRouteFor(Product $product): string
    {
        if ($product->isService()) {
            return 'services.index';
        }

        return $product->isRecipe() ? 'cafe.index' : 'products.index';
    }

    public function destroy(Product $product)
    {
        if ($blockers = $product->getDeletionBlockers()) {
            return back()->withErrors(['delete_error' => $blockers]);
        }

        // Delete main image
        if ($product->main_image && Storage::disk('public')->exists($product->main_image)) {
            Storage::disk('public')->delete($product->main_image);
        }

        // Delete multi images
        if ($product->multi_images) {
            foreach ($product->multi_images as $path) {
                if (Storage::disk('public')->exists($path)) {
                    Storage::disk('public')->delete($path);
                }
            }
        }

        $productName = $product->name;
        $product->delete();

        return redirect()->back()->with('success', "Product deleted — {$productName}.");
    }

    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids)) {
            return back()->with('error', 'No products selected.');
        }

        $products = Product::whereIn('id', $ids)->get();

        $blocked = [];
        foreach ($products as $product) {
            if ($reasons = $product->getDeletionBlockers()) {
                $blocked[$product->name] = $reasons;
            }
        }

        if ($blocked !== []) {
            $message = 'Cannot delete selected products. '.collect($blocked)
                ->map(fn (array $reasons, string $name) => "[{$name}]: ".implode('; ', $reasons))
                ->implode(' ');

            return back()->with('error', $message);
        }

        DB::beginTransaction();
        try {
            $deletedCount = 0;
            $deletedNames = [];
            foreach ($products as $product) {
                // Delete main image
                if ($product->main_image && Storage::disk('public')->exists($product->main_image)) {
                    Storage::disk('public')->delete($product->main_image);
                }
                // Delete multi images
                if ($product->multi_images) {
                    foreach ($product->multi_images as $path) {
                        if (Storage::disk('public')->exists($path)) {
                            Storage::disk('public')->delete($path);
                        }
                    }
                }
                $deletedNames[] = $product->name;
                $product->delete();
                $deletedCount++;
            }
            DB::commit();

            $label = $deletedCount === 1 ? 'product' : 'products';
            $message = $deletedCount === 1
                ? "Product deleted — {$deletedNames[0]}."
                : "{$deletedCount} {$label} deleted — including {$deletedNames[0]}.";

            return back()->with('success', $message);
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('error', 'Failed to delete products: '.$e->getMessage());
        }
    }

    /**
     * Handle single PDF export.
     */
    public function exportSinglePdf(Product $product)
    {
        // 1. Load Product Relations
        $product->load(['category', 'brand', 'unit', 'supplier', 'suppliers']);

        $offer = OfferPricing::activeOffer((int) $product->id);

        // 🟢 2. Fetch Company Context (Dynamic Header/Logo)
        $company = CompanySetting::where('is_default', true)->first();

        // Fallback to Branch context
        $branch = Auth::user()->branch ?? Branch::first();

        $pdf = Pdf::loadView('products.product-single', compact('product', 'company', 'branch', 'offer'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("Product_{$product->sku}.pdf");
    }

    /**
     * Handle single Excel export.
     */
    public function exportSingleExcel(Product $product)
    {
        $product->load(['category', 'brand', 'unit', 'supplier']);

        return Excel::download(
            new class($product) implements FromCollection, WithHeadings
            {
                protected $product;

                public function __construct($product)
                {
                    $this->product = $product;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->product->id,
                        'SKU' => $this->product->sku,
                        'Name' => $this->product->name,
                        'Barcode' => $this->product->barcode,
                        'Category' => $this->product->category->name ?? 'N/A',
                        'Brand' => $this->product->brand->name ?? 'N/A',
                        'Supplier' => $this->product->supplier->name ?? 'N/A',
                        'Retail Price' => $this->product->retail_price,
                        'Buying Price' => $this->product->buying_price,
                        'Created Date' => $this->product->created_at?->format('d M Y'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'SKU', 'Name', 'Barcode', 'Category', 'Brand', 'Supplier', 'Retail Price', 'Buying Price', 'Created Date'];
                }
            },
            "product_{$product->id}.xlsx"
        );
    }

    /**
     * Handle bulk PDF export.
     */
    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));

        // 1. Fetch Data
        $products = Product::whereIn('id', $ids)
            ->with(['category', 'brand', 'unit', 'supplier', 'suppliers'])
            ->get();

        if ($products->isEmpty()) {
            return back()->with('error', 'No products selected for export.');
        }

        $offers = OfferPricing::activeOffers($products->pluck('id')->all());

        // 🟢 2. Fetch Company Settings (Dynamic Header)
        $company = CompanySetting::where('is_default', true)->first();

        // Fallback to Branch context if no company profile
        $branch = Auth::user()->branch ?? Branch::first();

        // 3. Generate PDF
        $pdf = Pdf::loadView('products.products-bulk-pdf', compact('products', 'company', 'branch', 'offers'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('products_export.pdf');
    }

    /**
     * Handle bulk Excel export.
     */
    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $products = Product::whereIn('id', $ids)->with(['category', 'brand', 'unit', 'supplier'])->get();

        if ($products->isEmpty()) {
            return back()->with('error', 'No products selected for export.');
        }

        return Excel::download(
            new class($products) implements FromCollection, WithHeadings
            {
                protected $products;

                public function __construct($products)
                {
                    $this->products = $products;
                }

                public function collection()
                {
                    return $this->products->map(fn ($product) => [
                        'ID' => $product->id,
                        'SKU' => $product->sku,
                        'Name' => $product->name,
                        'Barcode' => $product->barcode,
                        'Category' => $product->category->name ?? 'N/A',
                        'Brand' => $product->brand->name ?? 'N/A',
                        'Supplier' => $product->supplier->name ?? 'N/A',
                        'Retail Price' => $product->retail_price,
                        'Buying Price' => $product->buying_price,
                        'Special Price' => $product->special_price,
                        'Wholesale Price' => $product->wholesale_price,
                        'Active' => $product->is_active ? 'Yes' : 'No',
                        'Created Date' => optional($product->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'SKU', 'Name', 'Barcode', 'Category', 'Brand', 'Supplier', 'Retail Price', 'Buying Price', 'Special Price', 'Wholesale Price', 'Active', 'Created Date'];
                }
            },
            'products_export.xlsx'
        );
    }

    /**
     * Download Excel Template for import.
     */
    public function downloadTemplate()
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        // 🟢 HEADERS: Organized logically (Name -> Prices -> Relations -> Details)
        $sheet->setCellValue('A1', 'name');

        // --- Price Group ---
        $sheet->setCellValue('B1', 'buying_price');
        $sheet->setCellValue('C1', 'retail_price');
        $sheet->setCellValue('D1', 'wholesale_price');
        $sheet->setCellValue('E1', 'special_price');

        // --- Relations Group ---
        $sheet->setCellValue('F1', 'category_name');
        $sheet->setCellValue('G1', 'brand_name');
        $sheet->setCellValue('H1', 'supplier_name');
        $sheet->setCellValue('I1', 'unit_name');

        // --- Details ---
        $sheet->setCellValue('J1', 'description');
        $sheet->setCellValue('K1', 'barcode');

        // 🟢 UX IMPROVEMENT: Add a Sample Row so users know what to type
        $sheet->setCellValue('A2', 'Sample Product');
        $sheet->setCellValue('B2', '1000'); // Buying
        $sheet->setCellValue('C2', '1500'); // Retail
        $sheet->setCellValue('D2', '1400'); // Wholesale
        $sheet->setCellValue('E2', '1350'); // Special
        $sheet->setCellValue('F2', 'Electronics');
        $sheet->setCellValue('G2', 'Samsung');
        $sheet->setCellValue('H2', 'Tech Supplier Ltd');
        $sheet->setCellValue('I2', 'Pcs');
        $sheet->setCellValue('J2', 'Optional product description');
        $sheet->setCellValue('K2', '6001234567890');

        // 🟢 FORMATTING: Auto-size columns A through K
        foreach (range('A', 'K') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        // Output file
        $writer = new Xlsx($spreadsheet);
        $filename = 'products_template.xlsx';

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename);
    }

    /**
     * Handle bulk import of products.
     */
    // app/Http/Controllers/ProductController.php

    /**
     * Handle bulk import of products.
     */
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|mimes:xlsx,csv|max:4096',
        ]);

        $file = $request->file('file');
        $errors = [];
        $GLOBALS['imported_count'] = 0;

        // 1. Compulsory relations: blank cells fall back to General / Pieces.
        //    Create them once so imports always have a valid target, even on
        //    a fresh install where only the units were seeded.
        $generalCategory = Category::where('slug', 'general')->orWhere('name', 'General')->first()
            ?? Category::create(['name' => 'General', 'slug' => 'general', 'description' => 'Default category']);

        $generalBrand = Brand::where('slug', 'general')->orWhere('name', 'General')->first()
            ?? Brand::create(['name' => 'General', 'slug' => 'general', 'description' => 'Default brand']);

        $piecesUnit = Unit::where('slug', 'pieces')->orWhere('name', 'Pieces')->first()
            ?? Unit::create([
                'name' => 'Pieces',
                'code' => 'PCS',
                'slug' => 'pieces',
                'sold_by' => Unit::SOLD_BY_COUNT,
            ]);

        $generalSupplier = Supplier::where('slug', 'general')->orWhere('name', 'General')->first()
            ?? Supplier::create([
                'name' => 'General',
                'slug' => 'general',
                'contact_person' => 'N/A',
                'is_active' => true,
            ]);

        // 2. Cache Lookups (after defaults exist)
        $categories = Category::all()->keyBy(fn ($c) => Str::lower($c->name));
        $brands = Brand::all()->keyBy(fn ($b) => Str::lower($b->name));
        $units = Unit::all()->keyBy(fn ($u) => Str::lower($u->name));
        $suppliers = Supplier::all()->keyBy(fn ($s) => Str::lower($s->name));

        $defaultCategory = $generalCategory->id;
        $defaultBrand = $generalBrand->id;
        $defaultSupplier = $generalSupplier->id;
        $defaultUnit = $piecesUnit->id;

        DB::beginTransaction();
        try {
            Excel::import(new class($categories, $brands, $units, $suppliers, $errors) implements ToCollection
            {
                private $categories;

                private $brands;

                private $units;

                private $suppliers;

                private $errors;

                /** @var array<int, string> */
                private array $seenBarcodes = [];

                public function __construct($categories, $brands, $units, $suppliers, &$errors)
                {
                    $this->categories = $categories;
                    $this->brands = $brands;
                    $this->units = $units;
                    $this->suppliers = $suppliers;
                    $this->errors = &$errors;
                }

                public function collection(Collection $rows)
                {
                    $defaultUnit = $this->units->get('pieces')->id;
                    $defaultCategory = $this->categories->get('general')->id;
                    $defaultBrand = $this->brands->get('general')->id;
                    $defaultSupplier = $this->suppliers->get('general')->id;

                    foreach ($rows->skip(1) as $rowIndex => $row) {
                        // 1. Parse Data
                        $originalName = trim($row[0] ?? '');
                        if (empty($originalName)) {
                            continue;
                        }

                        $data = [
                            'buying_price' => $row[1] ?? 0,
                            'retail_price' => $row[2] ?? 0,
                            'wholesale_price' => $row[3] ?? 0,
                            'special_price' => $row[4] ?? 0,
                            'category_name' => trim($row[5] ?? ''),
                            'brand_name' => trim($row[6] ?? ''),
                            'supplier_name' => trim($row[7] ?? ''),
                            'unit_name' => $this->normalizeUnitName(trim($row[8] ?? '')),
                            'description' => trim($row[9] ?? ''),
                            'barcode' => trim((string) ($row[10] ?? '')),
                        ];

                        $rowNum = $rowIndex + 1;
                        $rowErrors = [];

                        $barcode = $data['barcode'] === '' ? null : $data['barcode'];

                        if ($barcode !== null) {
                            $owner = Product::where('barcode', $barcode)->first(['id', 'name']);

                            if ($owner) {
                                $rowErrors[] = "Barcode {$barcode} is already used by {$owner->name}.";
                            } elseif (in_array($barcode, $this->seenBarcodes, true)) {
                                $rowErrors[] = "Barcode {$barcode} appears more than once in this file.";
                            } elseif (mb_strlen($barcode) > 100) {
                                $rowErrors[] = "Barcode {$barcode} is longer than 100 characters.";
                            }
                        }

                        if (! empty($rowErrors)) {
                            $this->errors[$rowNum] = $rowErrors;

                            continue;
                        }

                        // 2. Smart Lookup & Create
                        $categoryId = $this->getIdOrCreate($this->categories, Category::class, $data['category_name'], $defaultCategory);
                        $brandId = $this->getIdOrCreate($this->brands, Brand::class, $data['brand_name'], $defaultBrand);

                        $unitId = $this->lookupId($this->units, $data['unit_name']) ?? $defaultUnit;
                        $supplierId = $this->lookupId($this->suppliers, $data['supplier_name']) ?? $defaultSupplier;

                        // 3. Duplicate Handling
                        $name = $originalName;
                        $slug = Str::slug($name);
                        $counter = 1;

                        while (Product::where('name', $name)->orWhere('slug', $slug)->exists()) {
                            $name = "{$originalName} (duplicate {$counter})";
                            $slug = Str::slug($name);
                            $counter++;
                        }

                        // 4. Create Product
                        try {
                            $product = Product::create([
                                'name' => $name,
                                'slug' => $slug,
                                'barcode' => $barcode,
                                'category_id' => $categoryId,
                                'brand_id' => $brandId,
                                'unit_id' => $unitId,
                                'supplier_id' => $supplierId,
                                'retail_price' => max(0, (float) $data['retail_price']),
                                'buying_price' => max(0, (float) $data['buying_price']),
                                'special_price' => max(0, (float) $data['special_price']),
                                'wholesale_price' => max(0, (float) $data['wholesale_price']),
                                'weight' => 0,
                                'description' => $data['description'] ?: 'Not provided',
                                'colors' => [],
                                'is_active' => true,
                                'is_purchasable' => true,
                            ]);

                            $paddedId = str_pad((string) $product->id, 6, '0', STR_PAD_LEFT);
                            $product->update(['sku' => 'P-'.$paddedId]);
                            $product->suppliers()->attach($supplierId);

                            if ($barcode !== null) {
                                $this->seenBarcodes[] = $barcode;
                            }

                            $GLOBALS['imported_count']++;

                        } catch (\Exception $e) {
                            $rowErrors[] = 'Database Error: '.Str::limit($e->getMessage(), 100);
                            Log::error("Product Import DB Error on row {$rowNum}: ".$e->getMessage());
                        }

                        if (! empty($rowErrors)) {
                            $this->errors[$rowNum] = $rowErrors;
                        }
                    }
                }

                /**
                 * The template itself suggests "Pcs", so the common short
                 * spellings must resolve to the unit names in the database.
                 */
                private function normalizeUnitName(string $name): string
                {
                    $key = Str::lower(trim($name));

                    return [
                        'pc' => 'pieces', 'pcs' => 'pieces', 'piece' => 'pieces',
                        'ea' => 'pieces', 'each' => 'pieces', 'unit' => 'pieces', 'units' => 'pieces',
                        'kg' => 'kilogram', 'kgs' => 'kilogram', 'kilo' => 'kilogram',
                        'g' => 'gram', 'gs' => 'gram', 'grams' => 'gram',
                        'l' => 'litre', 'ltr' => 'litre', 'litres' => 'litre',
                        'ml' => 'millilitre', 'mls' => 'millilitre',
                        'pkt' => 'packets', 'pkts' => 'packets', 'packet' => 'packets',
                        'box' => 'boxes', 'bx' => 'boxes',
                    ][$key] ?? $key;
                }

                private function lookupId($collection, $name)
                {
                    if (empty($name)) {
                        return null;
                    }

                    return $collection->get(Str::lower($name))?->id;
                }

                private function getIdOrCreate($collection, $modelClass, $name, $defaultId)
                {
                    if (empty($name)) {
                        return $defaultId;
                    }
                    $key = Str::lower($name);
                    $existing = $collection->get($key);
                    if ($existing) {
                        return $existing->id;
                    }

                    try {
                        $newItem = $modelClass::create([
                            'name' => $name,
                            'slug' => Str::slug($name).'-'.uniqid(),
                            'description' => 'Auto-created during Product Import',
                            'created_at' => now(),
                        ]);
                        $collection->put($key, $newItem);

                        return $newItem->id;
                    } catch (\Exception $e) {
                        return $defaultId;
                    }
                }
            }, $file);

            $imported = $GLOBALS['imported_count'];
            unset($GLOBALS['imported_count']);

            if (! empty($errors)) {
                DB::commit();

                // One line per problem, prefixed with the spreadsheet row, so
                // the page can show exactly what to fix instead of "check logs".
                $messages = [];

                foreach ($errors as $rowNumber => $rowErrors) {
                    foreach ($rowErrors as $rowError) {
                        $messages[] = "Row {$rowNumber}: {$rowError}";
                    }
                }

                $shown = array_slice($messages, 0, 25);

                if (count($messages) > 25) {
                    $shown[] = '…and '.(count($messages) - 25).' more problem(s).';
                }

                $summary = "Imported {$imported} product(s). ".count($errors).' row(s) were skipped — the reasons are listed with the row numbers.';

                return back()
                    ->with('error', $summary)
                    ->with('import_errors', $shown);
            }

            DB::commit();

            if ($imported === 0) {
                return back()->with('error', 'No product rows were found in that file. Use the downloaded template, with one product per row under the header.');
            }

            return back()->with('success', "{$imported} product(s) imported successfully.");

        } catch (\Throwable $e) {
            DB::rollBack();
            Log::error('Critical Product Import Error: '.$e->getMessage());

            $reason = match (true) {
                $e instanceof QueryException && str_contains($e->getMessage(), 'duplicate key') => 'a value in the file is already used by another record.',
                $e instanceof QueryException && str_contains($e->getMessage(), 'not-null') => 'a value the database requires was missing from the file.',
                default => 'the file could not be processed ('.Str::limit($e->getMessage(), 160).').',
            };

            return back()->with('error', "Nothing was imported because {$reason}");
        }
    }
}
