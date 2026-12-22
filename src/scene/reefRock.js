import * as THREE from 'three'
import { fbm2D } from '../core/valueNoise.js'
import { NOISE_GLSL } from '../shaders/noise.glsl.js'
import { seededRandom, viewAngleOf } from '../core/math.js'

/**
 * Les blocs du récif et leur matière — d'après les photos de massifs et de
 * roches colonisées fournies par Romain le 30/11/2026.
 *
 * Forme : un bloc bosselé (sphère déformée par de grandes bosses et creux)
 * puis ENTAILLÉ par quelques plans — les cassures qui font d'une patate un
 * rocher. Ombrage lisse, grain rendu par la matière. Sur les photos, la roche
 * immergée est arrondie, et ce sont les empilements qui font les failles et
 * les surplombs.
 *
 * Matière : la roche n'est pas grise. Elle porte, selon l'orientation de la
 * face, des croûtes roses, des taches vert pâle, un gazon brun-rouge sur le
 * dessus, des paquets de moules bleu-noir sur les flancs, des éponges
 * orange. Et elle est SOMBRE : seul le dessus prend la lumière, les flancs
 * et l'assise restent dans l'ombre — c'est ce contraste qui donne le volume.
 */

// Maillage : assez fin pour les éclats ; `plain` est celui d'avant (`?roches=0`).
const MESH = { rough: { segments: 44, rings: 28 }, plain: { segments: 28, rings: 18 } }

/**
 * Un bloc de rayon ~1. `radiusAt(x, y, z)` donne son rayon dans une direction
 * unitaire : c'est ce qui permet de poser quelque chose SUR sa surface.
 */
export function createBoulder(seed, rough = true) {
  const rnd = seededRandom(seed)
  const { segments, rings } = rough ? MESH.rough : MESH.plain
  const lobes = []
  for (let i = 0; i < 9; i++) {
    const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, h = Math.sqrt(1 - y * y)
    // bosses (amplitude positive) et creux : la silhouette n'est jamais un ovale
    lobes.push({ x: Math.cos(a) * h, y, z: Math.sin(a) * h, amp: -0.16 + rnd() * 0.46, power: 1.5 + rnd() * 3 })
  }
  // Cassures : des plans qui tranchent le bloc, jamais par-dessous (l'assise est enterrée).
  const cuts = []
  for (let i = 0; i < 7; i++) {
    const y = -0.15 + rnd() * 1.15, a = rnd() * Math.PI * 2, h = Math.sqrt(Math.max(0, 1 - y * y))
    cuts.push({ x: Math.cos(a) * h, y, z: Math.sin(a) * h, at: 0.74 + rnd() * 0.24 })
  }
  const ox = rnd() * 50, oz = rnd() * 50
  const radiusAt = (x, y, z) => {
    let r = 1
    for (const lobe of lobes) {
      const d = x * lobe.x + y * lobe.y + z * lobe.z
      if (d > 0) r += lobe.amp * Math.pow(d, lobe.power)
    }
    for (const cut of cuts) {
      const d = x * cut.x + y * cut.y + z * cut.z
      if (d > 0.05) r = Math.min(r, cut.at / d)
    }
    // deux échelles de bosselage : la masse, puis les épaulements
    // puis l'éclat : sans lui la silhouette reste celle d'un galet (`rough: false` = avant)
    const chips = rough ? 0.11 * fbm2D(ox + x * 8.5 - y * 7, oz + z * 8.5 + y * 6, 3) : 0
    return Math.max(0.55, r + chips + 0.07 * fbm2D(ox + x * 2.6 + y * 1.7, oz + z * 2.6 - y * 1.3, 3)
      + 0.1 * fbm2D(oz + x * 4.6 - y * 3.1, ox + z * 4.6 + y * 2.7, 2))
  }

  const positions = [], indices = []
  for (let j = 0; j <= rings; j++) {
    const phi = (j / rings) * Math.PI
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2
      const x = Math.cos(theta) * Math.sin(phi), y = Math.cos(phi), z = Math.sin(theta) * Math.sin(phi)
      const r = radiusAt(x, y, z)
      positions.push(x * r, y * r, z * r)
    }
  }
  const row = segments + 1
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * row + i, b = a + row
      // faces tournées vers l'extérieur (θ croissant vu de dehors = sens horaire)
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  smoothSeams(geometry.attributes.normal, segments, rings)
  return { geometry, radiusAt }
}

/** La couture de la sphère (première et dernière colonne) et les pôles partagent leur normale. */
function smoothSeams(normal, segments, rings) {
  const row = segments + 1
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let j = 0; j <= rings; j++) {
    const first = j * row, last = first + segments
    if (j === 0 || j === rings) {
      for (let i = 0; i <= segments; i++) normal.setXYZ(first + i, 0, j === 0 ? 1 : -1, 0)
      continue
    }
    a.fromBufferAttribute(normal, first).add(b.fromBufferAttribute(normal, last)).normalize()
    normal.setXYZ(first, a.x, a.y, a.z)
    normal.setXYZ(last, a.x, a.y, a.z)
  }
}

/** Réglages de la matière, partagés par le récif et les blocs de `Rocks`. */
export function reefUniforms() {
  return {
    uReefLife: { value: 1 }, uReefSilt: { value: 0 }, uReefShade: { value: 1 }, uReefBump: { value: 1.5 },
    uReefRough: { value: 1 }, // 0 = la matière d'avant (`?roches=0`)
    uReefSeat: { value: new THREE.Vector2(-1, -0.3) }, // hauteurs locales de l'assise sombre
    uReefU: { value: new THREE.Vector3(1, 0, 0) }, uReefV: { value: new THREE.Vector3(0, 0, 1) },
  }
}

/**
 * Oriente le motif de la roche : il est projeté selon un axe à mi-chemin
 * entre la verticale et l'œil. Le dessus ET la face visible des blocs le
 * reçoivent ainsi sans étirement (projeté d'en haut, il coulait en traînées).
 * Figé sur le cap verrouillé : lié à la caméra, le motif glisserait.
 */
export function aimReefPattern(uniforms, viewHeading) {
  const angle = viewAngleOf(viewHeading)
  const axis = new THREE.Vector3(-Math.cos(angle), 1, -Math.sin(angle)).normalize()
  uniforms.uReefU.value.set(-Math.sin(angle), 0, Math.cos(angle))
  uniforms.uReefV.value.crossVectors(axis, uniforms.uReefU.value)
}

/**
 * Matière du récif, greffée sur un Lambert.
 * @param uniforms { uReefLife: vie sur la roche (0 = roche nue et grise),
 *                   uReefSilt: voile de vase, uReefShade: contraste dessus / flancs,
 *                   uReefBump: grain de la surface, uReefRough: matière détaillée,
 *                   uReefSeat, uReefU, uReefV } — voir `reefUniforms` et `aimReefPattern`
 */
export function createReefMaterial(uniforms) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vReefLocal;
        varying vec3 vReefPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vReefLocal = position;
        vReefPos = (instanceMatrix * vec4(position, 1.0)).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #ifndef NEMO_NOISE
        #define NEMO_NOISE
        ${NOISE_GLSL}
        #endif
        uniform float uReefLife;
        uniform float uReefSilt;
        uniform float uReefShade;
        uniform float uReefBump;
        uniform float uReefRough;
        uniform vec2 uReefSeat;
        uniform vec3 uReefU;
        uniform vec3 uReefV;
        varying vec3 vReefLocal;
        varying vec3 vReefPos;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 1 = face tournée vers la surface, -1 = dessous de surplomb
        float reefUp = dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        vec2 reefUv = vReefPos.xz * 0.55 + vReefPos.y * vec2(0.31, -0.23);
        reefUv = mix(reefUv, vec2(dot(vReefPos, uReefU), dot(vReefPos, uReefV)) * 0.62, uReefRough);
        float reefBig = noised(reefUv).x * 0.5 + 0.5;
        float reefMid = noised(reefUv * 3.1 + 7.0).x * 0.5 + 0.5;
        float reefFine = noised(reefUv * 11.0).x * 0.5 + 0.5;
        // brun-gris chaud, piqueté de creux sombres
        // (teintes chaudes et soutenues : la lumière du fond, bleue, les refroidit)
        vec3 reefRock = mix(vec3(0.24, 0.18, 0.11), vec3(0.56, 0.44, 0.26), reefMid) * (0.65 + 0.7 * reefFine);
        reefRock *= 1.0 - 0.6 * smoothstep(0.58, 0.78, noised(reefUv * 4.1 + 11.0).x * 0.5 + 0.5);

        // Croûtes roses : grandes plaques, partout sauf sous les surplombs.
        float reefCrust = smoothstep(0.42, 0.6, reefBig) * smoothstep(-0.25, 0.3, reefUp);
        vec3 reefAlive = mix(reefRock, mix(vec3(0.58, 0.27, 0.32), vec3(0.76, 0.46, 0.40), reefFine), reefCrust * 0.6);
        // Taches vert pâle sur ce qui voit la lumière.
        reefAlive = mix(reefAlive, vec3(0.55, 0.66, 0.46), smoothstep(0.62, 0.76, reefMid) * smoothstep(0.0, 0.5, reefUp) * 0.6);
        // Gazon d'algues brun-rouge : le dessus des blocs.
        float reefTurf = smoothstep(0.4, 0.85, reefUp) * smoothstep(0.35, 0.6, noised(reefUv * 1.7 + 3.0).x * 0.5 + 0.5);
        reefAlive = mix(reefAlive, mix(vec3(0.34, 0.21, 0.10), vec3(0.62, 0.50, 0.16), reefFine), reefTurf * 0.8);
        // Sur les photos, le gazon brun-doré couvre presque tout ce qui voit le
        // jour, par touffes, et laisse la pierre à nu sur les flancs.
        float reefFur = smoothstep(-0.05, 0.6, reefUp + (reefMid - 0.5) * 1.3 + (reefBig - 0.5) * 1.5);
        reefAlive = mix(reefAlive, mix(vec3(0.17, 0.11, 0.04), vec3(0.70, 0.50, 0.15), reefFine * 0.65 + reefMid * 0.35),
          reefFur * 0.85 * uReefRough);
        // Moules : paquets bleu-noir piquetés de balanes claires, sur les flancs.
        float reefFlank = 1.0 - smoothstep(0.15, 0.55, abs(reefUp));
        float reefMussel = reefFlank * smoothstep(0.62, 0.72, noised(reefUv * 0.9 + 21.0).x * 0.5 + 0.5);
        reefAlive = mix(reefAlive, mix(vec3(0.05, 0.07, 0.12), vec3(0.76, 0.74, 0.66), step(0.83, reefFine)), reefMussel);
        // Éponges orange : de petites taches vives.
        float reefSponge = smoothstep(0.8, 0.86, noised(reefUv * 2.3 + 40.0).x * 0.5 + 0.5) * smoothstep(-0.3, 0.2, reefUp);
        reefAlive = mix(reefAlive, vec3(0.92, 0.42, 0.10), reefSponge);

        // Milieu dégradé : la vie s'efface, il reste la roche ; puis la vase
        // se dépose sur tout ce qui regarde vers le haut.
        vec3 reefSurface = mix(reefRock, reefAlive, uReefLife);
        reefSurface = mix(reefSurface, vec3(0.28, 0.26, 0.22), uReefSilt * smoothstep(0.1, 0.8, reefUp) * 0.8);
        // Fissures : les lignes de zéro d'un bruit large, brisées par le grain et
        // interrompues par plaques (continues, elles dessinaient un cerveau).
        float reefCrack = 1.0 - smoothstep(0.0, 0.07, abs(noised(reefUv * 0.42 + 17.0).x + (reefMid - 0.5) * 0.35));
        reefSurface *= 1.0 - 0.55 * reefCrack * smoothstep(0.4, 0.65, reefBig) * uReefRough;
        // Creux et bosses en VALEUR plutôt qu'en relief : éclairée d'en haut, une
        // normale bruitée ne montre que ses pentes verticales, donc des vaguelettes.
        float reefPit = noised(mat2(0.8, 0.6, -0.6, 0.8) * reefUv * 2.4 + 9.0).x * 0.6 + (reefFine - 0.5) * 0.7;
        reefSurface *= mix(1.0, clamp(1.0 + 1.1 * reefPit, 0.35, 1.7), uReefRough);
        diffuseColor.rgb *= reefSurface;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Grain : la normale suit la pente d'un bruit — la roche accroche la
        // lumière par petites facettes au lieu de luire comme un galet.
        vec2 reefSlope = noised(reefUv * 2.2).yz * 0.55 + noised(reefUv * 6.5 + 3.0).yz * 0.4;
        // tourné d'un tiers de tour, le grain fin ne s'aligne plus sur le gros en vaguelettes
        reefSlope = mix(reefSlope, noised(reefUv * 1.3 + 5.0).yz * 0.22
          + noised(mat2(0.5, 0.866, -0.866, 0.5) * reefUv * 4.3).yz * mat2(0.5, 0.866, -0.866, 0.5) * 0.24, uReefRough);
        normal = normalize(normal - mat3(viewMatrix) * mix(vec3(reefSlope.x, 0.0, reefSlope.y),
          uReefU * reefSlope.x + uReefV * reefSlope.y, uReefRough) * uReefBump);`)
      .replace('#include <opaque_fragment>', `
        // Le dessus prend la lumière, les flancs et l'assise restent dans l'ombre.
        float reefTop = smoothstep(-0.35, 0.65, reefUp);
        float reefSeat = smoothstep(uReefSeat.x, uReefSeat.y, vReefLocal.y);
        // (le dessus vire à l'or, comme sur les photos : c'est la lumière directe)
        vec3 reefLit = mix(vec3(0.3), mix(vec3(1.5, 1.32, 0.95), vec3(1.95, 1.62, 1.05), uReefRough), reefTop) * (0.45 + 0.55 * reefSeat);
        outgoingLight *= mix(vec3(1.0), reefLit, uReefShade);
        #include <opaque_fragment>`)
  }
  return material
}
