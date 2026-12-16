/**
 * Built-in i18n. `locales/tr.ts` is the source locale and defines the keys;
 * to add a language, add `locales/<code>.ts` and one entry below.
 */
import { tr, type Dict } from './locales/tr.ts'
import { en } from './locales/en.ts'
import { ru } from './locales/ru.ts'
import { uk } from './locales/uk.ts'
import { az } from './locales/az.ts'
import { kk } from './locales/kk.ts'
import { uz } from './locales/uz.ts'
import { de } from './locales/de.ts'
import { fr } from './locales/fr.ts'
import { es } from './locales/es.ts'
import { it } from './locales/it.ts'
import { ptBR } from './locales/pt-BR.ts'
import { zhCN } from './locales/zh-CN.ts'
import { ja } from './locales/ja.ts'

export type { Dict }
export type Key = keyof Dict

/** Language names are shown in their own language. */
export const LANGUAGES = [
  { code: 'tr', nativeName: 'Türkçe', dict: tr },
  { code: 'en', nativeName: 'English', dict: en },
  { code: 'ru', nativeName: 'Русский', dict: ru },
  { code: 'uk', nativeName: 'Українська', dict: uk },
  { code: 'az', nativeName: 'Azərbaycanca', dict: az },
  { code: 'kk', nativeName: 'Қазақша', dict: kk },
  { code: 'uz', nativeName: 'Oʻzbekcha', dict: uz },
  { code: 'de', nativeName: 'Deutsch', dict: de },
  { code: 'fr', nativeName: 'Français', dict: fr },
  { code: 'es', nativeName: 'Español', dict: es },
  { code: 'it', nativeName: 'Italiano', dict: it },
  { code: 'pt-BR', nativeName: 'Português (Brasil)', dict: ptBR },
  { code: 'zh-CN', nativeName: '简体中文', dict: zhCN },
  { code: 'ja', nativeName: '日本語', dict: ja },
] as const satisfies readonly { code: string; nativeName: string; dict: Dict }[]

export type Lang = (typeof LANGUAGES)[number]['code']

export const LANG_CODES: readonly Lang[] = LANGUAGES.map((l) => l.code)

export const dicts = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.dict])) as Record<Lang, Dict>

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANG_CODES as readonly string[]).includes(v)
}

const normalize = (tag: string) => tag.trim().replace(/_/g, '-').toLowerCase()
const baseOf = (tag: string) => tag.split('-')[0]

/**
 * Best supported language for the OS's preferred tags: exact match first, then
 * the same base language (pt-PT → pt-BR, zh-TW → zh-CN, az-Latn-AZ → az).
 * English when nothing matches.
 */
export function matchLang(preferred: readonly string[]): Lang {
  for (const raw of preferred) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const tag = normalize(raw)
    const exact = LANG_CODES.find((c) => normalize(c) === tag)
    if (exact) return exact
    const same = LANG_CODES.find((c) => baseOf(normalize(c)) === baseOf(tag))
    if (same) return same
  }
  return 'en'
}

export function resolveLang(pref: 'auto' | Lang, navigatorLangs: readonly string[]): Lang {
  return pref !== 'auto' ? pref : matchLang(navigatorLangs)
}
