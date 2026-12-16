# Anvecon Focus

A small focus timer (work / short break / long break cycles) that lives in the Windows system tray. Built with Tauri 2.

- Ring timer with focus, short break and long break phases; durations and the long-break interval are configurable
- Keeps running in the tray when the window is closed; the tray tooltip shows the time left
- Windows notification and a short chime when a phase ends
- Global shortcut **Ctrl+Alt+P** to start or pause
- Mini mode: a small always-on-top window
- Optional start with Windows (starts hidden in the tray)
- Daily totals stored only on this computer
- Turkish and English UI; Mica backdrop on Windows 11

## Development

Needs Node.js, Rust (MSVC toolchain) and the Microsoft C++ Build Tools ("Desktop development with C++").

```bash
npm install
npm run tauri dev     # run with hot reload
npm test              # web unit tests + cargo test
npm run app:test      # debug build with a separate TEST identity (src-tauri/tauri.test.conf.json)
npm run dist:win      # NSIS installer
npm run dist:store    # Microsoft Store build (offline WebView2 installer)
```

## License

Apache-2.0. See LICENSE and NOTICE; the Anvecon name and logo are not licensed.
