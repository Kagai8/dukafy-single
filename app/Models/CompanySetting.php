<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use App\Support\Tax;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/**
 * App\Models\CompanySetting
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string|null $slogan
 * @property string|null $address
 * @property string|null $city
 * @property string|null $phone
 * @property string|null $email
 * @property string|null $website
 * @property string|null $tax_pin
 * @property string|null $logo_path
 * @property string|null $receipt_footer
 * @property bool $is_default
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static int count(string $columns = '*')
 * @method static \App\Models\CompanySetting create(array $attributes = [])
 * @method static \App\Models\CompanySetting first(array|string $columns = ['*'])
 * @method static \Illuminate\Database\Eloquent\Builder<static> latest(?string $column = null)
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class CompanySetting extends Model
{
    use LogsActivity;

    protected $fillable = [
        'name', 'slogan', 'address', 'city', 'phone',
        'email', 'website', 'tax_pin', 'logo_path',
        'receipt_footer', 'is_default',
        'tax_enabled', 'vat_registered', 'vat_number',
        'default_tax_class', 'prices_include_tax',
        'palette', 'corner_radius', 'density', 'sidebar_style',
        'modules',
        'scale_value_mode', 'scale_minimum_charge',
        'mail_from_name', 'mail_from_address', 'mail_reply_to',
    ];

    protected $casts = [
        'is_default' => 'boolean',
        'tax_enabled' => 'boolean',
        'vat_registered' => 'boolean',
        'prices_include_tax' => 'boolean',
        'corner_radius' => 'integer',
        'modules' => 'array',
        'scale_minimum_charge' => 'float',
    ];

    public const MODULE_PRODUCTS = 'products';

    public const MODULE_SERVICES = 'services';

    public const MODULE_RECIPES = 'recipes';

    public const MODULE_WAREHOUSING = 'warehousing';

    public const MODULE_WEIGHED_SALES = 'weighed_sales';

    public const SCALE_MODE_WEIGHT = 'weight';

    public const SCALE_MODE_PRICE = 'price';

    public const SCALE_MODES = [
        self::SCALE_MODE_WEIGHT,
        self::SCALE_MODE_PRICE,
    ];

    public const MODULES = [
        self::MODULE_PRODUCTS,
        self::MODULE_SERVICES,
        self::MODULE_RECIPES,
        self::MODULE_WAREHOUSING,
        self::MODULE_WEIGHED_SALES,
    ];

    /**
     * Existing installs are goods-led: only an explicit enable turns the
     * service and recipe catalogues on.
     */
    private const DEFAULT_OFF_MODULES = [
        self::MODULE_SERVICES,
        self::MODULE_RECIPES,
    ];

    // Helper to get full logo URL
    protected $appends = ['logo_url'];

    public function getLogoUrlAttribute()
    {
        return $this->logo_path ? Storage::disk('public')->url($this->logo_path) : null;
    }

    /**
     * The single company profile used for every PDF header.
     * Reads the is_default row; falls back to the newest.
     * Returns null on a truly empty table so partials can render placeholders.
     */
    public static function active(): ?self
    {
        return static::where('is_default', true)->first()
            ?? static::latest('id')->first();
    }

    /**
     * Modules default to on, except the service and recipe catalogues. An
     * explicit value in the JSON bag always wins.
     */
    public function moduleEnabled(string $module): bool
    {
        $modules = $this->modules ?? [];

        if (array_key_exists($module, $modules)) {
            return (bool) $modules[$module];
        }

        return ! in_array($module, self::DEFAULT_OFF_MODULES, true);
    }

    public static function moduleOn(string $module): bool
    {
        $profile = static::active();

        if (! $profile) {
            return ! in_array($module, self::DEFAULT_OFF_MODULES, true);
        }

        // A recipe is built from catalogue goods, so recipes keep the product
        // module visible even if the products switch itself was turned off.
        if ($module === self::MODULE_PRODUCTS && $profile->moduleEnabled(self::MODULE_RECIPES)) {
            return true;
        }

        return $profile->moduleEnabled($module);
    }

    /**
     * @return array<string, bool>
     */
    public static function moduleStates(): array
    {
        return collect(self::MODULES)
            ->mapWithKeys(fn (string $module) => [$module => static::moduleOn($module)])
            ->all();
    }

    public static function setModule(string $module, bool $enabled): void
    {
        $profile = static::active();

        if (! $profile) {
            $profile = static::create([
                'name' => 'My company',
                'is_default' => true,
            ]);
        }

        $modules = $profile->modules ?? [];
        $modules[$module] = $enabled;

        $profile->update(['modules' => $modules]);
    }

    /**
     * How the shop's label printer writes the variable part of the barcode:
     * the weight in thousandths, or the total price in cents.
     *
     * @return array{mode: string, minimum_charge: float}
     */
    public static function scaleSettings(): array
    {
        $profile = static::active();
        $mode = $profile?->scale_value_mode;

        return [
            'mode' => in_array($mode, self::SCALE_MODES, true) ? $mode : self::SCALE_MODE_WEIGHT,
            'minimum_charge' => (float) ($profile?->scale_minimum_charge ?? 0),
        ];
    }

    /**
     * Tax is opt-in: with no profile, or tax_enabled false, nothing is taxed.
     *
     * @return array{
     *     enabled: bool,
     *     vat_registered: bool,
     *     vat_number: string|null,
     *     default_class: string,
     *     default_class_label: string,
     *     prices_include_tax: bool
     * }
     */
    public static function taxSettings(): array
    {
        $profile = static::active();
        $defaultClass = Tax::resolve($profile?->default_tax_class);

        return [
            'enabled' => (bool) ($profile?->tax_enabled ?? false),
            'vat_registered' => (bool) ($profile?->vat_registered ?? false),
            'vat_number' => $profile?->vat_number,
            'default_class' => $defaultClass,
            'default_class_label' => Tax::labelFor($defaultClass),
            'prices_include_tax' => (bool) ($profile?->prices_include_tax ?? true),
        ];
    }

    /**
     * @param  array{
     *     tax_enabled: bool,
     *     vat_registered: bool,
     *     vat_number?: string|null,
     *     default_tax_class: string,
     *     prices_include_tax: bool
     * }  $settings
     */
    public static function setTaxSettings(array $settings): void
    {
        $profile = static::active();

        if (! $profile) {
            $profile = static::create([
                'name' => 'My company',
                'is_default' => true,
            ]);
        }

        $profile->update([
            'tax_enabled' => $settings['tax_enabled'],
            'vat_registered' => $settings['vat_registered'],
            'vat_number' => filled($settings['vat_number'] ?? null) ? $settings['vat_number'] : null,
            'default_tax_class' => Tax::resolve($settings['default_tax_class']),
            'prices_include_tax' => $settings['prices_include_tax'],
        ]);
    }
}
