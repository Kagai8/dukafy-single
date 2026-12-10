<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\User;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the Inbound board's Transfers sub-tab (Phase 11.13b) — the destination
 * registry, receipt from the warehouse board, and the putaway prompt.
 */
class InboundTransfersTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function transfer(Branch $source, Branch $destination, string $status, array $attributes = []): StockTransfer
    {
        $approved = in_array($status, ['accepted', 'sent', 'received'], true);

        $transfer = StockTransfer::create(array_merge([
            'source_branch_id' => $source->id,
            'destination_branch_id' => $destination->id,
            'status' => $status,
            'transfer_date' => now()->toDateString(),
            'reference' => 'TR-QA-'.Str::upper(Str::random(6)),
            'user_id' => $this->admin->id,
            'approved_status' => $approved ? 'approved' : 'pending',
            'approved_by_id' => $approved ? $this->admin->id : null,
            'approved_at' => $approved ? now() : null,
        ], $attributes));

        StockTransferItem::create([
            'stock_transfer_id' => $transfer->id,
            'product_id' => $this->productA->id,
            'quantity' => 4,
        ]);

        return $transfer;
    }

    protected function branchUser(Branch $branch, string $permission = 'access-warehousing'): User
    {
        $user = User::create([
            'name' => 'QA Warehouse Clerk',
            'email' => 'qa.clerk.'.Str::lower(Str::random(6)).'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $branch->id,
        ]);

        $user->givePermissionTo($permission);

        return $user;
    }

    public function test_register_buckets_incoming_transfers_and_retains_closed_ones(): void
    {
        $this->pack($this->warehouse);
        $this->pack($this->branch);

        $this->transfer($this->branch, $this->warehouse, 'accepted');
        $sent = $this->transfer($this->branch, $this->warehouse, 'sent');
        $this->transfer($this->branch, $this->warehouse, 'received', [
            'received_at' => now(),
            'received_by_id' => $this->admin->id,
        ]);
        $denied = $this->transfer($this->branch, $this->warehouse, 'denied');

        $this->transfer($this->branch, $this->warehouse, 'draft');
        $this->transfer($this->warehouse, $this->branch, 'sent');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=transfers&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.sub', 'transfers')
                ->has('transfers.data', 4)
                ->where('inboundCounts.all', 4)
                ->where('inboundCounts.expected', 1)
                ->where('inboundCounts.inbound', 1)
                ->where('inboundCounts.received', 1)
                ->where('inboundCounts.denied', 1)
                ->where('inboundStats.units', 4)
                ->where('transfers.data.0.id', $sent->id)
                ->where('transfers.data.0.bucket', 'inbound')
                ->where('transfers.data.0.source', $this->branch->name)
                ->where('transfers.data.1.bucket', 'expected')
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&sub=transfers&branch='.$this->warehouse->id.'&status=denied')
            ->assertInertia(fn (Assert $page) => $page
                ->has('transfers.data', 1)
                ->where('transfers.data.0.id', $denied->id)
            );
    }

    public function test_destination_warehouse_user_receives_and_posts_the_ledger(): void
    {
        $this->pack($this->warehouse);

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
        ]);
        $before = $this->qty($this->productA, $this->warehouse);

        $clerk = $this->branchUser($this->warehouse);

        $this->actingAs($clerk)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertRedirect()
            ->assertSessionHas('success');

        $transfer->refresh();

        $this->assertSame('received', $transfer->status);
        $this->assertSame($clerk->id, $transfer->received_by_id);
        $this->assertNotNull($transfer->received_at);
        $this->assertSame($before + 4, $this->qty($this->productA, $this->warehouse));
    }

    public function test_users_outside_the_destination_branch_cannot_receive(): void
    {
        $this->pack($this->warehouse);
        $this->pack($this->branch);

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
        ]);

        $outsider = $this->branchUser($this->branch);

        $this->actingAs($outsider)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertForbidden();

        $this->assertSame('sent', $transfer->fresh()->status);
    }

    public function test_receipt_needs_warehousing_access(): void
    {
        $this->pack($this->warehouse);

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
        ]);

        $plain = User::create([
            'name' => 'QA No Access',
            'email' => 'qa.noaccess@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        $this->actingAs($plain)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertForbidden();

        $this->assertSame('sent', $transfer->fresh()->status);
    }

    public function test_only_dispatched_and_approved_transfers_are_received(): void
    {
        $this->pack($this->warehouse);

        $expected = $this->transfer($this->branch, $this->warehouse, 'accepted');
        $unapproved = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'approved_status' => 'pending',
        ]);

        $this->actingAs($this->admin)
            ->post(route('warehousing.transfers.receive', $expected))
            ->assertSessionHas('error');

        $this->actingAs($this->admin)
            ->post(route('warehousing.transfers.receive', $unapproved))
            ->assertSessionHas('error');

        $this->assertSame('accepted', $expected->fresh()->status);
        $this->assertSame('sent', $unapproved->fresh()->status);
    }

    public function test_receipt_prompts_putaway_when_the_destination_runs_bins(): void
    {
        $this->pack($this->warehouse);

        $bin = WarehouseLocation::create([
            'branch_id' => $this->warehouse->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => 'B-01',
            'capacity' => 40,
        ]);

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertSessionHas('putaway');

        $payload = session('putaway');

        $this->assertSame($this->warehouse->id, $payload['branch_id']);
        $this->assertSame($this->productA->id, $payload['items'][0]['product_id']);
        $this->assertSame(4.0, $payload['items'][0]['quantity']);
        $this->assertSame($bin->id, $payload['bins'][0]['id']);
        $this->assertSame(40, $payload['bins'][0]['free']);
    }

    public function test_receipt_without_bins_skips_the_putaway_prompt(): void
    {
        $this->pack($this->warehouse, 'standard');

        $transfer = $this->transfer($this->branch, $this->warehouse, 'sent', [
            'delivery_time' => now()->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->post(route('warehousing.transfers.receive', $transfer))
            ->assertSessionMissing('putaway');
    }
}
