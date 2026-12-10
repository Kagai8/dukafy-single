<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\StockTransfer;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 11.13d — Dispatch is split like Inbound: a live Dispatch centre
 * for work still to go out, and a read-only Dispatch history of finished
 * loads kept as evidence.
 */
class DispatchRegisterTest extends QaTestCase
{
    protected function pack(Branch $branch): Branch
    {
        $branch->update([
            'warehouse_pack' => 'standard',
            'warehouse_features' => Branch::warehousePackFeatures('standard'),
        ]);

        return $branch->fresh();
    }

    protected function transfer(string $status, array $attributes = []): StockTransfer
    {
        $approved = in_array($status, ['accepted', 'sent', 'received'], true);

        return StockTransfer::withoutGlobalScopes()->create(array_merge([
            'source_branch_id' => $this->warehouse->id,
            'destination_branch_id' => $this->branch->id,
            'status' => $status,
            'transfer_date' => now()->toDateString(),
            'reference' => 'TR-QA-'.Str::upper(Str::random(6)),
            'user_id' => $this->admin->id,
            'approved_status' => $approved ? 'approved' : 'pending',
            'approved_by_id' => $approved ? $this->admin->id : null,
            'approved_at' => $approved ? now() : null,
        ], $attributes));
    }

    public function test_centre_lists_only_live_loads_queue_first(): void
    {
        $this->pack($this->warehouse);

        $this->transfer('received', ['delivery_time' => now()->subDays(10)->toDateString()]);
        $onTheRoad = $this->transfer('sent', ['delivery_time' => now()->toDateString()]);
        $accepted = $this->transfer('accepted');
        $draft = $this->transfer('draft', [
            'approved_status' => 'pending',
            'approved_by_id' => null,
            'approved_at' => null,
        ]);
        $this->transfer('denied', ['delivery_time' => now()->subDay()->toDateString()]);
        $this->transfer('cancelled', ['delivery_time' => now()->subDays(2)->toDateString()]);
        $oldSent = $this->transfer('sent', [
            'delivery_time' => now()->subMonths(3)->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.sub', 'center')
                ->where('dispatch.total', 4)
                ->where('dispatchCounts.all', 4)
                ->where('dispatchCounts.waiting', 1)
                ->where('dispatchCounts.ready', 1)
                ->where('dispatchCounts.road', 2)
                // Finished loads live in history, not here.
                ->where('dispatchHistory', null)
                // On the road first, oldest scheduled first.
                ->where('dispatch.data.0.id', $oldSent->id)
                ->where('dispatch.data.0.bucket', 'road')
                ->where('dispatch.data.1.id', $onTheRoad->id)
                ->where('dispatch.data.2.id', $accepted->id)
                ->where('dispatch.data.2.bucket', 'ready')
                ->where('dispatch.data.3.id', $draft->id)
                ->where('dispatch.data.3.bucket', 'waiting')
            );
    }

    public function test_centre_bucket_chips_filter_server_side_while_counts_stay_whole(): void
    {
        $this->pack($this->warehouse);

        $this->transfer('sent', ['delivery_time' => now()->toDateString()]);
        $accepted = $this->transfer('accepted');
        $this->transfer('draft', [
            'approved_status' => 'pending',
            'approved_by_id' => null,
            'approved_at' => null,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id.'&status=ready')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.status', 'ready')
                ->where('dispatch.total', 1)
                ->where('dispatch.data.0.id', $accepted->id)
                ->where('dispatchCounts.all', 3)
                ->where('dispatchCounts.ready', 1)
            );

        // A history bucket does not narrow the centre; it is ignored.
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id.'&status=delivered')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.status', null)
                ->where('dispatch.total', 3)
            );
    }

    public function test_centre_stats_report_the_live_queue_and_finished_loads_last_month(): void
    {
        $this->pack($this->warehouse);

        $this->transfer('accepted');
        $this->transfer('draft', [
            'approved_status' => 'pending',
            'approved_by_id' => null,
            'approved_at' => null,
        ]);
        $this->transfer('sent', ['delivery_time' => now()->subDays(3)->toDateString()]);
        $this->transfer('received', ['delivery_time' => now()->subDays(5)->toDateString()]);
        $this->transfer('received', ['delivery_time' => now()->subDays(40)->toDateString()]);
        $this->transfer('cancelled', ['delivery_time' => now()->subDays(6)->toDateString()]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dispatchStats.queue', 2)
                ->where('dispatchStats.ready', 1)
                ->where('dispatchStats.road', 1)
                ->where('dispatchStats.overdue', 1)
                ->where('dispatchStats.completed', 2)
            );

        $today = now()->toDateString();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id."&date_from={$today}&date_to={$today}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dispatchStats.queue', 2)
                ->where('dispatchStats.road', 0)
                ->where('dispatchStats.overdue', 0)
                ->where('dispatchCounts.road', 0)
            );
    }

    public function test_history_lists_finished_loads_newest_first_with_its_own_counts(): void
    {
        $this->pack($this->warehouse);

        $delivered = $this->transfer('received', [
            'delivery_time' => now()->toDateString(),
            'received_at' => now(),
            'delivery_type' => 'external',
            'carrier_name' => 'QA Boda',
            'delivery_cost' => 300,
            'delivery_cost_paid' => true,
        ]);
        $denied = $this->transfer('denied', [
            'delivery_time' => now()->subDays(3)->toDateString(),
        ]);
        $cancelled = $this->transfer('cancelled', [
            'delivery_time' => now()->subDays(5)->toDateString(),
        ]);
        // Still live: belongs to the centre, never to history.
        $this->transfer('sent', ['delivery_time' => now()->toDateString()]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=history&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.sub', 'history')
                ->where('dispatch', null)
                ->where('dispatchHistory.total', 3)
                ->where('dispatchHistoryCounts.all', 3)
                ->where('dispatchHistoryCounts.delivered', 1)
                ->where('dispatchHistoryCounts.closed', 2)
                ->where('dispatchHistoryStats.delivered', 1)
                ->where('dispatchHistoryStats.closed', 2)
                ->where('dispatchHistoryStats.loads', 3)
                ->where('dispatchHistoryStats.spend', 300)
                // Evidence only: no operator payload to send anything again.
                ->where('operator', null)
                ->where('dispatchHistory.data.0.id', $delivered->id)
                ->where('dispatchHistory.data.0.bucket', 'delivered')
                ->where('dispatchHistory.data.1.id', $denied->id)
                ->where('dispatchHistory.data.1.bucket', 'closed')
                ->where('dispatchHistory.data.2.id', $cancelled->id)
            );
    }

    public function test_history_chips_and_window_narrow_the_evidence_list(): void
    {
        $this->pack($this->warehouse);

        $delivered = $this->transfer('received', ['delivery_time' => now()->toDateString()]);
        $this->transfer('denied', ['delivery_time' => now()->subDays(3)->toDateString()]);
        $this->transfer('cancelled', ['delivery_time' => now()->subDays(5)->toDateString()]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=history&branch='.$this->warehouse->id.'&status=delivered')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.status', 'delivered')
                ->where('dispatchHistory.total', 1)
                ->where('dispatchHistory.data.0.id', $delivered->id)
                ->where('dispatchHistoryCounts.all', 3)
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=history&branch='.$this->warehouse->id.'&status=closed')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.status', 'closed')
                ->where('dispatchHistory.total', 2)
            );

        // A centre bucket does not narrow history; it is ignored.
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=history&branch='.$this->warehouse->id.'&status=road')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.status', null)
                ->where('dispatchHistory.total', 3)
            );

        $today = now()->toDateString();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=history&branch='.$this->warehouse->id."&date_from={$today}&date_to={$today}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.date_from', $today)
                ->where('dispatchHistory.total', 1)
                ->where('dispatchHistory.data.0.id', $delivered->id)
            );
    }

    public function test_an_unknown_sub_falls_back_to_the_centre(): void
    {
        $this->pack($this->warehouse);

        $this->transfer('accepted');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&sub=bogus&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.sub', 'center')
                ->where('dispatch.total', 1)
                ->where('dispatchHistory', null)
            );
    }
}
