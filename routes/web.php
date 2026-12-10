<?php

use App\Http\Controllers\AdjustmentReasonController;
use App\Http\Controllers\Auth\AuthenticatedSessionController;
// Controllers
use App\Http\Controllers\BranchController;
use App\Http\Controllers\BranchPaymentSettingController;
use App\Http\Controllers\BrandController;
use App\Http\Controllers\CategoryController;
use App\Http\Controllers\CompanySettingController;
use App\Http\Controllers\CustomerController;
use App\Http\Controllers\CustomerReturnController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DebtController;
use App\Http\Controllers\DiscountController;
use App\Http\Controllers\DispatchPickPackController;
use App\Http\Controllers\DockController;
use App\Http\Controllers\DrawerController;
use App\Http\Controllers\EcrTerminalController;
use App\Http\Controllers\ExpenseController;
use App\Http\Controllers\FinancialReportController;
use App\Http\Controllers\FleetController;
use App\Http\Controllers\GlobalSearchController;
use App\Http\Controllers\InvoiceController;
use App\Http\Controllers\MpesaController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\PaymentToCustomerController;
use App\Http\Controllers\PermissionController;
use App\Http\Controllers\PesapalController;
use App\Http\Controllers\PosController;
use App\Http\Controllers\PosSessionController;
use App\Http\Controllers\ProductController;
use App\Http\Controllers\PurchaseOrderController;
use App\Http\Controllers\PurchaseOrderItemController;
use App\Http\Controllers\QuotationController;
use App\Http\Controllers\ReportsController;
use App\Http\Controllers\RoleController;
use App\Http\Controllers\SaleController;
use App\Http\Controllers\SaleItemController;
use App\Http\Controllers\StockAdjustmentController;
use App\Http\Controllers\StockAdjustmentRequestController;
use App\Http\Controllers\StockController;
use App\Http\Controllers\StockCountController;
use App\Http\Controllers\StockTransferController;
use App\Http\Controllers\StockTransferItemController;
use App\Http\Controllers\SupplierController;
use App\Http\Controllers\SupplierDeliveryScheduleController;
use App\Http\Controllers\SupplierReturnController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\ValuationReportController;
use App\Http\Controllers\WarehouseController;
use App\Http\Controllers\WarehouseLocationController;
use App\Http\Controllers\WarehouseTaskController;
use App\Http\Controllers\WarrantyController;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public & Guest Routes
|--------------------------------------------------------------------------
*/

Route::get('/', function () {
    return Auth::check() ? to_route('dashboard') : to_route('login');
})->name('home');

Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthenticatedSessionController::class, 'create'])->name('login');
});

// MPESA Callback (public; the token identifies the branch setting). The legacy
// path stays for callbacks registered before per-setting tokens existed.
Route::post('/mpesa/callback/{token}', [MpesaController::class, 'callback']);
Route::post('/mpesa/callback', [MpesaController::class, 'callback']);

// Pesapal card: the customer's browser returns here after paying, and Pesapal
// may also send an IPN. Both URLs carry the branch setting token.
Route::get('/card/pesapal/return/{token}', [PesapalController::class, 'returnPage']);
Route::match(['get', 'post'], '/card/pesapal/ipn/{token}', [PesapalController::class, 'ipn']);

/*
|--------------------------------------------------------------------------
| Authenticated Routes
|--------------------------------------------------------------------------
*/
Route::middleware(['auth', 'verified'])->group(function () {

    // --- Dashboard ---
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    // --- GLOBAL SEARCH (command palette) ---
    Route::get('/search', [GlobalSearchController::class, 'index'])->name('global-search');

    // =========================================================================
    // 1. MASTER DATA
    // =========================================================================

    // --- BRANDS ---
    Route::middleware(['permission:access-brands'])->group(function () {
        Route::get('/brands/download-template', [BrandController::class, 'downloadTemplate'])->name('brands.download-template');
        Route::post('/brands/import', [BrandController::class, 'import'])->name('brands.import');
        Route::post('/brands/bulk-delete', [BrandController::class, 'bulkDelete'])->name('brands.bulk-delete');
        Route::get('/brands/bulk-export-pdf', [BrandController::class, 'bulkExportPDF'])->name('brands.bulk-export-pdf');
        Route::get('/brands/bulk-export-excel', [BrandController::class, 'bulkExportExcel'])->name('brands.bulk-export-excel');
        Route::get('/brands/{brand}/export-pdf', [BrandController::class, 'exportSinglePdf'])->name('brands.export.pdf.single');
        Route::get('/brands/{brand}/export-excel', [BrandController::class, 'exportSingleExcel'])->name('brands.export.excel.single');
        // The UI edits brands in a modal; there is no separate edit screen.
        Route::resource('brands', BrandController::class)->except(['edit']);
    });

    // --- CATEGORIES ---
    Route::middleware(['permission:access-categories'])->group(function () {
        Route::get('/categories/download-template', [CategoryController::class, 'downloadTemplate'])->name('categories.download-template');
        Route::post('/categories/import', [CategoryController::class, 'import'])->name('categories.import');
        Route::post('/categories/bulk-delete', [CategoryController::class, 'bulkDelete'])->name('categories.bulk-delete');
        Route::get('/categories/bulk-export-pdf', [CategoryController::class, 'bulkExportPDF'])->name('categories.bulk-export-pdf');
        Route::get('/categories/bulk-export-excel', [CategoryController::class, 'bulkExportExcel'])->name('categories.bulk-export-excel');
        Route::get('/categories/{category}/export-pdf', [CategoryController::class, 'exportSinglePdf'])->name('categories.export.pdf.single');
        Route::get('/categories/{category}/export-excel', [CategoryController::class, 'exportSingleExcel'])->name('categories.export.excel.single');
        Route::resource('categories', CategoryController::class);
    });

    // --- UNITS: no standalone screens; units live inside the product wizard.

    // --- PRODUCTS ---
    Route::middleware(['permission:access-products'])->group(function () {
        Route::get('/products/download-template', [ProductController::class, 'downloadTemplate'])->name('products.download-template');
        Route::post('/products/import', [ProductController::class, 'import'])->name('products.import');
        Route::post('/products/bulk-delete', [ProductController::class, 'bulkDelete'])->name('products.bulk-delete');
        Route::get('/products/bulk-export-pdf', [ProductController::class, 'bulkExportPDF'])->name('products.bulk-export-pdf');
        Route::get('/products/bulk-export-excel', [ProductController::class, 'bulkExportExcel'])->name('products.bulk-export-excel');
        Route::post('/products/generate-barcode', [ProductController::class, 'generateBarcode'])
            ->middleware('permission:create-product|edit-product')
            ->name('products.barcode.generate');
        Route::post('/products/generate-barcodes', [ProductController::class, 'generateBarcodes'])
            ->middleware('permission:edit-product')
            ->name('products.barcodes.generate');
        Route::get('/products/labels', [ProductController::class, 'labels'])
            ->middleware('permission:view-product')
            ->name('products.labels');
        Route::get('/products/scale-labels', [ProductController::class, 'scaleLabels'])
            ->middleware('permission:view-product')
            ->name('products.scale-labels');
        Route::get('/products/plu-export', [ProductController::class, 'pluExport'])
            ->middleware('permission:view-product')
            ->name('products.plu-export');
        Route::get('/products/{product}/export-pdf', [ProductController::class, 'exportSinglePdf'])->name('products.export.pdf.single');
        Route::get('/products/{product}/export-excel', [ProductController::class, 'exportSingleExcel'])->name('products.export.excel.single');
        Route::get('/products/{product}/serials', [ProductController::class, 'serials'])
            ->middleware('permission:view-product|edit-product')
            ->name('products.serials.index');
        Route::post('/products/{product}/serials', [ProductController::class, 'storeSerials'])
            ->middleware('permission:edit-product')
            ->name('products.serials.store');
        Route::middleware('module:services')->group(function () {
            Route::get('/services', [ProductController::class, 'services'])->name('services.index');
        });
        Route::middleware('module:recipes')->group(function () {
            Route::get('/cafe', [ProductController::class, 'cafe'])->name('cafe.index');
            Route::get('/cafe/ingredients', [ProductController::class, 'ingredientStock'])->name('cafe.ingredients');
            Route::post('/cafe/ingredients', [ProductController::class, 'storeIngredient'])
                ->middleware('permission:create-product')
                ->name('cafe.ingredients.store');
            Route::get('/cafe/variance', [ProductController::class, 'variance'])->name('cafe.variance');
            Route::get('/cafe/prep-planner', [ProductController::class, 'prepPlanner'])->name('cafe.prep');
            Route::get('/recipes', [ProductController::class, 'recipes'])->name('recipes.index');
        });
        // The UI edits products in a modal; there is no separate create/show/edit screen.
        Route::resource('products', ProductController::class)->except(['create', 'show', 'edit']);
    });

    // --- DISCOUNTS AND OFFERS ---
    Route::middleware(['permission:access-discounts'])->group(function () {
        Route::get('/discounts', [DiscountController::class, 'index'])->name('discounts.index');
        Route::post('/discounts', [DiscountController::class, 'store'])
            ->middleware('permission:create-discount')
            ->name('discounts.store');
        Route::post('/discounts/{discount}/approve', [DiscountController::class, 'approve'])
            ->middleware('permission:approve-discount')
            ->name('discounts.approve');
        Route::post('/discounts/{discount}/reject', [DiscountController::class, 'reject'])
            ->middleware('permission:approve-discount')
            ->name('discounts.reject');
        Route::post('/discounts/{discount}/extend', [DiscountController::class, 'extend'])
            ->middleware('permission:approve-discount')
            ->name('discounts.extend');
        Route::post('/discounts/{discount}/cancel', [DiscountController::class, 'cancel'])
            ->middleware('permission:delete-discount')
            ->name('discounts.cancel');
    });

    // Temporary: bookmarks and printed links still point at /stores.
    Route::redirect('stores', 'branches');

    // --- BRANCHES ---
    Route::middleware(['permission:access-branches'])->group(function () {
        Route::get('/branches/download-template', [BranchController::class, 'downloadTemplate'])->name('branches.download-template');
        Route::post('/branches/import', [BranchController::class, 'import'])->name('branches.import');
        Route::post('/branches/bulk-delete', [BranchController::class, 'bulkDelete'])->name('branches.bulk-delete');
        Route::post('/branches/set-all-standard', [BranchController::class, 'setAllStandard'])->name('branches.set-all-standard');
        Route::get('/branches/bulk-export-pdf', [BranchController::class, 'bulkExportPDF'])->name('branches.bulk-export-pdf');
        Route::get('/branches/bulk-export-excel', [BranchController::class, 'bulkExportExcel'])->name('branches.bulk-export-excel');
        Route::get('/branches/{branch}/export-pdf', [BranchController::class, 'exportSinglePdf'])->name('branches.export.pdf.single');
        Route::get('/branches/{branch}/export-excel', [BranchController::class, 'exportSingleExcel'])->name('branches.export.excel.single');
        // The UI edits branches in a modal; there is no separate create/show/edit screen.
        Route::resource('branches', BranchController::class)->except(['create', 'show', 'edit']);
    });

    // --- SUPPLIERS ---
    Route::middleware(['permission:access-suppliers'])->group(function () {
        Route::get('/suppliers/download-template', [SupplierController::class, 'downloadTemplate'])->name('suppliers.download-template');
        Route::post('/suppliers/import', [SupplierController::class, 'import'])->name('suppliers.import');
        Route::post('/suppliers/bulk-delete', [SupplierController::class, 'bulkDelete'])->name('suppliers.bulk-delete');
        Route::get('/suppliers/bulk-export-pdf', [SupplierController::class, 'bulkExportPDF'])->name('suppliers.bulk-export-pdf');
        Route::get('/suppliers/bulk-export-excel', [SupplierController::class, 'bulkExportExcel'])->name('suppliers.bulk-export-excel');
        Route::get('/suppliers/{supplier}/export-pdf', [SupplierController::class, 'exportSinglePdf'])->name('suppliers.export.pdf.single');
        Route::get('/suppliers/{supplier}/export-excel', [SupplierController::class, 'exportSingleExcel'])->name('suppliers.export.excel.single');
        // The UI edits suppliers in a modal; there is no separate create/edit screen.
        Route::resource('suppliers', SupplierController::class)->except(['create', 'edit']);
    });

    // --- CUSTOMERS ---
    Route::middleware(['permission:access-customers'])->group(function () {
        Route::get('/customers/download-template', [CustomerController::class, 'downloadTemplate'])->name('customers.download-template');
        Route::post('/customers/import', [CustomerController::class, 'import'])->name('customers.import');
        Route::post('/customers/bulk-delete', [CustomerController::class, 'bulkDelete'])->name('customers.bulk-delete');
        Route::get('/customers/bulk-export-pdf', [CustomerController::class, 'bulkExportPDF'])->name('customers.bulk-export-pdf');
        Route::get('/customers/bulk-export-excel', [CustomerController::class, 'bulkExportExcel'])->name('customers.bulk-export-excel');
        Route::get('/customers/{customer}/export-pdf', [CustomerController::class, 'exportSinglePdf'])->name('customers.export.pdf.single');
        Route::get('/customers/{customer}/export-excel', [CustomerController::class, 'exportSingleExcel'])->name('customers.export.excel.single');
        // The UI edits customers in a modal; there is no separate create/show/edit screen.
        Route::resource('customers', CustomerController::class)->except(['create', 'show', 'edit']);
    });

    // =========================================================================
    // 2. INVENTORY MANAGEMENT
    // =========================================================================

    // --- GENERAL STOCK ---
    Route::middleware(['permission:access-general-stock'])->group(function () {
        Route::get('stocks/bulk-export/pdf', [StockController::class, 'bulkExportPDF'])->name('stocks.bulk-export.pdf');
        Route::get('stocks/bulk-export/excel', [StockController::class, 'bulkExportExcel'])->name('stocks.bulk-export.excel');
        Route::get('/stocks/{stock}/export-pdf', [StockController::class, 'exportSinglePdf'])->name('stocks.export.pdf.single');
        Route::get('/stocks/{stock}/export-excel', [StockController::class, 'exportSingleExcel'])->name('stocks.export.excel.single');
        Route::get('/stocks/{stock}/ledger', [StockController::class, 'ledger'])->name('stocks.ledger');
        // Stocks are created by goods-in entries and adjusted via stock-adjustments,
        // never edited directly, so only the listing and the reorder thresholds exist.
        Route::resource('stocks', StockController::class)->only(['index', 'update']);
    });

    // --- WAREHOUSING BOARD ---
    // Shared board for branches carrying a warehouse machinery pack; the
    // per-tab features are enforced in WarehouseController.
    Route::middleware(['permission:access-general-stock|access-stock-transfers|access-purchase-orders|access-supplier-returns|access-warehousing|access-cycle-counts|access-docks|access-tasks|book-dock-slots|manage-docks|manage-tasks|perform-tasks'])->group(function () {
        Route::get('warehousing/labels', [WarehouseController::class, 'labels'])->name('warehousing.labels');
        Route::get('warehousing', [WarehouseController::class, 'index'])->name('warehousing.index');
    });

    Route::middleware(['permission:access-warehousing|access-stock-transfers'])->group(function () {
        Route::post('warehousing/transfers/{stock_transfer}/receive', [WarehouseController::class, 'receiveTransfer'])->name('warehousing.transfers.receive');
    });

    Route::middleware(['permission:manage-warehouse-locations'])->group(function () {
        Route::post('warehousing/locations', [WarehouseLocationController::class, 'store'])->name('warehousing.locations.store');
        Route::put('warehousing/locations/{warehouseLocation}', [WarehouseLocationController::class, 'update'])->name('warehousing.locations.update');
        Route::delete('warehousing/locations/{warehouseLocation}', [WarehouseLocationController::class, 'destroy'])->name('warehousing.locations.destroy');
    });

    Route::middleware(['permission:perform-putaway'])->group(function () {
        Route::post('warehousing/putaway', [WarehouseLocationController::class, 'putaway'])->name('warehousing.putaway');
        Route::post('warehousing/putaway/batch', [WarehouseLocationController::class, 'putawayBatch'])->name('warehousing.putaway.batch');
        Route::post('warehousing/putaway/release', [WarehouseLocationController::class, 'release'])->name('warehousing.putaway.release');
        Route::post('warehousing/putaway/move', [WarehouseLocationController::class, 'move'])->name('warehousing.putaway.move');
    });

    // Pick & pack for outbound loads. Evidence only — stock still leaves when
    // the transfer is sent.
    Route::middleware(['permission:perform-pick-pack'])->group(function () {
        Route::post('warehousing/dispatch/{stockTransfer}/pick', [DispatchPickPackController::class, 'start'])->name('warehousing.dispatch.pick');
        Route::post('warehousing/dispatch/{stockTransfer}/pick/confirm', [DispatchPickPackController::class, 'confirm'])->name('warehousing.dispatch.pick.confirm');
        Route::post('warehousing/dispatch/{stockTransfer}/pack', [DispatchPickPackController::class, 'pack'])->name('warehousing.dispatch.pack');
    });

    Route::middleware(['permission:perform-cycle-counts'])->group(function () {
        Route::post('warehousing/counts', [StockCountController::class, 'store'])->name('warehousing.counts.store');
        Route::post('warehousing/counts/{stockCountSession}/lines', [StockCountController::class, 'saveLines'])->name('warehousing.counts.lines');
        Route::post('warehousing/counts/{stockCountSession}/cancel', [StockCountController::class, 'cancel'])->name('warehousing.counts.cancel');
    });

    Route::middleware(['permission:post-cycle-counts'])->group(function () {
        Route::post('warehousing/counts/{stockCountSession}/post', [StockCountController::class, 'post'])->name('warehousing.counts.post');
    });

    Route::middleware(['permission:access-cycle-counts'])->group(function () {
        Route::get('warehousing/counts/{stockCountSession}/sheet', [StockCountController::class, 'sheet'])->name('warehousing.counts.sheet');
    });

    Route::middleware(['permission:manage-docks'])->group(function () {
        Route::post('warehousing/docks', [DockController::class, 'storeDock'])->name('warehousing.docks.store');
        Route::put('warehousing/docks/{warehouseDock}', [DockController::class, 'updateDock'])->name('warehousing.docks.update');
        Route::delete('warehousing/docks/{warehouseDock}', [DockController::class, 'destroyDock'])->name('warehousing.docks.destroy');
    });

    Route::middleware(['permission:book-dock-slots'])->group(function () {
        Route::post('warehousing/docks/bookings', [DockController::class, 'storeBooking'])->name('warehousing.docks.bookings.store');
        Route::post('warehousing/docks/bookings/{dockBooking}/status', [DockController::class, 'setBookingStatus'])->name('warehousing.docks.bookings.status');
    });

    Route::middleware(['permission:perform-putaway'])->group(function () {
        Route::post('warehousing/tasks/from-putaway', [WarehouseTaskController::class, 'fromPutaway'])->name('warehousing.tasks.from-putaway');
    });

    Route::middleware(['permission:manage-tasks'])->group(function () {
        Route::post('warehousing/tasks', [WarehouseTaskController::class, 'store'])->name('warehousing.tasks.store');
        Route::post('warehousing/tasks/{warehouseTask}/assign', [WarehouseTaskController::class, 'assign'])->name('warehousing.tasks.assign');
        Route::post('warehousing/tasks/{warehouseTask}/cancel', [WarehouseTaskController::class, 'cancel'])->name('warehousing.tasks.cancel');
    });

    Route::middleware(['permission:perform-tasks'])->group(function () {
        Route::post('warehousing/tasks/{warehouseTask}/start', [WarehouseTaskController::class, 'start'])->name('warehousing.tasks.start');
        Route::post('warehousing/tasks/{warehouseTask}/complete', [WarehouseTaskController::class, 'complete'])->name('warehousing.tasks.complete');
    });

    // --- FLEET ---
    Route::middleware(['permission:access-fleet'])->group(function () {
        Route::get('fleet', [FleetController::class, 'index'])->name('fleet.index');
    });

    Route::middleware(['permission:manage-fleet'])->group(function () {
        Route::post('fleet/vehicles', [FleetController::class, 'storeVehicle'])->name('fleet.vehicles.store');
        Route::put('fleet/vehicles/{vehicle}', [FleetController::class, 'updateVehicle'])->name('fleet.vehicles.update');
        Route::delete('fleet/vehicles/{vehicle}', [FleetController::class, 'destroyVehicle'])->name('fleet.vehicles.destroy');

        Route::post('fleet/drivers', [FleetController::class, 'storeDriver'])->name('fleet.drivers.store');
        Route::put('fleet/drivers/{driver}', [FleetController::class, 'updateDriver'])->name('fleet.drivers.update');
        Route::delete('fleet/drivers/{driver}', [FleetController::class, 'destroyDriver'])->name('fleet.drivers.destroy');

        Route::post('fleet/assignments', [FleetController::class, 'storeAssignment'])->name('fleet.assignments.store');
        Route::delete('fleet/assignments/{assignment}', [FleetController::class, 'destroyAssignment'])->name('fleet.assignments.destroy');
    });

    Route::middleware(['permission:log-fuel'])->group(function () {
        Route::post('fleet/fuel', [FleetController::class, 'storeFuelEntry'])->name('fleet.fuel.store');
        Route::delete('fleet/fuel/{fuelEntry}', [FleetController::class, 'destroyFuelEntry'])->name('fleet.fuel.destroy');
    });

    Route::middleware(['permission:manage-fleet|log-fuel'])->group(function () {
        Route::post('fleet/bulk-delete', [FleetController::class, 'bulkDelete'])->name('fleet.bulk-delete');
    });

    // --- EXPENSES ---
    Route::middleware(['permission:access-expenses'])->group(function () {
        Route::get('expenses', [ExpenseController::class, 'index'])->name('expenses.index');
    });

    Route::middleware(['permission:manage-expenses'])->group(function () {
        Route::post('expenses', [ExpenseController::class, 'store'])->name('expenses.store');
        Route::post('expenses/bulk-delete', [ExpenseController::class, 'bulkDestroy'])->name('expenses.bulk-delete');
        Route::put('expenses/{expense}', [ExpenseController::class, 'update'])->name('expenses.update');
        Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy'])->name('expenses.destroy');

        Route::post('expenses/categories', [ExpenseController::class, 'storeCategory'])->name('expenses.categories.store');
        Route::put('expenses/categories/{expenseCategory}', [ExpenseController::class, 'updateCategory'])->name('expenses.categories.update');
        Route::delete('expenses/categories/{expenseCategory}', [ExpenseController::class, 'destroyCategory'])->name('expenses.categories.destroy');
    });

    // --- STOCK TRANSFERS ---
    Route::middleware(['permission:access-stock-transfers'])->group(function () {
        Route::post('stock-transfers/{stock_transfer}/initiate', [StockTransferController::class, 'initiate'])->name('stock-transfers.initiate');
        Route::post('stock-transfers/{stock_transfer}/approve', [StockTransferController::class, 'approve'])->name('stock-transfers.approve');
        Route::post('stock-transfers/{stock_transfer}/reject', [StockTransferController::class, 'reject'])->name('stock-transfers.reject');
        Route::post('stock-transfers/{stock_transfer}/send', [StockTransferController::class, 'send'])->name('stock-transfers.send');
        Route::post('stock-transfers/{stock_transfer}/delivery-cost', [StockTransferController::class, 'updateDeliveryCost'])->name('stock-transfers.delivery-cost.update');
        Route::post('stock-transfers/{stock_transfer}/receive', [StockTransferController::class, 'receive'])->name('stock-transfers.receive');
        Route::get('stock-transfers/{stock_transfer}/export/pdf', [StockTransferController::class, 'exportSinglePdf'])->name('stock-transfers.export.pdf.single');
        Route::get('stock-transfers/{stock_transfer}/export/excel', [StockTransferController::class, 'exportSingleExcel'])->name('stock-transfers.export.excel.single');
        Route::post('stock-transfers/bulk-delete', [StockTransferController::class, 'bulkDelete'])->name('stock-transfers.bulk-delete');
        Route::get('stock-transfers/bulk-export/pdf/{ids}', [StockTransferController::class, 'bulkExportPDF'])->name('stock-transfers.bulk-export.pdf');
        Route::get('stock-transfers/bulk-export/excel/{ids}', [StockTransferController::class, 'bulkExportExcel'])->name('stock-transfers.bulk-export.excel');
        // Transfers are created from a modal, so no separate create/show/edit screens.
        Route::resource('stock-transfers', StockTransferController::class)->except(['create', 'show', 'edit']);
    });

    // --- STOCK TRANSFER ITEMS (Reporting) ---
    Route::middleware(['permission:access-stock-transfer-reports'])->group(function () {
        Route::get('stock-transfer-items', [StockTransferItemController::class, 'index'])->name('stock-transfer-items.index');
        Route::get('stock-transfer-items/bulk-export-pdf', [StockTransferItemController::class, 'bulkExportPdf'])->name('stock-transfer-items.bulk-export-pdf');
        Route::get('stock-transfer-items/bulk-export-excel', [StockTransferItemController::class, 'bulkExportExcel'])->name('stock-transfer-items.bulk-export-excel');
    });

    // --- STOCK ADJUSTMENT REQUESTS ---
    Route::middleware(['permission:access-manual-adjustments'])->prefix('stock-adjustment-requests')->group(function () {
        Route::get('/', [StockAdjustmentRequestController::class, 'index'])->name('stock-adjustment-requests.index');
        Route::post('/', [StockAdjustmentRequestController::class, 'store'])->name('stock-adjustment-requests.store')->middleware('permission:create-stock-adjustment-request');
        Route::put('/{request}', [StockAdjustmentRequestController::class, 'update'])->name('stock-adjustment-requests.update')->middleware('permission:edit-stock-adjustment-request');
        Route::delete('/{request}', [StockAdjustmentRequestController::class, 'destroy'])->name('stock-adjustment-requests.destroy')->middleware('permission:delete-stock-adjustment-request');
        Route::post('/{request}/submit', [StockAdjustmentRequestController::class, 'submit'])->name('stock-adjustment-requests.submit')->middleware('permission:edit-stock-adjustment-request');
        Route::post('/{request}/approve', [StockAdjustmentRequestController::class, 'approve'])->name('stock-adjustment-requests.approve')->middleware('permission:approve-stock-adjustment-request');
        Route::post('/{request}/reject', [StockAdjustmentRequestController::class, 'reject'])->name('stock-adjustment-requests.reject')->middleware('permission:approve-stock-adjustment-request');
        Route::get('/{request}/export/pdf', [StockAdjustmentRequestController::class, 'exportSinglePdf'])->name('stock-adjustment-requests.export.pdf.single');
        Route::get('/{request}/export/excel', [StockAdjustmentRequestController::class, 'exportSingleExcel'])->name('stock-adjustment-requests.export.excel.single');
        Route::get('/export/pdf', [StockAdjustmentRequestController::class, 'bulkExportPDF'])->name('stock-adjustment-requests.bulk-export.pdf');
        Route::get('/export/excel', [StockAdjustmentRequestController::class, 'bulkExportExcel'])->name('stock-adjustment-requests.bulk-export.excel');
    });

    // --- ADJUSTMENT REASONS ---
    Route::middleware(['permission:access-adjustment-reasons'])->group(function () {
        Route::post('/adjustmentreasons/bulk-delete', [AdjustmentReasonController::class, 'bulkDelete'])->name('adjustmentreasons.bulk-delete');
        Route::get('/adjustmentreasons/bulk-export-pdf', [AdjustmentReasonController::class, 'bulkExportPDF'])->name('adjustmentreasons.bulk-export-pdf');
        Route::get('/adjustmentreasons/bulk-export-excel', [AdjustmentReasonController::class, 'bulkExportExcel'])->name('adjustmentreasons.bulk-export-excel');
        Route::get('/adjustmentreasons/{adjustmentreason}/export-pdf', [AdjustmentReasonController::class, 'exportSinglePdf'])->name('adjustmentreasons.export.pdf.single');
        Route::get('/adjustmentreasons/{adjustmentreason}/export-excel', [AdjustmentReasonController::class, 'exportSingleExcel'])->name('adjustmentreasons.export.excel.single');
        // Reasons are managed from a modal, so no separate create/show/edit screens.
        Route::resource('adjustmentreasons', AdjustmentReasonController::class)->except(['create', 'show', 'edit']);
    });

    // --- STOCK ADJUSTMENT LOGS ---
    Route::middleware(['permission:access-stock-adjustments'])->controller(StockAdjustmentController::class)->group(function () {
        Route::get('stock-adjustments', 'index')->name('stock-adjustments.index');
        Route::post('stock-adjustments', 'store')->name('stock-adjustments.store');
        Route::get('stock-adjustments/export/pdf', 'bulkExportPDF')->name('stock-adjustments.bulkExportPDF');
        Route::get('stock-adjustments/export/excel', 'bulkExportExcel')->name('stock-adjustments.bulkExportExcel');
        Route::get('stock-adjustments/{adjustment}/pdf', 'exportSinglePdf')->name('stock-adjustments.exportSinglePdf');
        Route::get('stock-adjustments/{adjustment}/excel', 'exportSingleExcel')->name('stock-adjustments.exportSingleExcel');
    });

    // =========================================================================
    // 3. SALES & FINANCE
    // =========================================================================

    // --- POS (Point of Sale) ---
    Route::middleware(['permission:access-pos'])->group(function () {
        Route::get('/pos', [PosController::class, 'index'])->name('pos.index');
        Route::post('/pos', [PosController::class, 'store'])->name('pos.store');
        Route::post('/pos/open', [PosController::class, 'openSession'])->name('pos.open');
        Route::post('/pos/close-session', [PosController::class, 'closeSession'])->name('pos.close-session');
        Route::post('/pos/drawer/ticket', [DrawerController::class, 'ticket'])->name('pos.drawer.ticket');
        Route::post('/pos/drawer/result', [DrawerController::class, 'result'])->name('pos.drawer.result');
        Route::post('/pos/card/ecr/ticket', [EcrTerminalController::class, 'ticket'])->name('pos.card.ecr.ticket');
        Route::delete('/pos/{posSale}', [PosController::class, 'destroy'])->name('pos.destroy');
    });

    // --- POS SESSIONS REPORT ---
    Route::middleware(['permission:access-pos-reports'])->group(function () {
        Route::get('pos-sessions/export-pdf/{posSession}', [PosSessionController::class, 'exportPdf'])->name('pos-sessions.export.pdf');
        Route::get('pos-sessions/export-excel/{posSession}', [PosSessionController::class, 'exportExcel'])->name('pos-sessions.export.excel');
        Route::get('pos-sessions/bulk-export-pdf/{ids}', [PosSessionController::class, 'bulkExportPDF'])->name('pos-sessions.bulk-export.pdf');
        Route::get('pos-sessions/bulk-export-excel/{ids}', [PosSessionController::class, 'bulkExportExcel'])->name('pos-sessions.bulk-export.excel');
        Route::resource('pos-sessions', PosSessionController::class)->only(['index']);
    });

    // --- QUOTATIONS ---
    Route::middleware(['permission:access-quotations'])->group(function () {
        Route::post('quotations/{quotation}/convert', [QuotationController::class, 'convert'])->name('quotations.convert');
        Route::post('quotations/{quotation}/mark-sent', [QuotationController::class, 'markSent'])->name('quotations.mark-sent');
        Route::post('quotations/{quotation}/mark-rejected', [QuotationController::class, 'markRejected'])->name('quotations.mark-rejected');
        Route::get('quotations/{quotation}/export/pdf', [QuotationController::class, 'exportPdf'])->name('quotations.export.pdf');
        Route::get('quotations/bulk-export/pdf/{ids}', [QuotationController::class, 'bulkExportPDF'])->name('quotations.bulk-export.pdf');
        Route::get('quotations/bulk-export/excel/{ids}', [QuotationController::class, 'bulkExportExcel'])->name('quotations.bulk-export.excel');
        Route::resource('quotations', QuotationController::class)->except(['create', 'edit', 'show']);
    });

    // --- INVOICES ---
    Route::middleware(['permission:access-invoices'])->group(function () {
        Route::post('invoices/{invoice}/post', [InvoiceController::class, 'post'])->name('invoices.post');
        Route::post('/invoices/{invoice}/void', [InvoiceController::class, 'void'])->name('invoices.void');
        Route::post('/invoices/{invoice}/payment', [InvoiceController::class, 'addPayment'])->name('invoices.payment');
        Route::post('/invoices/{invoice}/refund', [InvoiceController::class, 'refund'])->name('invoices.refund');
        Route::get('/invoices/{invoice}/print-receipt', [InvoiceController::class, 'printReceipt'])->name('invoices.print-receipt');
        Route::get('/invoices/{invoice}/thermal-receipt', [InvoiceController::class, 'thermalReceipt'])->name('invoices.thermal-receipt');
        Route::get('invoices/{invoice}/export/pdf', [InvoiceController::class, 'exportSinglePdf'])->name('invoices.export.pdf.single');
        Route::get('invoices/{invoice}/export/excel', [InvoiceController::class, 'exportSingleExcel'])->name('invoices.export.excel.single');
        Route::get('invoices/bulk-export/pdf/{ids}', [InvoiceController::class, 'bulkExportPDF'])->name('invoices.bulk-export.pdf');
        Route::get('invoices/bulk-export/excel/{ids}', [InvoiceController::class, 'bulkExportExcel'])->name('invoices.bulk-export.excel');
        Route::resource('invoices', InvoiceController::class)->except(['create', 'edit']);
    });

    // --- RETURNS ---
    Route::middleware(['permission:access-returns|process-customer-returns'])->group(function () {
        Route::get('returns', [CustomerReturnController::class, 'index'])->name('returns.index');
        Route::get('returns/lookup', [CustomerReturnController::class, 'lookup'])->name('returns.lookup');
        Route::post('returns', [CustomerReturnController::class, 'store'])
            ->middleware('permission:process-customer-returns')
            ->name('returns.store');
        Route::post('returns/{customerReturn}/cancel', [CustomerReturnController::class, 'cancel'])
            ->middleware('permission:process-customer-returns')
            ->name('returns.cancel');
    });

    // --- WARRANTY DESK ---
    Route::middleware(['permission:access-sales|access-returns'])->prefix('warranty')->name('warranty.')->group(function () {
        Route::get('/', [WarrantyController::class, 'index'])->name('index');
        Route::get('lookup', [WarrantyController::class, 'lookup'])->name('lookup');
        Route::post('claims', [WarrantyController::class, 'store'])
            ->middleware('permission:access-sales|process-customer-returns')
            ->name('store');
        Route::post('claims/{claim}/resolve', [WarrantyController::class, 'resolve'])
            ->middleware('permission:access-sales|process-customer-returns')
            ->name('resolve');
        Route::post('claims/{claim}/reject', [WarrantyController::class, 'reject'])
            ->middleware('permission:access-sales|process-customer-returns')
            ->name('reject');
    });

    // --- SALES (Ledger) ---
    Route::middleware(['permission:access-sales'])->group(function () {
        Route::get('sales/{sale}/export/pdf', [SaleController::class, 'exportPdf'])->name('sales.export.pdf');
        Route::get('sales/{sale}/thermal-receipt', [SaleController::class, 'thermalReceipt'])->name('sales.thermal-receipt');
        Route::get('sales/{sale}/export/excel', [SaleController::class, 'exportExcel'])->name('sales.export.excel');
        Route::get('sales/bulk-export/pdf/{ids}', [SaleController::class, 'bulkExportPDF'])->name('sales.bulk-export.pdf');
        Route::get('sales/bulk-export/excel/{ids}', [SaleController::class, 'bulkExportExcel'])->name('sales.bulk-export.excel');
        Route::resource('sales', SaleController::class)->only(['index', 'show']);
    });

    // --- SALE ITEMS (Reporting) ---
    Route::middleware(['permission:access-sale-items'])->prefix('sale-items')->name('sale-items.')->group(function () {
        Route::get('/', [SaleItemController::class, 'index'])->name('index');
        Route::get('/{item}/export/pdf', [SaleItemController::class, 'exportPdf'])->name('export.pdf.single');
        Route::get('/{item}/export/excel', [SaleItemController::class, 'exportExcel'])->name('export.excel.single');
        Route::get('/bulk-export/pdf/{ids}', [SaleItemController::class, 'bulkExportPDF'])->name('bulk-export.pdf');
        Route::get('/bulk-export/excel/{ids}', [SaleItemController::class, 'bulkExportExcel'])->name('bulk-export.excel');
    });

    // --- PAYMENTS (Incoming) ---
    Route::middleware(['permission:access-payments'])->group(function () {
        Route::get('payments/{payment}/export/pdf', [PaymentController::class, 'exportPdf'])->name('payments.export.pdf');
        Route::get('payments/{payment}/export/excel', [PaymentController::class, 'exportExcel'])->name('payments.export.excel');
        Route::get('payments/bulk-export/pdf/{ids}', [PaymentController::class, 'bulkExportPDF'])->name('payments.bulk-export.pdf');
        Route::get('payments/bulk-export/excel/{ids}', [PaymentController::class, 'bulkExportExcel'])->name('payments.bulk-export.excel');
        Route::resource('payments', PaymentController::class)->only(['index']);
    });

    // --- PAYMENTS TO CUSTOMERS (Outgoing) ---
    Route::middleware(['permission:access-outgoing-payments'])->group(function () {
        Route::get('payments-to-customers/{payment}/export/pdf', [PaymentToCustomerController::class, 'exportPdf'])->name('payments-to-customers.export.pdf');
        Route::get('payments-to-customers/{payment}/export/excel', [PaymentToCustomerController::class, 'exportExcel'])->name('payments-to-customers.export.excel');
        Route::get('payments-to-customers/bulk-export/pdf/{ids}', [PaymentToCustomerController::class, 'bulkExportPDF'])->name('payments-to-customers.bulk-export.pdf');
        Route::get('payments-to-customers/bulk-export/excel/{ids}', [PaymentToCustomerController::class, 'bulkExportExcel'])->name('payments-to-customers.bulk-export.excel');
        Route::resource('payments-to-customers', PaymentToCustomerController::class)->only(['index']);
    });

    // --- DEBTS & DEBTORS ---
    Route::middleware(['permission:access-debts'])->prefix('debts')->name('debts.')->group(function () {
        Route::get('/', [DebtController::class, 'index'])->name('index');
        Route::post('/payment', [DebtController::class, 'store'])->name('store');
        Route::get('/export/pdf/bulk/{ids}', [DebtController::class, 'exportDebtorsPdf'])->name('export.pdf.bulk');
        Route::get('/export/excel/bulk/{ids}', [DebtController::class, 'exportDebtorsExcel'])->name('export.excel.bulk');
        Route::get('/{customer}', [DebtController::class, 'show'])->name('show');
        Route::get('/{customer}/statement', [DebtController::class, 'exportStatementPdf'])->name('export.statement');
    });

    // =========================================================================
    // 📦 PURCHASE ORDERS (Procurement)
    // =========================================================================

    // --- PURCHASE ORDERS ---
    Route::middleware(['permission:access-purchase-orders'])->group(function () {
        // Workflow Actions
        Route::post('purchase-orders/{purchase_order}/mark-ordered', [PurchaseOrderController::class, 'markOrdered'])->name('purchase-orders.mark-ordered');
        Route::post('purchase-orders/{purchase_order}/reject', [PurchaseOrderController::class, 'reject'])->name('purchase-orders.reject');
        Route::post('purchase-orders/{purchase_order}/delivery-cost', [PurchaseOrderController::class, 'updateDeliveryCost'])->name('purchase-orders.delivery-cost.update');
        Route::post('purchase-orders/{purchase_order}/cancel', [PurchaseOrderController::class, 'cancel'])->name('purchase-orders.cancel');
        Route::post('purchase-orders/{purchase_order}/email', [PurchaseOrderController::class, 'email'])->name('purchase-orders.email');

        // Single Export
        Route::get('purchase-orders/{purchase_order}/export/pdf', [PurchaseOrderController::class, 'exportSinglePdf'])->name('purchase-orders.export.pdf.single');
        Route::get('purchase-orders/{purchase_order}/export/excel', [PurchaseOrderController::class, 'exportSingleExcel'])->name('purchase-orders.export.excel.single');

        // Bulk Actions
        Route::get('purchase-orders/bulk-export/pdf/{ids}', [PurchaseOrderController::class, 'bulkExportPDF'])->name('purchase-orders.bulk-export.pdf');
        Route::get('purchase-orders/bulk-export/excel/{ids}', [PurchaseOrderController::class, 'bulkExportExcel'])->name('purchase-orders.bulk-export.excel');

        // Standard Resource
        Route::resource('purchase-orders', PurchaseOrderController::class)->except(['show', 'edit']);
    });

    // Receiving is also available to warehouse staff who cannot raise POs.
    Route::middleware(['permission:access-purchase-orders|receive-purchase-order'])->group(function () {
        Route::post('purchase-orders/{purchase_order}/receive', [PurchaseOrderController::class, 'markReceived'])->name('purchase-orders.receive');
        Route::post('purchase-orders/{purchase_order}/close-short', [PurchaseOrderController::class, 'closeShort'])->name('purchase-orders.close-short');
    });

    // --- SUPPLIER DELIVERY SCHEDULES ---
    Route::middleware(['permission:manage-delivery-schedules'])->group(function () {
        Route::post('supplier-delivery-schedules', [SupplierDeliveryScheduleController::class, 'store'])->name('supplier-delivery-schedules.store');
        Route::put('supplier-delivery-schedules/{schedule}', [SupplierDeliveryScheduleController::class, 'update'])->name('supplier-delivery-schedules.update');
        Route::delete('supplier-delivery-schedules/{schedule}', [SupplierDeliveryScheduleController::class, 'destroy'])->name('supplier-delivery-schedules.destroy');
        Route::post('supplier-delivery-schedules/{schedule}/skip', [SupplierDeliveryScheduleController::class, 'skip'])->name('supplier-delivery-schedules.skip');
        Route::post('supplier-delivery-schedules/{schedule}/generate', [SupplierDeliveryScheduleController::class, 'generate'])
            ->middleware('permission:access-purchase-orders')
            ->name('supplier-delivery-schedules.generate');
    });

    // --- SUPPLIER RETURNS ---
    Route::middleware(['permission:access-supplier-returns|process-supplier-returns'])->group(function () {
        Route::get('supplier-returns', [SupplierReturnController::class, 'index'])->name('supplier-returns.index');
        Route::get('supplier-returns/lookup', [SupplierReturnController::class, 'lookup'])->name('supplier-returns.lookup');

        Route::middleware(['permission:process-supplier-returns'])->group(function () {
            Route::post('supplier-returns', [SupplierReturnController::class, 'store'])->name('supplier-returns.store');
            Route::post('supplier-returns/{supplierReturn}/cancel', [SupplierReturnController::class, 'cancel'])->name('supplier-returns.cancel');
            Route::post('supplier-returns/{supplierReturn}/credit', [SupplierReturnController::class, 'receiveCredit'])->name('supplier-returns.credit');
        });
    });

    // --- PURCHASE ORDER ITEMS ---
    Route::middleware(['permission:access-purchase-order-items'])->prefix('purchase-order-items')->name('purchase-order-items.')->group(function () {
        Route::get('/', [PurchaseOrderItemController::class, 'index'])->name('index');
        Route::get('/bulk-export/pdf', [PurchaseOrderItemController::class, 'bulkExportPDF'])->name('bulk-export.pdf');
        Route::get('/bulk-export/excel', [PurchaseOrderItemController::class, 'bulkExportExcel'])->name('bulk-export.excel');
    });

    // =========================================================================
    // 4. ACCESS CONTROL (User Management)
    // =========================================================================

    // --- USERS ---
    Route::middleware(['permission:access-users'])->group(function () {
        Route::get('/users/download-template', [UserController::class, 'downloadTemplate'])->name('users.download-template');
        Route::post('/users/import', [UserController::class, 'import'])->name('users.import');
        Route::post('/users/bulk-delete', [UserController::class, 'bulkDelete'])->name('users.bulk-delete');
        Route::get('/users/bulk-export-pdf', [UserController::class, 'bulkExportPDF'])->name('users.bulk-export-pdf');
        Route::get('/users/bulk-export-excel', [UserController::class, 'bulkExportExcel'])->name('users.bulk-export-excel');
        Route::get('/users/{user}/export-pdf', [UserController::class, 'exportSinglePdf'])->name('users.export.pdf.single');
        Route::get('/users/{user}/export-excel', [UserController::class, 'exportSingleExcel'])->name('users.export.excel.single');
        // The UI edits users in a modal; there is no separate create/show/edit screen.
        Route::resource('users', UserController::class)->except(['create', 'show', 'edit']);
    });

    // --- ROLES ---
    Route::middleware(['permission:access-roles'])->group(function () {
        Route::get('/roles/download-template', [RoleController::class, 'downloadTemplate'])->name('roles.download-template');
        Route::post('/roles/import', [RoleController::class, 'import'])->name('roles.import');
        Route::post('/roles/bulk-delete', [RoleController::class, 'bulkDelete'])->name('roles.bulk-delete');
        Route::get('/roles/bulk-export-pdf', [RoleController::class, 'bulkExportPDF'])->name('roles.bulk-export-pdf');
        Route::get('/roles/bulk-export-excel', [RoleController::class, 'bulkExportExcel'])->name('roles.bulk-export-excel');
        Route::get('/roles/{role}/export-pdf', [RoleController::class, 'exportSinglePdf'])->name('roles.export.pdf.single');
        Route::get('/roles/{role}/export-excel', [RoleController::class, 'exportSingleExcel'])->name('roles.export.excel.single');
        Route::resource('roles', RoleController::class)->only(['index', 'store', 'update', 'destroy']);
    });

    // --- PERMISSIONS ---
    Route::middleware(['permission:access-permissions'])->controller(PermissionController::class)->prefix('permissions')->name('permissions.')->group(function () {
        Route::get('/', 'index')->name('index');
        Route::post('/', 'store')->name('store');
        Route::put('/{permission}', 'update')->name('update');
        Route::delete('/{permission}', 'destroy')->name('destroy');
        Route::post('/bulk-delete', 'bulkDelete')->name('bulk-delete');
        Route::post('/import', 'import')->name('import');
        Route::get('/download-template', 'downloadTemplate')->name('download-template');
        Route::get('/export/pdf/{permission}', 'exportSinglePdf')->name('export.pdf.single');
        Route::get('/export/excel/{permission}', 'exportExcelSingle')->name('export.excel.single');
        Route::get('/bulk-export/pdf', 'bulkExportPdf')->name('bulk-export-pdf');
        Route::get('/bulk-export/excel', 'bulkExportExcel')->name('bulk-export-excel');
    });

    // =========================================================================
    // 5. SETTINGS & UTILITIES
    // =========================================================================

    // --- NOTIFICATIONS ---
    Route::post('/notifications/{id}/read', [NotificationController::class, 'markAsRead'])->name('notifications.read');
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead'])->name('notifications.read-all');

    // --- COMPANY SETTINGS ---
    Route::middleware(['permission:access-company-settings'])->group(function () {
        // Company settings are edited inline on one screen; no create/show/edit pages.
        Route::resource('company-settings', CompanySettingController::class)->except(['create', 'show', 'edit']);
        Route::post('company-settings/{company_setting}/set-default', [CompanySettingController::class, 'setDefault'])->name('company-settings.set-default');
        Route::post('company-settings/modules', [CompanySettingController::class, 'updateModules'])->name('company-settings.modules');
        Route::post('company-settings/scale', [CompanySettingController::class, 'updateScale'])->name('company-settings.scale');
        Route::post('company-settings/tax', [CompanySettingController::class, 'updateTax'])->name('company-settings.tax');
    });

    // --- PAYMENT SETTINGS ---
    Route::middleware(['permission:access-payment-settings'])->group(function () {
        Route::get('/settings/payments', [BranchPaymentSettingController::class, 'index'])->name('payment-settings.index');
        Route::post('/settings/payments', [BranchPaymentSettingController::class, 'store'])->name('payment-settings.store');
        Route::put('/settings/payments/{id}', [BranchPaymentSettingController::class, 'update'])->name('payment-settings.update');
        Route::patch('/settings/payments/{id}/toggle', [BranchPaymentSettingController::class, 'toggleActive'])->name('payment-settings.toggle');
        Route::post('/settings/payments/{id}/test', [BranchPaymentSettingController::class, 'test'])->name('payment-settings.test');
        Route::post('/settings/payments/{id}/webhook', [BranchPaymentSettingController::class, 'rotateWebhook'])->name('payment-settings.webhook');
        Route::delete('/settings/payments/{id}', [BranchPaymentSettingController::class, 'destroy'])->name('payment-settings.destroy');

        Route::put('/settings/drawer', [DrawerController::class, 'updateSettings'])->name('payment-settings.drawer.update');
        Route::get('/settings/drawer/secret', [DrawerController::class, 'revealSecret'])->name('payment-settings.drawer.secret');
        Route::post('/settings/drawer/secret', [DrawerController::class, 'regenerateSecret'])->name('payment-settings.drawer.regenerate');
        Route::post('/settings/drawer/test', [DrawerController::class, 'test'])->name('payment-settings.drawer.test');
    });

    // --- M-PESA (shared by POS, invoices and debts) ---
    Route::post('/mpesa/stk-push', [MpesaController::class, 'stkPush'])->name('mpesa.stk-push');
    Route::get('/mpesa/status/{checkout_request_id}', [MpesaController::class, 'checkStatus'])->name('mpesa.status');
    Route::post('/mpesa/verify', [MpesaController::class, 'verifyTransaction'])->name('mpesa.verify');

    // --- CARD (Pesapal hosted checkout, shared by POS, invoices and debts) ---
    Route::post('/card/pesapal/initiate', [PesapalController::class, 'initiate'])->name('card.initiate');
    Route::get('/card/pesapal/status/{attempt}', [PesapalController::class, 'status'])->name('card.status');

    // =========================================================================
    // 5. BI & ANALYTICS (Move this to the bottom to avoid prefix inheritance)
    // =========================================================================
    Route::middleware(['permission:access-valuation-reports'])->group(function () {
        Route::get('/valuation-reports', [ValuationReportController::class, 'index'])->name('valuation-reports.index');
        Route::get('/inventory/valuation-reports/export/{format}', [ValuationReportController::class, 'export'])
            ->name('valuation-reports.export');
    });

    // Financial Intelligence & Reports
    Route::middleware(['permission:access-financial-reports'])->group(function () {
        Route::get('/financial-reports', [FinancialReportController::class, 'index'])
            ->name('financial-reports.index');

        Route::get('/finance/financial-reports/export/{format}', [FinancialReportController::class, 'export'])
            ->name('financial-reports.export');
    });

    // --- REPORTS WORKSPACE (tabbed monthly close and operating reports) ---
    Route::middleware(['permission:access-reports'])->group(function () {
        Route::get('/reports', [ReportsController::class, 'index'])->name('reports.index');

        Route::middleware(['permission:manage-budgets'])->group(function () {
            Route::post('/reports/budgets', [ReportsController::class, 'storeBudget'])->name('reports.budgets.store');
        });

        Route::middleware(['permission:manage-supplier-bills'])->group(function () {
            Route::post('/reports/supplier-bills', [ReportsController::class, 'storeSupplierBill'])->name('reports.supplier-bills.store');
            Route::post('/reports/supplier-bills/{bill}/payments', [ReportsController::class, 'storeSupplierBillPayment'])->name('reports.supplier-bills.payments.store');
        });
    });

    Route::middleware(['permission:export-reports'])->group(function () {
        Route::get('/reports/export', [ReportsController::class, 'export'])->name('reports.export');
    });

});

require __DIR__.'/settings.php';
require __DIR__.'/auth.php';
