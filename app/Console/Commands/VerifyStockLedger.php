<?php

namespace App\Console\Commands;

use App\Models\Stock;
use App\Support\Quantity;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class VerifyStockLedger extends Command
{
    protected $signature = 'stock:verify';

    protected $description = 'Check that every stocks row equals the sum of its stock ledger movements';

    public function handle(): int
    {
        $ledger = DB::table('stock_adjustments')
            ->selectRaw('product_id, SUM(new_stock - old_stock) as delta')
            ->groupBy('product_id')
            ->get()
            ->keyBy('product_id');

        $stocks = Stock::withoutGlobalScopes()
            ->with(['product:id,name,sku'])
            ->get();

        $mismatches = 0;

        foreach ($stocks as $stock) {
            $expected = Quantity::normalize($ledger->get($stock->product_id)?->delta ?? 0);
            $actual = Quantity::normalize($stock->current_stock);

            if (Quantity::isZero($expected - $actual)) {
                continue;
            }

            $mismatches++;

            $this->warn(sprintf(
                '%s: on hand %s, ledger %s (variance %s)',
                $stock->product?->sku ?? "#{$stock->product_id}",
                Quantity::format($actual),
                Quantity::format($expected),
                Quantity::format($actual - $expected),
            ));
        }

        if ($mismatches === 0) {
            $this->info("Ledger matches all {$stocks->count()} stock rows.");

            return self::SUCCESS;
        }

        $this->error("{$mismatches} stock row(s) do not match the ledger.");

        return self::FAILURE;
    }
}
