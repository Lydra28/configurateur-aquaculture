import { clamp, lerp, smoothstep } from '../core/math.js'

/**
 * La lumière du recollage selon la hauteur du soleil (degrés) : force et teinte
 * du monde immergé, éclat de la ligne d'eau.
 *
 * Les deux mondes sont rendus séparément et l'ambiante immergée est normalisée :
 * rien ne la fait baisser avec le soleil. Avant, le dessous restait en plein midi
 * au coucher, et la ligne d'eau blanche dans la nuit.
 */

const NIGHT_GAIN = 0.45
const DAY_GAIN = 2.0
const DUSK_END = -2       // soleil couché : le dessous est à son minimum
// Au-delà, le décor de jour validé, inchangé : matin 19,5° et journée 35° à la
// semaine d'arrivée. En plein hiver (`NEMO.seek`), le matin passe dessous et s'assombrit.
const FULL_DAY = 19
const DUSK_TINT = [1.05, 0.97, 0.9] // un reste du couchant dans l'eau, pas un filtre orange
const NIGHT_LINE = [0.05, 0.08, 0.11] // l'écume de nuit : devinée, pas éclairée

/** Rampe d'avant (`?lumiere=0`). */
export function formerCompositeLight(elevation) {
  const gain = lerp(NIGHT_GAIN, DAY_GAIN, clamp((elevation + 2) / 10, 0, 1))
  return { below: [gain, gain, gain], line: [1, 1, 1] }
}

export function compositeLight(elevation) {
  const day = smoothstep(DUSK_END, FULL_DAY, elevation)
  const gain = lerp(NIGHT_GAIN, DAY_GAIN, day)
  // la teinte n'existe qu'entre la nuit et le plein jour
  const dusk = smoothstep(DUSK_END, 5, elevation) * (1 - smoothstep(9, FULL_DAY, elevation))
  const lit = smoothstep(-6, 14, elevation)
  return {
    below: DUSK_TINT.map((tint) => gain * lerp(1, tint, dusk)),
    line: NIGHT_LINE.map((night, i) => lerp(night, lerp(1, DUSK_TINT[i], dusk), lit)),
  }
}
