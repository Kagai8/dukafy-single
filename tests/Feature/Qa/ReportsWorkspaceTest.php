<?php

namespace Tests\Feature\Qa;

use App\Models\Budget;
use App\Models\ExpenseCategory;
use App\Models\SaleItem;
use App\Models\SupplierBill;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the reports workspace produces a monthly pack per branch, budgets and
 * supplier bills persist correctly, and every section query runs against the
 * real schema.
 */
class ReportsWorkspaceTest extends QaTestCase
{
    private function month(): string
    {
        return now()->format('Y-m');
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function monthBounds(): array
    {
        return [now()->startOfMonth()->toDateString(), now()->endOfMonth()->toDateString()];
    }

    public function test_reports_workspace_renders_the_monthly_close_pack(): void
    {
        $this->actingAs($this->admin)
            ->get(route('reports.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('reports/index')
                ->where('section', 'monthly_close')
                ->where('payload.section', 'monthly_close')
                ->where('payload.tables', fn ($tables) => collect($tables)->pluck('key')->contains('ar_aging')
                    && collect($tables)->pluck('key')->contains('budget'))
                ->where('can.export', true)
            );
    }

    public function test_every_report_section_executes_against_the_live_schema(): void
    {
        foreach (['monthly_close', 'finance', 'sales', 'purchasing', 'inventory', 'operations', 'governance'] as $section) {
            [$from, $to] = $this->monthBounds();

            $this->actingAs($this->admin)
                ->get(route('reports.index', ['section' => $section, 'from' => $from, 'to' => $to]))
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->component('reports/index')
                    ->where('payload.section', $section)
                );
        }
    }

    public function test_a_pos_sale_snapshots_the_product_cost_on_each_line(): void
    {
        $this->actingAs($this->admin)
            ->post(route('pos.store'), [
                'customer_id' => $this->walkIn->id,
                'status' => 'completed',
                'cart' => [['id' => $this->productA->id, 'qty' => 2, 'price' => 100, 'priceType' => 'retail']],
                'payments' => [['amount' => 200, 'method' => 'cash']],
            ])
            ->assertRedirect();

        $line = SaleItem::query()->latest('id')->firstOrFail();

        $this->assertSame($this->productA->id, $line->product_id);
        $this->assertEquals(60, (float) $line->unit_cost);
    }

    public function test_a_budget_is_upserted_and_compared_against_expenses(): void
    {
        $category = ExpenseCategory::create([
            'name' => 'QA Rent',
            'slug' => 'qa-rent',
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)
            ->post(route('reports.budgets.store'), [
                'branch_id' => $this->warehouse->id,
                'period' => $this->month(),
                'revenue_target' => 100000,
                'notes' => 'QA budget',
                'lines' => [
                    ['expense_category_id' => $category->id, 'label' => 'QA Rent', 'amount' => 25000],
                ],
            ])
            ->assertRedirect();

        $budget = Budget::where('branch_id', $this->warehouse->id)->where('period', $this->month())->firstOrFail();
        $this->assertEquals(100000, (float) $budget->revenue_target);
        $this->assertCount(1, $budget->lines);
        $this->assertEquals(25000, (float) $budget->lines->first()->amount);

        // A second save replaces the lines instead of stacking duplicates.
        $this->actingAs($this->admin)
            ->post(route('reports.budgets.store'), [
                'branch_id' => $this->warehouse->id,
                'period' => $this->month(),
                'revenue_target' => 120000,
                'lines' => [
                    ['expense_category_id' => $category->id, 'label' => 'QA Rent', 'amount' => 30000],
                ],
            ])
            ->assertRedirect();

        $budget->refresh();
        $this->assertEquals(120000, (float) $budget->revenue_target);
        $this->assertCount(1, $budget->lines()->get());

        [$from, $to] = $this->monthBounds();

        $this->actingAs($this->admin)
            ->get(route('reports.index', [
                'section' => 'monthly_close',
                'from' => $from,
                'to' => $to,
                'branch' => $this->warehouse->id,
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where(
                'payload.tables',
                fn ($tables) => collect($tables)
                    ->firstWhere('key', 'budget')['rows'][0]['budget'] == 120000
            ));
    }

    public function test_supplier_bills_and_payments_track_the_outstanding_balance(): void
    {
        $this->actingAs($this->admin)
            ->post(route('reports.supplier-bills.store'), [
                'branch_id' => $this->warehouse->id,
                'supplier_id' => $this->supplier->id,
                'reference' => 'QA-BILL-001',
                'bill_date' => now()->toDateString(),
                'due_date' => now()->addDays(14)->toDateString(),
                'amount' => 1000,
            ])
            ->assertRedirect();

        $bill = SupplierBill::where('reference', 'QA-BILL-001')->firstOrFail();
        $this->assertEquals(1000, (float) $bill->amount);
        $this->assertSame(SupplierBill::STATUS_UNPAID, $bill->status);

        $this->actingAs($this->admin)
            ->post(route('reports.supplier-bills.payments.store', $bill), [
                'amount' => 400,
                'paid_on' => now()->toDateString(),
                'method' => 'bank_transfer',
            ])
            ->assertRedirect();

        $bill->refresh();
        $this->assertSame(SupplierBill::STATUS_PARTIAL, $bill->status);
        $this->assertEquals(400, (float) $bill->paid_amount);
        $this->assertEquals(600, (float) $bill->balance());

        // Overpayment is rejected and leaves the bill untouched.
        $this->actingAs($this->admin)
            ->post(route('reports.supplier-bills.payments.store', $bill), [
                'amount' => 5000,
                'paid_on' => now()->toDateString(),
                'method' => 'cash',
            ])
            ->assertSessionHasErrors('amount');

        $bill->refresh();
        $this->assertEquals(400, (float) $bill->paid_amount);
        $this->assertCount(1, $bill->payments);

        $this->actingAs($this->admin)
            ->post(route('reports.supplier-bills.payments.store', $bill), [
                'amount' => 600,
                'paid_on' => now()->toDateString(),
                'method' => 'mpesa',
            ])
            ->assertRedirect();

        $bill->refresh();
        $this->assertSame(SupplierBill::STATUS_PAID, $bill->status);
        $this->assertEquals(1000, (float) $bill->paid_amount);
        $this->assertEquals(0, (float) $bill->balance());

        // The payables aging table carries the same supplier balance.
        $this->actingAs($this->admin)
            ->get(route('reports.index', ['section' => 'purchasing', 'branch' => $this->warehouse->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where(
                'payload.tables',
                fn ($tables) => collect($tables)->firstWhere('key', 'open_bills')['rows'] === []
            ));
    }

    public function test_report_packs_export_as_pdf_and_excel(): void
    {
        [$from, $to] = $this->monthBounds();

        $this->actingAs($this->admin)
            ->get(route('reports.export', [
                'format' => 'excel',
                'section' => 'monthly_close',
                'from' => $from,
                'to' => $to,
                'branch' => 'all',
            ]))
            ->assertOk()
            ->assertHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

        $this->actingAs($this->admin)
            ->get(route('reports.export', [
                'format' => 'pdf',
                'section' => 'monthly_close',
                'from' => $from,
                'to' => $to,
                'branch' => 'all',
            ]))
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');
    }

    public function test_a_full_calendar_year_range_reports_the_year_label(): void
    {
        $from = now()->startOfYear()->toDateString();
        $to = now()->endOfYear()->toDateString();

        $this->actingAs($this->admin)
            ->get(route('reports.index', ['from' => $from, 'to' => $to]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('payload.period_label', (string) now()->year)
                ->where('filters.from', $from)
                ->where('filters.to', $to)
            );
    }

    public function test_a_start_date_after_the_end_date_is_rejected(): void
    {
        $this->actingAs($this->admin)
            ->get(route('reports.index', ['from' => '2026-12-31', 'to' => '2026-01-01']))
            ->assertSessionHasErrors('from');
    }

    public function test_users_without_the_reports_permission_are_blocked(): void
    {
        $plain = User::factory()->create();

        $this->actingAs($plain)->get(route('reports.index'))->assertForbidden();
        $this->actingAs($plain)
            ->post(route('reports.budgets.store'), [])
            ->assertForbidden();
    }
}
