import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    BrowserMultiFormatReader,
    type IScannerControls,
} from '@zxing/browser';
import { CameraOff, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface BarcodeScanDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDetected: (value: string) => void;
}

/**
 * Camera scanner for phones, tablets and laptops. A Bluetooth/USB scanner still
 * types into the field (keyboard wedge); this covers machines without one.
 * getUserMedia only exists in a secure context, so plain-HTTP LAN testing falls
 * back to a clear explanation instead of a silent failure.
 */
export function BarcodeScanDialog({
    open,
    onOpenChange,
    onDetected,
}: BarcodeScanDialogProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const controlsRef = useRef<IScannerControls | null>(null);
    const detectedRef = useRef(false);
    const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>(
        'starting',
    );
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            return;
        }

        detectedRef.current = false;
        setStatus('starting');
        setError(null);

        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
            setStatus('error');
            setError(
                'The camera needs HTTPS or localhost. Use a Bluetooth scanner or type the code for now — the camera will work on the live site.',
            );
            return;
        }

        let cancelled = false;
        const reader = new BrowserMultiFormatReader();
        const video = videoRef.current;

        reader
            .decodeFromConstraints(
                {
                    video: {
                        facingMode: { ideal: 'environment' },
                        width: { ideal: 1280 },
                        height: { ideal: 720 },
                    },
                },
                video ?? undefined,
                (result) => {
                    if (!result || detectedRef.current) {
                        return;
                    }

                    detectedRef.current = true;
                    onDetected(result.getText().trim());
                    onOpenChange(false);
                },
            )
            .then((controls) => {
                if (cancelled) {
                    controls.stop();
                    return;
                }

                controlsRef.current = controls;
                setStatus('scanning');
            })
            .catch((cause: unknown) => {
                if (cancelled) {
                    return;
                }

                const name = cause instanceof Error ? cause.name : '';
                setStatus('error');
                setError(
                    name === 'NotAllowedError'
                        ? 'Camera access was blocked. Allow the camera for this site, then try again.'
                        : name === 'NotFoundError'
                          ? 'No camera was found on this device. Use a Bluetooth scanner or type the code.'
                          : name === 'NotReadableError'
                            ? 'The camera is in use by another app. Close it, then try again.'
                            : 'The camera could not start. Use a Bluetooth scanner or type the code.',
                );
            });

        return () => {
            cancelled = true;
            controlsRef.current?.stop();
            controlsRef.current = null;

            if (video) {
                video.srcObject = null;
            }
        };
    }, [open, onDetected, onOpenChange]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md overflow-hidden p-0">
                <DialogHeader className="px-5 pt-5">
                    <DialogTitle className="text-[16px] font-semibold">
                        Scan barcode
                    </DialogTitle>
                    <DialogDescription className="text-[12.5px]">
                        Hold the code flat and fill the frame. It is captured
                        automatically.
                    </DialogDescription>
                </DialogHeader>

                <div className="relative mx-5 mt-4 aspect-[4/3] overflow-hidden rounded-xl bg-[#101b15]">
                    <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="h-full w-full object-cover"
                    />

                    {status === 'scanning' ? (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <div className="relative h-[46%] w-[78%]">
                                <span className="absolute top-0 left-0 h-5 w-5 rounded-tl-md border-t-2 border-l-2 border-emerald-300/90" />
                                <span className="absolute top-0 right-0 h-5 w-5 rounded-tr-md border-t-2 border-r-2 border-emerald-300/90" />
                                <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-md border-b-2 border-l-2 border-emerald-300/90" />
                                <span className="absolute right-0 bottom-0 h-5 w-5 rounded-br-md border-r-2 border-b-2 border-emerald-300/90" />
                            </div>
                        </div>
                    ) : null}

                    {status === 'starting' ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                            <Loader2 size={22} className="animate-spin" />
                            <span className="text-[12px]">
                                Starting camera…
                            </span>
                        </div>
                    ) : null}

                    {status === 'error' ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white/85">
                            <CameraOff size={22} />
                            <span className="text-[12.5px] leading-relaxed">
                                {error}
                            </span>
                        </div>
                    ) : null}
                </div>

                <div className="flex items-center justify-end px-5 pt-4 pb-5">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="h-9 rounded-lg px-4 text-[12.5px] font-semibold"
                    >
                        Cancel
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
