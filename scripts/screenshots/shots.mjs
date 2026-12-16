// npm run store:screenshots -> docs/store/screenshots/{en,tr}/<n>-<scene>.png (1920 x 1080).
// Renders the built UI (dist/) in headless Edge with a stand-in for the Tauri runtime (mock.js),
// framed on a branded canvas with a headline. Everything shown is generated; no real data.
import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const SCENES = ['timer', 'break', 'mini', 'settings', 'tray']
const TEXT = {
  en: {
    timer: ['Stay focused. Never miss a break.', 'The minutes left, right next to the clock.'],
    break: ['Breaks that start by themselves', 'Short breaks, and a long one after every fourth session.'],
    mini: ['A tiny timer that stays on top', 'Mini mode keeps the time in sight while you work.'],
    settings: ['Your durations, your language', 'Change every duration. 14 languages.'],
    tray: ['Next to the clock in three steps', 'The app shows where to turn it on in Windows.'],
  },
  tr: {
    timer: ['Odakta kal, molayı kaçırma.', 'Kalan dakika saatin hemen yanında.'],
    break: ['Molalar kendiliğinden başlar', 'Kısa molalar, her dört seansta bir uzun mola.'],
    mini: ['Her zaman üstte duran küçük sayaç', 'Mini mod, çalışırken süreyi gözünün önünde tutar.'],
    settings: ['Senin süren, senin dilin', 'Tüm süreler ayarlanabilir. 14 dil.'],
    tray: ['Üç adımda saatin yanında', 'Windows’ta nereden açılacağını uygulama gösterir.'],
  },
}
// Badge shown in the taskbar strip: minutes left and phase color, matching mock.js.
const BADGE = { timer: ['19', '#1c6485'], break: ['4', '#2f8f6b'], mini: ['13', '#1c6485'], tray: ['22', '#1c6485'] }

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

function taskbar(scene) {
  const b = BADGE[scene]
  const badge = b
    ? `<div class="badge" style="background:${b[1]}">${b[0]}</div>`
    : ''
  return `<div class="taskbar"><div class="tb-apps"><img src="icon.png"><span class="tb-dot"></span></div>
    <div class="tb-tray">${badge}<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 10l4-4 4 4" fill="none" stroke="#333" stroke-width="1.4"/></svg>
    <svg width="18" height="16" viewBox="0 0 18 16"><rect x="2" y="4" width="14" height="9" rx="2" fill="none" stroke="#333" stroke-width="1.3"/></svg>
    <svg width="18" height="16" viewBox="0 0 18 16"><path d="M4 6v4M8 3v10M12 5v6" stroke="#333" stroke-width="1.4" stroke-linecap="round"/></svg>
    <div class="clock">14:32<br>16.12.2026</div></div></div>`
}

function page(scene, lang) {
  const [title, sub] = TEXT[lang][scene]
  const app = (w, h, s, extra = '') =>
    `<div class="win" style="width:${w * s}px;height:${h * s}px;${extra}"><iframe src="app.html?scene=${scene}&lang=${lang}" style="width:${w}px;height:${h}px;transform:scale(${s})"></iframe></div>`
  const stage =
    scene === 'mini'
      ? `<div class="doc">${'<i></i>'.repeat(9)}</div>${app(248, 72, 1.7, 'position:absolute;right:120px;top:150px')}`
      : app(360, 540, 1.5)
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1920px;height:1080px;overflow:hidden;font-family:'Segoe UI Variable Display','Segoe UI',sans-serif}
  body{background:#e6f0f5;position:relative}
  .copy{position:absolute;left:150px;top:0;bottom:60px;width:760px;display:flex;flex-direction:column;justify-content:center;gap:22px}
  .brand{display:flex;align-items:center;gap:14px;font-size:26px;font-weight:600;color:#1c6485}
  .brand img{width:52px;height:52px}
  h1{margin:0;font-size:66px;line-height:1.08;color:#12344a;font-weight:700;letter-spacing:-.01em}
  p{margin:0;font-size:30px;color:#4a6272;line-height:1.35}
  .stage{position:absolute;right:150px;top:0;bottom:60px;width:860px;display:flex;align-items:center;justify-content:center}
  .win{border-radius:14px;overflow:hidden;box-shadow:0 30px 70px rgba(18,52,74,.28),0 0 0 1px rgba(18,52,74,.08);background:#fff}
  iframe{border:0;transform-origin:0 0;display:block;background:#f6f7f9}
  .doc{width:720px;height:640px;background:#fff;border-radius:12px;box-shadow:0 20px 50px rgba(18,52,74,.18);padding:70px 60px;box-sizing:border-box;display:flex;flex-direction:column;gap:26px}
  .doc i{display:block;height:14px;border-radius:7px;background:#e3e8ec}
  .doc i:nth-child(3n){width:70%}.doc i:nth-child(4n){width:85%}
  .taskbar{position:absolute;left:0;right:0;bottom:0;height:60px;background:#f3f3f3;border-top:1px solid #dcdcdc;display:flex;align-items:center;justify-content:space-between;padding:0 22px;box-sizing:border-box}
  .tb-apps{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px}
  .tb-apps img{width:30px;height:30px}.tb-dot{width:16px;height:3px;border-radius:2px;background:#1c6485}
  .tb-tray{margin-left:auto;display:flex;align-items:center;gap:18px}
  .badge{width:30px;height:30px;border-radius:8px;color:#fff;font:700 18px 'Segoe UI',sans-serif;display:grid;place-items:center;box-shadow:0 0 0 3px rgba(28,100,133,.18)}
  .clock{font-size:14px;line-height:1.25;text-align:right;color:#222}
  </style></head><body>
  <div class="copy"><div class="brand"><img src="icon.png">Anvecon Focus</div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>
  <div class="stage">${stage}</div>
  ${taskbar(scene)}
  </body></html>`
}

const work = mkdtempSync(join(tmpdir(), 'focus-shots-'))
cpSync(join(root, 'dist'), work, { recursive: true })
cpSync(join(here, 'mock.js'), join(work, 'mock.js'))
cpSync(join(root, 'src-tauri/icons/128x128@2x.png'), join(work, 'icon.png'))
const index = readFileSync(join(root, 'dist/index.html'), 'utf8')
writeFileSync(join(work, 'app.html'), index.replace('<head>', '<head><script src="/mock.js"></script>'))
for (const lang of Object.keys(TEXT)) for (const s of SCENES) writeFileSync(join(work, `shot-${s}-${lang}.html`), page(s, lang))

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' }
const server = createServer((req, res) => {
  const path = join(work, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!path.startsWith(work)) return res.writeHead(403).end()
  let body
  try {
    body = readFileSync(path)
  } catch {
    return res.writeHead(404).end()
  }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

try {
  for (const lang of Object.keys(TEXT)) {
    const outDir = join(root, 'docs/store/screenshots', lang)
    mkdirSync(outDir, { recursive: true })
    for (const [i, s] of SCENES.entries()) {
      const out = join(outDir, `${i + 1}-${s}.png`)
      const profile = mkdtempSync(join(tmpdir(), 'focus-edge-'))
      await new Promise((done, fail) => {
        // Async on purpose: a synchronous call would block the server Edge loads the page from.
        execFile(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
          '--blink-settings=preferredColorScheme=1', `--user-data-dir=${profile}`, '--window-size=1920,1080',
          '--virtual-time-budget=4000', `--screenshot=${out}`, `http://127.0.0.1:${port}/shot-${s}-${lang}.html`],
          (err) => (err ? fail(err) : done()))
      })
      rmSync(profile, { recursive: true, force: true })
      console.log(out)
    }
  }
} finally {
  server.close()
  rmSync(work, { recursive: true, force: true })
}
