import { cn } from '@/lib/utils';
import { ImageOff } from 'lucide-react';
import { useState } from 'react';

interface SmartImageProps {
    src?: string | null;
    alt: string;
    fallback?: string;
    fit?: 'cover' | 'contain';
    className?: string;
    imgClassName?: string;
    eager?: boolean;
}

function monogram(text: string) {
    const initials = text
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');

    return initials || '?';
}

export function SmartImage({
    src,
    alt,
    fallback,
    fit = 'cover',
    className,
    imgClassName,
    eager = false,
}: SmartImageProps) {
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const failed = !!src && failedSrc === src;

    if (!src || failed) {
        return (
            <span
                role="img"
                aria-label={alt}
                className={cn(
                    'flex items-center justify-center overflow-hidden bg-secondary/50 text-primary/60',
                    className,
                )}
            >
                {fallback ? (
                    <span className="text-[0.72em] font-semibold tracking-wide uppercase">
                        {monogram(fallback)}
                    </span>
                ) : (
                    <ImageOff className="h-[38%] w-[38%] opacity-70" />
                )}
            </span>
        );
    }

    return (
        <span
            className={cn(
                'relative block overflow-hidden bg-secondary/40',
                className,
            )}
        >
            <img
                src={src}
                alt={alt}
                loading={eager ? 'eager' : 'lazy'}
                decoding="async"
                onError={() => setFailedSrc(src)}
                className={cn(
                    'h-full w-full',
                    fit === 'cover' ? 'object-cover' : 'object-contain',
                    imgClassName,
                )}
            />
        </span>
    );
}
