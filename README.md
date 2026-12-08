# Cable Labels

Mobile web app (installable PWA) for printing Ethernet cable labels on a Bluetooth LE label printer.
Tested with the Gainscha B300 (TSPL, 203 dpi).

- **Android:** open the site in Chrome → menu → *Add to Home screen*
- **iPhone:** open the site in the **Bluefy** browser (Safari has no Web Bluetooth)

## Features

- **Print:** cable ID, from → to, note; Standard / Flag / Wrap layouts; copies (2 = both cable ends); auto next ID
- **Batch:** number ranges with patterns (`PP1-{n}`), or paste / import a CSV (`id, from, to, note`)
- **History:** search, reprint, edit, export CSV
- **Settings:** label size presets, paper type, gap-sensor calibration, darkness/speed, position offsets
- Works offline; all data stays on the phone (localStorage)
- `test.html`: low-level diagnostics page (raw TSPL, Bluetooth channel log)

## Code

No build step: plain ES modules in `public/`.

| Path | Purpose |
|---|---|
| `js/printer/ble.js` | Web Bluetooth connection, chunked writes |
| `js/printer/tspl.js` | TSPL commands (bitmap print, calibrate, feed) |
| `js/render.js` | Draws a label on a canvas at 8 dots/mm |
| `js/print-service.js` | Connect-on-demand, print queue, history, share-as-image |
| `js/views/*.js` | Print, Batch, History, Settings screens |
| `sw.js` | Offline cache (network first) |

To support another printer language (ZPL, ESC/POS…), add a builder next to `tspl.js`.

## Deploy

Netlify is linked to this repo: every push to `main` deploys automatically (site served from `public/`, see `netlify.toml`).
