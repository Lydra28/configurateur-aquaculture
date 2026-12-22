/** Lumière ambiante du sable. Lancement : `npm test`. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Color } from 'three'
import { sandAmbient } from '../src/scene/sandLight.js'

const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
const blueness = (c) => c.b / c.r

test('le sable garde sa luminosité et perd sa dominante bleue', () => {
  const water = new Color(0.019, 0.084, 0.158)
  const former = water.clone().multiplyScalar(0.62 / Math.hypot(water.r, water.g, water.b))
  const now = sandAmbient(water, new Color(0.47, 0.75, 1), new Color())
  assert.ok(Math.abs(luminance(now) / luminance(former) - 1) < 1e-6)
  assert.ok(blueness(now) < blueness(former) / 3)
})

test('eau ou lumière noires : jamais de valeur invalide', () => {
  const black = new Color(0, 0, 0)
  for (const c of sandAmbient(black, black, new Color()).toArray()) assert.ok(Number.isFinite(c))
})
