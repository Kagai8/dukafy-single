/**
 * Pulls the "this record is still used" reasons an Inertia delete returned in
 * the `delete_error` bag, whichever shape the server sent them in.
 */
export function deletionBlockers(err: unknown): string[] {
    const bag = (err ?? {}) as {
        delete_error?: unknown;
        errors?: { delete_error?: unknown };
    };
    const value = bag.delete_error ?? bag.errors?.delete_error;

    if (Array.isArray(value)) {
        return value.map((item) => String(item));
    }

    if (typeof value === 'string' && value !== '') {
        return [value];
    }

    return [];
}

/** Formats blockers as a toast body: "Cannot delete ...:\n• reason". */
export function deletionMessage(
    subject: string,
    blockers: string[],
    fallback: string,
): string {
    if (blockers.length === 0) {
        return fallback;
    }

    return `Cannot delete ${subject}:\n${blockers
        .map((reason) => `• ${reason}`)
        .join('\n')}`;
}
