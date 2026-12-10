# POS bridge (cash drawer + card terminal)

A small local agent for the till. It opens the cash drawer through the receipt
printer, and it charges the bank card terminal (ECR) that the branch uses.
The POS page never talks to hardware directly: the app signs a 60-second
ticket, the browser hands that ticket to this bridge on the till, and the
bridge does the hardware work.

It also runs a simulator and a mock card terminal, so the full flow can be
demonstrated and tested with no hardware attached.

## Requirements

- Node.js 18 or newer on the till machine
- A receipt printer connected to the drawer's RJ11/RJ12 kick port
- The branch secret from **Payment settings → Cash drawer → Reveal**

## Setup

```bash
cd tools/cash-drawer-bridge
cp config.example.json config.json
# paste the secret into config.json
npm start
```

Open <http://127.0.0.1:17890/> to see the simulator page. It shows a virtual
drawer that opens whenever a valid ticket arrives.

Then in the app, on Payment settings:

1. Turn **Cash drawer** on.
2. Pick **When to open**: every completed sale, or cash sales only.
3. Pick **Connection** and press **Scan devices**.
4. Choose the printer or port from the list and save.
5. Press **Test saved setup**.

The selection is stored per branch and travels inside each signed ticket, so
one bridge can serve tills with different hardware and the Bridge URL can point
at another machine on the LAN.

## Card terminal (ECR)

The till never sees card numbers. When a card line is charged, the app signs a
ticket carrying the amount in cents, a reference and the terminal ID, and the
browser posts that ticket to `POST /ecr/charge` on this bridge. The bridge
drives the configured terminal driver and answers with the approval code, RRN,
masked last four digits and brand. The till stores those fields on the sale —
the same ones a cashier would type in manual card mode.

Modes come from the branch's card setting in **Payment settings**:

- **Simulated** always uses the mock terminal, regardless of config.
- **Live** uses `ecr.driver` from `config.json` (default `http`).

### Mock terminal

- Waits about 2.5 seconds, then approves with a six-digit approval code, a
  twelve-digit RRN, `4242` and `Visa`.
- An amount ending in **.13** is declined, so refusals can be demonstrated.

### HTTP driver (any bank)

`ecr.driver: "http"` forwards the charge to `ecr.upstreamUrl`:

```json
POST upstreamUrl
{ "amount": 250.0, "currency": "KES", "reference": "ECR-AB12CD34EF", "terminal_id": "T1001" }
```

It accepts `{ "approved": true, "auth_code": "123456", "rrn": "…", "masked_pan": "…", "brand": "Visa" }`
or the equivalent `status: "approved"` / `response_code: "00"` shape. A decline
is `approved: false`; transport failures answer HTTP 502 with a message.

That is the whole bank-agnostic seam: when a bank (Equity ECR, a vendor PDQ
switch, an acquiring middleware) supplies its socket or HTTP spec, write a
small service in front of the PDQ that speaks the contract above — or add one
driver file under `src/ecr/drivers.mjs` and name it in `ecr.driver`. The app,
the tickets and the POS flow never change.

Both card routes can coexist per branch: Pesapal stays a hosted card page,
while ECR drives the physical terminal. A branch uses one or the other, chosen
in Payment settings.

### Terminal notes

- The bridge must reach the terminal (LAN IP or serial/USB adapter). If the
  terminal is on another machine, point its middleware at the PDQ there.
- The mock terminal proves the till flow; the bank's own test terminal is the
  authority on live approvals.
- Settlement and reconciliation stay with the acquirer; this bridge only moves
  the amount and the result.

## Transports

| Transport | Use it for | Notes |
| --- | --- | --- |
| `simulator` | demos and training | Verifies tickets, logs opens, opens the virtual drawer. |
| `os` | USB or Bluetooth printers installed as a system printer | macOS/Linux send raw bytes with `lp -d <queue> -o raw`. On Windows, share the printer; otherwise use network. |
| `tcp` | Wi-Fi / Ethernet printers accepting raw ESC/POS | Address form `host:9100`. Scan cannot find these, type the address. |
| `serial` | POS printers exposing a USB serial port | Path form `/dev/ttyUSB0`, `/dev/cu.usbserial...`, or `COM3`. Baud rate is sent with the ticket (default 9600). |

The pulse is `ESC p 0 25 250` by default (`0x1B 0x70 0x00 0x19 0xFA`). Adjust
`pulse.onTime` / `pulse.offTime` in config only if a printer needs a different
kick duration. Both values are ESC/POS units of 2 ms.

## Config reference

```json
{
  "port": 17890,
  "host": "127.0.0.1",
  "secret": "branch secret",
  "transport": "simulator",
  "device": null,
  "baud": 9600,
  "lockToConfig": false,
  "pulse": { "onTime": 25, "offTime": 250 },
  "allowedOrigins": ["*"],
  "knownNetworkPrinters": ["192.168.1.50:9100"],
  "ecr": {
    "driver": "mock",
    "upstreamUrl": null,
    "token": null,
    "timeoutMs": 90000,
    "mockDelayMs": 2500
  }
}
```

- `transport` / `device` are fallbacks when a ticket does not carry a choice.
- `lockToConfig: true` ignores the ticket's device and always uses the config,
  for locked-down installations.
- `allowedOrigins` is the list of app origins allowed to call the bridge. Keep
  `["*"]` only when the bridge listens on loopback.
- `knownNetworkPrinters` just adds entries to the scan list.
- `ecr.driver` is `mock` or `http`; a new bank adapter is one driver file plus
  its name here. `ecr.mockDelayMs` shortens the mock terminal for tests.

Environment overrides: `DRAWER_PORT`, `DRAWER_HOST`, `DRAWER_SECRET`,
`DRAWER_TRANSPORT`, `DRAWER_DEVICE`, `DRAWER_BAUD`, `DRAWER_CONFIG`,
`DRAWER_ECR_DRIVER`, `DRAWER_ECR_UPSTREAM`, `DRAWER_ECR_TOKEN`,
`DRAWER_ECR_TIMEOUT`.

## Security

- Binds to `127.0.0.1` by default. Only switch to `0.0.0.0` when an admin on the
  LAN must manage devices, and set `allowedOrigins` to the app origin.
- Tickets are HMAC-SHA256 signed per branch, expire after 60 seconds, and the
  bridge rejects a reused nonce, so a captured ticket cannot open the drawer
  twice or charge twice.
- A charge ticket carries the amount in cents, signed by the app. The browser
  cannot push an amount the app did not authorize, and card numbers never
  reach the bridge or the app.
- `config.json` holds the secret; it is git-ignored. Never commit it.
- The bridge refuses malformed device values and never builds shell commands
  from them.

## Run at login

macOS (`~/Library/LaunchAgents/ke.dukafy.drawer.plist`):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ke.dukafy.drawer</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>/path/to/tools/cash-drawer-bridge/src/server.mjs</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
```

Linux (`systemd` user service) and Windows (Task Scheduler running `node
src/server.mjs` at logon) work the same way.

## Troubleshooting

- **Sale completes but drawer does not open.** Check `GET /health` and the
  simulator page. Confirm the saved device matches this printer and that the
  drawer cable is in the printer's kick port.
- **`lp` rejected the pulse.** The queue name is wrong or the printer driver
  strips raw bytes. Try the network transport on port 9100.
- **Serial permission denied.** Add the user to `dialout` on Linux, or grant
  serial access on macOS; replug the cable after changing groups.
- **Scan shows the wrong machine.** The list belongs to the machine at the
  Bridge URL. Run the settings page on the till, or point the URL at its LAN
  address.
- **Browser cannot reach the bridge in production.** Loopback is treated as
  secure by Chrome, Edge and Firefox. If a browser blocks it, run the POS in
  the supported Chromium kiosk or serve the bridge over the LAN.

## Tests

```bash
npm test
```

Covers ticket verification, expiry and replay, the ESC/POS bytes, the simulator
flow, transport failures, device discovery, and the ECR mock/http drivers.
No hardware is required.
