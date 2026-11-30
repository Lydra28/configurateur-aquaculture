import * as THREE from 'three'

/**
 * Matériau des plantes qui ondulent ENSEMBLE (herbier, algues du récif).
 *
 * La houle de fond traverse le décor : sa phase vient de la POSITION de
 * l'instance, donc deux plantes voisines se couchent en même temps. La
 * lumière traverse les lames, surtout vers la pointe (contre-jour).
 *
 * Géométrie attendue : attributs `aH` (poids de la houle, 0 au pied) et
 * `aSway` (phase propre), couleurs par sommet ; rendu instancié.
 *
 * @param uniforms { uTime, uGrassSway: amplitude (0 = figé), uGrassLight: lumière traversante }
 */
export function createSwayMaterial(uniforms, caustics = null) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uGrassSway;
        attribute float aH;
        attribute float aSway;
        varying float vGrassGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 gRoot = instanceMatrix[3].xz;
        float gWave = sin(dot(gRoot, vec2(0.21, 0.13)) - uTime * 0.9) * 0.6
                    + sin(dot(gRoot, vec2(-0.08, 0.17)) - uTime * 0.55 + 1.7) * 0.4;
        float gFlutter = sin(uTime * 1.7 + aSway + gRoot.x * 0.9);
        float gBend = aH * uGrassSway;
        transformed.x += (gWave * 0.34 + gFlutter * 0.06) * gBend;
        transformed.z += cos(uTime * 0.8 + aSway * 1.3 + gRoot.y * 0.7) * 0.1 * gBend;
        // en se couchant, la lame descend : sans cela elle s'allonge
        transformed.y -= abs(gWave) * 0.1 * gBend;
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
