<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\StockAdjustment;
use App\Models\StockCountSession;
use App\Models\StockLocationAllocation;
use App\Models\User;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 12d — recording counted quantities on an open sheet and posting
 * the variances through the stock ledger.
 */
class CycleCountPostTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function bin(Branch $branch, string $code = 'B-01'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
        ]);
    }

    protected function open(Branch $branch, string $scope = 'product', ?int $locationId = null): StockCountSession
    {
        $this->pack($branch);

        $this->actingAs($this->admin)->post('/warehousing/counts', [
            'branch_id' => $branch->id,
            'scope' => $scope,
            'warehouse_location_id' => $locationId,
        ])->assertRedirect();

        return StockCountSession::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    protected function counter(): User
    {
        $counter = User::firstOrCreate(
            ['email' => 'qa.count.counter@example.test'],
            [
                'name' => 'QA Count Counter',
                'password' => Hash::make('password'),
                'branch_id' => $this->warehouse->id,
            ],
        );

        $counter->givePermissionTo(['access-warehousing', 'access-cycle-counts', 'perform-cycle-counts']);

        return $counter->fresh();
    }

    /**
     * @param  array<int, int|null>  $values  counted quantity keyed by line id
     */
    protected function saveCounts(StockCountSession $session, array $values)
    {
        $payload = $session->lines()
            ->orderBy('id')
            ->get()
            ->map(fn ($line) => [
                'id' => $line->id,
                'counted_qty' => $values[$line->id] ?? null,
            ])
            ->values()
            ->all();

        return $this->actingAs($this->counter())
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => $payload,
            ]);
    }

    protected function postCount(StockCountSession $session)
    {
        return $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/post');
    }

    protected function putaway(WarehouseLocation $bin, int $productId, int $quantity): void
    {
        $this->actingAs($this->admin)->post('/warehousing/putaway', [
            'branch_id' => $bin->branch_id,
            'warehouse_location_id' => $bin->id,
            'product_id' => $productId,
            'quantity' => $quantity,
        ])->assertRedirect();
    }

    public function test_counted_quantities_are_saved_and_cleared(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [
                    ['id' => $lineA->id, 'counted_qty' => 95],
                    ['id' => $lineB->id, 'counted_qty' => 50],
                ],
            ])
            ->assertRedirect();

        $lineA->refresh();

        $this->assertSame(95, (int) $lineA->counted_qty);
        $this->assertSame($this->admin->id, (int) $lineA->counted_by_id);
        $this->assertNotNull($lineA->counted_at);

        // A blank input clears the line back to "not counted yet".
        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [
                    ['id' => $lineA->id, 'counted_qty' => 95],
                    ['id' => $lineB->id, 'counted_qty' => null],
                ],
            ])
            ->assertRedirect();

        $lineB->refresh();

        $this->assertNull($lineB->counted_qty);
        $this->assertNull($lineB->counted_by_id);
        $this->assertNull($lineB->counted_at);
    }

    public function test_saving_rejects_unknown_lines_and_negative_counts(): void
    {
        $session = $this->open($this->warehouse);
        $line = $session->lines()->orderBy('id')->firstOrFail();

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [['id' => $line->id + 999, 'counted_qty' => 5]],
            ])
            ->assertSessionHasErrors('lines');

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [['id' => $line->id, 'counted_qty' => -3]],
            ])
            ->assertSessionHasErrors('lines.0.counted_qty');

        $this->assertNull($line->fresh()->counted_qty);
    }

    public function test_posting_refuses_while_lines_are_blank(): void
    {
        $session = $this->open($this->warehouse);

        $this->postCount($session)
            ->assertRedirect()
            ->assertSessionHas('error', fn (string $message) => str_contains($message, 'still blank'));

        $this->assertSame(StockCountSession::STATUS_OPEN, $session->fresh()->status);
        $this->assertSame(0, StockAdjustment::where('movement_type', 'cycle_count')->count());
        $this->assertSame(100, $this->qty($this->productA, $this->warehouse));
    }

    public function test_posting_writes_only_variances_through_the_ledger(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        // Product A lost five units; product B matched the sheet.
        $this->saveCounts($session, [$lineA->id => 95, $lineB->id => 50])->assertRedirect();

        $this->postCount($session)
            ->assertRedirect(route('warehousing.index', [
                'branch' => $this->warehouse->id,
                'tab' => 'counts',
                'sub' => 'history',
                'count' => $session->id,
            ]));

        $this->assertSame(95, $this->qty($this->productA, $this->warehouse));
        $this->assertSame(50, $this->qty($this->productB, $this->warehouse));

        $adjustments = StockAdjustment::where('movement_type', 'cycle_count')->get();

        $this->assertCount(1, $adjustments);

        $adjustment = $adjustments->first();

        $this->assertSame($this->productA->id, (int) $adjustment->product_id);
        $this->assertSame('out', $adjustment->type);
        $this->assertSame(5, (int) $adjustment->quantity);
        $this->assertSame(100, (int) $adjustment->old_stock);
        $this->assertSame(95, (int) $adjustment->new_stock);
        $this->assertSame(StockCountSession::class, $adjustment->source_type);
        $this->assertSame($session->id, (int) $adjustment->source_id);
        $this->assertSame($this->reasonId('Cycle count'), (int) $adjustment->adjustment_reason_id);
        $this->assertStringContainsString($session->reference, (string) $adjustment->notes);
        $this->assertStringContainsString('whole branch', (string) $adjustment->notes);
        $this->assertSame($this->admin->id, (int) $adjustment->user_id);

        $session->refresh();

        $this->assertSame(StockCountSession::STATUS_POSTED, $session->status);
        $this->assertSame($this->admin->id, (int) $session->posted_by_id);
        $this->assertNotNull($session->posted_at);

        // Posting the same sheet twice cannot double-book the variance.
        $this->postCount($session)->assertSessionHas('error');

        $this->assertSame(95, $this->qty($this->productA, $this->warehouse));
        $this->assertSame(1, StockAdjustment::where('movement_type', 'cycle_count')->count());
    }

    public function test_the_person_who_counted_a_variance_cannot_post_the_sheet(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        // The admin counts a five-unit shortage on line A.
        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [
                    ['id' => $lineA->id, 'counted_qty' => 95],
                    ['id' => $lineB->id, 'counted_qty' => 50],
                ],
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id.'&count='.$session->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countDetail.self_counted_variance', true)
            );

        $this->postCount($session)
            ->assertRedirect()
            ->assertSessionHas('error', fn (string $message) => str_contains($message, 'different user'));

        $this->assertSame(StockCountSession::STATUS_OPEN, $session->fresh()->status);
        $this->assertSame(100, $this->qty($this->productA, $this->warehouse));

        // A colleague with posting rights clears it.
        $poster = User::create([
            'name' => 'QA Count Poster',
            'email' => 'qa.count.poster@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $poster->givePermissionTo(['access-warehousing', 'access-cycle-counts', 'post-cycle-counts']);

        $this->actingAs($poster)
            ->post('/warehousing/counts/'.$session->id.'/post')
            ->assertRedirect();

        $this->assertSame(95, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($poster->id, (int) $session->fresh()->posted_by_id);
    }

    public function test_counting_more_than_expected_adds_stock(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        $this->saveCounts($session, [$lineA->id => 110, $lineB->id => 50])->assertRedirect();
        $this->postCount($session)->assertRedirect();

        $this->assertSame(110, $this->qty($this->productA, $this->warehouse));

        $adjustment = StockAdjustment::where('movement_type', 'cycle_count')->sole();

        $this->assertSame('in', $adjustment->type);
        $this->assertSame(10, (int) $adjustment->quantity);
        $this->assertSame(100, (int) $adjustment->old_stock);
        $this->assertSame(110, (int) $adjustment->new_stock);
    }

    public function test_bin_counts_sync_the_allocation_and_the_branch_total(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse);
        $this->putaway($bin, $this->productA->id, 40);

        $session = $this->open($this->warehouse, 'bin', $bin->id);
        $line = $session->lines()->sole();

        $this->assertSame(40, (int) $line->system_qty);

        $this->saveCounts($session, [$line->id => 38])->assertRedirect();
        $this->postCount($session)->assertRedirect();

        $allocation = StockLocationAllocation::query()
            ->where('warehouse_location_id', $bin->id)
            ->where('product_id', $this->productA->id)
            ->sole();

        $this->assertSame(38, (int) $allocation->quantity);
        $this->assertSame(98, $this->qty($this->productA, $this->warehouse));

        $adjustment = StockAdjustment::where('movement_type', 'cycle_count')->sole();

        $this->assertSame('out', $adjustment->type);
        $this->assertSame(2, (int) $adjustment->quantity);
        $this->assertStringContainsString('B-01', (string) $adjustment->notes);
    }

    public function test_a_bin_counted_down_to_zero_loses_its_allocation(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse);
        $this->putaway($bin, $this->productB->id, 20);

        $session = $this->open($this->warehouse, 'bin', $bin->id);
        $line = $session->lines()->sole();

        $this->saveCounts($session, [$line->id => 0])->assertRedirect();
        $this->postCount($session)->assertRedirect();

        $this->assertSame(0, StockLocationAllocation::query()
            ->where('warehouse_location_id', $bin->id)
            ->where('product_id', $this->productB->id)
            ->count());

        $this->assertSame(30, $this->qty($this->productB, $this->warehouse));
    }

    public function test_saving_needs_perform_and_posting_needs_post_permissions(): void
    {
        $session = $this->open($this->warehouse);
        $line = $session->lines()->orderBy('id')->firstOrFail();

        $counter = User::create([
            'name' => 'QA Count Clerk',
            'email' => 'qa.count.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $counter->givePermissionTo(['access-warehousing', 'access-cycle-counts', 'perform-cycle-counts']);

        $this->actingAs($counter)
            ->post('/warehousing/counts/'.$session->id.'/lines', [
                'lines' => [['id' => $line->id, 'counted_qty' => 90]],
            ])
            ->assertRedirect();

        $this->assertSame(90, (int) $line->fresh()->counted_qty);

        $this->actingAs($counter)
            ->post('/warehousing/counts/'.$session->id.'/post')
            ->assertForbidden();

        $this->assertSame(StockCountSession::STATUS_OPEN, $session->fresh()->status);
    }

    public function test_standard_pack_sheets_cannot_be_posted(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        $this->saveCounts($session, [$lineA->id => 95, $lineB->id => 50])->assertRedirect();

        $this->pack($this->warehouse, 'standard');

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/post')
            ->assertForbidden();

        $this->assertSame(StockCountSession::STATUS_OPEN, $session->fresh()->status);
        $this->assertSame(100, $this->qty($this->productA, $this->warehouse));
    }

    public function test_the_sheet_detail_is_blind_for_counters_and_open_for_posters(): void
    {
        $session = $this->open($this->warehouse);
        [$lineA, $lineB] = $session->lines()->orderBy('id')->get()->all();

        $this->saveCounts($session, [$lineA->id => 95, $lineB->id => null])->assertRedirect();

        $counter = User::create([
            'name' => 'QA Blind Clerk',
            'email' => 'qa.blind.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $counter->givePermissionTo(['access-warehousing', 'access-cycle-counts', 'perform-cycle-counts']);

        $this->actingAs($counter)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id.'&count='.$session->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countDetail.blind', true)
                ->where('countDetail.lines.0.counted_qty', 95)
                ->where('countDetail.lines.0.system_qty', null)
                ->where('countDetail.lines.0.current_qty', null)
                ->missing('countDetail.summary.variation')
                ->missing('countDetail.summary.drifted')
                ->where('countDetail.summary.blank', 1)
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id.'&count='.$session->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countDetail.blind', false)
                ->where('countDetail.lines.0.system_qty', 100)
                ->where('countDetail.lines.0.current_qty', 100)
                ->where('countDetail.lines.0.moved', false)
                ->where('countDetail.summary.variation', -5)
                ->where('countDetail.summary.drifted', 0)
            );
    }

    public function test_live_counts_list_open_sheets_and_history_lists_closed_ones(): void
    {
        $open = $this->open($this->warehouse);

        $cancelled = $this->open($this->warehouse);
        $this->post('/warehousing/counts/'.$cancelled->id.'/cancel')->assertRedirect();

        $posted = $this->open($this->warehouse);
        [$lineA, $lineB] = $posted->lines()->orderBy('id')->get()->all();
        $this->saveCounts($posted, [$lineA->id => 95, $lineB->id => 50])->assertRedirect();
        $this->postCount($posted)->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countSub', 'live')
                ->has('counts', 1)
                ->where('counts.0.reference', $open->reference)
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&sub=history&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countSub', 'history')
                ->has('counts', 2)
                ->where('counts.0.reference', $posted->reference)
                ->where('counts.0.status', StockCountSession::STATUS_POSTED)
                ->where('counts.0.posted_by', $this->admin->name)
                ->where('counts.1.reference', $cancelled->reference)
                ->where('counts.1.status', StockCountSession::STATUS_CANCELLED)
            );
    }

    public function test_unknown_count_sub_tabs_fall_back_to_live(): void
    {
        $this->open($this->warehouse);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&sub=bogus&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('countSub', 'live')
                ->has('counts', 1)
            );
    }

    public function test_the_count_summary_describes_the_branch_in_both_sub_tabs(): void
    {
        $open = $this->open($this->warehouse);
        $this->saveCounts($open, [$open->lines()->orderBy('id')->value('id') => 100])
            ->assertRedirect();

        $cancelled = $this->open($this->warehouse);
        $this->post('/warehousing/counts/'.$cancelled->id.'/cancel')->assertRedirect();

        $posted = $this->open($this->warehouse);
        [$lineA, $lineB] = $posted->lines()->orderBy('id')->get()->all();
        $this->saveCounts($posted, [$lineA->id => 95, $lineB->id => 50])->assertRedirect();
        $this->postCount($posted)->assertRedirect();

        $openLines = $open->lines()->count();

        foreach (['live', 'history'] as $sub) {
            $this->actingAs($this->admin)
                ->get('/warehousing?tab=counts&sub='.$sub.'&branch='.$this->warehouse->id)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->where('countSub', $sub)
                    ->where('countSummary.open', 1)
                    ->where('countSummary.awaiting', $openLines - 1)
                    ->where('countSummary.closed', 2)
                    ->whereNot('countSummary.last_posted', null)
                );
        }
    }
}
