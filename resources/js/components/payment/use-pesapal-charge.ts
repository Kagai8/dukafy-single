/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
import type { PaymentLine } from '@/components/payment/types';
import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UsePesapalChargeOptions {
    line: PaymentLine;
    onChange: (updates: Partial<PaymentLine>) => void;
}

export type PesapalChargeStatus =
    | 'idle'
    | 'creating'
    | 'waiting'
    | 'success'
    | 'failed';

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40;

export function usePesapalCharge({ line, onChange }: UsePesapalChargeOptions) {
    const [status, setStatus] = useState<PesapalChargeStatus>('idle');
    const [error, setError] = useState('');
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const stopPolling = useCallback(() => {
        if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => stopPolling();
    }, [stopPolling]);

    const markVerified = useCallback(
        (reference: string) => {
            onChange({
                transaction_ref: reference,
                cardAuthCode: reference,
                cardGateway: 'pesapal',
                verified: true,
            });
            setStatus('success');
        },
        [onChange],
    );

    const startPolling = useCallback(
        (attemptId: number, reference: string) => {
            let attempts = 0;

            pollRef.current = setInterval(async () => {
                attempts += 1;

                try {
                    const response = await axios.get(
                        `/card/pesapal/status/${attemptId}`,
                    );

                    if (response.data.status === 'completed') {
                        stopPolling();
                        markVerified(response.data.reference || reference);
                        return;
                    }

                    if (response.data.status === 'failed') {
                        stopPolling();
                        setStatus('failed');
                        setError(
                            response.data.result_desc ||
                                'Pesapal did not complete this payment.',
                        );
                        return;
                    }

                    if (attempts >= MAX_POLL_ATTEMPTS) {
                        stopPolling();
                        setStatus('failed');
                        setError(
                            'Timed out waiting for Pesapal. Check the Pesapal dashboard, or record the card manually.',
                        );
                    }
                } catch {
                    // Transient errors: keep polling until the attempt cap.
                }
            }, POLL_INTERVAL_MS);
        },
        [markVerified, stopPolling],
    );

    const charge = useCallback(async () => {
        if (!line.amount || Number(line.amount) <= 0) {
            toast.error('Enter an amount first.');
            return;
        }

        setStatus('creating');
        setError('');

        try {
            const response = await axios.post('/card/pesapal/initiate', {
                amount: line.amount,
                reference: line.transaction_ref || null,
                description: 'Card payment',
            });

            const redirectUrl = response.data.redirect_url;

            if (!redirectUrl) {
                throw new Error('Pesapal did not return a payment page.');
            }

            window.open(redirectUrl, '_blank', 'noopener,noreferrer');
            setStatus('waiting');
            startPolling(response.data.attempt_id, response.data.reference);
        } catch (requestError: any) {
            setStatus('failed');
            setError(
                requestError.response?.data?.error ||
                    requestError.message ||
                    'Could not start the card payment.',
            );
        }
    }, [line, startPolling]);

    return { status, error, charge };
}
