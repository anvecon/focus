import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayKey, recordFocus, today } from '../src/stats.ts'

test('records sessions per local day', () => {
  const d = new Date(2026, 11, 16, 10, 0)
  let s = recordFocus({}, d, 25)
  s = recordFocus(s, d, 25)
  assert.deepEqual(today(s, d), { sessions: 2, minutes: 50 })
  assert.deepEqual(today(s, new Date(2026, 11, 17)), { sessions: 0, minutes: 0 })
})

test('drops days older than the retention window', () => {
  const old = new Date(2024, 0, 1)
  const s = recordFocus(recordFocus({}, old, 25), new Date(2026, 11, 16), 25)
  assert.equal(s[dayKey(old)], undefined)
})

test('i18n dictionaries have the same keys', async () => {
  const { dicts } = await import('../src/i18n.ts')
  assert.deepEqual(Object.keys(dicts.en).sort(), Object.keys(dicts.tr).sort())
})
