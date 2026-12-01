import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decisionPoints, scoreRange } from '../src/state/recap.js'
import { PRESETS, resolveScenario } from '../src/state/scenario.js'

test('les points du récap somment exactement au score affiché', () => {
  for (const { choices } of Object.values(PRESETS)) {
    const total = decisionPoints(choices).reduce((sum, line) => sum + line.points, 0)
    assert.equal(total, resolveScenario(choices).score)
  }
  const partial = { rejets: 'cagesOuvertes', alimentation: 'soja' }
  const total = decisionPoints(partial).reduce((sum, line) => sum + line.points, 0)
  assert.equal(total, resolveScenario(partial).score)
})

test('le récap ne liste que les décisions prises, la plus lourde d’abord', () => {
  const lines = decisionPoints({ echelle: 'locale', rejets: 'cagesOuvertes' })
  assert.deepEqual(lines.map((line) => line.key), ['rejets', 'echelle'])
  assert.deepEqual(decisionPoints({}), [])
})

test('le score va de la meilleure ferme possible à la pire, jamais 0', () => {
  const { min, max } = scoreRange()
  assert.ok(min > 0, 'aucune ferme ne vaut une mer sans ferme')
  assert.equal(max, 100)
  for (const { choices } of Object.values(PRESETS)) {
    const { score } = resolveScenario(choices)
    assert.ok(score >= min && score <= max)
  }
})
