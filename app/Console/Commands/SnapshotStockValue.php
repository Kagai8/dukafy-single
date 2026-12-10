<?php

namespace App\Console\Commands;

use App\Models\StockValueSnapshot;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class SnapshotStockValue extends Command
{
    protected $signature = 'reports:snapshot-stock {--date= : Snapshot date (Y-m-d), defaults to today}';

    protected $description = 'Record the stock quantity and value per branch for reporting trends';

    public function handle(): int
    {
        $date = $this->option('date')
            ? Carbon::parse($this->option('date'))->toDateString()
            : now()->toDateString();

        $rows = DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->groupBy('stocks.branch_id')
            ->selectRaw('stocks.branch_id, COALESCE(SUM(stocks.current_stock), 0) as total_quantity')
            ->selectRaw('COALESCE(SUM(stocks.current_stock * COALESCE(products.buying_price, 0)), 0) as total_value')
            ->get();

        foreach ($rows as $row) {
            StockValueSnapshot::updateOrCreate(
                ['snapshot_date' => $date, 'branch_id' => $row->branch_id],
                [
                    'total_quantity' => $row->total_quantity,
                    'total_value' => $row->total_value,
                ]
            );
        }

        $this->info("Stock value snapshot recorded for {$date} across {$rows->count()} branches.");

        return self::SUCCESS;
    }
}
