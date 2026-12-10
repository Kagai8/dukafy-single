<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\StockLocationAllocation;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\User;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * QA: pick & pack for outbound dispatch — the pick list built from bin
 * allocations, the strict confirmation, the packing checklist, and the
 * send gate on branches that run bins. Nothing here moves stock except the
 * existing send step.
 */
class DispatchPickPackTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function transfer(Branch $source, int $quantity = 4, string $status = 'accepted'): StockTransfer
    {
        $transfer = StockTransfer::create([
            'source_branch_id' => $source->id,
            'destination_branch_id' => $this->branch->id,
            'status' => $status,
            'transfer_date' => now()->toDateString(),
            'reference' => 'TR-QA-'.Str::upper(Str::random(6)),
            'user_id' => $this->admin->id,
            'approved_status' => 'approved',
            'approved_by_id' => $this->admin->id,
            'approved_at' => now(),
        ]);

        StockTransferItem::create([
            'stock_transfer_id' => $transfer->id,
            'product_id' => $this->productA->id,
            'quantity' => $quantity,
        ]);

        return $transfer;
    }

    protected function bin(Branch $branch, string $code): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
        ]);
    }

    protected function allocate(Branch $branch, WarehouseLocation $bin, int $quantity): StockLocationAllocation
    {
        return StockLocationAllocation::create([
            'branch_id' => $branch->id,
            'warehouse_location_id' => $bin->id,
            'product_id' => $this->productA->id,
            'quantity' => $quantity,
        ]);
    }

    protected function sendPayload(): array
    {
        return [
            'delivery_type' => 'external',
            'carrier_name' => 'QA Carrier',
            'delivery_time' => now()->toDateString(),
        ];
    }

    public function test_pick_list_follows_bin_allocations_oldest_first_with_an_unassigned_shortfall(): void
    {
        $this->pack($this->warehouse);

        $old = $this->bin($this->warehouse, 'A-OLD');
        $new = $this->bin($this->warehouse, 'A-NEW');

        $this->allocate($this->warehouse, $old, 3);
        $this->allocate($this->warehouse, $new, 5);

        $transfer = $this->transfer($this->warehouse, 10);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $transfer))
            ->assertRedirect()
            ->assertSessionHas('flash.success');

        $lines = $transfer->pickLines()->orderBy('id')->get();

        $this->assertCount(3, $lines);
        $this->assertSame('A-OLD', $lines[0]->location_label);
        $this->assertSame(3.0, $lines[0]->quantity);
        $this->assertSame('A-NEW', $lines[1]->location_label);
        $this->assertSame(5.0, $lines[1]->quantity);
        $this->assertNull($lines[2]->warehouse_location_id);
        $this->assertSame('Unassigned stock', $lines[2]->location_label);
        $this->assertSame(2.0, $lines[2]->quantity);
        $this->assertNull($lines[0]->picked_quantity);
        $this->assertNull($transfer->fresh()->picked_at);
    }

    public function test_pick_and_pack_needs_the_permission_and_a_binned_branch(): void
    {
        $transfer = $this->transfer($this->warehouse);

        // Branch runs no warehouse pack at all.
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $transfer))
            ->assertForbidden();

        $this->pack($this->warehouse, 'standard');

        $clerk = User::create([
            'name' => 'QA Plain Clerk',
            'email' => 'qa.plain.'.Str::lower(Str::random(6)).'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $clerk->givePermissionTo('access-warehousing');

        $this->actingAs($clerk)
            ->post(route('warehousing.dispatch.pick', $transfer))
            ->assertForbidden();

        $this->pack($this->warehouse);

        $this->actingAs($clerk)
            ->post(route('warehousing.dispatch.pick', $transfer))
            ->assertForbidden();
    }

    public function test_confirm_refuses_short_and_over_picks_then_records_the_collection(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'A-01');
        $this->allocate($this->warehouse, $bin, 4);

        $transfer = $this->transfer($this->warehouse, 4);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $transfer));

        $line = $transfer->pickLines()->firstOrFail();

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $transfer), [
                'lines' => [['id' => $line->id, 'picked_quantity' => 3]],
            ])
            ->assertSessionHasErrors('lines');

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $transfer), [
                'lines' => [['id' => $line->id, 'picked_quantity' => 5]],
            ])
            ->assertSessionHasErrors('lines');

        $this->assertNull($transfer->fresh()->picked_at);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $transfer), [
                'lines' => [['id' => $line->id, 'picked_quantity' => 4]],
            ])
            ->assertSessionHas('flash.success');

        $transfer->refresh();

        $this->assertNotNull($transfer->picked_at);
        $this->assertSame($this->admin->id, $transfer->picked_by_id);
        $this->assertSame(4, (int) $transfer->pickLines()->firstOrFail()->picked_quantity);
    }

    public function test_pack_needs_confirmed_picks_and_a_sealed_package(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'A-01');
        $this->allocate($this->warehouse, $bin, 4);

        $transfer = $this->transfer($this->warehouse, 4);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pack', $transfer), [
                'boxes' => 1,
                'sealed' => true,
            ])
            ->assertSessionHasErrors('pack');

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $transfer));
        $line = $transfer->pickLines()->firstOrFail();
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $transfer), [
                'lines' => [['id' => $line->id, 'picked_quantity' => 4]],
            ]);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pack', $transfer), [
                'boxes' => 2,
                'sealed' => false,
            ])
            ->assertSessionHasErrors('sealed');

        $this->assertNull($transfer->fresh()->packed_at);

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pack', $transfer), [
                'boxes' => 2,
                'sealed' => true,
                'notes' => 'Fragile items wrapped.',
            ])
            ->assertSessionHas('flash.success');

        $transfer->refresh();

        $this->assertNotNull($transfer->packed_at);
        $this->assertSame($this->admin->id, $transfer->packed_by_id);
        $this->assertSame(2, (int) $transfer->pack_boxes);
        $this->assertTrue((bool) $transfer->pack_sealed);
        $this->assertSame('Fragile items wrapped.', $transfer->pack_notes);
    }

    public function test_send_is_blocked_until_the_load_is_picked_and_packed(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'A-01');
        $this->allocate($this->warehouse, $bin, 4);

        $transfer = $this->transfer($this->warehouse, 4);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), $this->sendPayload())
            ->assertSessionHas('flash.error');

        $this->assertSame('accepted', $transfer->fresh()->status);
        $this->assertSame(100, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $transfer));
        $line = $transfer->pickLines()->firstOrFail();
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $transfer), [
                'lines' => [['id' => $line->id, 'picked_quantity' => 4]],
            ]);
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pack', $transfer), [
                'boxes' => 1,
                'sealed' => true,
            ]);

        // Picked but not packed is still refused.
        $halfDone = $this->transfer($this->warehouse, 4);
        $halfBin = $this->bin($this->warehouse, 'A-02');
        $this->allocate($this->warehouse, $halfBin, 4);
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick', $halfDone));
        $halfLine = $halfDone->pickLines()->firstOrFail();
        $this->actingAs($this->admin)
            ->post(route('warehousing.dispatch.pick.confirm', $halfDone), [
                'lines' => [['id' => $halfLine->id, 'picked_quantity' => 4]],
            ]);
        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $halfDone), $this->sendPayload())
            ->assertSessionHas('flash.error');
        $this->assertSame('accepted', $halfDone->fresh()->status);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), $this->sendPayload())
            ->assertSessionMissing('flash.error');

        $this->assertSame('sent', $transfer->fresh()->status);
        $this->assertSame(96, $this->qty($this->productA, $this->warehouse));
    }

    public function test_branches_without_bins_send_without_pick_and_pack(): void
    {
        $this->pack($this->warehouse, 'standard');

        $transfer = $this->transfer($this->warehouse, 4);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), $this->sendPayload())
            ->assertSessionMissing('flash.error');

        $this->assertSame('sent', $transfer->fresh()->status);
        $this->assertSame(96, $this->qty($this->productA, $this->warehouse));
    }
}
