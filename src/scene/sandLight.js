const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

/**
 * Lumière ambiante reçue par le sable : la teinte des objets du fond (presque
 * neutre en eau claire, celle de l'eau quand elle se charge), à la luminosité
 * de l'ancienne. Le sol ne recevait que la teinte de l'eau, donc très bleue,
 * alors que roches, étoiles et algues avaient déjà la leur.
 *
 * @param water teinte de l'eau, @param ambient lumière des objets du fond
 */
export function sandAmbient(water, ambient, out) {
  const former = 0.62 * luminance(water) / Math.max(Math.hypot(water.r, water.g, water.b), 1e-4)
  return out.copy(ambient).multiplyScalar(former / Math.max(luminance(ambient), 1e-4))
}
