import * as THREE from 'three'
import { SURGE_GLSL } from './swayMaterial.js'

/**
 * Matière et mouvement du kelp géant (attributs posés par `kelpPlant.js`).
 *
 * @param uniforms { uTime, uCurrent, uKelpSway, uKelpLean, uKelpLight, uKelpSun,
 *                   uKelpDetail: 0 = aplat, 1 = lames détaillées,
 *                   uKelpReal: 0 = lames festonnées à nervure (`?kelp=1`),
 *                   1 = lames lisses et plissées, tiges et flotteurs ronds }
 */
export function createKelpMaterial(uniforms) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform vec2 uCurrent;
        uniform float uKelpSway;
        uniform float uKelpLean;
        attribute vec3 aKelp; // (hauteur 0-1, abscisse sur la lame 0-1, phase)
        attribute float aSide; // -1 / +1 d'un bord à l'autre de la lame ; 3 = stipe d'avant ; 49 à 51 = tige ou flotteur
        uniform vec3 uKelpSun;
        varying float vKelpGlow;
        varying vec4 vKelpUv;  // (travers, long de la lame, phase, hauteur sur la colonne)
        varying float vKelpBack; // 1 quand on regarde vers le soleil à travers la lame
        ${SURGE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 kRoot = instanceMatrix[3].xz;
        vec2 kAcross = vec2(-uCurrent.y, uCurrent.x);
        float kBend = aKelp.x * aKelp.x;
        // La colonne : penchée par le courant, balancée par la houle (qui
        // remonte le stipe avec retard). Mètres dans le monde.
        float kSurge = surge(kRoot, uCurrent, uTime, aKelp.x * 1.1);
        vec2 kPush = uCurrent * (uKelpLean * 3.2 + kSurge * 1.1 * uKelpSway) * kBend
                   + kAcross * sin(uTime * 0.41 + dot(kRoot, kAcross) * 0.06 + 2.1) * 0.3 * uKelpSway * kBend;
        // Les lames : elles traînent sous le courant, suivent la houle en
        // retard, et frémissent à leur propre phase.
        float kTip = aKelp.y * aKelp.y;
        float kPhase = aKelp.z * 6.2832;
        float kLate = surge(kRoot, uCurrent, uTime, aKelp.x * 1.1 + 0.9);
        kPush += uCurrent * (uKelpLean * 0.5 + kLate * 0.45 * uKelpSway) * kTip
               + kAcross * sin(uTime * 2.1 + kPhase) * 0.1 * uKelpSway * kTip;
        float kDrop = (uKelpLean * 0.25 + abs(kLate) * 0.12 * uKelpSway) * kTip
                    - sin(uTime * 1.6 + kPhase * 1.7) * 0.06 * uKelpSway * aKelp.y;
        transformed += surgeToLocal(instanceMatrix, vec3(kPush.x, -kDrop, kPush.y));
        vKelpGlow = (0.35 + 0.65 * aKelp.x) * (0.4 + 0.6 * aKelp.y);
        vKelpUv = vec4(aSide, aKelp.y, aKelp.z, aKelp.x);
        vec3 kWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vKelpBack = max(dot(normalize(kWorld - cameraPosition), uKelpSun), 0.0);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uKelpLight;
        uniform float uKelpDetail;
        uniform float uKelpReal;
        varying float vKelpGlow;
        varying vec4 vKelpUv;
        varying float vKelpBack;`)
      .replace('#include <opaque_fragment>', `
        // Rétro-éclairage : la lumière traverse les lames, surtout vers la surface.
        vec3 kFlat = outgoingLight + diffuseColor.rgb * uKelpLight * vKelpGlow;
        float kCover = 1.0;
        float kAcross = abs(vKelpUv.x);
        // Dérivée prise hors de la branche (indéfinie dedans) et bornée : une
        // lame vue de chant ou de très loin ne doit pas s'effacer par paquets.
        float kSoft = clamp(fwidth(kAcross), 1e-4, 0.5);
        // Au bord d'un triangle très fin, l'anticrénelage extrapole vKelpUv au-delà
        // de ±1 : on borne, sinon des points noirs ou blancs parsèment la forêt.
        bool kIsRound = vKelpUv.x > 25.0;
        float kSide = clamp(vKelpUv.x, -1.0, 1.0);
        if (uKelpDetail > 0.0 && (uKelpReal > 0.5 ? !kIsRound : kAcross < 1.5)) {
          float kAlong = vKelpUv.y, kPh = vKelpUv.z * 40.0;
          // Bord ondulé et un peu déchiqueté : une lame n'est pas une feuille de bambou.
          // (la dentelure fine s'éteint au loin : sous le pixel elle scintillerait)
          float kFine = 1.0 - smoothstep(0.05, 0.25, kSoft);
          // Lame réelle : bord presque droit, à peine dentelé ; les grands
          // festons la faisaient lire comme une feuille de houx.
          float kScallop = mix(1.0, 0.35, uKelpReal);
          float kEdge = clamp(1.0 - uKelpDetail * kScallop * (0.10 + 0.07 * sin(kAlong * 31.0 + kPh) + 0.05 * kFine * sin(kAlong * 83.0 + kPh * 1.7)), 0.5, 1.0);
          kCover = 1.0 - smoothstep(kEdge - kSoft, kEdge + kSoft, kAcross);
          if (kCover < 0.08) discard;
          // Nervure sombre au centre, plis en travers, lame plus fine vers le bord.
          float kRib = smoothstep(0.0, 0.14, kAcross);
          float kFold = 0.5 + 0.5 * sin(kAlong * 44.0 + vKelpUv.x * 4.0 + kPh + 2.5 * sin(kAlong * 9.0 + kPh * 0.3));
          float kThin = mix(0.55, 1.0, kAcross / max(kEdge, 0.2));
          // Le Macrocystis n'a PAS de nervure : des plis fins et irréguliers
          // courent le long de la lame, et un bord s'enroule vers la lumière.
          float kWrinkle = sin(kSide * 10.0 + 2.6 * sin(kAlong * 6.0 + kPh) + kPh) * (0.6 + 0.4 * sin(kAlong * 17.0 + kPh * 1.3));
          float kCurl = 0.84 + 0.34 * kSide * sin(kPh + kAlong * 3.0);
          kRib = mix(kRib, 1.0, uKelpReal);
          kFold = mix(kFold, 0.5 + 0.8 * kWrinkle * kFine, uKelpReal);
          kThin = mix(kThin, kCurl, uKelpReal);
          // Moins de lumière en bas de la colonne qu'au sommet.
          float kDeep = mix(0.68, 1.0, vKelpUv.w);
          vec3 kBody = outgoingLight * mix(vec3(1.0, 0.82, 0.5), vec3(1.05, 0.86, 0.45), uKelpReal) * (0.68 + 0.32 * kRib) * (0.88 + 0.12 * kFold) * kDeep;
          // Contre-jour : la lame s'allume quand le soleil est derrière elle.
          float kBack = vKelpBack * vKelpBack;
          vec3 kThrough = diffuseColor.rgb * mix(vec3(1.15, 0.9, 0.5), vec3(1.32, 0.89, 0.34), uKelpReal) * uKelpLight * (0.6 + 3.0 * kBack) * kThin * (0.86 + 0.14 * kFold) * kDeep;
          outgoingLight = mix(kFlat, kBody + kThrough, uKelpDetail);
        } else {
          // Tiges et flotteurs (aSide autour de 50) : deux rubans croisés, ombrés en rond.
          float kRound = clamp(abs(vKelpUv.x - 50.0), 0.0, 1.0);
          // réchauffés comme les lames : l'ambiante bleue les rendait vert-de-gris
          outgoingLight = kIsRound ? kFlat * vec3(1.35, 0.92, 0.55) * (1.2 - 0.75 * kRound * kRound) : kFlat;
        }
        #include <opaque_fragment>
        gl_FragColor.a = kCover; // bord lissé par l'anticrénelage (alphaToCoverage)`)
  }
  return material
}
