<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * App\Models\Supplier
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string $slug
 * @property string|null $contact_person
 * @property string|null $phone
 * @property string|null $email
 * @property string|null $address
 * @property bool $is_active
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\Supplier> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\Supplier create(array $attributes = [])
 * @method static int destroy(mixed $ids)
 * @method static \Illuminate\Database\Eloquent\Builder<static> select(mixed $columns = ['*'])
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class Supplier extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'contact_person',
        'phone',
        'email',
        'address',
        'is_active',
        // 'slug' is typically excluded and set manually or via an observer/mutator
    ];

    /**
     * Check if the supplier is safe to delete.
     * Returns an array of reasons why it CANNOT be deleted.
     */
    public function getDeletionBlockers(): array
    {
        $blockers = [];

        // 1. Check for linked Products (primary or secondary supplier)
        $productCount = \Illuminate\Support\Facades\DB::table('product_supplier')
            ->where('supplier_id', $this->id)
            ->count();
        if ($productCount > 0) {
            $blockers[] = "{$productCount} product(s) are linked to this supplier.";
        }

        // 3. Check for Purchase Orders
        $poCount = \App\Models\PurchaseOrder::where('supplier_id', $this->id)->count();
        if ($poCount > 0) {
            $blockers[] = "{$poCount} purchase order(s) are linked to this supplier.";
        }

        // 4. Check for Supplier Returns (credit owed or already settled)
        $returnCount = \App\Models\SupplierReturn::where('supplier_id', $this->id)->count();
        if ($returnCount > 0) {
            $blockers[] = "{$returnCount} supplier return(s) are linked to this supplier.";
        }

        // 5. Check for Delivery Schedules
        $scheduleCount = \App\Models\SupplierDeliverySchedule::where('supplier_id', $this->id)->count();
        if ($scheduleCount > 0) {
            $blockers[] = "{$scheduleCount} delivery schedule(s) are linked to this supplier.";
        }

        return $blockers;
    }
}
