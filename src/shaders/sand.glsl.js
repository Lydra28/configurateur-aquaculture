/**
 * Couleur du sable : gris-beige, comme sur les photos de référence
 * (étoile-orange-sable, crabe-vert-sable), au lieu du turquoise de piscine.
 *
 * Les teintes paraissent trop chaudes lues seules : la lumière du fond, la
 * brume et l'étalonnage les refroidissent. Calées à l'écran, pas en théorie.
 */
export const SAND_GLSL = /* glsl */ `
const vec3  SAND_BARE = vec3(0.61, 0.37, 0.205); // sable nu
const vec3  SAND_FILM = vec3(0.46, 0.32, 0.155); // sable couvert de microalgues, un peu plus sombre
const float SAND_NET = 1.3;                      // le réseau de lumière se lit moins sur un sol clair : on le renforce

/** Part de sable propre : la vase l'efface, un fond pollué garde sa couleur terne d'avant. */
float cleanSand(float sediment) {
  return 1.0 - smoothstep(0.1, 0.7, sediment);
}
`
