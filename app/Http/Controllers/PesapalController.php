<?php

namespace App\Http\Controllers;

use App\Models\BranchPaymentSetting;
use App\Models\PaymentAttempt;
use App\Support\PesapalGateway;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PesapalController extends Controller
{
    /**
     * Open a card payment on Pesapal's hosted page. The till then polls
     * status; nothing depends on a callback reaching this server.
     */
    public function initiate(Request $request)
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:1',
            'reference' => 'nullable|string|max:120',
            'description' => 'nullable|string|max:120',
        ]);

        $user = $request->user();
        $setting = $user?->branch_id ? PesapalGateway::settingFor((int) $user->branch_id) : null;

        if (! $setting) {
            return response()->json([
                'error' => 'Card payments are not enabled for this branch. Turn on the card setting in Payment Settings.',
            ], 400);
        }

        $merchantReference = 'CARD-'.strtoupper(Str::random(10));

        try {
            $attempt = PesapalGateway::initiate(
                $setting,
                (float) $validated['amount'],
                $merchantReference,
                $validated['description'] ?? null,
            );
        } catch (\RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }

        return response()->json([
            'success' => true,
            'attempt_id' => $attempt->id,
            'reference' => $merchantReference,
            'redirect_url' => $attempt->response_payload['redirect_url'] ?? null,
        ]);
    }

    /**
     * Polled by the till while the customer pays on Pesapal.
     */
    public function status(Request $request, PaymentAttempt $attempt)
    {
        $user = $request->user();

        $visible = $user?->isGlobal() || (int) $attempt->branch_id === (int) $user?->branch_id;

        if (! $visible || $attempt->method !== 'card' || $attempt->provider !== PesapalGateway::PROVIDER) {
            return response()->json(['status' => 'pending'], 200);
        }

        $attempt = PesapalGateway::refresh($attempt);

        return response()->json([
            'status' => $attempt->status,
            'reference' => $attempt->reference,
            'result_desc' => $attempt->result_desc,
        ]);
    }

    /**
     * Public return page opened after the customer finishes on Pesapal.
     * Confirms the payment immediately so the till does not wait.
     */
    public function returnPage(Request $request, string $token)
    {
        $setting = BranchPaymentSetting::where('webhook_token', $token)->first();

        if (! $setting?->isPesapal()) {
            abort(404);
        }

        $trackingId = $request->query('orderTrackingId')
            ?? $request->query('OrderTrackingId')
            ?? $request->input('orderTrackingId');

        $attempt = $trackingId
            ? PaymentAttempt::where('checkout_request_id', $trackingId)
                ->where('branch_id', $setting->branch_id)
                ->first()
            : null;

        if ($attempt) {
            $attempt = PesapalGateway::refresh($attempt);
        }

        return response()->view('payments.pesapal-return', [
            'status' => $attempt?->status ?? 'pending',
            'message' => $attempt?->result_desc,
            'reference' => $attempt?->reference,
        ]);
    }

    /**
     * Pesapal IPN. Status is never trusted from this body; it only prompts a
     * fresh status query, which keeps the confirmation authoritative.
     */
    public function ipn(Request $request, string $token)
    {
        $setting = BranchPaymentSetting::where('webhook_token', $token)->first();

        if (! $setting?->isPesapal()) {
            abort(404);
        }

        $trackingId = $request->input('orderTrackingId')
            ?? $request->input('OrderTrackingId')
            ?? $request->input('order_tracking_id');

        $attempt = null;

        if ($trackingId) {
            $attempt = PaymentAttempt::where('checkout_request_id', $trackingId)
                ->where('branch_id', $setting->branch_id)
                ->first();

            if ($attempt) {
                PesapalGateway::refresh($attempt);
            }
        }

        return response()->json([
            'orderNotificationType' => $request->input('orderNotificationType', 'IPNCHANGE'),
            'orderTrackingId' => $trackingId,
            'orderMerchantReference' => $request->input('orderMerchantReference', $attempt?->reference),
            'status' => 200,
        ]);
    }
}
