/**
 * Lumière qui TRAVERSE une feuille (herbier, laminaire, fucus).
 *
 * Depuis que l'eau du large est bleue, l'ambiante l'est aussi, et un vert
 * éclairé en bleu sort sarcelle sombre. Or sur les références, une feuille à
 * contre-jour reste jaune-vert : la lumière qui la traverse prend sa couleur.
 * On éclaire donc par une teinte de feuille, à peine refroidie par l'eau, et
 * dosée par le jour (la lumière filtrée du soleil s'éteint la nuit).
 */
const LEAF = [0.9, 1.0, 0.7]
// Vert de la lumière filtrée en plein jour, à la profondeur de l'œil.
const FULL_DAY = 0.31

/**
 * @param target      THREE.Color à écrire
 * @param lightColor  soleil filtré par la colonne d'eau (Underwater.lightColor)
 * @param ambientColor lumière diffusée par l'eau (Underwater.ambientColor)
 * @param gain        dose (0 = coupé)
 */
export function leafLight(target, lightColor, ambientColor, gain) {
  const day = Math.min(1, lightColor.g / FULL_DAY)
  return target.setRGB(
    (ambientColor.r * 0.4 + LEAF[0] * 0.6) * day * gain,
    (ambientColor.g * 0.4 + LEAF[1] * 0.6) * day * gain,
    (ambientColor.b * 0.4 + LEAF[2] * 0.6) * day * gain,
  )
}
