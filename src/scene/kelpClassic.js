import * as THREE from 'three'
import { lerp, seededRandom } from '../core/math.js'
import { KELP_HEIGHT as HEIGHT } from './kelpPlant.js'

/**
 * Le kelp d'avant le 22/12/2026, gardé pour comparer (`?kelp=1`, et `?kelp=0`
 * pour celui d'avant le 03/12). Le plant actuel est dans `kelpPlant.js`.
 */

/**
 * Un plant entier, pied à l'origine, sommet vers +Y.
 * @param rich lames plus larges, plus longues et plus nombreuses (03/12/2026) ;
 *             false = le plant d'avant
 */
export function buildClassicKelp(seed, rich = true) {
  const rnd = seededRandom(seed)
  const positions = [], colors = [], kelp = [], sides = [], indices = []
  // Un pied porte plusieurs stipes qui s'enroulent : la colonne est une
  // gerbe hirsute, pas une tige à barreaux. Chacun serpente à sa façon.
  const makeStipe = () => {
    const px = rnd() * 6.28, pz = rnd() * 6.28
    const ox = (rnd() - 0.5) * 0.5, oz = (rnd() - 0.5) * 0.5
    const wander = 0.8 + rnd() * 0.7
    return (t) => new THREE.Vector3(
      ox + Math.sin(t * 5.2 + px) * wander * t, t * HEIGHT, oz + Math.cos(t * 4.1 + pz) * wander * t)
  }
  const stipes = [makeStipe(), makeStipe(), makeStipe()]

  // Ruban : `points` + vecteur de largeur par point ; attributs de mouvement.
  // `blade` : le ruban est une lame (matière détaillée), pas un stipe.
  const ribbon = (points, widths, colorAt, heightAt, phase, alongAt, blade = false) => {
    const base = positions.length / 3
    points.forEach((p, i) => {
      const w = widths[i]
      positions.push(p.x - w.x, p.y - w.y, p.z - w.z, p.x + w.x, p.y + w.y, p.z + w.z)
      const c = colorAt(i / (points.length - 1))
      colors.push(...c, ...c)
      const h = heightAt(i), b = alongAt(i)
      kelp.push(h, b, phase, h, b, phase)
      // bord gauche -1, bord droit +1 ; 3 = stipe (pas de matière de lame)
      sides.push(blade ? -1 : 3, blade ? 1 : 3)
      if (i > 0) {
        const a = base + (i - 1) * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    })
  }

  // --- Stipes : deux rubans croisés chacun, lisibles sous tous les angles --
  const STIPE = [0.13, 0.13, 0.06]
  for (const stipeAt of stipes) {
    for (const axis of [new THREE.Vector3(0.06, 0, 0), new THREE.Vector3(0, 0, 0.06)]) {
      const points = [], widths = []
      for (let i = 0; i <= 40; i++) { points.push(stipeAt(i / 40)); widths.push(axis) }
      ribbon(points, widths, () => STIPE, (i) => i / 40, 0, () => 0)
    }
  }

  // --- Lames : en spirale le long des stipes, panache au sommet -----------
  const up = new THREE.Vector3(0, 1, 0)
  const blade = (stipeAt, t, azimuth, length, lift) => {
    const root = stipeAt(t)
    const out = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth))
    const side = new THREE.Vector3(-out.z, 0, out.x)
    const phase = rnd()
    const twist = (rnd() - 0.5) * 3.4
    const droop = 0.45 + rnd() * 0.75  // poids de la lame : aucune ne retombe pareil
    const curl = (rnd() - 0.5) * 0.9   // elle part aussi de travers
    const ruffle = rnd() * 6.28
    const points = [], widths = []
    const N = 6
    for (let i = 0; i <= N; i++) {
      const s = i / N
      // La lame part de son attache, puis retombe et s'incurve.
      points.push(root.clone()
        .addScaledVector(out, length * s * (0.55 + 0.45 * Math.cos(lift)))
        .addScaledVector(side, length * curl * s * s)
        .addScaledVector(up, length * (Math.sin(lift) * s - droop * s * s
          + Math.sin(s * 8.0 + ruffle) * 0.035)))
      // Profil lancéolé, face plutôt verticale (visible de côté), vrillée.
      const half = length * (rich ? 0.17 : 0.105) * Math.sin(Math.PI * Math.pow(0.06 + 0.94 * s, 0.75))
      const angle = 1.15 + twist * s
      widths.push(up.clone().multiplyScalar(Math.sin(angle) * half)
        .addScaledVector(side, Math.cos(angle) * half))
    }
    // Brun olive à l'attache, doré au bout (références) ; quelques lames
    // vieillies, plus jaunes. Le haut de la colonne reçoit plus de lumière.
    const tone = 0.7 + rnd() * 0.6
    const aged = rnd() < 0.18
    // Rouge poussé : la lumière ambiante est cyan, un albédo « doré » neutre
    // ressortirait vert vif.
    const root0 = [0.13 * tone, 0.10 * tone, 0.04 * tone]
    const tip = aged
      ? [0.68 * tone, 0.40 * tone, 0.08 * tone]
      : [lerp(0.36, 0.60, t) * tone, lerp(0.27, 0.38, t) * tone, 0.07 * tone]
    ribbon(points, widths,
      (s) => [lerp(root0[0], tip[0], s), lerp(root0[1], tip[1], s), lerp(root0[2], tip[2], s)],
      () => t, phase, (i) => i / N, true)
  }
  const perStipe = rich ? 70 : 52
  const reach = rich ? 1.2 : 1
  for (const stipeAt of stipes) {
    for (let k = 0; k < perStipe; k++) {
      const t = 0.04 + 0.94 * Math.pow((k + rnd()) / perStipe, 0.8)
      blade(stipeAt, t, k * 2.4 + rnd() * 1.6,
        lerp(1.3, 3.0, t) * (0.55 + rnd() * 0.9) * reach, -0.35 + rnd() * 1.4)
    }
    for (let k = 0; k < 7; k++) {
      blade(stipeAt, 0.94 + rnd() * 0.06, rnd() * 6.28, 2.6 + rnd() * 2.2, 0.5 + rnd() * 0.9)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aKelp', new THREE.Float32BufferAttribute(kelp, 3))
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
