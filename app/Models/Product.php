<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * App\Models\Product
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string $slug
 * @property string|null $sku
 * @property string|null $barcode
 * @property array|null $colors
 * @property int $category_id
 * @property int $brand_id
 * @property int|null $unit_id
 * @property int|null $supplier_id
 * @property float $retail_price
 * @property float|null $wholesale_price
 * @property float|null $buying_price
 * @property float $discount
 * @property string|null $description
 * @property string|null $main_image
 * @property array|null $multi_images
 * @property float|null $weight
 * @property bool $is_active
 * @property bool $is_purchasable
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 * @property float|null $special_price
 * @property-read \App\Models\Brand|null $brand
 * @property-read \App\Models\Category|null $category
 * @property-read \App\Models\Supplier|null $supplier
 * @property-read \App\Models\Unit|null $unit
 * @property-read \Illuminate\Database\Eloquent\Collection<int, \App\Models\Stock> $stocks
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\Product> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Product create(array $attributes = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> select(mixed $columns = ['*'])
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Product extends Model
{
    use LogsActivity;

    protected $fillable = [
        'name',
        'slug', // Handled by controller/mutator
        'sku',
        'barcode',
        'plu',

        'colors', // Stored as JSON

        // Foreign Keys
        'category_id',
        'brand_id',
        'unit_id',
        'supplier_id',

        // Pricing
        'retail_price',
        'special_price',
        'wholesale_price',
        'buying_price',
        'tax_class', // Null inherits the company's default tax class

        // Media & Description
        'description',
        'main_image',
        'multi_images', // Stored as JSON

        // Status & Logistics
        'weight',
        'is_active',
        'is_purchasable',

        // Item capabilities
        'item_type',
        'service_cost',
        'warranty_type',
        'warranty_months',
        'tracks_serial',
        'tracks_batch',
        'has_bom',
        'is_ingredient',
    ];

    public const TYPE_GOODS = 'goods';

    public const TYPE_SERVICE = 'service';

    public const TYPE_RECIPE = 'recipe';

    public const TYPES = [self::TYPE_GOODS, self::TYPE_SERVICE, self::TYPE_RECIPE];

    public const WARRANTY_NONE = 'none';

    public const WARRANTY_STORE = 'store';

    public const WARRANTY_MANUFACTURER = 'manufacturer';

    public const WARRANTY_TYPES = [
        self::WARRANTY_NONE,
        self::WARRANTY_STORE,
        self::WARRANTY_MANUFACTURER,
    ];

    public const WARRANTY_LABELS = [
        self::WARRANTY_NONE => 'No warranty',
        self::WARRANTY_STORE => 'Store warranty',
        self::WARRANTY_MANUFACTURER => 'Manufacturer warranty',
    ];

    /**
     * The attributes that should be cast to native types.
     *
     * @var array<string, string>
     */
    protected $casts = [
        'retail_price' => 'decimal:2',
        'special_price' => 'decimal:2',
        'wholesale_price' => 'decimal:2',
        'buying_price' => 'decimal:2',
        'weight' => 'decimal:2',
        'is_active' => 'boolean',
        'is_purchasable' => 'boolean',
        'service_cost' => 'decimal:2',
        'warranty_months' => 'integer',
        'tracks_serial' => 'boolean',
        'tracks_batch' => 'boolean',
        'has_bom' => 'boolean',
        'is_ingredient' => 'boolean',
        'colors' => 'array',       // 🟢 Cast JSON field as an array
        'multi_images' => 'array', // 🟢 Cast JSON field as an array
    ];

    // --- Capability helpers ---

    public function isService(): bool
    {
        return $this->item_type === self::TYPE_SERVICE;
    }

    public function isRecipe(): bool
    {
        return $this->item_type === self::TYPE_RECIPE || (bool) $this->has_bom;
    }

    public function isGoods(): bool
    {
        return ! $this->isService() && ! $this->isRecipe();
    }

    /**
     * Whether selling one unit moves stock for this product itself. Services
     * never do, and a recipe parent is served from its components instead.
     */
    public function movesStockWhenSold(): bool
    {
        return $this->isGoods() && ! $this->has_bom;
    }

    // --- Relationships ---

    /**
     * @return BelongsTo<\App\Models\Category, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    /**
     * @return BelongsTo<\App\Models\Brand, $this>
     */
    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    /**
     * @return BelongsTo<\App\Models\Unit, $this>
     */
    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    /**
     * @return BelongsTo<\App\Models\Supplier, $this>
     */
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    /**
     * Every supplier that can quote or deliver this product. The first entry
     * is the primary supplier mirrored on products.supplier_id.
     *
     * @return BelongsToMany<\App\Models\Supplier, $this>
     */
    public function suppliers(): BelongsToMany
    {
        return $this->belongsToMany(Supplier::class, 'product_supplier')
            ->withTimestamps();
    }

    /**
     * @return HasMany<\App\Models\Stock, $this>
     */
    public function stocks(): HasMany
    {
        return $this->hasMany(Stock::class, 'product_id');
    }

    /**
     * Recipe lines for a BOM parent (dish, kit, mixed combo).
     *
     * @return HasMany<\App\Models\ProductComponent, $this>
     */
    public function components(): HasMany
    {
        return $this->hasMany(ProductComponent::class, 'parent_product_id');
    }

    /**
     * Recipes this product appears in as an ingredient.
     *
     * @return HasMany<\App\Models\ProductComponent, $this>
     */
    public function usedInComponents(): HasMany
    {
        return $this->hasMany(ProductComponent::class, 'component_product_id');
    }

    /**
     * @return HasMany<\App\Models\StockSerial, $this>
     */
    public function serials(): HasMany
    {
        return $this->hasMany(StockSerial::class);
    }

    /**
     * @return BelongsToMany<\App\Models\Discount, $this>
     */
    public function discounts(): BelongsToMany
    {
        return $this->belongsToMany(Discount::class, 'discount_products')->withTimestamps();
    }

    /**
     * Reasons this product cannot be deleted, empty when it is safe.
     * A product that has moved, sold or been returned keeps its history, so
     * deleting it would cascade or fail inside other modules.
     *
     * @return array<int, string>
     */
    public function getDeletionBlockers(): array
    {
        $checks = [
            'stock record' => DB::table('stocks')->where('product_id', $this->id)->count(),
            'purchase order line' => DB::table('purchase_order_items')->where('product_id', $this->id)->count(),
            'transfer line' => DB::table('stock_transfer_items')->where('product_id', $this->id)->count(),
            'stock adjustment' => DB::table('stock_adjustments')->where('product_id', $this->id)->count(),
            'adjustment request' => DB::table('stock_adjustment_requests')->where('product_id', $this->id)->count(),
            'sale line' => DB::table('sale_items')->where('product_id', $this->id)->count(),
            'POS sale line' => DB::table('pos_sale_items')->where('product_id', $this->id)->count(),
            'invoice line' => DB::table('invoice_items')->where('product_id', $this->id)->count(),
            'quotation line' => DB::table('quotation_items')->where('product_id', $this->id)->count(),
            'customer return line' => DB::table('customer_return_items')->where('product_id', $this->id)->count(),
            'supplier return line' => DB::table('supplier_return_items')->where('product_id', $this->id)->count(),
            'stock count line' => DB::table('stock_count_lines')->where('product_id', $this->id)->count(),
            'bin allocation' => DB::table('stock_location_allocations')->where('product_id', $this->id)->count(),
            'delivery schedule line' => DB::table('supplier_delivery_schedule_items')->where('product_id', $this->id)->count(),
            'recipe component' => DB::table('product_components')->where('component_product_id', $this->id)->count(),
            'registered serial' => DB::table('stock_serials')->where('product_id', $this->id)->count(),
        ];

        $used = array_filter($checks);

        if ($used === []) {
            return [];
        }

        $summary = collect($used)
            ->map(fn (int $count, string $label) => $count.' '.$label.($count === 1 ? '' : 's'))
            ->implode(', ');

        return ["This product is used by {$summary}. Deactivate it instead of deleting."];
    }
}
