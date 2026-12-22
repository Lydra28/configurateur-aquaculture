import * as THREE from 'three'
import { clamp, lerp, seededRandom } from '../core/math.js'

/**
 * Algues et anémone — d'après les photos fournies par Romain le 30/11/2026
 * (« algue-… », « roche-vie-… »). Géométries communes à `Flora` et au récif.
 *
 * - **Laminaire** (celle de `?flore=0` ; l'actuelle est dans `laminaria.js`) :
 *   un petit arbre. Une tige sombre, raide, un peu courbe,
 *   et tout en haut un bouquet de lanières dorées qui s'ouvrent puis
 *   retombent. (L'ancienne était un éventail plat posé au sol.)
 * - **Fucus** : un buisson dense et arrondi de petites lames fourchues,
 *   olive à pointes jaunes, dressé par ses flotteurs.
 * - **Anémone** : une colonne rouge et sa couronne de tentacules.
 *
 * Attributs attendus par les matériaux des plantes : `aH` (poids de la
 * houle, 0 au pied) et `aSway` (phase), couleurs par sommet.
 */

export function createBuilder() {
  const positions = [], colors = [], heights = [], phases = [], indices = []
  const vertex = (p, color, sway, phase) => {
    positions.push(p[0], p[1], p[2])
    colors.push(color[0], color[1], color[2])
    heights.push(sway)
    phases.push(phase)
    return positions.length / 3 - 1
  }
  return {
    triangle(points, pointColors, sways, phase) {
      const base = points.map((p, i) => vertex(p, pointColors[i], sways[i], phase))
      indices.push(base[0], base[1], base[2])
    },
    /** Ruban : `points` = [{ p, across, halfWidth, color, sway }]. */
    ribbon(points, phase) {
      points.forEach(({ p, across, halfWidth: w, color, sway }, i) => {
        const a = vertex([p[0] - across[0] * w, p[1] - across[1] * w, p[2] - across[2] * w], color, sway, phase)
        vertex([p[0] + across[0] * w, p[1] + across[1] * w, p[2] + across[2] * w], color, sway, phase)
        if (i > 0) indices.push(a - 2, a - 1, a, a - 1, a + 1, a)
      })
    },
    /** Tube à peu près vertical : `rings` = [{ p, radius, color, sway }]. */
    tube(rings, phase, sides = 5) {
      rings.forEach(({ p, radius, color, sway }, i) => {
        const first = positions.length / 3
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2
          vertex([p[0] + Math.cos(a) * radius, p[1], p[2] + Math.sin(a) * radius], color, sway, phase)
        }
        if (i === 0) return
        for (let k = 0; k < sides; k++) {
          const a = first - sides + k, a2 = first - sides + ((k + 1) % sides)
          indices.push(a, a + sides, a2 + sides, a, a2 + sides, a2)
        }
      })
    },
    build() {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geometry.setAttribute('aH', new THREE.Float32BufferAttribute(heights, 1))
      geometry.setAttribute('aSway', new THREE.Float32BufferAttribute(phases, 1))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n] }
/** Travers d'un ruban : perpendiculaire au cap `yaw`, vrillé de `twist` autour de la direction `along`. */
export function acrossOf(yaw, along, twist) {
  const flat = [-Math.sin(yaw), 0, Math.cos(yaw)]
  const other = cross(unit(along), flat)
  const c = Math.cos(twist), s = Math.sin(twist)
  return [flat[0] * c + other[0] * s, flat[1] * c + other[1] * s, flat[2] * c + other[2] * s]
}

const STIPE = [0.15, 0.10, 0.05]
const STRAP = [0.50, 0.38, 0.10]
const STRAP_TIP = [0.72, 0.58, 0.20]

/** Laminaire, ~2,6 de haut : tige puis bouquet de lanières qui s'ouvrent et retombent. */
export function buildLaminariaGeometry(seed) {
  const rnd = seededRandom(seed)
  const b = createBuilder()
  const phase = rnd() * 6.2832
  const height = 1.1 + rnd() * 0.6, lean = (rnd() - 0.5) * 0.5, leanYaw = rnd() * 6.2832
  const spine = (t) => [Math.cos(leanYaw) * lean * t * t, height * t, Math.sin(leanYaw) * lean * t * t]
  const rings = []
  for (let i = 0; i <= 5; i++) {
    const t = i / 5
    rings.push({ p: spine(t), radius: lerp(0.05, 0.03, t), color: mix(STIPE, STRAP, t * t * 0.6), sway: 0.3 * t * t })
  }
  b.tube(rings, phase)

  const top = spine(1)
  const straps = 7 + Math.floor(rnd() * 4)
  for (let s = 0; s < straps; s++) {
    const yaw = (s / straps) * 6.2832 + rnd() * 0.5
    const length = 0.9 + rnd() * 0.7, rise = 0.55 + rnd() * 0.5
    const twist0 = (rnd() - 0.5) * 2.2, twistRate = (rnd() - 0.5) * 1.6
    const points = []
    for (let i = 0; i <= 6; i++) {
      const t = i / 6
      // la lanière part vers le haut, s'écarte, puis retombe plus bas que son attache
      const out = length * 0.8 * t, y = length * (rise * t - (rise + 0.55) * t * t)
      const along = [Math.cos(yaw) * 0.8, rise - 2 * (rise + 0.55) * t, Math.sin(yaw) * 0.8]
      points.push({
        p: [top[0] + Math.cos(yaw) * out, top[1] + y, top[2] + Math.sin(yaw) * out],
        across: acrossOf(yaw, along, twist0 + twistRate * t),
        halfWidth: 0.075 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) + 0.012,
        color: mix(STRAP, STRAP_TIP, t),
        sway: 0.3 + 0.7 * t,
      })
    }
    b.ribbon(points, phase + rnd())
  }
  return b.build()
}

const FUCUS_BASE = [0.14, 0.15, 0.06]
const FUCUS_OLIVE = [0.42, 0.40, 0.12]
const FUCUS_TIP = [0.74, 0.64, 0.18]

/** Fucus, ~0,9 de haut : un dôme de lames courtes, chacune terminée par une fourche claire. */
export function buildFucusGeometry(seed) {
  const rnd = seededRandom(seed)
  const b = createBuilder()
  const blades = 26 + Math.floor(rnd() * 8)
  for (let k = 0; k < blades; k++) {
    const yaw = rnd() * 6.2832, elevation = 0.45 + rnd() * 1.0
    const length = 0.45 + rnd() * 0.4, phase = rnd() * 6.2832, twist = (rnd() - 0.5) * 2.4
    const dir = [Math.cos(yaw) * Math.cos(elevation), Math.sin(elevation), Math.sin(yaw) * Math.cos(elevation)]
    const rootRadius = rnd() * 0.1
    const across = acrossOf(yaw, dir, twist)
    const at = (t) => [
      Math.cos(yaw) * rootRadius + dir[0] * length * t,
      dir[1] * length * t + 0.12 * length * t * t, // les flotteurs redressent la pointe
      Math.sin(yaw) * rootRadius + dir[2] * length * t,
    ]
    const points = []
    for (let i = 0; i <= 3; i++) {
      const t = i / 3
      const color = t < 0.5 ? mix(FUCUS_BASE, FUCUS_OLIVE, t * 2) : mix(FUCUS_OLIVE, FUCUS_TIP, t * 2 - 1)
      points.push({ p: at(t), across, halfWidth: 0.04 * (1 - 0.3 * t), color, sway: 0.3 * t * t })
    }
    b.ribbon(points, phase)
    // la fourche : deux pointes qui s'écartent
    const end = at(1), w = 0.028
    for (const side of [-1, 1]) {
      const tip = [end[0] + dir[0] * 0.16 + across[0] * 0.09 * side, end[1] + dir[1] * 0.16 + 0.03, end[2] + dir[2] * 0.16 + across[2] * 0.09 * side]
      const edge = [end[0] + across[0] * w * side, end[1] + across[1] * w * side, end[2] + across[2] * w * side]
      b.triangle([end, edge, tip], [FUCUS_OLIVE, FUCUS_OLIVE, FUCUS_TIP], [0.3, 0.3, 0.42], phase)
    }
  }
  return b.build()
}

const ANEMONE_FOOT = [0.42, 0.05, 0.04]
const ANEMONE_RED = [0.86, 0.12, 0.07]
const ANEMONE_TIP = [1.0, 0.42, 0.26]

/** Anémone, ~0,5 de large : colonne courte et couronne de tentacules qui ondulent. */
export function buildAnemoneGeometry(seed) {
  const rnd = seededRandom(seed)
  const b = createBuilder()
  const phase = rnd() * 6.2832
  b.tube([
    { p: [0, 0, 0], radius: 0.13, color: ANEMONE_FOOT, sway: 0 },
    { p: [0, 0.13, 0], radius: 0.11, color: ANEMONE_RED, sway: 0 },
    { p: [0, 0.15, 0], radius: 0.02, color: ANEMONE_RED, sway: 0 },
  ], phase, 7)
  const tentacles = 22
  for (let k = 0; k < tentacles; k++) {
    const yaw = (k / tentacles) * 6.2832 + rnd() * 0.2, elevation = 0.3 + rnd() * 0.9
    const length = 0.2 + rnd() * 0.12
    const root = (a) => [Math.cos(a) * 0.09, 0.13, Math.sin(a) * 0.09]
    const tip = [
      Math.cos(yaw) * (0.09 + Math.cos(elevation) * length), 0.13 + Math.sin(elevation) * length,
      Math.sin(yaw) * (0.09 + Math.cos(elevation) * length),
    ]
    b.triangle([root(yaw - 0.13), root(yaw + 0.13), tip], [ANEMONE_RED, ANEMONE_RED, ANEMONE_TIP], [0, 0, 0.5], phase + rnd())
  }
  return b.build()
}
