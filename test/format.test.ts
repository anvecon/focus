import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fill, formatMs } from '../src/format.ts'

test('formatMs rounds up to whole seconds', () => {
  assert.equal(formatMs(25 * 60_000), '25:00')
  assert.equal(formatMs(59_001), '01:00')
  assert.equal(formatMs(1), '00:01')
  assert.equal(formatMs(0), '00:00')
  assert.equal(formatMs(-5), '00:00')
})

test('fill replaces named slots', () => {
  assert.equal(fill('{a} of {b}', { a: 1, b: 4 }), '1 of 4')
  assert.equal(fill('{x}', {}), '{x}')
})
