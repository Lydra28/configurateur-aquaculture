import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createBoulder } from '../src/scene/reefRock.js'
import { populateReef } from '../src/scene/reefLife.js'
import { seededRandom } from '../src/core/math.js'

/** Deux blocs voisins posés sur un sable plat à y = 0, comme les construit RockReef. */
function twoBlocks() {
  const dummy = new THREE.Object3D()
  return [[-4, 4, 3, 4], [4, 3.5, 2.5, 3.5]].map(([x, sx, sy, sz], i) => {
    dummy.position.set(x, sy * 0.72, 0)
    dummy.rotation.set(0.1, i, -0.1)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    return {
      matrix: dummy.matrix.clone(), inverse: dummy.matrix.clone().invert(),
      quaternion: dummy.quaternion.clone(), scale: dummy.scale.clone(),
      radiusAt: createBoulder(11 + i).radiusAt, host: true,
    }
  })
}

test('le générateur est déterministe et reste dans [0, 1[', () => {
  const a = seededRandom(42), b = seededRandom(42)
  for (let i = 0; i < 200; i++) {
    const v = a()
    assert.equal(v, b())
    assert.ok(v >= 0 && v < 1)
  }
})

test('un bloc garde un rayon borné dans toutes les directions', () => {
  for (const seed of [11, 23, 47, 89]) {
    const { radiusAt, geometry } = createBoulder(seed)
    const rnd = seededRandom(seed)
    for (let i = 0; i < 2000; i++) {
      const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, h = Math.sqrt(1 - y * y)
      const r = radiusAt(Math.cos(a) * h, y, Math.sin(a) * h)
      assert.ok(r > 0.5 && r < 1.7, `rayon hors bornes : ${r}`)
    }
    assert.ok(Array.from(geometry.attributes.normal.array).every(Number.isFinite))
  }
})

test('la vie du récif est posée sur la roche : ni sous le sable, ni au cœur d’un bloc', () => {
  const blocks = twoBlocks()
  const spots = populateReef(blocks, seededRandom(7), () => 0)
  const all = Object.values(spots).flat()
  assert.ok(all.length > 10, 'le récif porte de la vie')
  const position = new THREE.Vector3(), local = new THREE.Vector3()
  for (const matrix of all) {
    position.setFromMatrixPosition(matrix)
    assert.ok(position.y > 0, `sous le sable : ${position.y}`)
    // au plus légèrement enfoncé dans son propre bloc, jamais au cœur d'un bloc
    for (const block of blocks) {
      local.copy(position).applyMatrix4(block.inverse)
      const length = local.length()
      assert.ok(length > block.radiusAt(local.x / length, local.y / length, local.z / length) * 0.8, 'au coeur du bloc')
    }
  }
})

test('même graine, même récif', () => {
  const a = populateReef(twoBlocks(), seededRandom(7), () => 0)
  const b = populateReef(twoBlocks(), seededRandom(7), () => 0)
  assert.deepEqual(a.fucus.map((m) => m.elements), b.fucus.map((m) => m.elements))
})
