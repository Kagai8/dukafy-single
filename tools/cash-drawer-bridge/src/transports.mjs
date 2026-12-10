import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const KICK_TIMEOUT_MS = 5000;

export async function openDevice({ transport, device, baud, kick }) {
    switch (transport) {
        case 'simulator':
            return simulate();
        case 'tcp':
            return sendTcp(device, kick);
        case 'serial':
            return sendSerial(device, baud, kick);
        case 'os':
            return sendQueue(device, kick);
        default:
            throw new Error(`Unknown transport "${transport ?? 'none'}".`);
    }
}

async function simulate() {
    await new Promise((resolve) => setTimeout(resolve, 150));
}

async function sendTcp(device, kick) {
    const match = String(device ?? '').match(/^([A-Za-z0-9._-]+):(\d{1,5})$/);

    if (!match) {
        throw new Error('Network printers need an address like 192.168.1.50:9100.');
    }

    const [, host, rawPort] = match;
    const port = Number(rawPort);

    if (port < 1 || port > 65535) {
        throw new Error('The printer port must be between 1 and 65535.');
    }

    await new Promise((resolve, reject) => {
        const socket = net.createConnection({ host, port });
        let settled = false;

        const finish = (error) => {
            if (settled) return;
            settled = true;
            socket.destroy();

            if (error) {
                reject(error);
            } else {
                resolve();
            }
        };

        socket.setTimeout(KICK_TIMEOUT_MS, () =>
            finish(new Error(`Timed out connecting to ${host}:${port}.`)),
        );
        socket.on('error', (error) =>
            finish(
                new Error(
                    `Could not reach the printer at ${host}:${port} (${error.code ?? error.message}).`,
                ),
            ),
        );
        socket.on('connect', () => {
            socket.end(kick);
        });
        socket.on('close', () => finish());
    });
}

async function sendSerial(device, baud, kick) {
    if (!/^(\/dev\/[A-Za-z0-9._/-]+|COM\d{1,3})$/i.test(String(device ?? ''))) {
        throw new Error('Choose a serial device such as /dev/ttyUSB0 or COM3.');
    }

    const baudRate = Number.isFinite(baud) ? Number(baud) : 9600;

    if (process.platform === 'win32') {
        const handle = await fs.open(`\\\\.\\${device}`, 'w');

        try {
            await handle.write(kick);
        } finally {
            await handle.close();
        }

        return;
    }

    await configureSerial(device, baudRate);

    const handle = await fs.open(device, 'w');

    try {
        await handle.write(kick);
    } catch (error) {
        throw new Error(
            `Could not write to ${device}: ${error.message}. Check the cable and that your user can access serial ports.`,
        );
    } finally {
        await handle.close();
    }
}

async function configureSerial(device, baud) {
    const flag = process.platform === 'darwin' ? '-f' : '-F';

    await new Promise((resolve) => {
        const child = spawn('stty', [flag, device, String(baud), 'raw', '-echo'], {
            stdio: 'ignore',
        });

        child.on('error', resolve);
        child.on('close', resolve);
    });
}

async function sendQueue(queue, kick) {
    const name = String(queue ?? '').trim();

    if (!name || /[\r\n]/.test(name) || name.startsWith('-')) {
        throw new Error('Choose a valid print queue from the device list.');
    }

    if (process.platform === 'win32') {
        return sendQueueWindows(name, kick);
    }

    await new Promise((resolve, reject) => {
        const child = spawn('lp', ['-d', name, '-o', 'raw'], {
            stdio: ['pipe', 'ignore', 'pipe'],
        });
        let stderr = '';

        child.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
        });
        child.on('error', (error) =>
            reject(new Error(`Could not run lp: ${error.message}`)),
        );
        child.on('close', (code) => {
            if (code === 0) {
                resolve();
            } else {
                reject(
                    new Error(
                        `The print queue "${name}" rejected the drawer pulse${
                            stderr ? `: ${stderr.trim()}` : ` (lp exit ${code}).`
                        }`,
                    ),
                );
            }
        });

        child.stdin.end(kick);
    });
}

async function sendQueueWindows(queue, kick) {
    const temp = path.join(
        os.tmpdir(),
        `dukafy-drawer-${Date.now()}-${Math.random().toString(16).slice(2)}.bin`,
    );

    await fs.writeFile(temp, kick);

    try {
        await new Promise((resolve, reject) => {
            const child = spawn(
                'cmd',
                ['/c', 'copy', '/b', temp, `\\\\localhost\\${queue}`],
                { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] },
            );
            let stderr = '';

            child.stderr.on('data', (chunk) => {
                stderr += chunk.toString();
            });
            child.on('error', (error) =>
                reject(new Error(`Could not run copy: ${error.message}`)),
            );
            child.on('close', (code) => {
                if (code === 0) {
                    resolve();
                } else {
                    reject(
                        new Error(
                            `Windows could not print to "${queue}"${
                                stderr ? `: ${stderr.trim()}` : '.'
                            } Share the printer or use the network transport instead.`,
                        ),
                    );
                }
            });
        });
    } finally {
        await fs.unlink(temp).catch(() => {});
    }
}
