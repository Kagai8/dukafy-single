import { useCallback, useEffect, useState } from 'react';

export type Appearance = 'light' | 'dark' | 'system';

// Versioned key so the light mock is the first impression after the redesign.
const STORAGE_KEY = 'dukafy-appearance';

function preferredAppearance(): Appearance {
    if (typeof window === 'undefined') {
        return 'light';
    }

    const stored = window.localStorage.getItem(STORAGE_KEY);

    if (stored === 'light' || stored === 'dark' || stored === 'system') {
        return stored;
    }

    return 'light';
}

function applyAppearance(appearance: Appearance) {
    if (typeof document === 'undefined') {
        return;
    }

    const isDark =
        appearance === 'dark' ||
        (appearance === 'system' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);

    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

export function initializeTheme() {
    applyAppearance(preferredAppearance());
}

export function useAppearance() {
    const [appearance, setAppearance] =
        useState<Appearance>(preferredAppearance);

    useEffect(() => {
        applyAppearance(appearance);

        if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_KEY, appearance);
            document.cookie = `${STORAGE_KEY}=${appearance};path=/;max-age=31536000;samesite=lax`;
        }

        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => applyAppearance(appearance);
        media.addEventListener('change', onChange);

        return () => media.removeEventListener('change', onChange);
    }, [appearance]);

    const updateAppearance = useCallback(
        (next: Appearance) => setAppearance(next),
        [],
    );

    return { appearance, updateAppearance } as const;
}
