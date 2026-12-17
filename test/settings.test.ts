import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, sanitize, toggleBgSound, toTimerConfig } from '../src/settings.ts'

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

test('sanitize keeps a valid background sound and remembers it', () => {
  const s = sanitize({ bgSound: 'lofi', bgVolume: 140, bgDuringBreaks: true })
  assert.equal(s.bgSound, 'lofi')
  assert.equal(s.bgLast, 'lofi')
  assert.equal(s.bgVolume, 100)
  assert.equal(s.bgDuringBreaks, true)
  const junk = sanitize({ bgSound: 'thunder', bgLast: 'x', bgVolume: 'loud', bgDuringBreaks: 'yes' })
  assert.equal(junk.bgSound, 'off')
  assert.equal(junk.bgLast, DEFAULTS.bgLast)
  assert.equal(junk.bgVolume, DEFAULTS.bgVolume)
  assert.equal(junk.bgDuringBreaks, false)
})

test('toggleBgSound turns off and back on with the last sound', () => {
  const on = sanitize({ bgSound: 'waves' })
  const off = toggleBgSound(on)
  assert.equal(off.bgSound, 'off')
  assert.equal(off.bgLast, 'waves')
  assert.equal(toggleBgSound(sanitize(off)).bgSound, 'waves')
  assert.equal(toggleBgSound(DEFAULTS).bgSound, DEFAULTS.bgLast)
})
