# Anvecon Focus

A small focus timer (work / short break / long break cycles) that lives in the Windows system tray. Built with Tauri 2.

- Ring timer with focus, short break and long break phases; durations and the long-break interval are configurable
- Keeps running in the tray when the window is closed; the tray tooltip shows the time left
- Windows notification and a short chime when a phase ends
- Optional background sound during focus to mask distractions: white, pink or brown noise, rain, waves, fan, or calm generative music without lyrics (ambient, piano, lo-fi, music box). Generated on this computer; no sound files, no internet. Switch it on or off from the tray menu
- Global shortcut **Ctrl+Alt+P** to start or pause
- Mini mode: a small always-on-top window
- Optional start with Windows (starts hidden in the tray)
- Daily totals stored only on this computer
- 14 UI languages (Turkish, English, Russian, Ukrainian, Azerbaijani, Kazakh, Uzbek, German, French, Spanish, Italian, Portuguese (Brazil), Simplified Chinese, Japanese); Mica backdrop on Windows 11

## Keep the timer next to the clock

Windows 11 hides new tray icons under the **^** arrow, and apps cannot change that themselves. To see the minutes left at a glance, turn the icon on once:

**Settings › Personalization › Taskbar › Other system tray icons › Anvecon Focus: On**

The app opens this page for you: **Settings › Taskbar › Open Windows setting**, or **Set up** on the tip shown at first launch.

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

## Privacy

No data leaves your computer and the app makes no network connection. See [PRIVACY.md](PRIVACY.md).

## License

Apache-2.0. See LICENSE and NOTICE; the Anvecon name and logo are not licensed.
