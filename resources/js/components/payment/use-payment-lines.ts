import {
    createPaymentLine,
    methodMeta,
    toPaymentPayload,
    type PaymentLine,
    type PaymentMethod,
    type PaymentPayload,
} from '@/components/payment/types';
import { useCallback, useMemo, useState } from 'react';

export type PaymentMode = 'single' | 'split';

export interface PaymentTotals {
    tendered: number;
    remaining: number;
    isOverpaid: boolean;
    isUnderpaid: boolean;
}

interface UsePaymentLinesOptions {
    amountDue: number;
    allowedMethods?: PaymentMethod[];
}

const EPSILON = 0.009;

export function usePaymentLines({
    amountDue,
    allowedMethods,
}: UsePaymentLinesOptions) {
    const [mode, setMode] = useState<PaymentMode>('single');
    const defaultMethod: PaymentMethod = allowedMethods?.[0] ?? 'cash';
    const [lines, setLines] = useState<PaymentLine[]>(() => [
        createPaymentLine(amountDue, defaultMethod),
    ]);

    const reset = useCallback(
        (
            amount: number | string = amountDue,
            method: PaymentMethod = defaultMethod,
        ) => {
            setMode('single');
            setLines([createPaymentLine(amount, method)]);
        },
        [amountDue, defaultMethod],
    );

    const resetSplit = useCallback(
        (amount: number | string = amountDue) => {
            setMode('split');
            setLines([
                createPaymentLine(amount, defaultMethod),
                createPaymentLine('', defaultMethod),
            ]);
        },
        [amountDue, defaultMethod],
    );

    const chooseMode = useCallback(
        (next: PaymentMode) => {
            if (next === mode) return;

            if (next === 'single') {
                setMode('single');
                setLines([createPaymentLine(amountDue, defaultMethod)]);
                return;
            }

            setMode('split');
            setLines((prev) =>
                prev.length > 1
                    ? prev
                    : [...prev, createPaymentLine('', defaultMethod)],
            );
        },
        [amountDue, defaultMethod, mode],
    );

    const updateLine = useCallback(
        (id: number, updates: Partial<PaymentLine>) => {
            setLines((prev) =>
                prev.map((line) =>
                    line.id === id ? { ...line, ...updates } : line,
                ),
            );
        },
        [],
    );

    const addLine = useCallback(() => {
        setLines((prev) => [...prev, createPaymentLine('', defaultMethod)]);
    }, [defaultMethod]);

    const removeLine = useCallback((id: number) => {
        setLines((prev) => prev.filter((line) => line.id !== id));
    }, []);

    const totals = useMemo<PaymentTotals>(() => {
        const tendered = lines.reduce(
            (sum, line) => sum + Number(line.amount || 0),
            0,
        );
        const remaining = amountDue - tendered;

        return {
            tendered,
            remaining,
            isOverpaid: remaining < -EPSILON,
            isUnderpaid: remaining > EPSILON,
        };
    }, [amountDue, lines]);

    const hasUnverified = lines.some(
        (line) =>
            methodMeta(line.method)?.requiresVerification && !line.verified,
    );

    const everyLineHasAmount =
        lines.length > 0 && lines.every((line) => Number(line.amount) > 0);

    const hasCardDetails = lines.every((line) => {
        if (line.method !== 'card') return true;

        if (line.cardGateway === 'pesapal') {
            return Boolean(line.transaction_ref);
        }

        return (
            (line.cardLastFour ?? '').length === 4 &&
            Boolean(line.cardAuthCode || line.transaction_ref)
        );
    });

    const payments = useMemo<PaymentPayload[]>(
        () => toPaymentPayload(lines),
        [lines],
    );

    return {
        mode,
        lines,
        chooseMode,
        reset,
        resetSplit,
        updateLine,
        addLine,
        removeLine,
        totals,
        hasUnverified,
        everyLineHasAmount,
        hasCardDetails,
        payments,
        allowedMethods,
    };
}
