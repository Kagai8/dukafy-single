import { RecordSheet } from '@/components/record-sheet';
import { formatMoney } from '@/lib/format';
import { CalendarClock, CalendarDays, UserRound } from 'lucide-react';

export interface PosSessionRecordData {
    id: number;
    user_name: string;
    branch_name: string;
    start_time: string;
    end_time: string;
    opening_cash: number;
    closing_cash: number;
    cash_difference: number;
    status: string;
    notes: string | null;
}

const money = (value: number) => `KSh ${formatMoney(value)}`;

export function PosSessionRecord({
    session,
}: {
    session: PosSessionRecordData;
}) {
    const difference = Number(session.cash_difference || 0);
    const notes = session.notes && session.notes !== '-' ? session.notes : null;
    const isOpen = session.status.toLowerCase() === 'open';

    return (
        <RecordSheet
            reference={`Session #${session.id}`}
            status={session.status}
            tone={isOpen ? 'info' : 'neutral'}
            amount={Number(
                isOpen ? session.opening_cash : session.closing_cash || 0,
            )}
            amountCaption={isOpen ? 'Opening float' : 'Closing cash'}
            partyLabel="Cashier"
            partyName={session.user_name}
            partyIcon={UserRound}
            contextLabel="Branch"
            contextValue={session.branch_name}
            meta={[
                {
                    icon: CalendarDays,
                    label: 'Opened',
                    value: session.start_time,
                },
                {
                    icon: CalendarClock,
                    label: 'Closed',
                    value: isOpen ? 'Still open' : session.end_time,
                },
            ]}
            facts={[
                { label: 'Float at open', value: money(session.opening_cash) },
                ...(isOpen
                    ? [
                          {
                              label: 'Counted at close',
                              value: 'Not counted yet',
                          },
                      ]
                    : [
                          {
                              label: 'Counted at close',
                              value: money(session.closing_cash),
                          },
                          {
                              label: 'Difference',
                              value:
                                  difference === 0
                                      ? 'Balanced'
                                      : `${difference > 0 ? 'Over' : 'Short'} ${money(Math.abs(difference))}`,
                              tone:
                                  difference === 0
                                      ? ('success' as const)
                                      : ('danger' as const),
                          },
                      ]),
            ]}
            note={notes}
            noteTitle="Shift notes"
        />
    );
}
