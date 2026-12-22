import * as THREE from 'three'
import { viewAngleOf } from '../core/math.js'

/**
 * La houle de fond, et le matériau des plantes qui la suivent.
 *
 * Réglée d'après quatre vidéos fournies par Romain le 01/12/2026
 * (« kelp-mouvement-… », « laminaires-mouvement-reel-houle »), mesurées image
 * par image :
 * - tout penche du MÊME côté, celui du courant, et tout se balance ensemble :
 *   une onde lente traverse le décor (aller-retour en 6 à 12 s) ;
 * - le kelp géant bouge très peu (moins de 1 % de la largeur de l'image) ;
 * - les laminaires basses fouettent bien plus (3 à 4 %), couchées du même
 *   côté.
 * Avant, chaque plante avait sa phase et sa direction : la forêt s'agitait en
 * désordre.
 *
 * Une seule houle (`SURGE_GLSL`) et un seul courant (`uCurrent`) pour le
 * kelp, l'herbier, les algues du sable et celles du récif.
 */

/** Cap du courant par rapport au regard : vers la droite de l'écran, un peu vers la caméra. */
export const CURRENT_HEADING = 1.9

/** Écrit dans `target` (Vector2, plan xz du monde) le sens du courant pour ce cap caméra. */
export function setCurrentFromView(target, viewHeading) {
  const angle = viewAngleOf(viewHeading) + CURRENT_HEADING
  return target.set(Math.cos(angle), Math.sin(angle))
}

/** Rotation Y qui couche le +x d'une plante dans le sens du courant (rotation de θ : +x part vers (cos θ, 0, −sin θ)). */
export const currentYaw = (viewHeading) => -(viewAngleOf(viewHeading) + CURRENT_HEADING)

export const SURGE_GLSL = /* glsl */ `
// Onde lente qui avance dans le sens du courant : deux plantes voisines la
// lisent au même instant, une plante lointaine avec retard. \`lag\` retarde
// encore (le haut d'une tige, le bout d'une lame). Résultat dans [-1, 1].
float surge(vec2 root, vec2 current, float time, float lag) {
  float travel = dot(root, current) * 0.045;
  return sin(time * 0.78 - travel - lag) * 0.65
       + sin(time * 0.33 - travel * 0.6 + 1.3 - lag * 0.55) * 0.35;
}
// Un déplacement donné dans le monde, ramené dans le repère de l'instance
// (tournée et mise à l'échelle) : sans cela chaque plante part dans son sens.
vec3 surgeToLocal(mat4 instance, vec3 world) {
  mat3 m = mat3(instance);
  // borné : une instance d'échelle nulle (plante non plantée) donnerait 0 / 0
  return (transpose(m) * world) / max(vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])), vec3(1e-6));
}
`

/**
 * Matériau des plantes basses (herbier, laminaires, fucus, anémones).
 * Géométrie attendue : attributs `aH` (poids de la houle, 0 au pied) et
 * `aSway` (phase propre), couleurs par sommet ; rendu instancié.
 *
 * @param uniforms { uTime, uCurrent: sens du courant (Vector2),
 *                   uGrassSway: amplitude (0 = figé), uGrassLean: couchée en
 *                   permanence par le courant, uGrassLight: lumière traversante }
 */
export function createSwayMaterial(uniforms, caustics = null) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform vec2 uCurrent;
        uniform float uGrassSway;
        uniform float uGrassLean;
        attribute float aH;
        attribute float aSway;
        varying float vGrassGlow;
        ${SURGE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 gRoot = instanceMatrix[3].xz;
        // Au bord du cadre, la perspective grand-angle étire tout en largeur
        // (×1,85 à 1 rad du centre) : la plante est amincie d'autant, selon
        // l'angle entre le regard et sa position.
        vec2 gLook = -vec2(viewMatrix[0][2], viewMatrix[2][2]);
        float gSlim = max(0.5, dot(normalize(gRoot - cameraPosition.xz + 1e-4), normalize(gLook)));
        transformed.xz *= gSlim;
        // Amplitudes en proportion de la LARGEUR de la plante : celles qui sont
        // amincies au bord du cadre balancent d'autant moins, comme avant.
        float gSize = length(instanceMatrix[0].xyz) * gSlim;
        float gWave = surge(gRoot, uCurrent, uTime, aH * 0.8);
        float gFlutter = sin(uTime * 1.7 + aSway + gRoot.x * 0.9);
        float gBend = aH * gSize;
        vec2 gAcross = vec2(-uCurrent.y, uCurrent.x);
        vec2 gPush = uCurrent * (uGrassLean + (gWave * 0.34 + gFlutter * 0.05) * uGrassSway)
                   + gAcross * cos(uTime * 0.8 + aSway * 1.3 + gRoot.y * 0.7) * 0.08 * uGrassSway;
        // en se couchant, la lame descend : sans cela elle s'allonge
        float gDrop = (abs(gWave) * 0.1 * uGrassSway + uGrassLean * 0.3) * gBend;
        transformed += surgeToLocal(instanceMatrix, vec3(gPush.x * gBend, -gDrop, gPush.y * gBend));
        vGrassGlow = aH;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uGrassLight;
        varying float vGrassGlow;`)
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * uGrassLight * (0.25 + 0.75 * vGrassGlow);
        #include <opaque_fragment>`)
  }
  caustics?.patch(material)
  return material
}
