import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SurfaceDive } from '../src/camera/SurfaceDive.js'
import { WaterlineSplit, PROFILE_LIMIT } from '../src/render/WaterlineSplit.js'

test('la plongée descend de la surface au décor, sans retour ni dépassement', () => {
  const dive = new SurfaceDive({ duration: 2 })
  dive.go(true, { instant: true })
  assert.equal(dive.value, 1)
  dive.go(false)
  let previous = 1
  for (let i = 0; i < 40; i++) {
    const value = dive.update(0.1)
    assert.ok(value <= previous && value >= 0)
    previous = value
  }
  assert.equal(dive.value, 0)
})

test('départ et arrivée en douceur : presque immobile aux deux bouts', () => {
  const dive = new SurfaceDive({ duration: 2 })
  dive.go(true, { instant: true })
  dive.go(false)
  assert.ok(1 - dive.update(0.1) < 0.01)
  for (let i = 0; i < 18; i++) dive.update(0.1)
  assert.ok(dive.value < 0.01 && dive.value > 0)
})

test('un pas de temps énorme ou un ordre instantané en cours de route arrivent pile', () => {
  const dive = new SurfaceDive({ duration: 2 })
  dive.go(true)
  dive.update(0.7)
  assert.ok(dive.value > 0 && dive.value < 1)
  assert.equal(dive.update(60), 1)
  dive.go(false)
  dive.update(0.7)
  dive.go(false, { instant: true })
  assert.equal(dive.value, 0)
  assert.equal(dive.update(0.1), 0)
})

test('au cadrage du décor, le recollage est celui d’avant ; en surface la cible émergée porte le ciel en plus', () => {
  const split = new WaterlineSplit({ line: 1 / 3 })
  split.setSize(1000, 900, 1)
  const before = [split.uniforms.uLine.value, split.uniforms.uAboveSpan.value, split.rtAbove.height, split.rtBelow.height]
  split.setDive(0.5, 0.5)
  assert.ok(Math.abs(split.uniforms.uLine.value - (2 / 3 - 0.5)) < 1e-9)
  assert.equal(split.rtAbove.height, Math.round(900 * (1 / 3 + PROFILE_LIMIT + 0.5)))
  assert.equal(split.rtBelow.height, before[3])
  // en surface, seul le haut de l'image immergée est rendu
  assert.ok(split.rtBelow.scissorTest && split.rtBelow.scissor.y > 0.6 * split.rtBelow.height)
  assert.equal(split.rtBelow.scissor.y + split.rtBelow.scissor.w, split.rtBelow.height)
  split.setDive(0.2, 0.5) // en descente : la cible ne change pas de taille
  assert.equal(split.rtAbove.height, Math.round(900 * (1 / 3 + PROFILE_LIMIT + 0.5)))
  split.setDive(0, 0)
  assert.deepEqual([split.uniforms.uLine.value, split.uniforms.uAboveSpan.value, split.rtAbove.height, split.rtBelow.height], before)
  assert.equal(split.uniforms.uDive.value, 0)
  assert.equal(split.rtBelow.scissorTest, false)
  assert.equal(split.rtBelow.scissor.w, split.rtBelow.height)
})

test('redemander la même vue ne relance pas la transition ; un demi-tour repart de là où on est', () => {
  const dive = new SurfaceDive({ duration: 2 })
  dive.go(true, { instant: true })
  dive.go(false)
  dive.update(1)
  const halfway = dive.value
  dive.go(false)
  assert.equal(dive.update(0), halfway)
  dive.go(true)
  assert.equal(dive.update(0), halfway)
  for (let i = 0; i < 30; i++) dive.update(0.1)
  assert.equal(dive.value, 1)
})
