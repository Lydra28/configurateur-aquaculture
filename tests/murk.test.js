import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { murkFog, murkLift, murkLight, murkOf, tintMurk } from '../src/render/murk.js'
import { Underwater } from '../src/scene/Underwater.js'
import { composeImpact } from '../src/state/impact.js'
import { createEcosystemStore } from '../src/state/ecosystem.js'
import { COMPONENTS, resolveScenario } from '../src/state/scenario.js'

const base = createEcosystemStore().derived
const turbidityOf = (choices) => composeImpact(base, resolveScenario(choices).targets).turbidity
const pick = (compare) => Object.fromEntries(Object.entries(COMPONENTS).map(([key, { options }]) => [
  key, Object.keys(options).sort((a, b) => compare(options[a].impact, options[b].impact))[0],
]))
const best = pick((a, b) => a - b)
const worst = pick((a, b) => b - a)

test('eau d\'arrivée et meilleure ferme : inchangées', () => {
  assert.equal(murkOf(base.turbidity), 0)
  assert.equal(murkOf(turbidityOf(best)), 0)
  const color = new THREE.Color(0.03, 0.09, 0.15)
  tintMurk(color, 0, 1)
  assert.deepEqual(color.toArray(), new THREE.Color(0.03, 0.09, 0.15).toArray())
  assert.deepEqual([murkLight(0), murkFog(0.0121), murkLift(0, 0.4)], [1, 0.0121, 0.4])
})

test('la pire ferme atteint l\'eau la plus sombre', () => {
  assert.equal(murkOf(turbidityOf(worst)), 1)
})

test('aggraver un choix n\'épaissit jamais moins le brouillard, ni n\'éclaircit une eau chargée', () => {
  const underwater = new Underwater({ moundCount: 0, kelpCount: 0 })
  const look = (choices) => {
    const state = composeImpact(base, resolveScenario(choices).targets)
    underwater.applyEcosystem(state)
    const { r, g, b } = underwater.waterColor
    return {
      murk: underwater.murk,
      fog: underwater.floorUniforms.uFogDensity.value,
      light: (0.2126 * r + 0.7152 * g + 0.0722 * b) * murkLight(underwater.murk),
    }
  }
  const ordered = Object.entries(COMPONENTS).map(([key, { options }]) => [
    key, Object.keys(options).sort((a, b) => options[a].impact - options[b].impact)])
  let combos = [{}]
  for (const [key, options] of ordered) combos = combos.flatMap((c) => options.map((o) => ({ ...c, [key]: o })))
  for (const choices of combos) {
    const before = look(choices)
    for (const [key, options] of ordered) {
      const worse = options[options.indexOf(choices[key]) + 1]
      if (!worse) continue
      const after = look({ ...choices, [key]: worse })
      const label = `${JSON.stringify(choices)} -> ${key} ${worse}`
      assert.ok(after.fog >= before.fog - 1e-9, `brouillard : ${label}`)
      if (before.murk > 0.2) assert.ok(after.light <= before.light * 1.001, `lumière : ${label}`)
    }
  }
})

test('la pire ferme reste lisible : le noir de l\'eau ne s\'ajoute pas à celui de la nuit', () => {
  assert.equal(murkLight(1, 35), 0.5)
  assert.ok(murkLight(1, 7) > 0.65)
  assert.equal(murkLight(1, -12), 1)
})
