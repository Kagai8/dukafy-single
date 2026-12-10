/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
import type { PaymentLine, StkStatus } from '@/components/payment/types';
import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UseMpesaVerificationOptions {
    line: PaymentLine;
    onChange: (updates: Partial<PaymentLine>) => void;
    successDelay?: number;
}

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 20;

export function useMpesaVerification({
    line,
    onChange,
    successDelay = 1500,
}: UseMpesaVerificationOptions) {
    const [status, setStatus] = useState<StkStatus>('idle');
    const [error, setError] = useState('');
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const dismissRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const stopPolling = useCallback(() => {
        if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            stopPolling();
            if (dismissRef.current) clearTimeout(dismissRef.current);
        };
    }, [stopPolling]);

    const markVerified = useCallback(
        (transactionRef: string) => {
            onChange({
                transaction_ref: transactionRef,
                verified: true,
            });
            setStatus('success');
            dismissRef.current = setTimeout(() => {
                setStatus('idle');
            }, successDelay);
        },
        [onChange, successDelay],
    );

    const startPolling = useCallback(
        (checkoutId: string) => {
            let attempts = 0;

            pollRef.current = setInterval(async () => {
                attempts += 1;

                try {
                    const response = await axios.get(
                        `/mpesa/status/${checkoutId}`,
                    );
                    const result = response.data.status;

                    if (result === 'COMPLETED') {
                        stopPolling();
                        markVerified(
                            response.data.transaction_code || checkoutId,
                        );

                        return;
                    }

                    if (result === 'FAILED') {
                        stopPolling();
                        setStatus('failed');
                        setError(response.data.result_desc || 'User cancelled');
                        return;
                    }

                    if (attempts >= MAX_POLL_ATTEMPTS) {
                        stopPolling();
                        setStatus('failed');
                        setError('Timed out waiting for M-Pesa.');
                    }
                } catch {
                    // Transient network errors: keep polling until the attempt cap.
                }
            }, POLL_INTERVAL_MS);
        },
        [markVerified, stopPolling],
    );

    const push = useCallback(async () => {
        if (!line.mpesaPhone || line.mpesaPhone.length < 9) {
            toast.error('Enter a valid phone number.');
            return;
        }

        if (!line.amount || Number(line.amount) <= 0) {
            toast.error('Enter an amount first.');
            return;
        }

        setStatus('sending');
        setError('');

        try {
            const response = await axios.post('/mpesa/stk-push', {
                phone: line.mpesaPhone,
                amount: line.amount,
            });

            if (response.data.success) {
                setStatus('waiting_for_pin');
                startPolling(response.data.checkout_request_id);
            }
        } catch (requestError: any) {
            setStatus('failed');
            setError(
                requestError.response?.data?.error || 'Connection failed.',
            );
        }
    }, [line, startPolling]);

    const verify = useCallback(async () => {
        if (!line.mpesaPhone || line.mpesaPhone.length < 9) {
            toast.error('Enter the customer phone number to verify.');
            return;
        }

        if (!line.amount || Number(line.amount) <= 0) {
            toast.error('Enter the amount paid before verifying.');
            return;
        }

        setStatus('verifying');
        setError('');

        try {
            const response = await axios.post('/mpesa/verify', {
                phone: line.mpesaPhone,
                amount: line.amount,
            });

            if (response.data.success) {
                markVerified(response.data.data.transaction_code);
            }
        } catch (requestError: any) {
            setStatus('failed');
            setError(
                requestError.response?.data?.error ||
                    'Payment not found yet. Please wait for the SMS.',
            );
        }
    }, [line, markVerified]);

    const dismiss = useCallback(() => setStatus('idle'), []);

    return { status, error, push, verify, dismiss };
}
