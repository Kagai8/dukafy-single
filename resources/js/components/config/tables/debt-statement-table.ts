/* eslint-disable @typescript-eslint/no-explicit-any */
export const DebtStatementTableConfig = {
    moduleName: 'Statement',

    columns: [
        {
            label: 'Date',
            key: 'date',
            type: 'date-time',
            className: 'p-4 border text-center text-muted-foreground',
            sortable: true,
        },
        {
            label: 'Reference',
            key: 'source_ref',
            className: 'p-4 border font-mono font-bold text-foreground',
        },
        {
            label: 'Due Date',
            key: 'due_date',
            type: 'date-time',
            className: 'p-4 border text-center text-muted-foreground',
        },
        {
            label: 'Overdue (Days)',
            key: 'days_overdue',
            className: 'p-4 border text-center font-semibold',
            // Simple conditional styling for overdue items
            conditionalClass: (row: any) =>
                row.days_overdue > 0
                    ? 'text-destructive bg-destructive/10'
                    : 'text-success',
        },
        {
            label: 'Original Amount',
            key: 'original_amount',
            type: 'currency',
            className: 'p-4 border text-right text-muted-foreground',
        },
        {
            label: 'Balance Remaining',
            key: 'balance',
            type: 'currency',
            className: 'p-4 border text-right font-black text-foreground',
        },
        {
            label: 'Status',
            key: 'status', // active, cleared
            type: 'tag-status',
            className: 'p-4 border text-center font-bold',
        },
    ],

    actions: [
        // We can add "View Source Invoice" later if needed
    ],
};
