import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, sanitize, toTimerConfig } from '../src/settings.ts'

test('sanitize falls back to defaults for junk', () => {
  assert.deepEqual(sanitize(null), DEFAULTS)
  assert.deepEqual(sanitize({ focusMin: 'x', lang: 'xx', sound: 1 }), DEFAULTS)
})

test('sanitize clamps numbers', () => {
  const s = sanitize({ focusMin: 999, shortMin: 0, longEvery: 2.6 })
  assert.equal(s.focusMin, 180)
  assert.equal(s.shortMin, 1)
  assert.equal(s.longEvery, 3)
})

test('toTimerConfig converts minutes to ms', () => {
  const c = toTimerConfig(DEFAULTS)
  assert.equal(c.focusMs, 25 * 60_000)
  assert.equal(c.longEvery, 4)
})
