/**
 * Lumière du soleil diffusée par l'eau dans une direction de regard : la lueur
 * autour du soleil et les rayons qui en descendent.
 *
 * Partagé par le fond d'eau (scene/WaterVolume.js) et le recollage
 * (render/WaterlineSplit.js), qui en pose une part DEVANT les objets selon
 * leur distance : il faut exactement la même formule des deux côtés, sinon un
 * rayon change de dessin en passant devant une roche.
 *
 * Demande NOISE_GLSL avant lui.
 */
export const WATER_SCATTER_GLSL = /* glsl */ `
// x : lueur, y : rayons. sunApparent = où le soleil se voit depuis le fond.
vec2 sunScatter(vec3 dir, vec3 sunApparent, float time) {
  float mu = max(dot(dir, sunApparent), 0.0);
  // Un cœur serré + une nappe large : le soleil reste au-dessus du cadre, on
  // n'en voit que ce qui descend.
  float glow = pow(mu, 5.0) * 0.55 + pow(mu, 36.0);

  // Rayons : du bruit selon l'ANGLE autour de la direction du soleil, donc des
  // stries qui en rayonnent. Le bruit est lu sur un CERCLE (cos, sin) : pas de
  // couture là où l'angle reboucle. Le 1e-4 évite un vecteur nul si le soleil
  // apparent était à la verticale.
  vec3 down = normalize(vec3(1e-4, -1.0, 0.0) + sunApparent * sunApparent.y);
  vec3 side = cross(down, sunApparent);
  vec2 around = normalize(vec2(dot(dir, side), dot(dir, down)) + 1e-5);
  float wide = 0.5 + 0.5 * noised(around * 9.0 + time * 0.07).x;
  float fine = 0.5 + 0.5 * noised(around * 31.0 + 7.0 - time * 0.11).x;
  float rays = smoothstep(0.42, 0.85, wide) * (0.45 + 0.55 * fine) * pow(mu, 3.0);

  // Lueur et rayons s'éteignent AVANT l'horizon : dessous, le fond doit être
  // exactement la teinte du brouillard, sinon le bord lointain du sol (fondu
  // dans cette teinte) se découpe en un trait sur une eau plus claire.
  return vec2(glow, rays) * smoothstep(0.0, 0.3, dir.y);
}
`
