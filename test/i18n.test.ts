import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LANGUAGES, matchLang, resolveLang } from '../src/i18n.ts'

const source = LANGUAGES[0].dict
const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',')

test('every locale has the source keys, non-empty, with the same placeholders', () => {
  for (const { code, dict } of LANGUAGES) {
    assert.deepEqual(Object.keys(dict), Object.keys(source), code)
    for (const [k, v] of Object.entries(dict)) {
      assert.ok(v.trim(), `${code}.${k} is empty`)
      assert.equal(slots(v), slots(source[k as keyof typeof source]), `${code}.${k} placeholders`)
      assert.ok(!/pomodoro/i.test(v), `${code}.${k} uses a trademark`)
    }
  }
})

test('matches OS language tags', () => {
  assert.equal(matchLang(['tr-TR']), 'tr')
  assert.equal(matchLang(['pt-PT']), 'pt-BR')
  assert.equal(matchLang(['zh-TW']), 'zh-CN')
  assert.equal(matchLang(['az-Latn-AZ']), 'az')
  assert.equal(matchLang(['nl-NL', 'de-AT']), 'de')
  assert.equal(matchLang(['nl-NL']), 'en')
  assert.equal(resolveLang('ja', ['tr']), 'ja')
})
