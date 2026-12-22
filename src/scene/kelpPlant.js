import * as THREE from 'three'
import { lerp, seededRandom, smoothstep } from '../core/math.js'

/**
 * Un pied de kelp géant (Macrocystis) — d'après la vidéo réelle de Romain
 * « kelp-mouvement-reel-lames ».
 *
 * Le plant d'avant (`kelpClassic.js`) se lisait comme un sapin : des
 * triangles pendants autour de tiges maigres. Ce que montre la vidéo :
 * - la tige est un FAISCEAU de brins bruns torsadés, serrés ;
 * - chaque lame tient par un flotteur en poire, qui la soulève ;
 * - elle part vers le haut, s'arque, puis retombe à peine : longue, étroite,
 *   arrondie à la base, effilée au bout ;
 * - la plupart des lames filent du même côté, celui du courant ;
 * - en haut, la tige se couche sous la surface et traîne dans le courant.
 *
 * Le +x local est le sens du courant (`currentYaw`).
 *
 * Attributs lus par `kelpMaterial.js` : `aKelp` (hauteur 0-1, abscisse sur la
 * lame 0-1, phase) et `aSide` (-1 à 1 d'un bord à l'autre d'une lame, 49 à
 * 51 pour une tige ou un flotteur, ombrés en rond).
 */

export const KELP_HEIGHT = 40 // mètres ; l'instance la remet à l'échelle
const STRANDS = 4
const STRAND_STEPS = 36
const BLADES = 150
const CROWN = 22
const BLADE_STEPS = 8
const ROUND = 50 // centre de la plage `aSide` des tiges et flotteurs, loin de celle des lames

const STIPE_LOW = [0.17, 0.10, 0.035]
const STIPE_HIGH = [0.40, 0.25, 0.08]
const FLOAT = [0.50, 0.31, 0.09]
const BLADE_BASE = [0.22, 0.14, 0.035]
const BLADE_TIP = [0.50, 0.335, 0.07]
const BLADE_OLD = [0.66, 0.38, 0.07]

const UP = new THREE.Vector3(0, 1, 0)
const mixed = (a, b, t, tone = 1) => a.map((v, k) => lerp(v, b[k], t) * tone)

/** Accumulateur : rubans avec leurs attributs de mouvement et de matière. */
function createRibbons() {
  const positions = [], colors = [], kelp = [], sides = [], indices = []
  /** `points` = [{ p, wide (demi-largeur, vecteur), color, height, along }] */
  const ribbon = (points, phase, centre = 0) => points.forEach(({ p, wide, color, height, along }, i) => {
    const a = positions.length / 3
    positions.push(p.x - wide.x, p.y - wide.y, p.z - wide.z, p.x + wide.x, p.y + wide.y, p.z + wide.z)
    colors.push(...color, ...color)
    kelp.push(height, along, phase, height, along, phase)
    sides.push(centre - 1, centre + 1)
    if (i > 0) indices.push(a - 2, a - 1, a, a - 1, a + 1, a)
  })
  const build = () => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('aKelp', new THREE.Float32BufferAttribute(kelp, 3))
    geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }
  return { ribbon, build }
}

/** Axe du pied : il serpente un peu, puis se couche dans le courant sous la surface. */
function createAxis(rnd) {
  const px = rnd() * 6.28, pz = rnd() * 6.28
  return (t) => {
    const trail = Math.max(0, t - 0.86) / 0.14
    return new THREE.Vector3(
      Math.sin(t * 4.2 + px) * 0.7 * t + trail * trail * 2.6,
      t * KELP_HEIGHT - trail * trail * 1.6,
      Math.cos(t * 3.4 + pz) * 0.7 * t)
  }
}

/** Le faisceau : des brins qui tournent autour de l'axe, chacun en deux rubans croisés. */
function addStrands(out, rnd, axis) {
  const strands = Array.from({ length: STRANDS }, (_, k) => {
    const start = (k / STRANDS) * 6.28 + rnd(), turns = 9 + rnd() * 5, gap = 0.13 + rnd() * 0.12
    return (t) => {
      const a = start + t * turns
      return axis(t).add(new THREE.Vector3(Math.cos(a) * gap, 0, Math.sin(a) * gap))
    }
  })
  for (const at of strands) {
    for (const wide of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) {
      out.ribbon(Array.from({ length: STRAND_STEPS + 1 }, (_, i) => {
        const t = i / STRAND_STEPS
        return { p: at(t), wide: wide.clone().multiplyScalar(lerp(0.1, 0.06, t)), color: mixed(STIPE_LOW, STIPE_HIGH, t), height: t, along: 0 }
      }), 0, ROUND)
    }
  }
  return strands
}

/** Une lame et son flotteur. `lift` : angle de départ (rad), `length` en mètres. */
function addBlade(out, rnd, root, t, azimuth, length, lift) {
  const phase = rnd(), tone = 0.75 + rnd() * 0.5, old = rnd() < 0.15
  const outward = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth))
  const flat = new THREE.Vector3(-outward.z, 0, outward.x)
  const heading = (pitch) => outward.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch))

  // Le flotteur : une poire au bout d'un court pétiole.
  const start = heading(lift + 0.35), size = 0.13 + 0.05 * rnd(), reach = 0.75
  for (const wide of [flat, new THREE.Vector3().crossVectors(start, flat).normalize()]) {
    out.ribbon([[0, 0.25], [0.35, 0.4], [0.72, 1.15], [1, 0.45]].map(([s, w]) => ({
      p: root.clone().addScaledVector(start, reach * s), wide: wide.clone().multiplyScalar(size * w),
      color: mixed(STIPE_HIGH, FLOAT, s, tone), height: t, along: 0.06 * s,
    })), phase, ROUND)
  }

  // La lame : soulevée par le flotteur, elle s'arque et sa pointe retombe.
  const p = root.clone().addScaledVector(start, reach)
  const fall = 0.7 + rnd() * 0.9, bend = (rnd() - 0.5) * 0.9, ruffle = rnd() * 6.28
  const face = 0.75 + (rnd() - 0.5) * 1.1, twist = (rnd() - 0.5) * 1.7
  const halfWidth = length * (0.08 + rnd() * 0.04)
  const points = []
  for (let i = 0; i <= BLADE_STEPS; i++) {
    const s = i / BLADE_STEPS
    const along = heading(lift - fall * s + 0.16 * Math.sin(s * 7 + ruffle)).addScaledVector(flat, bend * s).normalize()
    const over = new THREE.Vector3().crossVectors(along, flat).normalize()
    const angle = face + twist * s
    // base arrondie, plus large au premier tiers, longue pointe
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(0.03 + 0.965 * s, 0.62)), 0.8)
    points.push({
      p: p.clone(),
      wide: flat.clone().multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle)).multiplyScalar(halfWidth * profile),
      // le haut de la colonne, près du jour, est plus doré
      color: mixed(BLADE_BASE, old ? BLADE_OLD : BLADE_TIP, 0.25 + 0.75 * s, tone * lerp(0.75, 1.1, t)),
      height: t, along: 0.06 + 0.94 * s,
    })
    p.addScaledVector(along, length / BLADE_STEPS)
  }
  out.ribbon(points, phase)
}

/** Un plant entier, pied à l'origine, sommet vers +Y, lames vers +x. */
export function buildKelpPlant(seed) {
  const rnd = seededRandom(seed)
  const out = createRibbons()
  const strands = addStrands(out, rnd, createAxis(rnd))
  // une lame sur deux suit le courant, les autres partent n'importe où
  const azimuth = () => (rnd() < 0.52 ? (rnd() - 0.5) * 2.4 : rnd() * 6.28)
  for (let k = 0; k < BLADES; k++) {
    const t = 0.05 + 0.92 * Math.pow((k + rnd()) / BLADES, 0.85)
    const length = lerp(2.3, 3.9, smoothstep(0, 0.8, t)) * (0.55 + rnd() * 0.85)
    addBlade(out, rnd, strands[k % STRANDS](t), t, azimuth(), length, 0.05 + rnd() * 0.75)
  }
  for (let k = 0; k < CROWN; k++) { // le panache, couché sous la surface
    const t = 0.93 + rnd() * 0.07
    addBlade(out, rnd, strands[k % STRANDS](t), t, (rnd() - 0.5) * 2.6, 2.8 + rnd() * 2.0, rnd() * 0.55)
  }
  return out.build()
}
