<?php

namespace Database\Seeders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\PaymentSetting;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Stock;
use App\Models\Supplier;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

/**
 * Practice data for field trials: staff accounts, a small catalogue, an
 * opening stock position, customers, a few posted invoices and two orders.
 * Every record uses firstOrCreate so the seeder can be re-run safely.
 */
class DemoDataSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $this->seedPaymentSettings();
            $cashier = $this->seedUsers();
            $suppliers = $this->seedSuppliers();
            $products = $this->seedProducts($suppliers);
            $customers = $this->seedCustomers();
            $this->seedInvoices($cashier, $products, $customers);
            $this->seedPurchaseOrders($cashier, $suppliers, $products);
        });

        $this->command?->info('Demo data ready: staff, catalogue, stock, customers, invoices and orders.');
    }

    private function seedPaymentSettings(): void
    {
        PaymentSetting::firstOrCreate(
            ['method' => 'cash'],
            [
                'provider' => 'cash',
                'environment' => 'live',
                'is_active' => true,
            ],
        );
    }

    private function seedUsers(): User
    {
        $roles = [
            'store-manager' => [
                'label' => 'Store Manager',
                'permissions' => Permission::where('module', '!=', 'users')->pluck('name')->all(),
            ],
            'cashier' => [
                'label' => 'Cashier',
                'permissions' => [
                    'access-pos', 'access-invoices', 'create-invoice', 'view-invoice', 'post-invoice',
                    'access-sales', 'view-sale', 'access-customers', 'view-customer', 'create-customer',
                    'access-products', 'view-product', 'access-payments', 'create-payment',
                    'access-debts', 'create-debt-repayment', 'access-quotations', 'view-quotation',
                ],
            ],
            'storekeeper' => [
                'label' => 'Storekeeper',
                'permissions' => [
                    'access-general-stock', 'access-stock-management', 'access-warehousing',
                    'access-purchase-orders', 'receive-purchase-order', 'view-purchase-order',
                    'access-tasks', 'perform-tasks', 'access-docks', 'book-dock-slots',
                    'access-cycle-counts', 'perform-cycle-counts', 'access-products', 'view-product',
                    'access-supplier-returns', 'process-supplier-returns',
                ],
            ],
        ];

        foreach ($roles as $name => $definition) {
            $role = Role::firstOrCreate(
                ['name' => $name, 'guard_name' => 'web'],
                ['label' => $definition['label'], 'is_active' => true, 'full_store_access' => false],
            );

            $role->syncPermissions(
                Permission::whereIn('name', $definition['permissions'])->get()
            );
        }

        $staff = [
            ['name' => 'Amina Manager', 'email' => 'manager@dukafy.test', 'role' => 'store-manager'],
            ['name' => 'Brian Cashier', 'email' => 'cashier1@dukafy.test', 'role' => 'cashier'],
            ['name' => 'Cynthia Cashier', 'email' => 'cashier2@dukafy.test', 'role' => 'cashier'],
            ['name' => 'David Storekeeper', 'email' => 'storekeeper@dukafy.test', 'role' => 'storekeeper'],
        ];

        $users = [];

        foreach ($staff as $person) {
            $user = User::firstOrCreate(
                ['email' => $person['email']],
                [
                    'name' => $person['name'],
                    'password' => Hash::make('password'),
                    'is_active' => true,
                    'warehouse_console' => $person['role'] === 'storekeeper',
                    'email_verified_at' => now(),
                ],
            );

            $user->syncRoles([$person['role']]);
            $users[$person['role']][] = $user;
        }

        return $users['cashier'][0];
    }

    /**
     * @return array<int, Supplier>
     */
    private function seedSuppliers(): array
    {
        $rows = [
            ['name' => 'Nairobi Wholesale Depot', 'contact_person' => 'Peter Mwangi', 'phone' => '+254711000001', 'email' => 'sales@nairobidepot.test', 'address' => 'Industrial Area, Nairobi'],
            ['name' => 'Coastline Distributors', 'contact_person' => 'Fatuma Ali', 'phone' => '+254711000002', 'email' => 'orders@coastline.test', 'address' => 'Mombasa Road, Nairobi'],
        ];

        $suppliers = [];

        foreach ($rows as $row) {
            $suppliers[] = Supplier::firstOrCreate(
                ['name' => $row['name']],
                $row + ['slug' => Str::slug($row['name']), 'is_active' => true],
            );
        }

        return $suppliers;
    }

    /**
     * @param  array<int, Supplier>  $suppliers
     * @return array<int, Product>
     */
    private function seedProducts(array $suppliers): array
    {
        $categories = [];
        foreach (['Beverages', 'Groceries', 'Household', 'Stationery'] as $name) {
            $categories[$name] = Category::firstOrCreate(
                ['name' => $name],
                ['slug' => Str::slug($name), 'description' => null],
            );
        }

        $brands = [];
        foreach (['Duka Best', 'Farm Fresh', 'HomeCare', 'PaperLine'] as $name) {
            $brands[$name] = Brand::firstOrCreate(
                ['name' => $name],
                ['slug' => Str::slug($name), 'description' => null],
            );
        }

        $piece = Unit::where('code', 'PCS')->first() ?? Unit::query()->first();
        $kilo = Unit::where('code', 'KGS')->first() ?? $piece;

        $rows = [
            ['Bottled Water 500ml', 'Beverages', 'Duka Best', 60, 45, 80, 'pieces'],
            ['Cola 350ml Can', 'Beverages', 'Duka Best', 80, 60, 100, 'pieces'],
            ['Mango Juice 1L', 'Beverages', 'Farm Fresh', 150, 120, 190, 'pieces'],
            ['Instant Coffee 100g', 'Beverages', 'Farm Fresh', 420, 350, 520, 'pieces'],
            ['Green Tea 25 Bags', 'Beverages', 'Duka Best', 180, 140, 230, 'pieces'],
            ['Maize Flour 2kg', 'Groceries', 'Farm Fresh', 170, 140, 210, 'pieces'],
            ['Cooking Oil 1L', 'Groceries', 'Farm Fresh', 320, 270, 390, 'pieces'],
            ['Rice 2kg', 'Groceries', 'Farm Fresh', 290, 250, 350, 'pieces'],
            ['Sugar 1kg', 'Groceries', 'Farm Fresh', 160, 135, 195, 'pieces'],
            ['Salt 1kg', 'Groceries', 'Duka Best', 40, 30, 55, 'pieces'],
            ['Wheat Flour 1kg', 'Groceries', 'Farm Fresh', 130, 105, 160, 'pieces'],
            ['Toothpaste 100ml', 'Household', 'HomeCare', 220, 180, 270, 'pieces'],
            ['Bar Soap 250g', 'Household', 'HomeCare', 130, 100, 170, 'pieces'],
            ['Detergent 1kg', 'Household', 'HomeCare', 290, 240, 350, 'pieces'],
            ['Tissue Roll 4-pack', 'Household', 'PaperLine', 210, 170, 260, 'pieces'],
            ['Dish Sponge', 'Household', 'HomeCare', 40, 25, 60, 'pieces'],
            ['Exercise Book 48p', 'Stationery', 'PaperLine', 60, 42, 80, 'pieces'],
            ['Ballpoint Pen Blue', 'Stationery', 'PaperLine', 30, 18, 45, 'pieces'],
            ['A4 Notebook', 'Stationery', 'PaperLine', 220, 180, 280, 'pieces'],
            ['Loose Sugar (per kg)', 'Groceries', 'Farm Fresh', 175, 145, 210, 'kilo'],
        ];

        $products = [];

        foreach ($rows as $index => [$name, $category, $brand, $retail, $buying, $wholesale, $soldBy]) {
            $code = strtoupper(Str::slug(substr($name, 0, 3), '')).'-'.str_pad((string) ($index + 1), 3, '0', STR_PAD_LEFT);

            $product = Product::firstOrCreate(
                ['sku' => $code],
                [
                    'name' => $name,
                    'slug' => Str::slug($name).'-'.$code,
                    'barcode' => '20000'.str_pad((string) ($index + 1), 6, '0', STR_PAD_LEFT),
                    'category_id' => $categories[$category]->id,
                    'brand_id' => $brands[$brand]->id,
                    'unit_id' => $soldBy === 'kilo' ? $kilo?->id : $piece?->id,
                    'supplier_id' => $suppliers[$index % count($suppliers)]->id,
                    'retail_price' => $retail,
                    'buying_price' => $buying,
                    'wholesale_price' => $wholesale,
                    'is_active' => true,
                    'is_purchasable' => true,
                    'item_type' => Product::TYPE_GOODS,
                ],
            );

            Stock::updateOrCreate(
                ['product_id' => $product->id],
                [
                    'current_stock' => $soldBy === 'kilo' ? 80 : 120 + ($index * 3),
                    'opening_stock' => $soldBy === 'kilo' ? 80 : 120 + ($index * 3),
                    'reorder_level' => 20,
                    'reorder_quantity' => 60,
                ],
            );

            $products[] = $product;
        }

        return $products;
    }

    /**
     * @return array<int, Customer>
     */
    private function seedCustomers(): array
    {
        $rows = [
            ['Everlyne Wanjiku', 'CUST-0001', 'everlyne@example.test', 50000],
            ['Samuel Otieno', 'CUST-0002', 'samuel@example.test', 25000],
            ['Grace Muthoni', 'CUST-0003', 'grace@example.test', 30000],
            ['Hassan Ibrahim', 'CUST-0004', 'hassan@example.test', 0],
            ['Mary Njeri', 'CUST-0005', 'mary@example.test', 15000],
            ['Kelvin Barasa', 'CUST-0006', 'kelvin@example.test', 0],
            ['Aisha Mohammed', 'CUST-0007', 'aisha@example.test', 20000],
            ['Joseph Kamau', 'CUST-0008', 'joseph@example.test', 10000],
            ['Mercy Chebet', 'CUST-0009', 'mercy@example.test', 0],
            ['Brian Wekesa', 'CUST-0010', 'brian@example.test', 12000],
        ];

        $customers = [];

        foreach ($rows as [$name, $number, $email, $limit]) {
            $customers[] = Customer::firstOrCreate(
                ['name' => $name],
                [
                    'number' => $number,
                    'email' => $email,
                    'credit_limit' => $limit,
                    'loyalty_points' => 0,
                ],
            );
        }

        return $customers;
    }

    /**
     * @param  array<int, Product>  $products
     * @param  array<int, Customer>  $customers
     */
    private function seedInvoices(User $cashier, array $products, array $customers): void
    {
        $plans = [
            ['INV-DEMO-001', 0, [0 => 6, 5 => 2, 8 => 3], 'paid'],
            ['INV-DEMO-002', 1, [3 => 1, 12 => 4, 14 => 2], 'partial'],
            ['INV-DEMO-003', 2, [6 => 2, 7 => 1, 17 => 10], 'unpaid'],
        ];

        foreach ($plans as [$number, $customerIndex, $lines, $settlement]) {
            if (Invoice::where('invoice_number', $number)->exists()) {
                continue;
            }

            $customer = $customers[$customerIndex];
            $subtotal = 0;
            $items = [];

            foreach ($lines as $productIndex => $quantity) {
                $product = $products[$productIndex];
                $lineTotal = (float) $product->retail_price * $quantity;
                $subtotal += $lineTotal;
                $items[] = ['product' => $product, 'quantity' => $quantity, 'line_total' => $lineTotal];
            }

            $paid = match ($settlement) {
                'paid' => $subtotal,
                'partial' => round($subtotal * 0.5, 2),
                default => 0,
            };

            $invoice = Invoice::create([
                'user_id' => $cashier->id,
                'customer_id' => $customer->id,
                'invoice_number' => $number,
                'invoice_date' => now()->subDays(7)->toDateString(),
                'due_date' => now()->addDays(7)->toDateString(),
                'sub_total' => $subtotal,
                'tax_amount' => 0,
                'discount_amount' => 0,
                'total_amount' => $subtotal,
                'paid_amount' => $paid,
                'status' => 'posted',
                'payment_status' => $settlement === 'paid' ? 'paid' : ($settlement === 'partial' ? 'partial' : 'unpaid'),
                'payment_arrangement' => 'full',
                'notes' => 'Practice data for field trials.',
            ]);

            foreach ($items as $item) {
                InvoiceItem::create([
                    'invoice_id' => $invoice->id,
                    'product_id' => $item['product']->id,
                    'product_name' => $item['product']->name,
                    'product_sku' => $item['product']->sku,
                    'price_category' => 'retail',
                    'quantity' => $item['quantity'],
                    'unit_price' => $item['product']->retail_price,
                    'discount_amount' => 0,
                    'sub_total' => $item['line_total'],
                    'tax_class' => null,
                    'tax_rate' => 0,
                    'tax_amount' => 0,
                ]);
            }

            foreach ($items as $item) {
                Stock::where('product_id', $item['product']->id)
                    ->decrement('current_stock', $item['quantity']);
            }

            if ($paid > 0) {
                $sale = Sale::create([
                    'user_id' => $cashier->id,
                    'customer_id' => $customer->id,
                    'source_type' => Invoice::class,
                    'source_id' => $invoice->id,
                    'reference_no' => $number,
                    'total_amount' => $subtotal,
                    'paid_amount' => $paid,
                    'tax_amount' => 0,
                    'payment_status' => $invoice->payment_status,
                    'status' => 'completed',
                ]);

                foreach ($items as $item) {
                    SaleItem::create([
                        'sale_id' => $sale->id,
                        'product_id' => $item['product']->id,
                        'product_name' => $item['product']->name,
                        'product_sku' => $item['product']->sku,
                        'source_item_type' => InvoiceItem::class,
                        'price_category' => 'retail',
                        'quantity' => $item['quantity'],
                        'unit_price' => $item['product']->retail_price,
                        'unit_cost' => $item['product']->buying_price,
                        'total_price' => $item['line_total'],
                        'tax_class' => null,
                        'tax_rate' => 0,
                        'tax_amount' => 0,
                    ]);
                }

                Payment::create([
                    'user_id' => $cashier->id,
                    'payable_type' => Invoice::class,
                    'payable_id' => $invoice->id,
                    'method' => 'cash',
                    'type' => 'payment',
                    'amount' => $paid,
                    'status' => 'completed',
                    'payment_date' => now()->subDays(6)->toDateString(),
                    'meta' => ['seeded' => true],
                ]);
            }
        }
    }

    /**
     * @param  array<int, Supplier>  $suppliers
     * @param  array<int, Product>  $products
     */
    private function seedPurchaseOrders(User $buyer, array $suppliers, array $products): void
    {
        $plans = [
            ['PO-DEMO-001', 0, 'ordered', [0 => 120, 5 => 80, 8 => 100]],
            ['PO-DEMO-002', 1, 'pending_approval', [3 => 40, 14 => 60]],
        ];

        foreach ($plans as [$number, $supplierIndex, $status, $lines]) {
            if (PurchaseOrder::where('po_number', $number)->exists()) {
                continue;
            }

            $total = 0;
            $items = [];

            foreach ($lines as $productIndex => $quantity) {
                $product = $products[$productIndex];
                $lineTotal = (float) $product->buying_price * $quantity;
                $total += $lineTotal;
                $items[] = ['product' => $product, 'quantity' => $quantity, 'line_total' => $lineTotal];
            }

            $order = PurchaseOrder::create([
                'supplier_id' => $suppliers[$supplierIndex]->id,
                'user_id' => $buyer->id,
                'po_number' => $number,
                'order_date' => now()->subDays(3)->toDateString(),
                'expected_delivery_date' => now()->addDays(4)->toDateString(),
                'total_amount' => $total,
                'delivery_cost' => 0,
                'status' => $status,
                'notes' => 'Practice data for field trials.',
                'requested_by_id' => $buyer->id,
                'requested_at' => now()->subDays(3),
                'approved_by_id' => $status === 'ordered' ? $buyer->id : null,
                'approved_at' => $status === 'ordered' ? now()->subDays(2) : null,
            ]);

            foreach ($items as $item) {
                PurchaseOrderItem::create([
                    'purchase_order_id' => $order->id,
                    'product_id' => $item['product']->id,
                    'quantity_ordered' => $item['quantity'],
                    'quantity_received' => 0,
                    'unit_cost' => $item['product']->buying_price,
                    'total_cost' => $item['line_total'],
                ]);
            }
        }
    }
}
