/**
 * Ce que l'œil reçoit d'une mer ridée, vue de près de la surface.
 *
 * Calculer le reflet facette par facette comme sur une eau lisse donne une mer
 * en deux aplats : toute facette qui tourne le dos à l'œil était ramenée au
 * MÊME angle rasant, donc au même reflet pâle, et les autres restaient bleu
 * nuit, sans rien entre les deux.
 */
export const SEA_FACETS_GLSL = /* glsl */ `
const float FACET_SOFTNESS = 0.18; // largeur du passage entre face vue et face cachée
const float SKY_LIFT = 0.14;       // les faces vues penchent vers l'œil : elles renvoient un ciel plus haut, plus bleu
const float NIGHT_BODY = 0.7;      // part de la teinte de l'eau qui reste sans soleil

/** Écart-type des pentes que le pixel ne dessine pas : un fond de clapot, les rides effacées, le lointain. */
float hiddenSlope(float lostDetail, float detail) {
  return 0.04 + lostDetail * 0.2 + (1.0 - detail) * 0.08;
}

/**
 * Une facette tournée vers l'arrière est cachée par la ride qui la précède :
 * on la redresse progressivement au lieu de la bloquer sur un seuil. (V est
 * unitaire : ajouter V * d à la normale augmente dot(n, V) d'exactement d.)
 */
vec3 seenFacet(vec2 slope, vec3 V, out float NoV) {
  vec3 n = vec3(-slope.x, 1.0, -slope.y);
  float facing = dot(n, V);
  float seen = 0.5 * (facing + sqrt(facing * facing + FACET_SOFTNESS * FACET_SOFTNESS));
  n += V * (seen - facing);
  float len = length(n);
  NoV = clamp(seen / len, 0.001, 1.0);
  return n / len;
}

/**
 * Fresnel moyen d'une eau dont les rides ont un écart-type de pente sigma
 * (Bruneton, Neyret et Holzschuch 2010) : plus elle est ridée, moins elle fait
 * miroir au ras de l'eau, parce qu'on n'y voit que les faces tournées vers soi.
 */
float roughSeaFresnel(float NoV, float sigma) {
  float mirror = pow(1.0 - NoV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  return 0.02 + 0.98 * mirror;
}

/**
 * Écume déchirée en dentelle au lieu d'un voile lisse. Au loin, un pixel couvre
 * plusieurs trous : on revient à leur moyenne, sinon la crête fourmille.
 */
float foamLace(vec2 p, float time, float footprint) {
  float lace = smoothstep(-0.05, 0.22, fbm(p * 0.7 + time * 0.05, 4));
  return mix(lace, 0.24, smoothstep(0.6, 2.4, footprint));
}
`
