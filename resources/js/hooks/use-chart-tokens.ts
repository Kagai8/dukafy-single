import { useEffect, useState } from 'react';

export interface ChartTokens {
    primary: string;
    success: string;
    warning: string;
    border: string;
    card: string;
    mutedForeground: string;
    popover: string;
    popoverForeground: string;
}

const FALLBACK: ChartTokens = {
    primary: '#047857',
    success: '#059669',
    warning: '#b45309',
    border: '#e4eae6',
    card: '#ffffff',
    mutedForeground: '#64716a',
    popover: '#ffffff',
    popoverForeground: '#10231a',
};

function readTokens(): ChartTokens {
    if (typeof window === 'undefined') {
        return FALLBACK;
    }

    const styles = getComputedStyle(document.documentElement);
    const read = (name: keyof ChartTokens, variable: string) =>
        styles.getPropertyValue(variable).trim() || FALLBACK[name];

    return {
        primary: read('primary', '--primary'),
        success: read('success', '--success'),
        warning: read('warning', '--warning'),
        border: read('border', '--border'),
        card: read('card', '--card'),
        mutedForeground: read('mutedForeground', '--muted-foreground'),
        popover: read('popover', '--popover'),
        popoverForeground: read('popoverForeground', '--popover-foreground'),
    };
}

/** Resolved theme colours for recharts SVG attributes (var() is unreliable there). */
export function useChartTokens(): ChartTokens {
    const [tokens, setTokens] = useState<ChartTokens>(readTokens);

    useEffect(() => {
        const sync = () => setTokens(readTokens());
        sync();

        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
        });

        return () => observer.disconnect();
    }, []);

    return tokens;
}
