<?php

namespace App\Http\Controllers;

use App\Models\BranchPaymentSetting;
use App\Models\MpesaTransaction;
use App\Models\PaymentAttempt;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class MpesaController extends Controller
{
    /**
     * Trigger the STK Push to the customer's phone.
     *
     * Works for both account types without code changes: Buy Goods (Till) and
     * Paybill. Credentials, environment and callback all come from the branch's
     * saved payment setting.
     */
    public function stkPush(Request $request)
    {
        $user = $request->user();

        $request->validate([
            'phone' => 'required|string',
            'amount' => 'required|numeric|min:1',
            'payable_type' => 'nullable|in:invoice,pos_sale,debt',
            'payable_id' => 'nullable|integer',
        ]);

        $phone = $this->normalizePhone($request->phone);

        if (! $phone) {
            return response()->json(['error' => 'Enter a valid Safaricom number, e.g. 0712 345 678.'], 422);
        }

        $amount = (float) $request->amount;

        // Daraja STK collects whole shillings. Pushing a rounded amount would
        // make the resulting receipt fail the amount check at checkout.
        if (abs($amount - round($amount)) > 0.0001) {
            return response()->json([
                'error' => 'M-Pesa STK collects whole shillings only. This line is KSh '
                    .number_format($amount, 2)
                    .' — split it so the M-Pesa part is a whole shilling amount, or record the M-Pesa receipt manually.',
            ], 422);
        }

        $settings = BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->where('method', 'mpesa')
            ->where('is_active', true)
            ->first();

        if (! $settings) {
            return response()->json(['error' => 'M-Pesa is not enabled for this branch. Configure it in Payment Settings.'], 400);
        }

        $creds = $settings->credentials;

        if (empty($creds['consumer_key']) || empty($creds['consumer_secret']) || empty($creds['passkey'])) {
            return response()->json(['error' => 'M-Pesa credentials are incomplete for this branch.'], 400);
        }

        if (! $settings->business_number) {
            return response()->json(['error' => 'Set the Paybill or Till number in Payment Settings.'], 400);
        }

        // Safaricom cannot deliver to a private callback. Production must have a
        // public HTTPS URL; sandbox may still run because the POS confirms the
        // payment by asking Daraja directly when the callback never arrives.
        $callbackWarning = $settings->callbackProblem();

        if ($callbackWarning && $settings->environment !== 'sandbox') {
            return response()->json([
                'error' => 'Safaricom cannot reach this branch\'s M-Pesa callback URL because it '.$callbackWarning.'. Set a public HTTPS Callback URL in Settings → Payments → M-Pesa.',
            ], 400);
        }

        $accessToken = $this->generateAccessToken($creds, $settings);
        if (! $accessToken) {
            return response()->json(['error' => 'Daraja rejected the login. Re-test the M-Pesa connection.'], 502);
        }

        $timestamp = Carbon::now()->format('YmdHis');
        $shortcode = $settings->business_number;
        $password = base64_encode($shortcode.$creds['passkey'].$timestamp);
        $amount = (int) round($amount);
        $isTill = $settings->type === 'till';
        $accountReference = $isTill
            ? 'POS-'.$user->branch_id
            : ($settings->account_number ?: 'POS-'.$user->branch_id);

        $payload = [
            'BusinessShortCode' => $shortcode,
            'Password' => $password,
            'Timestamp' => $timestamp,
            'TransactionType' => $isTill ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
            'Amount' => $amount,
            'PartyA' => $phone,
            'PartyB' => $shortcode,
            'PhoneNumber' => $phone,
            'CallBackURL' => $settings->callbackUrl(),
            'AccountReference' => Str::limit($accountReference, 12, ''),
            'TransactionDesc' => Str::limit('Payment for goods', 13, ''),
        ];

        $attempt = PaymentAttempt::create([
            'branch_id' => $user->branch_id,
            'branch_payment_setting_id' => $settings->id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'amount' => $amount,
            'currency' => 'KES',
            'status' => 'initiated',
            'phone' => $phone,
            'payable_type' => $this->payableClass($request->input('payable_type')),
            'payable_id' => $request->input('payable_id'),
            'request_payload' => $payload,
            'user_id' => $user->id,
        ]);

        try {
            $response = Http::withToken($accessToken)
                ->timeout(25)
                ->post($settings->mpesaBaseUrl().'/mpesa/stkpush/v1/processrequest', $payload);

            $resData = (array) $response->json();
            Log::info('M-Pesa STK response', ['attempt' => $attempt->id, 'response' => $resData]);

            if (($resData['ResponseCode'] ?? null) === '0' && ! empty($resData['CheckoutRequestID'])) {
                MpesaTransaction::create([
                    'msisdn' => $phone,
                    'business_shortcode' => $shortcode,
                    'transaction_type' => $isTill ? 'buy_goods' : 'paybill',
                    'account_reference' => $accountReference,
                    'amount' => $amount,
                    'status' => 'PENDING',
                    'checkout_request_id' => $resData['CheckoutRequestID'],
                ]);

                $attempt->update([
                    'status' => 'pending',
                    'checkout_request_id' => $resData['CheckoutRequestID'],
                    'merchant_request_id' => $resData['MerchantRequestID'] ?? null,
                    'response_payload' => $resData,
                ]);

                return response()->json([
                    'success' => true,
                    'message' => 'Request sent to the phone',
                    'checkout_request_id' => $resData['CheckoutRequestID'],
                    'attempt_id' => $attempt->id,
                    'callback_warning' => $callbackWarning
                        ? 'The sandbox callback URL '.$callbackWarning.', so confirmation will be read from Safaricom directly.'
                        : null,
                ]);
            }

            $message = $resData['errorMessage'] ?? $resData['ResponseDescription'] ?? 'Daraja rejected the request.';

            if (str_contains($message, 'Invalid CallBackURL')) {
                $message = 'Safaricom rejected the callback URL. Set a public HTTPS Callback URL in Settings → Payments → M-Pesa.';
            }

            $attempt->update([
                'status' => 'failed',
                'result_desc' => $message,
                'response_payload' => $resData,
            ]);

            return response()->json(['error' => $message], 400);

        } catch (\Throwable $e) {
            Log::error('M-Pesa STK exception', ['attempt' => $attempt->id, 'message' => $e->getMessage()]);

            $attempt->update(['status' => 'failed', 'result_desc' => $e->getMessage()]);

            return response()->json(['error' => 'Could not reach Safaricom. Check the connection and try again.'], 502);
        }
    }

    /**
     * Public callback. The token in the URL identifies the branch setting, so
     * every branch can use its own Daraja app without touching code.
     *
     * Tokens are mandatory in production: without one, anyone who learns a
     * CheckoutRequestID could post a fake success. The legacy tokenless URL is
     * honoured only while the branch runs in sandbox.
     */
    public function callback(Request $request, ?string $token = null)
    {
        $callback = $request->json('Body.stkCallback');

        if (! is_array($callback) || empty($callback['CheckoutRequestID'])) {
            Log::warning('M-Pesa callback with unexpected payload', $request->all());

            return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Invalid payload']);
        }

        $checkoutId = (string) $callback['CheckoutRequestID'];

        $setting = $token
            ? BranchPaymentSetting::where('webhook_token', $token)->where('method', 'mpesa')->first()
            : null;

        if ($token && ! $setting) {
            Log::warning('M-Pesa callback with an unknown token', ['checkout' => $checkoutId]);

            return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Unknown callback token'], 401);
        }

        $attempt = PaymentAttempt::where('checkout_request_id', $checkoutId)
            ->when($setting, fn ($q) => $q->where('branch_id', $setting->branch_id))
            ->first();

        $transaction = MpesaTransaction::where('checkout_request_id', $checkoutId)
            ->when($setting, fn ($q) => $q->where('business_shortcode', $setting->business_number))
            ->first();

        if (! $transaction && ! $attempt) {
            Log::warning('M-Pesa callback for unknown checkout', ['checkout' => $checkoutId]);

            return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Unknown transaction']);
        }

        if (! $setting && $attempt?->branch_payment_setting_id) {
            $setting = BranchPaymentSetting::find($attempt->branch_payment_setting_id);
        }

        if (! $token && $setting?->environment !== 'sandbox') {
            Log::warning('M-Pesa callback without a token rejected', [
                'checkout' => $checkoutId,
                'ip' => $request->ip(),
            ]);

            return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Callback token required'], 401);
        }

        $shortcode = $callback['BusinessShortCode'] ?? null;
        $expectedShortcode = $setting?->business_number ?? $transaction?->business_shortcode;

        if ($shortcode !== null && $expectedShortcode !== null && (string) $shortcode !== (string) $expectedShortcode) {
            Log::warning('M-Pesa callback shortcode mismatch', [
                'checkout' => $checkoutId,
                'expected' => $expectedShortcode,
                'received' => $shortcode,
            ]);

            return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Shortcode mismatch']);
        }

        $success = (int) ($callback['ResultCode'] ?? 1) === 0;
        $description = (string) ($callback['ResultDesc'] ?? ($success ? 'Payment Successful' : 'Payment failed'));
        $meta = collect($callback['CallbackMetadata']['Item'] ?? []);
        $receipt = $meta->firstWhere('Name', 'MpesaReceiptNumber')['Value'] ?? null;
        $paid = $meta->firstWhere('Name', 'Amount')['Value'] ?? null;
        $payer = $meta->firstWhere('Name', 'PhoneNumber')['Value'] ?? null;

        if ($success) {
            if (! is_string($receipt) || $receipt === '') {
                Log::warning('M-Pesa success callback without a receipt', ['checkout' => $checkoutId]);

                return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Missing receipt number']);
            }

            $expectedAmount = $attempt?->amount ?? $transaction?->amount;

            if ($paid === null || $expectedAmount === null || abs((float) $paid - (float) $expectedAmount) > 0.009) {
                Log::critical('M-Pesa callback amount mismatch', [
                    'checkout' => $checkoutId,
                    'expected' => $expectedAmount,
                    'received' => $paid,
                ]);

                return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Amount mismatch']);
            }

            $expectedPhone = $attempt?->phone ?? $transaction?->msisdn;

            if ($payer && $expectedPhone
                && substr(preg_replace('/\D/', '', (string) $payer), -9)
                    !== substr(preg_replace('/\D/', '', (string) $expectedPhone), -9)) {
                Log::warning('M-Pesa callback phone mismatch', [
                    'checkout' => $checkoutId,
                    'expected' => $expectedPhone,
                ]);

                return response()->json(['ResultCode' => 1, 'ResultDesc' => 'Phone mismatch']);
            }
        }

        $alreadyProcessed = DB::transaction(function () use ($transaction, $attempt, $success, $receipt, $paid, $description, $request) {
            $lockedTransaction = $transaction
                ? MpesaTransaction::whereKey($transaction->id)->lockForUpdate()->first()
                : null;
            $lockedAttempt = $attempt
                ? PaymentAttempt::whereKey($attempt->id)->lockForUpdate()->first()
                : null;

            if ($lockedTransaction?->status === 'COMPLETED' || $lockedAttempt?->status === 'completed') {
                return true;
            }

            if ($lockedTransaction) {
                $lockedTransaction->update([
                    'status' => $success ? 'COMPLETED' : 'FAILED',
                    'transaction_code' => $success ? $receipt : $lockedTransaction->transaction_code,
                    'amount' => $success && $paid !== null ? $paid : $lockedTransaction->amount,
                    'result_desc' => $description,
                ]);
            }

            $lockedAttempt?->update([
                'status' => $success ? 'completed' : 'failed',
                'result_desc' => $description,
                'response_payload' => $request->json()->all(),
            ]);

            return false;
        });

        return $alreadyProcessed
            ? response()->json(['ResultCode' => 0, 'ResultDesc' => 'Already processed'])
            : response()->json(['ResultCode' => 0, 'ResultDesc' => 'Accepted']);
    }

    /**
     * Poll a push while the cashier waits. When the callback has not arrived,
     * ask Daraja directly so a dropped callback does not strand the till.
     */
    public function checkStatus(Request $request, $checkoutRequestId)
    {
        $shortcode = $this->branchShortcode($request->user());

        // A branch with no M-Pesa setting has no pushes to poll. Never fall back
        // to an unscoped lookup that could expose another branch's payment.
        if (! $shortcode) {
            return response()->json(['status' => 'PENDING'], 200);
        }

        $transaction = MpesaTransaction::where('checkout_request_id', $checkoutRequestId)
            ->where('business_shortcode', $shortcode)
            ->first();

        if (! $transaction) {
            return response()->json(['status' => 'PENDING'], 200);
        }

        if ($transaction->status === 'PENDING') {
            $transaction = $this->queryDaraja($request->user(), $transaction);
        }

        return response()->json([
            'status' => $transaction->status,
            'transaction_code' => $transaction->transaction_code,
            'result_desc' => $transaction->result_desc,
        ]);
    }

    /**
     * Active fallback when Safaricom's callback is late or lost. The first
     * few seconds wait for the callback, then Daraja is asked at most every
     * five seconds per checkout.
     */
    private function queryDaraja(?object $user, MpesaTransaction $transaction): MpesaTransaction
    {
        if (! $user?->branch_id || ! $transaction->checkout_request_id) {
            return $transaction;
        }

        $settings = BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->where('method', 'mpesa')
            ->where('is_active', true)
            ->where('business_number', $transaction->business_shortcode)
            ->first();

        $creds = $settings?->credentials ?? [];

        if (! $settings
            || empty($creds['consumer_key'])
            || empty($creds['consumer_secret'])
            || empty($creds['passkey'])) {
            return $transaction;
        }

        if ($transaction->created_at?->gt(now()->subSeconds(8))
            || ! Cache::add('mpesa.query.'.$transaction->checkout_request_id, true, 5)) {
            return $transaction;
        }

        $token = $this->generateAccessToken($creds, $settings);

        if (! $token) {
            return $transaction;
        }

        $timestamp = Carbon::now()->format('YmdHis');
        $payload = [
            'BusinessShortCode' => $transaction->business_shortcode,
            'Password' => base64_encode($transaction->business_shortcode.$creds['passkey'].$timestamp),
            'Timestamp' => $timestamp,
            'CheckoutRequestID' => $transaction->checkout_request_id,
        ];

        try {
            $response = Http::withToken($token)
                ->timeout(15)
                ->post($settings->mpesaBaseUrl().'/mpesa/stkpushquery/v1/query', $payload);

            $data = (array) $response->json();
            Log::info('M-Pesa STK query', ['checkout' => $transaction->checkout_request_id, 'response' => $data]);

            $resultCode = (string) ($data['ResultCode'] ?? '');
            $description = $data['ResultDesc'] ?? ($data['errorMessage'] ?? null);
            $stillProcessing = in_array((string) ($data['errorCode'] ?? ''), ['500.001.1001'], true)
                || str_contains((string) $description, 'still under processing')
                || str_contains((string) $description, 'being processed');

            if ($resultCode === '0') {
                $transaction->update([
                    'status' => 'COMPLETED',
                    'result_desc' => $description,
                ]);
            } elseif ($resultCode !== '' && ! $stillProcessing) {
                $transaction->update([
                    'status' => 'FAILED',
                    'result_desc' => $description,
                ]);
            }

            if ($transaction->status !== 'PENDING') {
                PaymentAttempt::where('checkout_request_id', $transaction->checkout_request_id)
                    ->where('status', 'pending')
                    ->update([
                        'status' => $transaction->status === 'COMPLETED' ? 'completed' : 'failed',
                        'result_desc' => $description,
                        'response_payload' => $data,
                    ]);
            }
        } catch (\Throwable $e) {
            Log::warning('M-Pesa STK query failed', [
                'checkout' => $transaction->checkout_request_id,
                'message' => $e->getMessage(),
            ]);
        }

        return $transaction->fresh() ?? $transaction;
    }

    /**
     * Match an incoming SMS/payment to an unclaimed M-Pesa transaction.
     */
    public function verifyTransaction(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'phone' => 'required|string',
            'amount' => 'required|numeric',
            'transaction_code' => 'nullable|string|max:40',
        ]);

        if ($validator->fails()) {
            return response()->json(['error' => 'Invalid data. Please check phone and amount.'], 422);
        }

        $cleanPhone = preg_replace('/[^0-9]/', '', $request->phone);
        $last9 = substr($cleanPhone, -9);
        $code = trim((string) $request->input('transaction_code', ''));
        $shortcode = $this->branchShortcode($request->user());

        if (! $shortcode) {
            return response()->json(['error' => 'M-Pesa is not set up for this branch.'], 404);
        }

        if ($code === '' && strlen($cleanPhone) < 9) {
            return response()->json(['error' => 'Enter the full M-Pesa phone number or the receipt code.'], 422);
        }

        $match = fn ($query) => $code !== ''
            ? $query->where('transaction_code', $code)
            : $query->where('msisdn', 'LIKE', "%{$last9}")->where('amount', $request->amount);

        $transaction = MpesaTransaction::where('business_shortcode', $shortcode)
            ->where('status', 'COMPLETED')
            ->tap($match)
            ->whereNull('payment_id')
            ->latest()
            ->first();

        if (! $transaction) {
            $isUsed = MpesaTransaction::where('business_shortcode', $shortcode)
                ->tap($match)
                ->whereNotNull('payment_id')
                ->exists();

            if ($isUsed) {
                return response()->json(['error' => 'This payment has already been used.'], 409);
            }

            $label = $code !== '' ? "receipt {$code}" : "a payment from ...{$last9} for KSh {$request->amount}";

            return response()->json([
                'error' => "No confirmed M-Pesa payment found for {$label}. Ensure the SMS has arrived.",
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => "Confirmed: {$transaction->transaction_code}",
            'data' => $transaction,
        ]);
    }

    /**
     * @param  array<string, mixed>  $creds
     */
    private function generateAccessToken(array $creds, BranchPaymentSetting $settings): ?string
    {
        try {
            $response = Http::timeout(20)
                ->withBasicAuth($creds['consumer_key'], $creds['consumer_secret'])
                ->get($settings->mpesaBaseUrl().'/oauth/v1/generate?grant_type=client_credentials');

            if ($response->successful() && $response->json('access_token')) {
                return $response->json('access_token');
            }

            Log::error('M-Pesa token rejected', (array) $response->json());

            return null;
        } catch (\Throwable $e) {
            Log::error('M-Pesa token exception: '.$e->getMessage());

            return null;
        }
    }

    private function normalizePhone(?string $phone): ?string
    {
        $digits = preg_replace('/\D/', '', (string) $phone);

        if (str_starts_with($digits, '0')) {
            $digits = '254'.substr($digits, 1);
        } elseif (str_starts_with($digits, '7') || str_starts_with($digits, '1')) {
            $digits = '254'.$digits;
        }

        return preg_match('/^254(7|1)\d{8}$/', $digits) ? $digits : null;
    }

    private function branchShortcode(?object $user): ?string
    {
        if (! $user || ! $user->branch_id) {
            return null;
        }

        return BranchPaymentSetting::where('branch_id', $user->branch_id)
            ->where('method', 'mpesa')
            ->value('business_number');
    }

    private function payableClass(?string $type): ?string
    {
        return match ($type) {
            'invoice' => \App\Models\Invoice::class,
            'pos_sale' => \App\Models\PosSale::class,
            'debt' => \App\Models\DebtRepayment::class,
            default => null,
        };
    }
}
