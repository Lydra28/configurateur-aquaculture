import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDigitataGeometry } from '../src/scene/laminaria.js'
import { buildFracturedBlock } from '../src/scene/fracturedBlock.js'
import { buildSeagrassTuft } from '../src/scene/seagrassTuft.js'
import { KELP_HEIGHT, buildKelpPlant } from '../src/scene/kelpPlant.js'

const finite = (geometry) => geometry.attributes.position.array.every(Number.isFinite)
  && geometry.attributes.normal.array.every(Number.isFinite)

test('la laminaire coule vers +x (le courant), pas en étoile', () => {
  for (const seed of [7, 31, 73]) {
    const geometry = buildDigitataGeometry(seed)
    assert.ok(finite(geometry))
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    assert.ok(max.x > 1.5, `graine ${seed} : ${max.x}`)
    assert.ok(min.x > -0.4, `graine ${seed} : ${min.x}`)
    assert.ok(min.y > -0.3, `graine ${seed} : lanière sous le sable (${min.y})`)
  }
})

test('le bloc fracturé garde l\'encombrement de la dalle qu\'il remplace', () => {
  for (const seed of [11, 23, 47, 89]) {
    const geometry = buildFracturedBlock(seed)
    assert.ok(finite(geometry))
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    for (const [axis, half] of [['x', 0.5], ['y', 0.36], ['z', 0.5]]) {
      assert.ok(max[axis] > half * 0.7 && max[axis] < half * 1.35, `graine ${seed} ${axis} : ${max[axis]}`)
      assert.ok(min[axis] < -half * 0.7 && min[axis] > -half * 1.35, `graine ${seed} ${axis} : ${min[axis]}`)
    }
  }
})

test('le kelp file dans le courant et ne dépasse pas la hauteur prévue', () => {
  for (const seed of [101, 211, 307]) {
    const geometry = buildKelpPlant(seed)
    assert.ok(finite(geometry))
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    // la marge sous la surface (KelpForest.alignToView) compte sur ~3 m au plus
    assert.ok(max.y < KELP_HEIGHT + 3, `graine ${seed} : ${max.y}`)
    assert.ok(max.x > -min.x, `graine ${seed} : ${min.x} / ${max.x}`)
    const side = geometry.attributes.aSide.array
    assert.ok(side.every((v) => Math.abs(v) <= 1 || Math.abs(v - 50) <= 1))
  }
})

test('la touffe d\'herbier se couche dans le courant sans passer sous le sable', () => {
  for (const seed of [23, 59, 113]) {
    const geometry = buildSeagrassTuft(seed)
    assert.ok(finite(geometry))
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    assert.ok(max.x > -min.x, `graine ${seed} : ${min.x} / ${max.x}`)
    assert.ok(min.y > -0.05 && max.y > 0.7 && max.y < 1.5, `graine ${seed} : ${min.y} à ${max.y}`)
  }
})
