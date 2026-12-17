// npm run dist:store -> release/Anvecon-Focus-<version>-store-x64.msix (unsigned; the Store signs it).
// Builds the release exe, stages it with store/appx assets and the filled AppxManifest, indexes
// resources with MakePri and packs with MakeAppx (Windows SDK). Commit first: the exe is built
// from the working tree, and the Store package should match a commit.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const identity = JSON.parse(readFileSync(join(root, 'store/store-identity.json'), 'utf8'))
// Store package languages: one listing each in Partner Center (src/locales has the same set).
const LANGUAGES = ['en-US', 'tr-TR', 'ru-RU', 'uk-UA', 'az-Latn-AZ', 'kk-KZ', 'uz-Latn-UZ', 'de-DE', 'fr-FR', 'es-ES', 'it-IT', 'pt-BR', 'zh-Hans-CN', 'ja-JP']
const EXE = 'anvecon-focus.exe'

const sdkBin = (() => {
  const base = 'C:/Program Files (x86)/Windows Kits/10/bin'
  const versions = readdirSync(base).filter((v) => /^10\./.test(v) && existsSync(join(base, v, 'x64/makeappx.exe'))).sort()
  if (!versions.length) throw new Error('Windows SDK with makeappx.exe not found')
  return join(base, versions.at(-1), 'x64')
})()

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts })

const version = `${pkg.version.split('-')[0]}.0`
console.log(`Anvecon Focus ${version} for ${identity.identityName}`)

run(process.execPath, [join(root, 'node_modules/@tauri-apps/cli/tauri.js'), 'build', '--no-bundle'])

// FOCUS_STORE_STAGE: stage elsewhere, e.g. while a locally registered copy runs from the default folder.
const stage = process.env.FOCUS_STORE_STAGE ? resolve(process.env.FOCUS_STORE_STAGE) : join(root, 'src-tauri/target/store/pkg')
rmSync(stage, { recursive: true, force: true })
mkdirSync(join(stage, 'assets'), { recursive: true })
cpSync(join(root, 'src-tauri/target/release', EXE), join(stage, EXE))
cpSync(join(root, 'store/appx'), join(stage, 'assets'), { recursive: true })
for (const f of ['LICENSE', 'NOTICE']) cpSync(join(root, f), join(stage, f))

const xmlEscape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const values = {
  identityName: identity.identityName,
  publisher: identity.publisher,
  publisherDisplayName: identity.publisherDisplayName,
  applicationId: identity.applicationId,
  version,
  executable: EXE,
  description: pkg.description,
  resourceLanguages: LANGUAGES.map((l) => `    <Resource Language="${l}" />`).join('\n'),
}
const manifest = readFileSync(join(root, 'store/AppxManifest.xml'), 'utf8').replace(/\$\{(\w+)\}/g, (_, k) => {
  if (!(k in values)) throw new Error(`manifest: unknown value ${k}`)
  return k === 'resourceLanguages' ? values[k] : xmlEscape(String(values[k]))
})
writeFileSync(join(stage, 'AppxManifest.xml'), manifest)

const priConfig = join(root, 'src-tauri/target/store/priconfig.xml')
run(join(sdkBin, 'makepri.exe'), ['createconfig', '/cf', priConfig, '/dq', 'en-US', '/pv', '10.0.0', '/o'])
run(join(sdkBin, 'makepri.exe'), ['new', '/pr', stage, '/cf', priConfig, '/mn', join(stage, 'AppxManifest.xml'), '/of', join(stage, 'resources.pri'), '/o'])

mkdirSync(join(root, 'release'), { recursive: true })
const out = join(root, 'release', `Anvecon-Focus-${pkg.version}-store-x64.msix`)
run(join(sdkBin, 'makeappx.exe'), ['pack', '/d', stage, '/p', out, '/o'])
console.log(`\n${out}`)
