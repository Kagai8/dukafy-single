/* eslint-disable @typescript-eslint/no-explicit-any */
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const EDGE_TOLERANCE = 4;
const SCROLL_STEP = 220;

export default function CategoryTabs({ categories, selected, onSelect }: any) {
    const scrollerRef = useRef<HTMLDivElement>(null);
    const [edges, setEdges] = useState({ start: false, end: false });

    const updateEdges = useCallback(() => {
        const element = scrollerRef.current;
        if (!element) return;

        setEdges({
            start: element.scrollLeft > EDGE_TOLERANCE,
            end:
                element.scrollLeft + element.clientWidth <
                element.scrollWidth - EDGE_TOLERANCE,
        });
    }, []);

    useEffect(() => {
        updateEdges();

        const element = scrollerRef.current;
        if (!element) return;

        const observer = new ResizeObserver(updateEdges);
        observer.observe(element);
        element.addEventListener('scroll', updateEdges, { passive: true });
        window.addEventListener('resize', updateEdges);

        return () => {
            observer.disconnect();
            element.removeEventListener('scroll', updateEdges);
            window.removeEventListener('resize', updateEdges);
        };
    }, [updateEdges, categories.length]);

    const scrollBy = (direction: -1 | 1) => {
        scrollerRef.current?.scrollBy({
            left: direction * SCROLL_STEP,
            behavior: 'smooth',
        });
    };

    const chipClass = (active: boolean) =>
        cn(
            'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-semibold whitespace-nowrap transition-colors',
            active
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-secondary/60 text-muted-foreground hover:bg-secondary',
        );

    return (
        <div className="relative">
            {edges.start && (
                <>
                    <span className="pointer-events-none absolute inset-y-0 left-0 z-10 w-9 bg-gradient-to-r from-card to-transparent" />
                    <button
                        type="button"
                        aria-label="Scroll categories left"
                        onClick={() => scrollBy(-1)}
                        className="absolute top-1/2 left-1 z-20 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground"
                    >
                        <ChevronLeft size={13} />
                    </button>
                </>
            )}

            <div
                ref={scrollerRef}
                className={cn(
                    'flex items-center gap-1.5 overflow-x-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
                    edges.start ? 'pl-9' : 'pl-3',
                    edges.end ? 'pr-9' : 'pr-3',
                )}
            >
                <button
                    type="button"
                    onClick={() => onSelect('all')}
                    className={chipClass(selected === 'all')}
                >
                    <LayoutGrid size={12} />
                    All items
                </button>

                {categories.map((category: any) => (
                    <button
                        key={category.id}
                        type="button"
                        onClick={() => onSelect(category.id)}
                        className={chipClass(selected === category.id)}
                    >
                        {category.name}
                    </button>
                ))}
            </div>

            {edges.end && (
                <>
                    <span className="pointer-events-none absolute inset-y-0 right-0 z-10 w-9 bg-gradient-to-l from-card to-transparent" />
                    <button
                        type="button"
                        aria-label="Scroll categories right"
                        onClick={() => scrollBy(1)}
                        className="absolute top-1/2 right-1 z-20 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground"
                    >
                        <ChevronRight size={13} />
                    </button>
                </>
            )}
        </div>
    );
}
