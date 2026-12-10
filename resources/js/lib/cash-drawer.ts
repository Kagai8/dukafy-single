import { toast } from '@/components/custom-toast';
import { route } from 'ziggy-js';

export interface DrawerTicket {
    enabled: boolean;
    ticket?: string;
    open_url?: string;
    bridge_url?: string;
    audit_id?: number;
    expires_in?: number;
    error?: string;
}

function csrfToken(): string {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

async function postJson(url: string, body: unknown): Promise<Response> {
    return fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-XSRF-TOKEN': csrfToken(),
        },
        body: JSON.stringify(body),
    });
}

export async function requestDrawerTicket(
    saleId: number,
): Promise<DrawerTicket | null> {
    try {
        const response = await postJson(route('pos.drawer.ticket'), {
            sale_id: saleId,
        });

        return (await response.json()) as DrawerTicket;
    } catch {
        return null;
    }
}

/**
 * The bridge runs on this machine, so the browser talks to it directly.
 * It verifies the signed ticket before pulsing the drawer.
 */
export async function openDrawer(
    ticket: string,
    openUrl: string,
): Promise<{ ok: boolean; error?: string }> {
    try {
        const response = await fetch(openUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticket }),
        });
        const data = await response.json().catch(() => ({}));

        return {
            ok: response.ok && data.ok !== false,
            error: data.error,
        };
    } catch {
        return { ok: false, error: 'The drawer bridge is not reachable.' };
    }
}

export async function reportDrawerResult(
    auditId: number,
    result: 'opened' | 'failed',
    detail?: string | null,
): Promise<void> {
    try {
        await postJson(route('pos.drawer.result'), {
            audit_id: auditId,
            result,
            detail: detail ?? null,
        });
    } catch {
        // The audit row stays "issued"; the sale itself is unaffected.
    }
}

export async function triggerCashDrawer(saleId?: number | null): Promise<void> {
    if (!saleId) return;

    const ticket = await requestDrawerTicket(saleId);

    if (!ticket?.enabled || !ticket.ticket || !ticket.open_url) return;

    const outcome = await openDrawer(ticket.ticket, ticket.open_url);
    await reportDrawerResult(
        ticket.audit_id!,
        outcome.ok ? 'opened' : 'failed',
        outcome.error,
    );

    if (!outcome.ok) {
        toast.error('Sale saved, but the cash drawer did not open.');
    }
}

export interface DrawerSettings {
    enabled: boolean;
    trigger: 'all' | 'cash';
    bridge_url: string;
    transport: 'simulator' | 'os' | 'tcp' | 'serial';
    device: string | null;
    baud: number;
}

export interface BridgeDevice {
    transport: 'simulator' | 'os' | 'tcp' | 'serial';
    id: string;
    label: string;
}

/**
 * Ask the bridge on the till which printers and ports it can actually see.
 * In production this is what lets an admin pick hardware instead of typing
 * a path. Returns null when the bridge is unreachable.
 */
export async function fetchDrawerDevices(
    bridgeUrl: string,
): Promise<BridgeDevice[] | null> {
    try {
        const response = await fetch(
            `${bridgeUrl.replace(/\/$/, '')}/devices`,
            {
                headers: { Accept: 'application/json' },
            },
        );

        if (!response.ok) return null;

        const data = await response.json();

        return Array.isArray(data.devices) ? data.devices : null;
    } catch {
        return null;
    }
}

export async function testDrawerBridge(
    bridgeUrl: string,
): Promise<{ ok: boolean; error?: string }> {
    try {
        const response = await postJson(
            route('payment-settings.drawer.test'),
            {},
        );
        const ticket = (await response.json()) as DrawerTicket;

        if (!ticket.ticket) {
            return { ok: false, error: 'The app did not issue a test ticket.' };
        }

        const openUrl = `${bridgeUrl.replace(/\/$/, '')}/drawer/open`;
        const outcome = await openDrawer(ticket.ticket, openUrl);

        await reportDrawerResult(
            ticket.audit_id!,
            outcome.ok ? 'opened' : 'failed',
            outcome.error,
        );

        return outcome;
    } catch {
        return { ok: false, error: 'Could not reach the app or the bridge.' };
    }
}

export async function revealDrawerSecret(): Promise<string | null> {
    try {
        const response = await fetch(route('payment-settings.drawer.secret'), {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
        });

        if (!response.ok) return null;

        const data = await response.json();

        return data.secret ?? null;
    } catch {
        return null;
    }
}

export async function regenerateDrawerSecret(): Promise<string | null> {
    try {
        const response = await postJson(
            route('payment-settings.drawer.regenerate'),
            {},
        );

        if (!response.ok) return null;

        const data = await response.json();

        return data.secret ?? null;
    } catch {
        return null;
    }
}
