import * as THREE from 'three'
import { fbm2D } from '../core/valueNoise.js'
import { seededRandom } from '../core/math.js'

/**
 * Bloc de granite fracturé — d'après « granite marin » : une masse
 * équarrie, aux arêtes usées, coupée de failles verticales, au dessus
 * bosselé. L'ancien bloc de `Rocks.js` était une boîte à peine déformée :
 * son dessus plan et pâle se lisait comme une dalle de béton.
 *
 * Même encombrement que la boîte d'origine (1 × 0,72 × 1) : les emprises,
 * les ombres et les plantations de `Rocks` restent valables.
 */

const SEGMENTS = 36
const RINGS = 22
const HALF = 0.5
const HALF_HEIGHT = 0.36

/** Plans qui taillent le bloc : six faces un peu de travers, puis des cassures d'angle. */
function cutPlanes(rnd) {
  const planes = []
  const add = (x, y, z, at) => {
    const n = Math.hypot(x, y, z)
    planes.push({ x: x / n, y: y / n, z: z / n, at })
  }
  const tilt = () => (rnd() - 0.5) * 0.36
  for (const side of [-1, 1]) {
    add(side, tilt(), tilt(), HALF * (0.9 + rnd() * 0.15))
    add(tilt(), tilt(), side, HALF * (0.9 + rnd() * 0.15))
    add(tilt(), side, tilt(), HALF_HEIGHT * (0.9 + rnd() * 0.15))
  }
  for (let i = 0; i < 5; i++) {
    const a = rnd() * Math.PI * 2
    add(Math.cos(a), 0.25 + rnd() * 0.8, Math.sin(a), 0.42 + rnd() * 0.1)
  }
  return planes
}

/** Failles : des plans presque verticaux, à angle droit les uns des autres comme sur la photo. */
function fissures(rnd) {
  return Array.from({ length: 2 + Math.floor(rnd() * 2) }, (_, i) => {
    const a = Math.PI / 2 * (i % 2) + (rnd() - 0.5) * 0.5
    return { x: Math.cos(a), z: Math.sin(a), y: (rnd() - 0.5) * 0.3, at: (rnd() - 0.5) * 0.5, depth: 0.1 + rnd() * 0.08 }
  })
}

/** @param seed graine du bloc. Normales lisses : le grain vient du matériau. */
export function buildFracturedBlock(seed) {
  const rnd = seededRandom(seed)
  const planes = cutPlanes(rnd), cracks = fissures(rnd)
  const ox = rnd() * 60, oz = rnd() * 60
  const radiusAt = (x, y, z) => {
    // minimum adouci : les arêtes sont usées, pas coupées au couteau
    let sum = 0
    for (const plane of planes) {
      const d = x * plane.x + y * plane.y + z * plane.z
      if (d > 0) sum += Math.pow(d / plane.at, 14)
    }
    const r = Math.pow(sum, -1 / 14)
    const px = x * r, py = y * r, pz = z * r
    const relief = 0.09 * fbm2D(ox + px * 3.1 + py * 2.3, oz + pz * 3.1 - py * 1.9, 3)
      + 0.05 * fbm2D(oz + px * 8 - py * 6, ox + pz * 8 + py * 5, 2)
    let groove = 0
    for (const crack of cracks) {
      const wander = 0.05 * fbm2D(ox + py * 5, oz + (px + pz) * 3, 2)
      const away = (px * crack.x + pz * crack.z + py * crack.y - crack.at + wander) / 0.035
      groove = Math.max(groove, crack.depth * Math.exp(-away * away))
    }
    return Math.max(0.2, r + relief - groove)
  }

  const positions = [], indices = [], row = SEGMENTS
  for (let j = 0; j <= RINGS; j++) {
    const phi = (j / RINGS) * Math.PI
    for (let i = 0; i < SEGMENTS; i++) {
      const theta = (i / SEGMENTS) * Math.PI * 2
      const x = Math.cos(theta) * Math.sin(phi), y = Math.cos(phi), z = Math.sin(theta) * Math.sin(phi)
      const r = radiusAt(x, y, z)
      positions.push(x * r, y * r, z * r)
    }
  }
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < SEGMENTS; i++) {
      // la dernière colonne rejoint la première : pas de couture dans les normales
      const a = j * row + i, a2 = j * row + (i + 1) % SEGMENTS
      indices.push(a, a2, a + row, a2, a2 + row, a + row)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  for (let i = 0; i < row; i++) { // tous les sommets d'un pôle sont confondus
    geometry.attributes.normal.setXYZ(i, 0, 1, 0)
    geometry.attributes.normal.setXYZ(RINGS * row + i, 0, -1, 0)
  }
  return geometry
}
