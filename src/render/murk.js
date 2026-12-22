import { lerp, smoothstep } from '../core/math.js'

/**
 * L'eau qui se charge devient SOMBRE, pas pâle — références « saumon-cage-interieur »
 * et « filet 1 » : un bleu-vert profond, la lumière qui reste accrochée à la
 * surface, le fond qui se devine encore.
 *
 * Avant (`?degrade=0`), elle virait au vert menthe, plus claire que l'eau saine :
 * le pire scénario avait l'air le plus doux, et le fond envasé disparaissait.
 */

const MURK_START = 0.17  // au-dessus de l'eau d'arrivée et de la meilleure ferme : inchangées
const MURK_FULL = 0.65   // la pire ferme

const MURKY_WATER = [0.052, 0.104, 0.098]
const MURKY_ALGAE = [0.060, 0.103, 0.066] // plus verte, jamais plus claire
const CLEAR_FOG = 0.0131 // densité du brouillard quand l'eau commence à se charger
const FOG_SHARE = 0.24   // au-delà, il épaissit moins vite : l'obscurité porte le trouble à sa place
const LIGHT_LEFT = 0.5   // part de lumière restante au pire, en plein jour
const SURFACE_LIFT = 1.5 // éclaircissement vers la surface, que l'eau trouble perdait

/** 0 = eau d'arrivée, 1 = la pire ferme. */
export const murkOf = (turbidity) => smoothstep(MURK_START, MURK_FULL, turbidity)

/** Le soir et la nuit assombrissent déjà le fond (render/dayLight.js) : cumulés, on n'y voyait plus rien. */
export const murkLight = (murk, elevation = 90) =>
  lerp(1, lerp(1, LIGHT_LEFT, smoothstep(-6, 19, elevation)), murk)
/** Freine la densité sans jamais l'inverser : un choix pire ne doit pas éclaircir la vue. */
export const murkFog = (density) =>
  density <= CLEAR_FOG ? density : CLEAR_FOG + (density - CLEAR_FOG) * FOG_SHARE
export const murkLift = (murk, lift) => Math.max(lift, SURFACE_LIFT * murk)

/** Tire la couleur de l'eau (THREE.Color, modifiée sur place) vers l'eau chargée ; `algae` 0..1. */
export function tintMurk(color, murk, algae) {
  const target = MURKY_WATER.map((c, i) => lerp(c, MURKY_ALGAE[i], Math.min(1, algae * 1.6)))
  color.setRGB(
    lerp(color.r, target[0], murk),
    lerp(color.g, target[1], murk),
    lerp(color.b, target[2], murk),
  )
}
