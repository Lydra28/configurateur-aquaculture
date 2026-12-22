import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CagedFish } from '../src/scene/CagedFish.js'
import { buildSkirt, leanVector, poseSkirt, skirtFrame } from '../src/scene/CageNet.js'

const VIEW = 0.7 // un cap quelconque
const SHIFT = 0.825
const SLOTS = [
  { da: 0.10, d: 58, radius: 9 },
  { da: 0.545, d: 76, radius: 10 },
  { da: 0.836, d: 92, radius: 8.5 },
]
const camera = { fov: 66, position: { y: -12 } }

/** Coordonnée écran horizontale d'un point du sol, vue dans l'axe VIEW. */
function screenX(x, z) {
  const depth = x * Math.cos(VIEW) + z * Math.sin(VIEW)
  return (-x * Math.sin(VIEW) + z * Math.cos(VIEW)) / depth
}

function screenBounds(frame, radius) {
  const xs = []
  for (let i = 0; i < 360; i++) {
    const a = i / 180 * Math.PI
    const o = leanVector(frame, Math.cos(a) * radius, Math.sin(a) * radius, {})
    xs.push(screenX(frame.x + o.x, frame.z + o.z))
  }
  return { min: Math.min(...xs), max: Math.max(...xs) }
}

test('un filet redressé est symétrique autour de son centre à l\'écran', () => {
  for (const slot of SLOTS) {
    const frame = skirtFrame(slot, VIEW, camera, SHIFT, true)
    const { min, max } = screenBounds(frame, frame.netRadius)
    const center = screenX(frame.x, frame.z)
    assert.ok(Math.abs((max - center) - (center - min)) < 1e-3, `cage ${slot.da}`)
  }
})

test('le filet redressé garde la largeur écran de sa collerette', () => {
  for (const slot of SLOTS) {
    const frame = skirtFrame(slot, VIEW, camera, SHIFT, true)
    const { min, max } = screenBounds(frame, frame.netRadius)
    const aboveAngle = Math.atan(Math.tan(slot.da) * SHIFT)
    const collar = 2 * slot.radius / (slot.d * Math.cos(aboveAngle) ** 2)
    assert.ok(Math.abs((max - min) / collar - 1) < 0.03, `cage ${slot.da}`)
  }
})

test('leanVector déplace un point comme la matrice du filet dessiné', () => {
  const mats = { netMat: undefined, ropeMat: undefined, structMat: undefined }
  const frame = skirtFrame(SLOTS[2], VIEW, camera, SHIFT, true)
  const { group } = buildSkirt(SLOTS[2].radius, mats, true)
  poseSkirt(group, frame)
  const drawn = new THREE.Vector3(3, 0, -5).applyMatrix4(group.matrix)
  const o = leanVector(frame, 3 * frame.widen, -5 * frame.widen, {})
  assert.ok(Math.abs(drawn.x - frame.x - o.x) < 1e-9)
  assert.ok(Math.abs(drawn.z - frame.z - o.z) < 1e-9)
})

test('les poissons restent dans le filet redressé, pas dans la cage d\'avant', () => {
  const frames = SLOTS.map((slot) => ({ ...skirtFrame(slot, VIEW, camera, SHIFT, true), present: true }))
  const fish = new CagedFish({ getSkirtFrames: () => frames })
  fish.setSpecies('saumon')
  const matrix = new THREE.Matrix4()
  const widest = [0, 0, 0]
  for (let t = 0; t < 60; t += 5) {
    fish.update(0.016, t)
    const { mesh } = fish._pops.find((pop) => pop.key === 'saumon')
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const frame = frames[i % 3]
      const x = screenX(matrix.elements[12], matrix.elements[14])
      const center = screenX(frame.x, frame.z)
      const { min, max } = screenBounds(frame, frame.netRadius)
      assert.ok(x > min && x < max, `poisson ${i} hors du filet`)
      widest[i % 3] = Math.max(widest[i % 3], Math.abs(x - center) / ((max - min) / 2))
    }
  }
  for (const w of widest) assert.ok(w > 0.6 && w < 0.85, `orbite à ${w} du filet`)
})

test('?cages=0 : le filet d\'avant, mêmes cotes et même pose', () => {
  const slot = SLOTS[2]
  const frame = skirtFrame(slot, VIEW, camera, SHIFT, false)
  // formules de FarmCages avant CageNet
  const tanHalfV = Math.tan(33 * Math.PI / 180)
  const zPerp = slot.d * Math.cos(slot.da)
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`)
  near(frame.topY, -12 + tanHalfV * (zPerp + slot.radius) * 1.08)
  near(frame.skirtH, 0.28 * 2 * tanHalfV * zPerp)
  near(frame.lineY, -12 + tanHalfV * zPerp)
  near(frame.netRadius, slot.radius)
  const { group, unscaled } = buildSkirt(slot.radius, {}, false)
  poseSkirt(group, frame)
  const before = new THREE.Matrix4().compose(
    new THREE.Vector3(Math.cos(VIEW + slot.da) * slot.d, frame.topY, Math.sin(VIEW + slot.da) * slot.d),
    new THREE.Quaternion(), new THREE.Vector3(1, frame.skirtH, 1))
  group.matrix.elements.forEach((v, i) => near(v, before.elements[i]))
  assert.deepEqual(unscaled.map((o) => o.position.y), [-0.34, -0.67, -1.17])
})
