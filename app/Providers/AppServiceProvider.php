<?php

namespace App\Providers;

use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // 🟢 FIX: Force HTTPS on Render (Production)
        if ($this->app->environment('production')) {
            URL::forceScheme('https');
        }
        // 🟢 Register the Friendly Names
        Relation::morphMap([
            // What is being paid?
            'invoice' => 'App\Models\Invoice',
            'debt' => 'App\Models\CustomerDebt',
            // 'pos_sale' => 'App\Models\PosSale', // Future proofing

            // How is it paid? (The Methods)
            'manual' => 'App\Models\ManualTransaction',
            'mpesa_auto' => 'App\Models\MpesaTransaction',
            'card' => 'App\Models\CardTransaction',
            'credit' => 'App\Models\CreditTransaction',

            // Warehouse tasks point at the work they belong to.
            'purchase_order' => 'App\Models\PurchaseOrder',
            'stock_transfer' => 'App\Models\StockTransfer',
            'stock_count_session' => 'App\Models\StockCountSession',
        ]);
    }
}
