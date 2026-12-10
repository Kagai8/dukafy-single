<?php

namespace App\Console\Commands;

use App\Models\Discount;
use Illuminate\Console\Command;

class ExpireDiscounts extends Command
{
    protected $signature = 'discounts:expire';

    protected $description = 'Mark approved offers whose end date has passed as expired';

    public function handle(): int
    {
        $count = Discount::expireStale();

        $this->info("Expired {$count} offer(s).");

        return self::SUCCESS;
    }
}
