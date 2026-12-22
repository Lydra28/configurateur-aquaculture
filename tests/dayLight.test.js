import test from 'node:test'
import assert from 'node:assert/strict'
import { compositeLight, formerCompositeLight } from '../src/render/dayLight.js'
import { MOMENTS } from '../src/state/dayCycle.js'
import { createEcosystemStore } from '../src/state/ecosystem.js'

function elevationOf(key) {
  const store = createEcosystemStore()
  store.setTimeline({ timeOfDay: MOMENTS[key].timeOfDay })
  return store.derived.sunElevation
}
const sum = (v) => v.reduce((a, b) => a + b, 0)

test('matin et journée : la lumière validée, inchangée', () => {
  for (const key of ['matin', 'journee']) {
    assert.deepEqual(compositeLight(elevationOf(key)), formerCompositeLight(elevationOf(key)), key)
  }
})

test('?lumiere=0 : la rampe d\'avant, au chiffre près', () => {
  for (const [elevation, gain] of [[-10, 0.45], [0, 0.76], [3, 1.225], [8, 2], [40, 2]]) {
    const { below, line } = formerCompositeLight(elevation)
    for (const v of below) assert.ok(Math.abs(v - gain) < 1e-9, `${v} à ${elevation}°`)
    assert.deepEqual(line, [1, 1, 1])
  }
})

test('soir : le dessous s\'assombrit nettement et se réchauffe', () => {
  const now = compositeLight(elevationOf('soir'))
  const before = formerCompositeLight(elevationOf('soir'))
  const ratio = sum(now.below) / sum(before.below)
  assert.ok(ratio > 0.45 && ratio < 0.7, `rapport ${ratio}`)
  assert.ok(now.below[0] > now.below[2])
})

test('nuit : même fond qu\'avant, mais ligne d\'eau éteinte', () => {
  const elevation = elevationOf('nuit')
  const now = compositeLight(elevation)
  assert.deepEqual(now.below, formerCompositeLight(elevation).below)
  assert.ok(Math.max(...now.line) < 0.15)
})

test('le soleil qui descend n\'éclaire jamais davantage, et sans saut', () => {
  let previous = compositeLight(40)
  for (let e = 39.9; e > -15; e -= 0.1) {
    const light = compositeLight(e)
    assert.ok(sum(light.below) <= sum(previous.below) + 1e-6, `dessous à ${e}`)
    assert.ok(sum(light.line) <= sum(previous.line) + 1e-6, `ligne à ${e}`)
    assert.ok(sum(previous.below) - sum(light.below) < 0.06, `saut à ${e}`)
    assert.ok(sum(previous.line) - sum(light.line) < 0.06, `saut de la ligne à ${e}`)
    previous = light
  }
})
