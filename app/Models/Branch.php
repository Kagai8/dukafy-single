<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * App\Models\Branch
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string $code
 * @property string $address
 * @property string|null $town
 * @property string|null $phone
 * @property string|null $email
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 * @property string $type
 * @property bool $receives_supplier_deliveries
 * @property bool $sells_to_customers
 * @property bool $holds_stock
 * @property string $warehouse_pack
 * @property array<string, bool>|null $warehouse_features
 * @property-read string $warehouse_pack_label
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\Branch> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Branch create(array $attributes = [])
 * @method static \App\Models\Branch first(array|string $columns = ['*'])
 * @method static \App\Models\Branch firstOrCreate(array $attributes = [], array $values = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> latest(?string $column = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> withoutGlobalScopes(array $scopes = [])
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Branch extends Model
{
    use SoftDeletes; // 🟢 NEW: Enable soft deletes

    public const TYPE_WAREHOUSE = 'warehouse';

    public const TYPE_RETAIL = 'retail';

    public const TYPE_OFFICE = 'office';

    public const TYPE_ONLINE = 'online';

    public const TYPES = [
        self::TYPE_RETAIL,
        self::TYPE_WAREHOUSE,
        self::TYPE_OFFICE,
        self::TYPE_ONLINE,
    ];

    public const WAREHOUSE_PACK_NONE = 'none';

    public const WAREHOUSE_PACK_STANDARD = 'standard';

    public const WAREHOUSE_PACK_ADVANCED = 'advanced';

    public const WAREHOUSE_PACK_CUSTOM = 'custom';

    public const WAREHOUSE_PACKS = [
        self::WAREHOUSE_PACK_NONE,
        self::WAREHOUSE_PACK_STANDARD,
        self::WAREHOUSE_PACK_ADVANCED,
        self::WAREHOUSE_PACK_CUSTOM,
    ];

    /** Packs the importer accepts; custom is configured per branch in the UI. */
    public const PRESET_PACKS = [
        self::WAREHOUSE_PACK_NONE,
        self::WAREHOUSE_PACK_STANDARD,
        self::WAREHOUSE_PACK_ADVANCED,
    ];

    /**
     * Every workflow a branch can run. Bins carry putaway and bin capacity, so
     * those are not separate keys; barcode scanning waits for the Products module.
     */
    public const WAREHOUSE_FEATURES = [
        'expected_deliveries',
        'scheduled_dispatch',
        'aging_report',
        'stock_labels',
        'dock_slots',
        'bins',
        'cycle_counts',
        'team_tasks',
    ];

    /** Workflow keys unlocked by the Standard pack. */
    public const STANDARD_FEATURES = [
        'expected_deliveries',
        'scheduled_dispatch',
        'aging_report',
        'stock_labels',
    ];

    /** Extra keys the Advanced pack adds on top of Standard. */
    public const ADVANCED_FEATURES = [
        'dock_slots',
        'bins',
        'cycle_counts',
        'team_tasks',
    ];

    protected $fillable = [
        'name',
        'type',
        'code',
        'phone',
        'email',
        'address',
        'town',
        'is_active', // 🟢 NEW: Allow mass assignment for is_active
        'receives_supplier_deliveries',
        'sells_to_customers',
        'holds_stock',
        'warehouse_pack',
        'warehouse_features',
    ];

    // 🟢 NEW: Cast is_active to boolean automatically
    protected $casts = [
        'is_active' => 'boolean',
        'receives_supplier_deliveries' => 'boolean',
        'sells_to_customers' => 'boolean',
        'holds_stock' => 'boolean',
        'warehouse_features' => 'array',
    ];

    /**
     * The capabilities a profile starts with. Profiles only seed the three
     * ability flags; every branch can override any of them.
     *
     * @return array{receives_supplier_deliveries: bool, sells_to_customers: bool, holds_stock: bool}
     */
    public static function capabilityDefaults(string $type): array
    {
        return match ($type) {
            self::TYPE_WAREHOUSE => ['receives_supplier_deliveries' => true, 'sells_to_customers' => false, 'holds_stock' => true],
            self::TYPE_OFFICE => ['receives_supplier_deliveries' => false, 'sells_to_customers' => false, 'holds_stock' => false],
            self::TYPE_ONLINE => ['receives_supplier_deliveries' => false, 'sells_to_customers' => true, 'holds_stock' => false],
            default => ['receives_supplier_deliveries' => true, 'sells_to_customers' => true, 'holds_stock' => true],
        };
    }

    public function isWarehouse(): bool
    {
        return $this->type === self::TYPE_WAREHOUSE;
    }

    /**
     * The workflow keys a pack unlocks. Every known key is returned so the
     * stored map stays stable when a pack is downgraded.
     *
     * @return array<string, bool>
     */
    public static function warehousePackFeatures(string $pack): array
    {
        $enabled = match ($pack) {
            self::WAREHOUSE_PACK_ADVANCED => array_merge(self::STANDARD_FEATURES, self::ADVANCED_FEATURES),
            self::WAREHOUSE_PACK_STANDARD => self::STANDARD_FEATURES,
            default => [],
        };

        return array_combine(
            self::WAREHOUSE_FEATURES,
            array_map(fn (string $key) => in_array($key, $enabled, true), self::WAREHOUSE_FEATURES)
        );
    }

    /**
     * Build a complete key map from a custom selection. Keys the request omits
     * keep their previously stored value so a missed checkbox never wipes a
     * workflow by accident.
     *
     * @param  array<string, mixed>  $requested
     * @param  array<string, bool>|null  $previous
     * @return array<string, bool>
     */
    public static function resolveFeatureSelection(array $requested, ?array $previous = null): array
    {
        $features = [];

        foreach (self::WAREHOUSE_FEATURES as $key) {
            $features[$key] = array_key_exists($key, $requested)
                ? filter_var($requested[$key], FILTER_VALIDATE_BOOLEAN)
                : (bool) ($previous[$key] ?? false);
        }

        return $features;
    }

    public static function warehousePackLabels(): array
    {
        return [
            self::WAREHOUSE_PACK_NONE => 'None',
            self::WAREHOUSE_PACK_STANDARD => 'Standard',
            self::WAREHOUSE_PACK_ADVANCED => 'Advanced',
            self::WAREHOUSE_PACK_CUSTOM => 'Custom',
        ];
    }

    public static function warehouseFeatureLabels(): array
    {
        return [
            'expected_deliveries' => 'Expected deliveries',
            'scheduled_dispatch' => 'Scheduled dispatch',
            'aging_report' => 'Stock aging',
            'stock_labels' => 'Stock labels',
            'dock_slots' => 'Dock slots',
            'bins' => 'Bins & putaway',
            'cycle_counts' => 'Cycle counts',
            'team_tasks' => 'Team tasks',
        ];
    }

    public function hasWarehouseFeature(string $key): bool
    {
        return (bool) ($this->warehouse_features[$key] ?? false);
    }

    protected function warehousePackLabel(): Attribute
    {
        return Attribute::make(
            get: fn () => self::warehousePackLabels()[$this->warehouse_pack] ?? 'None',
        );
    }

    public function scopeCanReceiveDeliveries(Builder $query): Builder
    {
        return $query->where('receives_supplier_deliveries', true);
    }

    public function scopeCanSell(Builder $query): Builder
    {
        return $query->where('sells_to_customers', true);
    }

    public function scopeHoldsStock(Builder $query): Builder
    {
        return $query->where('holds_stock', true);
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function stocks(): HasMany
    {
        return $this->hasMany(Stock::class);
    }

    public function warehouseLocations(): HasMany
    {
        return $this->hasMany(WarehouseLocation::class);
    }

    /**
     * Check if the branch is safe to delete.
     * Returns an array of reasons why it CANNOT be deleted.
     * If the array is empty, it is safe to delete.
     */
    public function getDeletionBlockers(): array
    {
        $blockers = [];

        // 1. Check for assigned users
        $userCount = User::where('branch_id', $this->id)->count();
        if ($userCount > 0) {
            $blockers[] = "{$userCount} user(s) are currently assigned to this branch.";
        }

        // 2. Check for existing stock records
        $stockCount = Stock::where('branch_id', $this->id)->count();
        if ($stockCount > 0) {
            $blockers[] = "{$stockCount} active stock record(s) exist for this branch.";
        }

        // 3. Check for financial transactions (Sales, POS Sales, or Invoices)
        $saleCount = Sale::where('branch_id', $this->id)->count();
        $posSaleCount = PosSale::where('branch_id', $this->id)->count();
        $invoiceCount = Invoice::where('branch_id', $this->id)->count();

        if ($saleCount > 0 || $posSaleCount > 0 || $invoiceCount > 0) {
            $blockers[] = "Has historical financial transactions ({$saleCount} sales, {$posSaleCount} POS sales, {$invoiceCount} invoices).";
        }

        // 4. Check for Stock Transfers (where this branch is source OR destination)
        $transferCount = StockTransfer::where('source_branch_id', $this->id)
            ->orWhere('destination_branch_id', $this->id)
            ->count();

        if ($transferCount > 0) {
            $blockers[] = "{$transferCount} stock transfer(s) are linked to this branch.";
        }

        // 5. Check for purchases made for this branch
        $poCount = \App\Models\PurchaseOrder::where('branch_id', $this->id)->count();

        if ($poCount > 0) {
            $blockers[] = "{$poCount} purchase order(s) are linked to this branch.";
        }

        // 6. Check for returns booked on this branch
        $supplierReturns = \App\Models\SupplierReturn::where('branch_id', $this->id)->count();
        $customerReturns = \App\Models\CustomerReturn::where('branch_id', $this->id)->count();

        if ($supplierReturns > 0 || $customerReturns > 0) {
            $blockers[] = "Has return records ({$supplierReturns} to suppliers, {$customerReturns} from customers).";
        }

        // 7. Safety net: Prevent deleting the main warehouse (adjust ID if your primary warehouse is different)
        if ($this->isWarehouse() && $this->id === 1) {
            $blockers[] = 'Cannot delete the primary system warehouse.';
        }

        return $blockers;
    }
}
