import { clamp, lerp, seededRandom } from '../core/math.js'
import { acrossOf, createBuilder, mix } from './algae.js'

/**
 * Une touffe de zostère — d'après « zostère marine » et « herbier-posidonie-nappe ».
 *
 * La touffe d'avant (`buildTuftGeometry` dans `Seagrass.js`) donnait une
 * pelouse menthe : brins courts, emmêlés, tous de la même valeur. Sur les
 * photos, les brins sont longs et s'arquent ENSEMBLE, dressés au pied et
 * presque couchés au bout ; un sur trois est brun ou jauni ; et le pied reste
 * sombre, c'est ce noir entre les brins qui fait l'épaisseur de la nappe.
 *
 * Le +x local est le sens du courant.
 */

const BLADES = 15
const STEPS = 5
// Large : des touffes étroites se lisaient une par une, en forme de bouteille.
const ROOT_RADIUS = 0.42

const FOOT = [0.012, 0.045, 0.012]
const GREEN = [0.16, 0.225, 0.04]
const GREEN_TIP = [0.40, 0.385, 0.08]
const BROWN = [0.20, 0.13, 0.04]
const BROWN_TIP = [0.46, 0.31, 0.10]

export function buildSeagrassTuft(seed) {
  const rnd = seededRandom(seed)
  const b = createBuilder()
  for (let k = 0; k < BLADES; k++) {
    const angle = rnd() * 6.2832, radius = Math.sqrt(rnd()) * ROOT_RADIUS
    const length = 0.75 + rnd() * 0.75
    // très peu d'écarts : c'est l'arc commun qui fait lire le courant
    const yaw = (rnd() - 0.5) * (rnd() < 0.1 ? 2.6 : 0.7)
    const rise = 1.5 - rnd() * 0.25, bend = 0.75 + rnd() * 0.65
    const twist = rnd() * 3.1416, twistRate = (rnd() - 0.5) * 1.1
    const brown = rnd() < 0.3, tone = 0.75 + rnd() * 0.5
    const p = [Math.cos(angle) * radius, 0, Math.sin(angle) * radius]
    const points = []
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS
      const pitch = rise - bend * Math.pow(t, 1.2)
      const along = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)]
      const body = brown ? mix(BROWN, BROWN_TIP, t) : mix(GREEN, GREEN_TIP, t * t)
      points.push({
        p: [...p], across: acrossOf(yaw, along, twist + twistRate * t),
        halfWidth: 0.027 * clamp((1.05 - t) * 4, 0.25, 1),
        color: mix(FOOT, body, clamp(t * 2.2, 0, 1)).map((c) => c * tone),
        sway: t * t,
      })
      for (let axis = 0; axis < 3; axis++) p[axis] += along[axis] * length / STEPS
    }
    b.ribbon(points, rnd() * 6.2832)
  }
  return b.build()
}

/** Teinte d'une touffe : `warm` de 0 (nappe verte) à 1 (nappe vieillie, ocre). */
export const tuftTint = (warm) => [lerp(0.85, 1.3, warm), lerp(1.06, 0.92, warm), lerp(1, 0.8, warm)]
