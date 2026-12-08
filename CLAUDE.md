# Cable Labels (cable-id-printer)

Mobile PWA that prints Ethernet cable ID labels on a Bluetooth LE label printer.
Target printer: **Gainscha B300** — TSPL commands, 203 dpi (8 dots/mm), BLE only.

## Hard constraints
- **No build step.** Plain ES modules in `public/`; Netlify serves that folder as-is (`netlify.toml`). Don't add npm/bundlers without asking.
- **Web Bluetooth only works** in Chrome on Android and the **Bluefy** browser on iPhone (Safari has none). Keep the "Share as image" fallback working.
- **Deploy = push to `main`.** Netlify auto-deploys `mrabet2002/cable-label` (site `idyllic-dolphin-2c52bb.netlify.app`). Every push goes live: test locally first. The repo must stay **public** (Netlify free plan blocks deploys from private repos with a co-author).
- After pushing, verify the live site serves the new files (curl the changed file).
- All data stays on the phone (localStorage). No backend.

## Layout
- `public/js/printer/ble.js` — BLE connect, channel discovery, chunked writes
- `public/js/printer/tspl.js` — TSPL jobs: `SIZE`/`GAP|BLINE`/`BITMAP`/`PRINT`, `GAPDETECT`, `FORMFEED`. In TSPL `BITMAP`, a **0 bit is black**.
- `public/js/render.js` — draws a label on a canvas (Standard / Flag / Wrap, text options, QR). Canvas sizes are kept **even** so rotated boxes land on whole dots and QR modules stay sharp.
- `public/js/qr.js` — own QR encoder (byte mode, v1–10). Verified against reference values; don't swap for a CDN lib.
- `public/js/print-service.js` — connect-on-demand, print queue (waits between labels for the small printer buffer), history
- `public/js/store.js` — settings defaults (`DEFAULTS`), `PRESET_KEYS` (settings saved with a label preset), history
- `public/js/views/*` — Print, Batch, History, Settings screens
- `public/sw.js` — network-first offline cache; add new files to `SHELL` and bump `CACHE`
- `public/test.html` — standalone diagnostics page (raw TSPL, BLE log)

## Printer lessons learned
- "Gap error" then blank labels = wrong label size/gap or uncalibrated sensor → Settings → Calibrate gap sensor (`GAPDETECT`).
- Blank output with a working self-test = commands, not paper. Labels are direct-thermal (scratch test for the printable side).

## Local testing
Run `node tools/serve.js public 5173` (or the `cable-labels` entry in `.claude/launch.json`) to serve `public/` over http://localhost (Web Bluetooth and ES modules need http(s), not file://). Printing can be simulated by replacing `printer.write` and setting `printer.state = 'connected'` from the console.
