<?php

// Optional payment details printed on customer-facing documents (statements).
// These are the client's own bank details, not developer data, so every
// deployment supplies its own values. When a value is empty the line is simply
// omitted — no placeholder bank details ever reach a customer.

return [
    'payable_to' => env('BILLING_PAYABLE_TO'),
    'bank_name' => env('BILLING_BANK_NAME'),
    'bank_account_name' => env('BILLING_BANK_ACCOUNT_NAME'),
    'bank_account_number' => env('BILLING_BANK_ACCOUNT_NUMBER'),
    'mpesa_till' => env('BILLING_MPESA_TILL'),
    'payment_note' => env('BILLING_PAYMENT_NOTE'),
];
