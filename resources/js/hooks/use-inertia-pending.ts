import { router } from '@inertiajs/react';
import { useEffect, useState } from 'react';

/** True while an Inertia request is in flight, after a short delay to avoid flicker. */
export function useInertiaPending(delay = 160) {
    const [pending, setPending] = useState(false);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;

        const start = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => setPending(true), delay);
        };

        const finish = () => {
            if (timer) clearTimeout(timer);
            setPending(false);
        };

        const removeStart = router.on('start', start);
        const removeFinish = router.on('finish', finish);

        return () => {
            if (timer) clearTimeout(timer);
            removeStart();
            removeFinish();
        };
    }, [delay]);

    return pending;
}
