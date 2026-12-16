# Microsoft Store listing notes

Drafts for the Store listing live here, one per package language. Package identity:
`store/store-identity.json` (Store ID 9NZZG6MWSBS9).

| File | What |
|---|---|
| `listing-en.md` | Master listing (English), with the Additional information block (website, support, privacy URL, license) |
| `listing-tr.md` | Turkish, written by hand |
| `listing-<code>.md` (12) | ru, uk, az, kk, uz, de, fr, es, it, pt-BR, zh-CN, ja: machine-assisted, native review welcome (especially az, kk, uz and the Windows Settings path in the Tip paragraph) |
| `screenshots/en/`, `screenshots/tr/` | 1920 × 1080 Store screenshots; every listing except tr reuses the English set. Regenerate with `npm run store:screenshots` (built UI in headless Edge with a stand-in for the Tauri runtime, `scripts/screenshots/`) |
| `tools/build.py` | Fills a Partner Center listing export from the listing files for Store listings > Import listings. Cells need CRLF line breaks; screenshots are reused by their Partner Center URLs (upload once by hand in en-us, export, then build). The import does not reorder screenshots that already exist |
| `tools/validate.py` | Checks every listing against Partner Center limits and the no-"Pomodoro" rule |
| `../../PRIVACY.md` | Privacy policy; its public URL goes into the listing |

Website and privacy policy URLs point to the public repository github.com/anvecon/focus.

## Lines every listing must carry

- Feature: the tray icon shows the minutes left in a colored badge. Windows hides new tray icons under the ^ arrow; the user turns it on once in Settings › Personalization › Taskbar › Other system tray icons (the app opens that page).
  - tr: "Kalan dakika saatin yanındaki simgede görünür. Windows yeni simgeleri ^ okunun altına gizler; Ayarlar › Kişiselleştirme › Görev çubuğu › Diğer sistem tepsisi simgeleri bölümünden bir kez açman yeterli (uygulama bu sayfayı senin için açar)."
  - en: "The tray icon shows the minutes left. Windows hides new tray icons under the ^ arrow; turn it on once in Settings › Personalization › Taskbar › Other system tray icons (the app opens that page for you)."
- Do not use "Pomodoro" in the product name (trademark); describing the method in the text is fine.

## Build and local test

```bash
npm run store:assets   # store/appx/ from _shared/brand/anvecon-focus/app-1024.png
npm run dist:store     # release/Anvecon-Focus-<version>-store-x64.msix (unsigned; the Store signs it)
```

The package is unsigned, so to try it locally turn on Windows Developer Mode and register the
staged folder (no install file needed; uninstall from Settings > Apps or `Remove-AppxPackage`):

```powershell
Add-AppxPackage -Register src-tauri\target\store\pkg\AppxManifest.xml
start "shell:AppsFolder\Anvecon.AnveconFocus_8d3pq7gs98f4j!AnveconFocus"
```

Package-only behaviour (`src-tauri/src/packaged.rs`): start with Windows uses the manifest's
`StartupTask` (off by default; Settings > Apps > Startup also lists it), and notifications use the
package identity. Test these in the registered package, not in the debug build.
