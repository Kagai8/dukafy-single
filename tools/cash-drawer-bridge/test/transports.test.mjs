import assert from 'node:assert/strict';
import test from 'node:test';
import { kickBytes } from '../src/kick.mjs';
import { openDevice } from '../src/transports.mjs';

test('builds the ESC/POS drawer pulse', () => {
    assert.deepEqual([...kickBytes()], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
    assert.deepEqual([...kickBytes({ onTime: 300, offTime: -4 })], [
        0x1b, 0x70, 0x00, 0xff, 0x00,
    ]);
});

test('simulator transport resolves without hardware', async () => {
    await openDevice({
        transport: 'simulator',
        device: null,
        baud: 9600,
        kick: kickBytes(),
    });
});

test('unknown transports fail loudly', async () => {
    await assert.rejects(
        () =>
            openDevice({
                transport: 'carrier-pigeon',
                device: null,
                baud: 9600,
                kick: kickBytes(),
            }),
        /Unknown transport/,
    );
});

test('network transport rejects a device without host and port', async () => {
    await assert.rejects(
        () =>
            openDevice({
                transport: 'tcp',
                device: 'nonsense',
                baud: 9600,
                kick: kickBytes(),
            }),
        /address/,
    );
});
