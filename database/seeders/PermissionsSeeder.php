<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;

class PermissionsSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            // Dashboard
            ['name' => 'view-all-branches-analytics', 'label' => 'View All Branches Analytics', 'module' => 'dashboard', 'description' => 'permission to view dashboard analytics for all branches and switch between branches'],

            // Users, Roles, Permissions
            ['name' => 'access-user-management', 'label' => 'Access User Management', 'module' => 'users', 'description' => 'permission to access user management module'],
            ['name' => 'access-users', 'label' => 'Access Users', 'module' => 'users', 'description' => 'permission to access users module'],
            ['name' => 'create-user', 'label' => 'Create User', 'module' => 'users', 'description' => 'permission to a create user'],
            ['name' => 'view-user', 'label' => 'View User', 'module' => 'users', 'description' => 'permission to view user'],
            ['name' => 'edit-user', 'label' => 'Edit User', 'module' => 'users', 'description' => 'Permission to Edit User'],
            ['name' => 'delete-user', 'label' => 'Delete User', 'module' => 'users', 'description' => 'permission to delete user'],
            ['name' => 'export-user', 'label' => 'Export User', 'module' => 'users', 'description' => 'permission to export user'],
            ['name' => 'bulk-delete-user', 'label' => 'Bulk Delete User', 'module' => 'users', 'description' => 'permission to bulk delete users'],
            ['name' => 'bulk-export-user', 'label' => 'Bulk Export User', 'module' => 'users', 'description' => 'permission to bulk export users'],
            ['name' => 'access-roles', 'label' => 'Access Roles', 'module' => 'roles', 'description' => 'permission to access roles module'],
            ['name' => 'create-role', 'label' => 'Create Role', 'module' => 'roles', 'description' => 'permission to create role'],
            ['name' => 'edit-role', 'label' => 'Edit Role', 'module' => 'roles', 'description' => 'permission to edit role'],
            ['name' => 'view-role', 'label' => 'View Role', 'module' => 'roles', 'description' => 'permission to view role'],
            ['name' => 'delete-role', 'label' => 'Delete Role', 'module' => 'roles', 'description' => 'permission to delete role'],
            ['name' => 'access-permissions', 'label' => 'Access Permissions', 'module' => 'permissions', 'description' => 'permission to access permissions module'],
            ['name' => 'create-permission', 'label' => 'Create Permission', 'module' => 'permissions', 'description' => 'permission create permission'],
            ['name' => 'edit-permission', 'label' => 'Edit Permission', 'module' => 'permissions', 'description' => 'permission to edit permission'],

            // Branches
            ['name' => 'access-branches', 'label' => 'Access Branches', 'module' => 'branches', 'description' => 'permission to access branches'],
            ['name' => 'create-branch', 'label' => 'Create Branch', 'module' => 'branches', 'description' => 'permission to create new branch'],
            ['name' => 'view-branch', 'label' => 'View Branch', 'module' => 'branches', 'description' => 'permission to view branch'],
            ['name' => 'edit-branch', 'label' => 'Edit Branch', 'module' => 'branches', 'description' => 'permission to edit branch'],
            ['name' => 'delete-branch', 'label' => 'Delete Branch', 'module' => 'branches', 'description' => 'permission to delete branch'],
            ['name' => 'export-excel-branch', 'label' => 'Export Excel Branch', 'module' => 'branches', 'description' => 'permission to export excel branch'],
            ['name' => 'export-pdf-branch', 'label' => 'Export Pdf Branch', 'module' => 'branches', 'description' => 'permission to export pdf branch'],
            ['name' => 'import-branch', 'label' => 'Import Branch', 'module' => 'branches', 'description' => 'permission to import branches from a spreadsheet'],
            ['name' => 'download-template-branch', 'label' => 'Download Template Branch', 'module' => 'branches', 'description' => 'permission to download the branch import template'],

            // Customers
            ['name' => 'access-customers', 'label' => 'Access Customers', 'module' => 'customers', 'description' => 'permission to access customers module'],
            ['name' => 'create-customer', 'label' => 'Create Customer', 'module' => 'customers', 'description' => 'permission to create customer'],
            ['name' => 'view-customer', 'label' => 'View Customer', 'module' => 'customers', 'description' => 'permission to view customer'],
            ['name' => 'edit-customer', 'label' => 'Edit Customer', 'module' => 'customers', 'description' => 'permission to edit customer'],
            ['name' => 'delete-customer', 'label' => 'Delete Customer', 'module' => 'customers', 'description' => 'permission to delete customer'],
            ['name' => 'import-customer', 'label' => 'Import Customer', 'module' => 'customers', 'description' => 'Permission to Import Customer'],
            ['name' => 'download-template-customer', 'label' => 'Download Template Customer', 'module' => 'customers', 'description' => 'Permission to Download Template Customer'],
            ['name' => 'export-customer-pdf', 'label' => 'Export Customer Pdf', 'module' => 'customers', 'description' => 'permission to export customer pdf'],
            ['name' => 'export-customer-excel', 'label' => 'Export Customer Excel', 'module' => 'customers', 'description' => 'permission to export customer excel'],

            // Suppliers
            ['name' => 'access-suppliers', 'label' => 'Access Suppliers', 'module' => 'suppliers', 'description' => 'permission to access suppliers'],
            ['name' => 'create-supplier', 'label' => 'Create Supplier', 'module' => 'suppliers', 'description' => 'permission to create supplier'],
            ['name' => 'view-supplier', 'label' => 'View Supplier', 'module' => 'suppliers', 'description' => 'permission to view supplier'],
            ['name' => 'edit-supplier', 'label' => 'Edit Supplier', 'module' => 'suppliers', 'description' => 'permission to edit supplier'],
            ['name' => 'delete-supplier', 'label' => 'Delete Supplier', 'module' => 'suppliers', 'description' => 'permission to delete supplier'],
            ['name' => 'import-supplier', 'label' => 'Import Supplier', 'module' => 'suppliers', 'description' => 'Permission to Import Supplier'],
            ['name' => 'download-template-supplier', 'label' => 'Download Template Supplier', 'module' => 'suppliers', 'description' => 'Permission to Download Template Supplier'],
            ['name' => 'export-pdf-supplier', 'label' => 'Export Pdf Supplier', 'module' => 'suppliers', 'description' => 'permission to export pdf supplier'],
            ['name' => 'export-excel-supplier', 'label' => 'Export Excel Supplier', 'module' => 'suppliers', 'description' => 'permission to export excel supplier'],

            // Brands, Categories, Units, Products
            ['name' => 'access-brands', 'label' => 'Access Brands', 'module' => 'brands', 'description' => 'permission to access brands module'],
            ['name' => 'create-brand', 'label' => 'Create Brand', 'module' => 'brands', 'description' => 'permission to create brand'],
            ['name' => 'view-brand', 'label' => 'View Brand', 'module' => 'brands', 'description' => 'permission to view brand'],
            ['name' => 'edit-brand', 'label' => 'Edit Brand', 'module' => 'brands', 'description' => 'permission to edit brand'],
            ['name' => 'delete-brand', 'label' => 'Delete Brand', 'module' => 'brands', 'description' => 'permission to delete brand'],
            ['name' => 'import-brand', 'label' => 'Import Brand', 'module' => 'brands', 'description' => 'permission to import brand'],
            ['name' => 'download-template-brand', 'label' => 'Download Template Brand', 'module' => 'brands', 'description' => 'permission to download template'],
            ['name' => 'access-categories', 'label' => 'Access Categories', 'module' => 'categories', 'description' => 'permission to access brands module'],
            ['name' => 'create-category', 'label' => 'Create Category', 'module' => 'categories', 'description' => 'permission to create category'],
            ['name' => 'view-category', 'label' => 'View Category', 'module' => 'categories', 'description' => 'permission to view category'],
            ['name' => 'edit-category', 'label' => 'Edit Category', 'module' => 'categories', 'description' => 'permission to edit category'],
            ['name' => 'delete-category', 'label' => 'Delete Category', 'module' => 'categories', 'description' => 'permission to delete category'],
            ['name' => 'import-category', 'label' => 'Import Category', 'module' => 'categories', 'description' => 'Permission to Import Category'],
            ['name' => 'download-template-category', 'label' => 'Download Template Category', 'module' => 'categories', 'description' => 'permission to import category'],
            ['name' => 'access-products', 'label' => 'Access Products', 'module' => 'products', 'description' => 'permission to access products module'],
            ['name' => 'create-product', 'label' => 'Create Product', 'module' => 'products', 'description' => 'permission to create product'],
            ['name' => 'view-product', 'label' => 'View Product', 'module' => 'products', 'description' => 'permission to view product'],
            ['name' => 'edit-product', 'label' => 'Edit Product', 'module' => 'products', 'description' => 'permission to edit product'],
            ['name' => 'delete-product', 'label' => 'Delete Product', 'module' => 'products', 'description' => 'permission to delete product'],
            ['name' => 'import-product', 'label' => 'Import Product', 'module' => 'products', 'description' => 'Permission to Import Product'],
            ['name' => 'download-template-product', 'label' => 'Download Template Product', 'module' => 'products', 'description' => 'Permission to Download Template Product'],
            ['name' => 'export-pdf-product', 'label' => 'Export Pdf Product', 'module' => 'products', 'description' => 'permission to export pdf of product'],
            ['name' => 'export-excel-product', 'label' => 'Export Excel Product', 'module' => 'products', 'description' => 'permission to export excel of product'],

            // Discounts and offers
            ['name' => 'access-discounts', 'label' => 'Access Discounts', 'module' => 'discounts', 'description' => 'permission to see the Discounts tab and offer register'],
            ['name' => 'create-discount', 'label' => 'Create Discount', 'module' => 'discounts', 'description' => 'permission to submit discount and offer requests for approval'],
            ['name' => 'approve-discount', 'label' => 'Approve Discount', 'module' => 'discounts', 'description' => 'permission to approve, reject and extend discount and offer requests'],
            ['name' => 'delete-discount', 'label' => 'Delete Discount', 'module' => 'discounts', 'description' => 'permission to cancel pending or live discounts and offers'],

            // Adjustment reasons
            ['name' => 'access-adjustment-reasons', 'label' => 'Access Adjustment Reasons', 'module' => 'adjustment-reasons', 'description' => 'permission to access adjustment reasons'],
            ['name' => 'create-adjustment-reason', 'label' => 'Create Adjustment Reason', 'module' => 'adjustment-reasons', 'description' => 'permission to create adjustment reason'],
            ['name' => 'edit-adjustment-reason', 'label' => 'Edit Adjustment Reason', 'module' => 'adjustment-reasons', 'description' => 'permission to edit adjustment reason'],
            ['name' => 'view-adjustment-reason', 'label' => 'View Adjustment Reason', 'module' => 'adjustment-reasons', 'description' => 'permission to view adjustment reason'],
            ['name' => 'delete-adjustment-reason', 'label' => 'Delete Adjustment Reason', 'module' => 'adjustment-reasons', 'description' => 'permission to delete adjustment reason'],
            ['name' => 'bulk-delete-adjustmentreason', 'label' => 'Bulk Delete AdjustmentReason', 'module' => 'adjustment-reasons', 'description' => 'permission to bulk delete adjustment reasons'],
            ['name' => 'bulk-export-pdf-adjustmentreason', 'label' => 'Bulk Export Pdf AdjustmentReason', 'module' => 'adjustment-reasons', 'description' => 'permission to bulk export pdf adjustment reasons'],
            ['name' => 'bulk-export-excel-adjustmentreason', 'label' => 'Bulk Export Excel AdjustmentReason', 'module' => 'adjustment-reasons', 'description' => 'permission to export bulk excel adjustment reasons'],

            // Stock management
            ['name' => 'access-stock-management', 'label' => 'Access Stock Management', 'module' => 'stocks', 'description' => 'permission to access stock management module'],
            ['name' => 'access-general-stock', 'label' => 'Access General Stock', 'module' => 'stocks', 'description' => 'permission to access general stock'],
            ['name' => 'create-stock-correction', 'label' => 'Create Stock Correction', 'module' => 'stocks', 'description' => 'permission to create stock correction'],
            ['name' => 'edit-stock-policy', 'label' => 'Edit Stock Policy', 'module' => 'stocks', 'description' => 'permission to edit stock policy'],
            ['name' => 'access-manual-adjustments', 'label' => 'Access Manual Adjustments', 'module' => 'stocks', 'description' => 'permission to access manual adjustments'],
            ['name' => 'export-stock-list', 'label' => 'Export Stock List', 'module' => 'stocks', 'description' => 'permission to export stock list'],

            // Warehousing
            ['name' => 'access-warehousing', 'label' => 'Access Warehousing', 'module' => 'warehousing', 'description' => 'permission to access the warehousing board'],
            ['name' => 'manage-warehouse-locations', 'label' => 'Manage Warehouse Locations', 'module' => 'warehousing', 'description' => 'permission to create, edit and delete zones, racks and bins'],
            ['name' => 'perform-putaway', 'label' => 'Perform Putaway', 'module' => 'warehousing', 'description' => 'permission to place stock into bins and release it back to unassigned'],
            ['name' => 'perform-pick-pack', 'label' => 'Pick and Pack', 'module' => 'warehousing', 'description' => 'permission to generate pick lists from bins and record the packing checklist before a load is dispatched'],
            ['name' => 'manage-delivery-schedules', 'label' => 'Manage Delivery Schedules', 'module' => 'warehousing', 'description' => 'permission to create and edit recurring supplier delivery schedules'],
            ['name' => 'access-cycle-counts', 'label' => 'Access Cycle Counts', 'module' => 'warehousing', 'description' => 'permission to view count sheets and the count history'],
            ['name' => 'perform-cycle-counts', 'label' => 'Perform Cycle Counts', 'module' => 'warehousing', 'description' => 'permission to start count sessions and record counted quantities'],
            ['name' => 'post-cycle-counts', 'label' => 'Post Cycle Counts', 'module' => 'warehousing', 'description' => 'permission to post counted variances to stock'],

            // Docks and tasks
            ['name' => 'access-docks', 'label' => 'Access Docks', 'module' => 'warehousing', 'description' => 'permission to view dock bays and their bookings'],
            ['name' => 'book-dock-slots', 'label' => 'Book Dock Slots', 'module' => 'warehousing', 'description' => 'permission to reserve, check in and close dock bookings'],
            ['name' => 'manage-docks', 'label' => 'Manage Docks', 'module' => 'warehousing', 'description' => 'permission to create, edit and remove dock bays'],
            ['name' => 'access-tasks', 'label' => 'Access Tasks', 'module' => 'warehousing', 'description' => 'permission to view the warehouse task board'],
            ['name' => 'manage-tasks', 'label' => 'Manage Tasks', 'module' => 'warehousing', 'description' => 'permission to create, assign and cancel warehouse tasks'],
            ['name' => 'perform-tasks', 'label' => 'Perform Tasks', 'module' => 'warehousing', 'description' => 'permission to start and complete assigned warehouse tasks'],
            ['name' => 'view-everyones-tasks', 'label' => 'View Everyone\'s Tasks', 'module' => 'warehousing', 'description' => 'permission to see every live task at the branch, not just tasks assigned to the user'],

            // Fleet
            ['name' => 'access-fleet', 'label' => 'Access Fleet', 'module' => 'fleet', 'description' => 'permission to view vehicles, drivers, their daily assignments and fuel costs'],
            ['name' => 'manage-fleet', 'label' => 'Manage Fleet', 'module' => 'fleet', 'description' => 'permission to add and edit vehicles and drivers and to assign drivers to vehicles'],
            ['name' => 'log-fuel', 'label' => 'Log Fuel', 'module' => 'fleet', 'description' => 'permission to record vehicle fuel start amounts, top-ups and change'],

            // Expenses
            ['name' => 'access-expenses', 'label' => 'Access Expenses', 'module' => 'expenses', 'description' => 'permission to view the expense register, categories and spending summaries'],
            ['name' => 'manage-expenses', 'label' => 'Manage Expenses', 'module' => 'expenses', 'description' => 'permission to record, edit and delete expenses and manage expense categories'],

            // Stock transfers
            ['name' => 'access-stock-transfers', 'label' => 'Access Stock Transfers', 'module' => 'stock-transfers', 'description' => 'permission to access stock transfers'],
            ['name' => 'access-stock-transfers-module', 'label' => 'Access Stock Transfers Module', 'module' => 'stocks', 'description' => 'permission to access stock transfers module'],
            ['name' => 'access-stock-transfer-reports', 'label' => 'Access Stock Transfer Reports', 'module' => 'transfer-items', 'description' => 'permission to access stock transfer reports'],
            ['name' => 'create-stock-transfer', 'label' => 'Create Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to create stock transfer'],
            ['name' => 'view-stock-transfer', 'label' => 'View Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to view stock transfers'],
            ['name' => 'edit-stock-transfer', 'label' => 'Edit Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to edit stock transfer'],
            ['name' => 'delete-stock-transfer', 'label' => 'Delete Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to delete stock transfer'],
            ['name' => 'send-stock-transfer', 'label' => 'Send Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to send stock transfer'],
            ['name' => 'receive-stock-transfer', 'label' => 'Receive Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to receive stock transfer'],
            ['name' => 'approve-stock-transfer', 'label' => 'Approve Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to approve stock transfer'],
            ['name' => 'export-pdf-stock-transfer', 'label' => 'Export Pdf Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to export pdf stock transfer'],
            ['name' => 'export-excel-stock-transfer', 'label' => 'Export Excel Stock Transfer', 'module' => 'stock-transfers', 'description' => 'permission to export excel stock transfer'],

            // Stock adjustments
            ['name' => 'access-stock-adjustments', 'label' => 'Access Stock Adjustments', 'module' => 'stock-adjustments', 'description' => 'permission to access stock adjustments'],
            ['name' => 'create-stock-adjustment-request', 'label' => 'Create Stock Adjustment Request', 'module' => 'stocks', 'description' => 'permissiion to create stock adjustment request'],
            ['name' => 'view-stock-adjustment-request', 'label' => 'View Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to view'],
            ['name' => 'edit-stock-adjustment-request', 'label' => 'Edit Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to edit stock adjustment request'],
            ['name' => 'delete-stock-adjustment-request', 'label' => 'Delete Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to delete stock adjustment request'],
            ['name' => 'approve-stock-adjustment-request', 'label' => 'Approve Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to approve stock adjustment request'],
            ['name' => 'export-pdf-stock-adjustment-request', 'label' => 'Export Pdf Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to export pdf stock adjustment request'],
            ['name' => 'export-excel-stock-adjustment-request', 'label' => 'Export Excel Stock Adjustment Request', 'module' => 'stock-adjustments', 'description' => 'permission to exportexcel stock adjustment request'],

            // Invoices & finance
            ['name' => 'create-invoice', 'label' => 'Create Invoice', 'module' => 'invoices', 'description' => 'permission to create user'],
            ['name' => 'access-invoices', 'label' => 'Access Invoices', 'module' => 'invoices', 'description' => 'Permission to Access Invoices'],
            ['name' => 'access-finance', 'label' => 'Access Finance', 'module' => 'invoices', 'description' => 'Permission to Access Finance'],
            ['name' => 'view-invoice', 'label' => 'View Invoice', 'module' => 'invoices', 'description' => 'permission to view invoice'],
            ['name' => 'post-invoice', 'label' => 'Post Invoice', 'module' => 'invoices', 'description' => 'permission to post invoice'],
            ['name' => 'edit-invoice', 'label' => 'Edit Invoice', 'module' => 'invoices', 'description' => 'permission to edit invoice'],
            ['name' => 'void-invoice', 'label' => 'Void Invoice', 'module' => 'invoices', 'description' => 'permission to void invoice'],
            ['name' => 'delete-invoice', 'label' => 'Delete Invoice', 'module' => 'invoices', 'description' => 'permission to delete invoice'],
            ['name' => 'refund-invoice', 'label' => 'Refund Invoice', 'module' => 'invoices', 'description' => 'permission to refund invoice'],
            ['name' => 'export-pdf-invoice', 'label' => 'Export Pdf Invoice', 'module' => 'invoices', 'description' => 'permission to export pdf invoice'],
            ['name' => 'create-payment', 'label' => 'Create Payment', 'module' => 'invoices', 'description' => 'permission to create payment'],

            // Payments & debts
            ['name' => 'access-payments', 'label' => 'Access Payments', 'module' => 'payments', 'description' => 'permission to access payments'],
            ['name' => 'access-outgoing-payments', 'label' => 'Access Outgoing Payments', 'module' => 'payments-to-customer', 'description' => 'permission to access outgoing payments'],
            ['name' => 'view-payment', 'label' => 'View Payment', 'module' => 'payments', 'description' => 'permission to view payment'],
            ['name' => 'export-payments', 'label' => 'Export Payments', 'module' => 'payments', 'description' => 'permission to export payments'],
            ['name' => 'create-debt-repayment', 'label' => 'Create Debt Repayment', 'module' => 'debts', 'description' => 'permission to create debt repayment'],
            ['name' => 'view-debt-statement', 'label' => 'View Debt Statement', 'module' => 'permissions', 'description' => 'permission to view debt statement'],
            ['name' => 'export-debt-statement', 'label' => 'Export Debt Statement', 'module' => 'debts', 'description' => 'permission to export debt statement'],
            ['name' => 'access-debts', 'label' => 'Access Debts', 'module' => 'debts-reports', 'description' => 'permission to access debts'],

            // Quotations & sales
            ['name' => 'access-quotations', 'label' => 'Access Quotations', 'module' => 'quotations', 'description' => 'permission to access quotations'],
            ['name' => 'create-quotation', 'label' => 'Create Quotation', 'module' => 'quotations', 'description' => 'permission to create quotation'],
            ['name' => 'view-quotation', 'label' => 'View Quotation', 'module' => 'quotations', 'description' => 'permission to view quotation'],
            ['name' => 'edit-quotation', 'label' => 'Edit Quotation', 'module' => 'quotations', 'description' => 'permission to edit quotation'],
            ['name' => 'delete-quotation', 'label' => 'Delete Quotation', 'module' => 'quotations', 'description' => 'permissioon to delete quotation'],
            ['name' => 'export-pdf-quotation', 'label' => 'Export Pdf Quotation', 'module' => 'quotations', 'description' => 'permission to export pdf quotation'],
            ['name' => 'convert-invoice', 'label' => 'Convert Invoice', 'module' => 'quotations', 'description' => 'permission to convert invoice'],
            ['name' => 'access-sales', 'label' => 'Access Sales', 'module' => 'sales', 'description' => 'permission to access sales'],
            ['name' => 'access-sales-items', 'label' => 'Access Sales Items', 'module' => 'sales', 'description' => 'permission to access sales items'],
            ['name' => 'view-sale', 'label' => 'View Sale', 'module' => 'sales', 'description' => 'permission to view sale'],
            ['name' => 'export-sales', 'label' => 'Export Sales', 'module' => 'sales', 'description' => 'permission to export sales'],

            // Returns
            ['name' => 'access-returns', 'label' => 'Access Returns', 'module' => 'returns', 'description' => 'permission to access the customer returns register'],
            ['name' => 'process-customer-returns', 'label' => 'Process Customer Returns', 'module' => 'returns', 'description' => 'permission to record and cancel customer returns'],
            ['name' => 'access-supplier-returns', 'label' => 'Access Supplier Returns', 'module' => 'returns', 'description' => 'permission to access the supplier returns register'],
            ['name' => 'process-supplier-returns', 'label' => 'Process Supplier Returns', 'module' => 'returns', 'description' => 'permission to record supplier returns and mark credits received'],

            // POS
            ['name' => 'access-pos', 'label' => 'Access POS', 'module' => 'pos', 'description' => 'permission to access POS'],
            ['name' => 'access-pos-reports', 'label' => 'Access Pos Reports', 'module' => 'pos-reports', 'description' => 'permission to access pos reports'],
            ['name' => 'view-pos-reports', 'label' => 'View Pos Reports', 'module' => 'pos-reports', 'description' => 'permission to view pos reports'],
            ['name' => 'export-pos-reports', 'label' => 'Export Pos Reports', 'module' => 'pos-reports', 'description' => 'permission to export pos reports'],

            // Purchase orders
            ['name' => 'access-purchase-orders-module', 'label' => 'Access Purchase Orders Module', 'module' => 'purchase-orders', 'description' => 'permission to access purchase orders module'],
            ['name' => 'access-purchase-orders', 'label' => 'Access Purchase Orders', 'module' => 'purchase-orders', 'description' => 'permission to access purchase orders'],
            ['name' => 'access-purchase-order-items', 'label' => 'Access Purchase Order Items', 'module' => 'purchase-order-items', 'description' => 'permission to access purchase order items'],
            ['name' => 'create-purchase-order', 'label' => 'Create Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to create purchase order'],
            ['name' => 'view-purchase-order', 'label' => 'View Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to view purchase order'],
            ['name' => 'edit-purchase-order', 'label' => 'Edit  Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to edit purchase order'],
            ['name' => 'receive-purchase-order', 'label' => 'Receive Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to receive purchase order'],
            ['name' => 'approve-purchase-orders', 'label' => 'Approve Purchase Orders', 'module' => 'purchase-orders', 'description' => 'permission to approve or reject shop purchase orders before they reach the supplier'],
            ['name' => 'delete-purchase-order', 'label' => 'Delete Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to delete purchase order'],
            ['name' => 'export-purchase-order', 'label' => 'Export Purchase Order', 'module' => 'purchase-orders', 'description' => 'permission to export purchase order'],

            // Reports
            ['name' => 'access-reports', 'label' => 'Access Reports', 'module' => 'reports', 'description' => 'permission to open the reports workspace and its monthly close pack'],
            ['name' => 'access-financial-reports', 'label' => 'Access Financial Reports', 'module' => 'reports', 'description' => 'permission to view financial intelligence reports'],
            ['name' => 'access-valuation-reports', 'label' => 'Access Valuation Reports', 'module' => 'reports', 'description' => 'permission to view stock valuation and movement reports'],
            ['name' => 'export-reports', 'label' => 'Export Reports', 'module' => 'reports', 'description' => 'permission to export report packs as PDF or Excel'],
            ['name' => 'manage-budgets', 'label' => 'Manage Budgets', 'module' => 'reports', 'description' => 'permission to set revenue targets and expense budgets'],
            ['name' => 'manage-supplier-bills', 'label' => 'Manage Supplier Bills', 'module' => 'reports', 'description' => 'permission to record supplier bills and their payments'],

            // Settings
            ['name' => 'access-payment-settings', 'label' => 'Access Payment Settings', 'module' => 'branch-payment-settings', 'description' => 'permission to access payment settings'],
            ['name' => 'manage-payment-settings', 'label' => 'Manage Payment Settings', 'module' => 'branch-payment-settings', 'description' => 'permmission to manage payment settings'],
            ['name' => 'access-master-control', 'label' => 'Access Master Control', 'module' => 'master-settings', 'description' => 'permission to access master control'],
            ['name' => 'access-settings', 'label' => 'Access Settings', 'module' => 'company-settings', 'description' => 'permission to access settings'],
            ['name' => 'access-company-settings', 'label' => 'Access Company Settings', 'module' => 'company-settings', 'description' => 'permission to access company settings'],
        ];

        foreach ($permissions as $permission) {
            Permission::updateOrCreate(
                ['name' => $permission['name']],
                [
                    'label' => $permission['label'],
                    'module' => $permission['module'],
                    'description' => $permission['description'],
                    'guard_name' => 'web',
                    'is_active' => true,
                ]
            );
        }

        $this->command?->info(count($permissions).' permissions seeded.');
    }
}
