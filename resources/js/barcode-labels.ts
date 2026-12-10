import JsBarcode from 'jsbarcode';

/**
 * Standalone print views (labels) carry empty SVGs with data-barcode; this
 * entry fills them in before the user prints. The human-readable code is
 * printed server-side, so a failed render still leaves a usable label.
 */
function renderBarcodes() {
    document
        .querySelectorAll<SVGSVGElement>('svg[data-barcode]')
        .forEach((svg) => {
            const value = svg.dataset.barcode?.trim();

            if (!value) {
                return;
            }

            try {
                JsBarcode(svg, value, {
                    format: 'CODE128',
                    displayValue: false,
                    height: Number(svg.dataset.height ?? 40),
                    width: 1.5,
                    margin: 0,
                    background: '#ffffff',
                    lineColor: '#111827',
                });
                svg.removeAttribute('style');
                svg.style.width = '100%';
                svg.style.height = 'auto';
            } catch {
                // Keep the printed code text as the fallback.
            }
        });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderBarcodes);
} else {
    renderBarcodes();
}
