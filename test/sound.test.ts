import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isSoundId, SOUND_IDS, soundFor } from '../src/sound/ids.ts'

const on = { bgSound: 'rain' as const, bgDuringBreaks: false }

test('there are ten background sounds', () => {
  assert.equal(SOUND_IDS.length, 10)
  assert.ok(isSoundId('musicBox'))
  assert.ok(!isSoundId('off'))
})

test('plays only while focus is running', () => {
  assert.equal(soundFor({ phase: 'focus', running: true }, on), 'rain')
  assert.equal(soundFor({ phase: 'focus', running: false }, on), null)
  assert.equal(soundFor({ phase: 'shortBreak', running: true }, on), null)
  assert.equal(soundFor({ phase: 'longBreak', running: true }, on), null)
  assert.equal(soundFor(undefined, on), null)
})

test('off stays silent; breaks play when asked', () => {
  assert.equal(soundFor({ phase: 'focus', running: true }, { bgSound: 'off', bgDuringBreaks: true }), null)
  const breaks = { ...on, bgDuringBreaks: true }
  assert.equal(soundFor({ phase: 'shortBreak', running: true }, breaks), 'rain')
  assert.equal(soundFor({ phase: 'longBreak', running: false }, breaks), null)
})
