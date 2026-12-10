import JsBarcode from 'jsbarcode';
import { useEffect, useRef } from 'react';

interface BarcodeProps {
    value: string;
    height?: number;
    width?: number;
    fontSize?: number;
    displayValue?: boolean;
    className?: string;
}

/**
 * Code128 symbol for a product barcode. Renders nothing when the value is
 * empty or cannot be encoded, so callers can keep their own fallback text.
 */
export function Barcode({
    value,
    height = 48,
    width = 1.6,
    fontSize = 12,
    displayValue = true,
    className,
}: BarcodeProps) {
    const ref = useRef<SVGSVGElement>(null);
    const trimmed = value?.trim() ?? '';

    useEffect(() => {
        if (!ref.current) {
            return;
        }

        if (!trimmed) {
            ref.current.innerHTML = '';
            return;
        }

        try {
            JsBarcode(ref.current, trimmed, {
                format: 'CODE128',
                displayValue,
                height,
                width,
                fontSize,
                margin: 4,
                background: 'transparent',
                lineColor: '#111827',
            });
        } catch {
            ref.current.innerHTML = '';
        }
    }, [trimmed, height, width, fontSize, displayValue]);

    if (!trimmed) {
        return null;
    }

    return (
        <svg
            ref={ref}
            className={className}
            role="img"
            aria-label={`Barcode ${trimmed}`}
        />
    );
}
