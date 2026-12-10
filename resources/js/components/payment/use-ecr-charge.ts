/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from '@/components/custom-toast';
import type { PaymentLine } from '@/components/payment/types';
import axios from 'axios';
import { useCallback, useState } from 'react';

export type EcrChargeStatus =
    | 'idle'
    | 'sending'
    | 'waiting'
    | 'success'
    | 'failed';

export interface EcrTerminalConfig {
    bridge_url?: string | null;
    bank_name?: string | null;
    terminal_id?: string | null;
    auth_mode?: 'simulated' | 'live';
}

interface UseEcrChargeOptions {
    line: PaymentLine;
    onChange: (updates: Partial<PaymentLine>) => void;
    terminal?: EcrTerminalConfig | null;
}

interface EcrTicket {
    enabled: boolean;
    ticket?: string;
    charge_url?: string;
    reference?: string;
    error?: string;
}

interface EcrResult {
    ok?: boolean;
    approved?: boolean;
    reference?: string;
    rrn?: string | null;
    auth_code?: string | null;
    last4?: string | null;
    brand?: string | null;
    message?: string | null;
    error?: string;
}

function errorMessage(requestError: any, fallback: string): string {
    const payload = requestError?.response?.data;

    if (payload?.error) return payload.error;

    if (payload?.errors && typeof payload.errors === 'object') {
        const first = Object.values(payload.errors)[0] as unknown;

        if (Array.isArray(first) && first.length > 0) {
            return String(first[0]);
        }
    }

    return requestError?.message || fallback;
}

/**
 * Charges the branch's card terminal through the local bridge. The app signs
 * the amount; the bridge drives the PDQ and returns the approval fields the
 * payment row already stores (approval code, last four, brand).
 */
export function useEcrCharge({
    line,
    onChange,
    terminal,
}: UseEcrChargeOptions) {
    const [status, setStatus] = useState<EcrChargeStatus>('idle');
    const [error, setError] = useState('');

    const charge = useCallback(async () => {
        const amount = Number(line.amount);

        if (!amount || amount <= 0) {
            toast.error('Enter an amount first.');
            return;
        }

        setStatus('sending');
        setError('');

        try {
            const { data } = await axios.post<EcrTicket>(
                '/pos/card/ecr/ticket',
                { amount },
            );

            if (!data.enabled || !data.ticket || !data.charge_url) {
                throw new Error(
                    data.error ??
                        'The card terminal is not configured at this branch.',
                );
            }

            setStatus('waiting');

            const response = await fetch(data.charge_url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ticket: data.ticket }),
            });
            const result = (await response
                .json()
                .catch(() => ({}))) as EcrResult;

            if (!response.ok || result.ok === false) {
                throw new Error(
                    result.error ?? 'The card terminal bridge did not answer.',
                );
            }

            if (!result.approved) {
                setStatus('failed');
                setError(
                    result.message ??
                        'The terminal declined this card. Ask for another card.',
                );
                return;
            }

            onChange({
                transaction_ref: result.rrn || data.reference || '',
                cardAuthCode: result.auth_code ?? '',
                cardLastFour: result.last4 ?? '',
                cardBrand: result.brand ?? line.cardBrand ?? 'Visa',
                cardGateway: 'ecr',
                verified: true,
            });
            setStatus('success');
        } catch (requestError: any) {
            setStatus('failed');
            setError(
                errorMessage(
                    requestError,
                    'Could not reach the card terminal. Check the bridge on the till.',
                ),
            );
        }
    }, [line, onChange]);

    return { status, error, charge, terminal };
}
