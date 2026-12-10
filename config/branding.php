<?php

// Developer signature for PDF footers. NOT client data — never in the DB.
// Values can be overridden per deployment (BRANDING_* env vars) and are read
// again whenever the container boots `config:cache`, so no rebuild is needed.

return [
    // The product name printed on receipts and PDF footers ("Powered by …").
    'product_name' => env('BRANDING_PRODUCT_NAME', 'Duka-Fy'),
    'developer_name' => env('BRANDING_DEVELOPER_NAME', 'Captain Cyber Solutions'),
    'developer_email' => env('BRANDING_DEVELOPER_EMAIL', 'quincykagai@gmail.com'),
    'developer_phone' => env('BRANDING_DEVELOPER_PHONE', '+254 722 988 486'),
];
