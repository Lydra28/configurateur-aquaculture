import { clamp, lerp, seededRandom } from '../core/math.js'
import { acrossOf, createBuilder, mix } from './algae.js'

/**
 * Laminaria digitata — d'après « laminaria digitata 1 & 2 » et
 * « algue-laminaires-… ».
 *
 * La version d'avant (`buildLaminariaGeometry`) répartissait ses lanières en
 * étoile autour de la tige : de loin, un palmier. Sur les photos, la tige
 * porte UNE palme de cuir qui se déchire en lanières, et toutes filent du
 * même côté, couchées par le courant, avant de retomber.
 *
 * Le +x local est le sens du courant : la plante doit être tournée vers lui
 * (`currentYaw`), sinon chacune coule dans sa direction.
 */

const STIPE = [0.13, 0.08, 0.035]
const PALM = [0.34, 0.21, 0.05]
const STRAP = [0.46, 0.29, 0.06]
const STRAP_TIP = [0.70, 0.49, 0.13]
const STRAP_STEPS = 7
const PALM_LENGTH = 0.34
const PALM_HALF_WIDTH = 0.2

/** Tige courbe, plus épaisse au pied ; renvoie son sommet. */
function addStipe(b, rnd, phase) {
  const height = 0.75 + rnd() * 0.75, bend = 0.15 + rnd() * 0.4, side = (rnd() - 0.5) * 0.35
  const spine = (t) => [bend * t * t, height * t, side * t * t]
  const rings = []
  for (let i = 0; i <= 5; i++) {
    const t = i / 5
    rings.push({ p: spine(t), radius: lerp(0.05, 0.03, t), color: mix(STIPE, PALM, t * t * 0.7), sway: 0.3 * t * t })
  }
  b.tube(rings, phase)
  return spine(1)
}

/** Une lanière : elle suit le courant, monte un peu, puis retombe en ondulant. `spread` écarte, `rise` relève. */
function addStrap(b, rnd, phase, start, spread, rise, lift) {
  const length = (1.3 + rnd() * 1.1) * (1 - 0.25 * Math.abs(spread))
  const drop = 1.0 + rnd() * 1.0, wave = rnd() * 6.2832, twist = (rnd() - 0.5) * 1.8, twistRate = (rnd() - 0.5) * 2.4
  const width = 0.055 + rnd() * 0.04, tone = 0.8 + rnd() * 0.4
  const yaw = spread * 0.5 + (rnd() - 0.5) * 0.35
  const p = [...start], points = []
  for (let i = 0; i <= STRAP_STEPS; i++) {
    const t = i / STRAP_STEPS
    const heading = yaw * (1 - 0.6 * t) + 0.22 * Math.sin(wave + t * 4)
    const pitch = lift + rise * 0.45 - drop * Math.pow(t, 0.8) * 1.25 + 0.2 * Math.sin(wave * 1.7 + t * 5)
    const along = [Math.cos(heading) * Math.cos(pitch), Math.sin(pitch), Math.sin(heading) * Math.cos(pitch)]
    points.push({
      p: [...p],
      across: acrossOf(heading, along, twist + twistRate * t),
      halfWidth: width * clamp((1.02 - t) * 4, 0.12, 1),
      color: mix(STRAP, STRAP_TIP, t).map((c) => c * tone),
      sway: 0.32 + 0.68 * t,
    })
    for (let k = 0; k < 3; k++) p[k] += along[k] * length / STRAP_STEPS
  }
  b.ribbon(points, phase + rnd() * 0.8)
}

/** Un pied, ~2 de haut, couché vers +x : tige, palme, lanières. */
export function buildDigitataGeometry(seed) {
  const rnd = seededRandom(seed)
  const b = createBuilder()
  const phase = rnd() * 6.2832
  const top = addStipe(b, rnd, phase)

  // La palme est basculée sur la tranche : à plat, on ne la verrait que par le bord.
  const roll = (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.5), lift = 0.35 + rnd() * 0.55
  const along = [Math.cos(lift), Math.sin(lift), 0]
  const across = acrossOf(0, along, roll)
  const palmAt = (t, s) => [0, 1, 2].map((k) => top[k] + along[k] * PALM_LENGTH * t + across[k] * PALM_HALF_WIDTH * s * t)
  b.ribbon([0, 0.35, 0.7, 1.15].map((t) => ({
    p: palmAt(t, 0), across, halfWidth: 0.03 + PALM_HALF_WIDTH * Math.sqrt(clamp(t, 0, 1)) * 0.9,
    color: mix(PALM, STRAP, t), sway: 0.3 + 0.04 * t,
  })), phase)

  const straps = 10 + Math.floor(rnd() * 4)
  for (let k = 0; k < straps; k++) {
    const s = ((k + 0.5) / straps) * 2 - 1
    addStrap(b, rnd, phase, palmAt(0.9, s), s, s * Math.sign(across[1] || 1), lift)
  }
  return b.build()
}
