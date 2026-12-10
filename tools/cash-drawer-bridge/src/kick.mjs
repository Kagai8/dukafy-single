/**
 * ESC/POS drawer kick: ESC p m t1 t2.
 * m=0 selects pin 2, t1/t2 are on/off units of 2 ms. The common default
 * (25, 250) pulses for roughly 50 ms and is accepted by most printers.
 */
export function kickBytes({ onTime = 25, offTime = 250 } = {}) {
    return Buffer.from([
        0x1b,
        0x70,
        0x00,
        clampByte(onTime),
        clampByte(offTime),
    ]);
}

function clampByte(value) {
    const numeric = Number.isFinite(value) ? Math.trunc(value) : 0;

    return Math.min(255, Math.max(0, numeric));
}
