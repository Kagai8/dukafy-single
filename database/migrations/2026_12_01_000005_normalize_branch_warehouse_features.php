<?php

use App\Models\Branch;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 14b: putaway and bin capacity folded into the bins key, and barcode
 * scanning left out until the Products module ships. Recompute every stored
 * feature map from its pack so no branch carries dead keys.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('branches')->select('id', 'warehouse_pack')->get() as $branch) {
            if (! in_array($branch->warehouse_pack, Branch::PRESET_PACKS, true)) {
                continue;
            }

            DB::table('branches')->where('id', $branch->id)->update([
                'warehouse_features' => json_encode(
                    Branch::warehousePackFeatures($branch->warehouse_pack ?? Branch::WAREHOUSE_PACK_NONE)
                ),
            ]);
        }
    }

    public function down(): void
    {
        // The retired keys were never gated; nothing to restore.
    }
};
