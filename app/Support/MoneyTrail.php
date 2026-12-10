<?php

namespace App\Support;

use App\Models\CustomerDebt;
use App\Models\DebtAllocation;
use App\Models\DebtRepayment;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * Single source of truth for "how much cash has actually moved" on a sale.
 *
 * An invoice can be settled partly on account (method=credit_limit): that
 * settles the balance but is not cash. Refunds, returns and change are cash
 * out. Every controller asks this class instead of trusting paid_amount.
 */
final class MoneyTrail
{
    public static function cashIn(Model $payable): float
    {
        $direct = (float) Payment::query()
            ->where('payable_type', $payable::class)
            ->where('payable_id', $payable->getKey())
            ->where('status', 'completed')
            ->where('method', '!=', 'credit_limit')
            ->sum('amount');

        return round($direct + self::repaymentCash($payable), 2);
    }

    /**
     * Cash collected later through the debt register still belongs to the
     * document whose debt it settled.
     */
    private static function repaymentCash(Model $payable): float
    {
        $debtIds = CustomerDebt::query()
            ->where('source_type', $payable::class)
            ->where('source_id', $payable->getKey())
            ->pluck('id');

        if ($debtIds->isEmpty()) {
            return 0.0;
        }

        return round((float) DebtAllocation::query()
            ->join('debt_repayments', 'debt_repayments.id', '=', 'debt_allocations.debt_repayment_id')
            ->join('payments', function ($join) {
                $join->on('payments.payable_id', '=', 'debt_repayments.id')
                    ->where('payments.payable_type', '=', DebtRepayment::class);
            })
            ->whereIn('debt_allocations.customer_debt_id', $debtIds)
            ->where('payments.status', 'completed')
            ->where('payments.method', '!=', 'credit_limit')
            ->sum('debt_allocations.amount'), 2);
    }

    /**
     * Balance already sitting on the customer's account for this invoice.
     * Used to stop the same invoice balance being put on account twice.
     */
    public static function invoiceDebtBalance(Invoice $invoice): float
    {
        return (float) CustomerDebt::query()
            ->where('source_type', Invoice::class)
            ->where('source_id', $invoice->getKey())
            ->where('status', 'active')
            ->sum('balance');
    }

    public static function creditSettled(Model $payable): float
    {
        return round((float) Payment::query()
            ->where('payable_type', $payable::class)
            ->where('payable_id', $payable->getKey())
            ->where('status', 'completed')
            ->where('method', 'credit_limit')
            ->sum('amount'), 2);
    }

    public static function changeGiven(Model $payable): float
    {
        $column = $payable instanceof Invoice ? 'invoice_id' : 'pos_sale_id';

        return round((float) PaymentToCustomer::query()
            ->where($column, $payable->getKey())
            ->where('type', 'change')
            ->sum('amount'), 2);
    }

    public static function refundedOut(Model $payable): float
    {
        $column = $payable instanceof Invoice ? 'invoice_id' : 'pos_sale_id';

        return round((float) PaymentToCustomer::query()
            ->where($column, $payable->getKey())
            ->where('type', 'refund')
            ->sum('amount'), 2);
    }

    /**
     * Cash still available to hand back to the customer.
     */
    public static function refundableCash(Model $payable): float
    {
        return max(
            round(self::cashIn($payable) - self::changeGiven($payable) - self::refundedOut($payable), 2),
            0
        );
    }

    /**
     * Reduce the open debt created by a sale/invoice and return how much was
     * actually applied, so a cancelled credit return can be reversed exactly.
     */
    public static function reduceSourceDebt(Model $source, float $amount): float
    {
        if ($amount <= 0) {
            return 0.0;
        }

        $left = round($amount, 2);
        $applied = 0.0;

        $debts = CustomerDebt::query()
            ->where('source_type', $source::class)
            ->where('source_id', $source->getKey())
            ->where('status', 'active')
            ->orderBy('due_date')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($debts as $debt) {
            if ($left <= 0) {
                break;
            }

            $reduction = min($left, (float) $debt->balance);
            $debt->balance = round((float) $debt->balance - $reduction, 2);

            if ($debt->balance <= 0.009) {
                $debt->balance = 0;
                $debt->status = 'cleared';
                $debt->settled_at = now();
            }

            $debt->save();
            $left = round($left - $reduction, 2);
            $applied = round($applied + $reduction, 2);
        }

        return $applied;
    }

    public static function reduceInvoiceDebt(Invoice $invoice, float $amount): void
    {
        self::reduceSourceDebt($invoice, $amount);
    }

    /**
     * Put back an amount that a now-cancelled credit return had taken off the
     * document's debt, never more than the debt's original principal.
     */
    public static function restoreSourceDebt(Model $source, float $amount): float
    {
        if ($amount <= 0 || ! $source->customer_id) {
            return 0.0;
        }

        $left = round($amount, 2);
        $restored = 0.0;

        $debts = CustomerDebt::query()
            ->where('source_type', $source::class)
            ->where('source_id', $source->getKey())
            ->orderBy('due_date')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($debts as $debt) {
            if ($left <= 0) {
                break;
            }

            $room = round((float) $debt->principal_amount - (float) $debt->balance, 2);

            if ($room <= 0.009) {
                continue;
            }

            $restore = min($left, $room);
            $debt->balance = round((float) $debt->balance + $restore, 2);
            $debt->status = 'active';
            $debt->settled_at = null;
            $debt->written_off_at = null;
            $debt->save();

            $left = round($left - $restore, 2);
            $restored = round($restored + $restore, 2);
        }

        if ($left > 0.009) {
            CustomerDebt::create([
                'customer_id' => $source->customer_id,
                'branch_id' => $source->branch_id,
                'user_id' => auth()->id(),
                'source_type' => $source::class,
                'source_id' => $source->getKey(),
                'principal_amount' => $left,
                'balance' => $left,
                'due_date' => now()->addDays(30),
                'status' => 'active',
                'notes' => 'Reinstated by a cancelled credit return',
            ]);
            $restored = round($restored + $left, 2);
        }

        return $restored;
    }

    /**
     * A manual/gateway reference must settle one document only.
     */
    public static function assertReferenceUnused(?string $reference): void
    {
        if (! $reference) {
            return;
        }

        // Serialise claims on the same reference so two concurrent checkouts
        // cannot both pass the check and post the receipt twice.
        DB::select('SELECT pg_advisory_xact_lock(?)', [crc32('payment-reference:'.strtoupper($reference))]);

        if (Payment::query()
            ->where('transaction_ref', $reference)
            ->where('status', 'completed')
            ->exists()) {
            throw new \RuntimeException("Reference {$reference} has already been recorded on another payment.");
        }
    }

    /**
     * Record money handed back (refund or change) with branch attribution.
     */
    public static function payOut(
        string $type,
        float $amount,
        string $method,
        ?Invoice $invoice,
        ?PosSale $posSale,
        ?int $customerId,
        ?string $notes = null,
        ?string $reference = null,
    ): PaymentToCustomer {
        return PaymentToCustomer::create([
            'branch_id' => $invoice?->branch_id ?? $posSale?->branch_id,
            'user_id' => auth()->id(),
            'customer_id' => $customerId,
            'invoice_id' => $invoice?->id,
            'pos_sale_id' => $posSale?->id,
            'amount' => round($amount, 2),
            'type' => $type,
            'method' => $method,
            'reference' => $reference,
            'notes' => $notes,
            'payment_date' => now(),
        ]);
    }
}
