<?php

namespace App\Console\Commands;

use App\Models\StockValueSnapshot;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class SnapshotStockValue extends Command
{
    protected $signature = 'reports:snapshot-stock {--date= : Snapshot date (Y-m-d), defaults to today}';

    protected $description = 'Record the stock quantity and value for reporting trends';

    public function handle(): int
    {
        $date = $this->option('date')
            ? Carbon::parse($this->option('date'))->toDateString()
            : now()->toDateString();

        $row = DB::table('stocks')
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->selectRaw('COALESCE(SUM(stocks.current_stock), 0) as total_quantity')
            ->selectRaw('COALESCE(SUM(stocks.current_stock * COALESCE(products.buying_price, 0)), 0) as total_value')
            ->first();

        StockValueSnapshot::updateOrCreate(
            ['snapshot_date' => $date],
            [
                'total_quantity' => $row->total_quantity,
                'total_value' => $row->total_value,
            ]
        );

        $this->info("Stock value snapshot recorded for {$date}.");

        return self::SUCCESS;
    }
}
