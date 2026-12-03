import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { shadowShift, bakeShadows, FloorShadows } from '../src/scene/FloorShadows.js'

const SIZE = 64, EXTENT = 64 // un texel par mètre, origine au centre
const at = (data, x, z, channel) => data[((z + SIZE / 2) * SIZE + (x + SIZE / 2)) * 2 + channel]
const bake = (casters, shift = { x: 0, y: 0 }) => bakeShadows(casters, shift, new Uint8Array(SIZE * SIZE * 2), SIZE, EXTENT)

test("l'ombre part à l'opposé du soleil et reste bornée par la réfraction", () => {
  const shift = new THREE.Vector2()
  // soleil au zénith : l'ombre est sous l'obstacle
  shadowShift(new THREE.Vector3(0, 1, 0), shift)
  assert.equal(shift.length(), 0)
  // soleil à l'est, 45° : ombre vers l'ouest
  shadowShift(new THREE.Vector3(1, 1, 0).normalize(), shift)
  assert.ok(shift.x < 0 && Math.abs(shift.y) < 1e-9)
  // soleil rasant : dans l'eau il ne dépasse jamais 48,6° de la verticale (tan = 1,14)
  shadowShift(new THREE.Vector3(1, 0.001, 0).normalize(), shift)
  assert.ok(shift.length() > 1.1 && shift.length() < 1.15)
})

test('un bloc posé assombrit le sable sous lui, pas au loin', () => {
  const data = bake([{ x: 0, z: 0, radius: 6, height: 1 }])
  assert.ok(at(data, 0, 0, 0) < 60) // ombre portée, au centre
  assert.ok(at(data, 0, 0, 1) < 60) // halo de pied
  assert.equal(at(data, 20, 20, 0), 255)
  assert.equal(at(data, 20, 20, 1), 255)
})

test("plus l'obstacle est haut, plus son ombre glisse, s'élargit et pâlit ; pas de halo de pied", () => {
  const low = bake([{ x: 0, z: 0, radius: 6, height: 1 }], { x: -0.5, y: 0 })
  const high = bake([{ x: 0, z: 0, radius: 6, height: 20 }], { x: -0.5, y: 0 })
  assert.ok(at(high, -10, 0, 0) < at(high, 0, 0, 0)) // le cœur de l'ombre a glissé de 10 m
  assert.ok(at(high, -10, 0, 0) > at(low, 0, 0, 0)) // plus pâle
  assert.ok(at(high, -22, 0, 0) < 255 && at(low, -12, 0, 0) === 255) // plus large
  assert.equal(at(high, 0, 0, 1), 255)
})

test('repère de la carte : x en colonnes, z en lignes, glissement dans le bon sens', () => {
  const data = bake([{ x: 10, z: -5, radius: 3, height: 10 }], { x: 0, y: -0.5 })
  // ombre attendue en (10, -10) : ligne (-10 + 32) = 22, colonne (10 + 32) = 42
  assert.ok(data[(22 * SIZE + 42) * 2] < 200)
  assert.equal(data[(42 * SIZE + 22) * 2], 255) // la position transposée reste éclairée
  assert.equal(at(data, 10, 5, 0), 255) // le glissement n'est pas parti vers +z
})

test('obstacles hors carte, de rayon nul ou sous le sable : rien ne casse', () => {
  const far = bake([{ x: 500, z: 0, radius: 6, height: 1 }, { x: 0, z: 0, radius: 0, height: 1 }])
  assert.ok(far.every((v) => v === 255))
  const edge = bake([{ x: 31, z: 0, radius: 6, height: 1 }]) // à cheval sur le bord
  assert.ok(at(edge, 30, 0, 0) < 255)
  const buried = bake([{ x: 0, z: 0, radius: 6, height: -3 }])
  assert.ok(at(buried, 0, 0, 0) < 60) // traité comme posé
})

test("deux blocs serrés ne sont pas plus noirs qu'un seul", () => {
  const one = bake([{ x: 0, z: 0, radius: 6, height: 1 }])
  const two = bake([{ x: 0, z: 0, radius: 6, height: 1 }, { x: 1, z: 0, radius: 6, height: 1 }])
  assert.equal(at(two, 0, 0, 0), at(one, 0, 0, 0))
})

test('la carte ne se recuit que si le soleil a assez bougé, et pas de nuit', () => {
  const shadows = new FloorShadows()
  shadows.set('reef', [{ x: 0, z: 0, radius: 6, height: 5 }])
  const version = () => shadows.map.version
  shadows.update(new THREE.Vector3(0.5, 0.8, 0).normalize(), 0)
  const first = version()
  shadows.update(new THREE.Vector3(0.501, 0.8, 0).normalize(), 0)
  assert.equal(version(), first)
  shadows.update(new THREE.Vector3(0.8, 0.5, 0).normalize(), 0)
  assert.ok(version() > first)
  const day = version()
  shadows.update(new THREE.Vector3(0.5, -0.5, 0).normalize(), 0)
  assert.equal(version(), day)
})

test('une source redéclarée remplace la précédente ; la nuit éteint les ombres portées', () => {
  const shadows = new FloorShadows()
  const center = () => { const d = shadows.map.image.data; const n = shadows.map.image.width; return d[(n / 2 * n + n / 2) * 2] }
  const noon = new THREE.Vector3(0, 1, 0)
  shadows.set('cages', [{ x: 0, z: 0, radius: 9, height: 2 }])
  shadows.update(noon, 0)
  assert.ok(center() < 255)
  shadows.set('cages', [])
  shadows.update(noon, 0)
  assert.equal(center(), 255)
  shadows.update(new THREE.Vector3(0.5, -0.3, 0).normalize(), 0)
  assert.equal(shadows.uniforms.uShadowStrength.value, 0)
  assert.ok(shadows.uniforms.uShadowContact.value > 0)
  shadows.update(new THREE.Vector3(0.5, 0.8, 0).normalize(), 0)
  assert.ok(shadows.uniforms.uShadowStrength.value > 0.9)
})
