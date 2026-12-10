<?php

namespace Tests\Feature\Qa;

use App\Models\AdjustmentReason;
use App\Models\Invoice;
use App\Models\PurchaseOrder;
use App\Models\Quotation;
use App\Models\Sale;
use App\Models\Stock;
use App\Models\StockTransfer;
use Illuminate\Support\Facades\Route;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

/**
 * QA regression sweep: every export and import-template endpoint must render
 * without a server error once real records exist. PDF and Excel templates are
 * the part of the app that no browser walkthrough exercises automatically.
 */
class ExportRoutesTest extends QaTestCase
{
    public function test_export_and_template_endpoints_render_without_server_errors(): void
    {
        $this->actingAs($this->admin);

        $invoice = $this->createPostedInvoice();
        $transfer = $this->createTransfer();
        $po = $this->createPurchaseOrder();
        $quotation = $this->createQuotation();

        $sale = Sale::withoutGlobalScopes()->latest('id')->first();
        $stock = Stock::withoutGlobalScopes()->where('product_id', $this->productA->id)->firstOrFail();
        $reason = AdjustmentReason::query()->firstOrFail();
        $role = Role::query()->firstOrFail();
        $permission = Permission::query()->firstOrFail();

        $map = [
            'ids' => '1',
            'brand' => (string) $this->brand->id,
            'category' => (string) $this->category->id,
            'unit' => (string) $this->unit->id,
            'product' => (string) $this->productA->id,
            'branch' => (string) $this->branch->id,
            'supplier' => (string) $this->supplier->id,
            'customer' => (string) $this->customer->id,
            'user' => (string) $this->admin->id,
            'role' => (string) $role->id,
            'permission' => (string) $permission->id,
            'adjustmentreason' => (string) $reason->id,
            'stock' => (string) $stock->id,
            'invoice' => (string) $invoice->id,
            'sale' => (string) ($sale?->id ?? 1),
            'quotation' => (string) $quotation->id,
            'purchase_order' => (string) $po->id,
            'stock_transfer' => (string) $transfer->id,
            // Records that this sweep does not create; a missing row is a 404,
            // not a 500, so the route still proves it does not crash.
            'adjustment' => '1',
            'posSession' => '1',
            'payment' => '1',
            'request' => '1',
            'item' => '1',
        ];

        $failures = [];
        $skipped = [];
        $checked = 0;

        // The interface is not iterable; getRoutes() returns the concrete array.
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! in_array('GET', $route->methods(), true)) {
                continue;
            }

            $uri = $route->uri();

            if (! str_contains($uri, 'export') && ! str_contains($uri, 'download-template')) {
                continue;
            }

            $path = $uri;
            $resolvable = true;

            foreach ($route->parameterNames() as $parameter) {
                if (! array_key_exists($parameter, $map)) {
                    $resolvable = false;
                    break;
                }

                $path = str_replace('{'.$parameter.'}', $map[$parameter], $path);
            }

            if (! $resolvable) {
                $skipped[] = $uri;

                continue;
            }

            $checked++;
            $status = $this->get('/'.ltrim($path, '/'))->getStatusCode();

            if ($status >= 500) {
                $failures[] = sprintf('%s -> %d (%s)', $uri, $status, $route->getName() ?? 'unnamed');
            }
        }

        $this->assertGreaterThan(80, $checked, 'Expected to sweep the export surface. Skipped: '.implode(', ', $skipped));
        $this->assertSame([], $failures, "Export routes returning 5xx:\n".implode("\n", $failures));
    }

    private function createPostedInvoice(): Invoice
    {
        $this->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->post(route('invoices.post', $invoice))->assertRedirect();

        return $invoice->fresh();
    }

    private function createTransfer(): StockTransfer
    {
        $this->post(route('stock-transfers.store'), [
            'source_branch_id' => $this->warehouse->id,
            'destination_branch_id' => $this->branch->id,
            'transfer_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2],
            ],
        ])->assertRedirect();

        return StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function createPurchaseOrder(): PurchaseOrder
    {
        $this->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 5, 'cost' => 60],
            ],
        ])->assertRedirect();

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function createQuotation(): Quotation
    {
        $this->post(route('quotations.store'), [
            'customer_id' => $this->customer->id,
            'quotation_date' => now()->toDateString(),
            'valid_until' => now()->addDays(14)->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        return Quotation::withoutGlobalScopes()->latest('id')->firstOrFail();
    }
}
