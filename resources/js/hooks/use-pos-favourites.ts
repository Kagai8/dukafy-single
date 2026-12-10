import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'dukafy.pos.favourites';

function readFavourites(): number[] {
    if (typeof window === 'undefined') return [];

    try {
        const raw = JSON.parse(
            window.localStorage.getItem(STORAGE_KEY) ?? '[]',
        );

        return Array.isArray(raw)
            ? raw.filter((id): id is number => Number.isInteger(id))
            : [];
    } catch {
        return [];
    }
}

export function usePosFavourites() {
    const [ids, setIds] = useState<number[]>([]);

    useEffect(() => {
        setIds(readFavourites());
    }, []);

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
        } catch {
            // Storage unavailable (private mode) – favourites stay in-memory.
        }
    }, [ids]);

    const toggle = useCallback((id: number) => {
        setIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
        );
    }, []);

    const isFavourite = useCallback((id: number) => ids.includes(id), [ids]);

    return { ids, toggle, isFavourite };
}
