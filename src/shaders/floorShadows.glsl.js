/**
 * Ombres portées sur le sable — lecture de la carte cuite par
 * scene/FloorShadows.js (une seule lecture de texture par pixel).
 */

export const FLOOR_SHADOWS_GLSL = /* glsl */ `
uniform sampler2D uShadowMap;  // R : lumière directe gardée, G : lumière gardée au pied des blocs
uniform float uShadowExtent;   // côté du carré de monde couvert par la carte, centré sur l'origine
uniform float uShadowStrength; // ombre portée ; 0 = coupée
uniform float uShadowContact;  // assombrissement au pied des blocs ; 0 = coupé

// x : part de lumière directe gardée, y : part de lumière gardée au pied des blocs.
vec2 floorShadow(vec2 p) {
  vec2 uv = p / uShadowExtent + 0.5;
  // hors de la carte : pleine lumière (sinon le texel du bord s'étirerait en traînée)
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  vec2 kept = mix(vec2(1.0), texture(uShadowMap, uv).rg, inside.x * inside.y);
  // borné : un curseur poussé au-delà de 1 ne doit pas rendre la lumière négative
  return clamp(mix(vec2(1.0), kept, vec2(uShadowStrength, uShadowContact)), 0.0, 1.0);
}
`
