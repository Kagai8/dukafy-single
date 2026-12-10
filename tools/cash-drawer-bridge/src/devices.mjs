import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Everything the bridge can see on this machine. The settings screen reads
 * this list so production installs choose hardware instead of guessing paths.
 */
export async function listDevices(config = {}) {
    const devices = [
        {
            transport: 'simulator',
            id: 'simulator',
            label: 'Simulator (no hardware)',
        },
    ];

    for (const queue of await listPrintQueues()) {
        devices.push({
            transport: 'os',
            id: queue,
            label: `Print queue: ${queue}`,
        });
    }

    for (const port of await listSerialPorts()) {
        devices.push({
            transport: 'serial',
            id: port,
            label: `Serial: ${port}`,
        });
    }

    for (const address of config.knownNetworkPrinters ?? []) {
        devices.push({
            transport: 'tcp',
            id: address,
            label: `Network: ${address}`,
        });
    }

    return devices;
}

export async function listPrintQueues() {
    try {
        if (process.platform === 'win32') {
            const { stdout } = await run(
                'powershell',
                [
                    '-NoProfile',
                    '-NonInteractive',
                    '-Command',
                    'Get-Printer | Select-Object -ExpandProperty Name',
                ],
                { timeout: 5000, windowsHide: true },
            );

            return lines(stdout);
        }

        const { stdout } = await run('lpstat', ['-p'], { timeout: 5000 });

        return stdout
            .split('\n')
            .map((line) => line.match(/^printer\s+(\S+)\s/)?.[1])
            .filter(Boolean);
    } catch {
        return [];
    }
}

export async function listSerialPorts() {
    try {
        if (process.platform === 'win32') {
            const { stdout } = await run(
                'powershell',
                [
                    '-NoProfile',
                    '-NonInteractive',
                    '-Command',
                    '[System.IO.Ports.SerialPort]::GetPortNames()',
                ],
                { timeout: 5000, windowsHide: true },
            );

            return lines(stdout);
        }

        if (process.platform === 'darwin') {
            const entries = await fs.readdir('/dev');

            return entries
                .filter((name) => /^(cu|tty)\.(usb|serial|Bluetooth)/i.test(name))
                .map((name) => `/dev/${name}`)
                .sort((a, b) => Number(b.includes('/cu.')) - Number(a.includes('/cu.')));
        }

        const entries = await fs.readdir('/dev');

        return entries
            .filter((name) => /^(ttyUSB|ttyACM)\d+$/.test(name))
            .map((name) => `/dev/${name}`)
            .sort();
    } catch {
        return [];
    }
}

export function bridgeIdentity() {
    return {
        hostname: os.hostname(),
        platform: process.platform,
        arch: process.arch,
        node: process.version,
    };
}

function lines(output) {
    return output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}
