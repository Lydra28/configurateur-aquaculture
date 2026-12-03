import * as THREE from 'three'
import { NOISE_GLSL } from '../shaders/noise.glsl.js'
import { WATER_SCATTER_GLSL } from '../shaders/waterScatter.glsl.js'

/**
 * Compositeur « ligne de flottaison ».
 *
 * Voir la surface ET le fond dans la même image est physiquement impossible
 * avec une seule caméra (le brouillard, le ciel et l'état émergé/submergé sont
 * globaux au rendu). On assume donc la coupe : deux rendus complets — le monde
 * émergé et le monde submergé — recollés à l'écran le long d'une ligne d'eau,
 * avec un ménisque (le petit bourrelet lumineux qu'on voit sur une vitre
 * d'aquarium) et une légère réfraction juste sous la ligne.
 *
 * Les deux passes rendent en HDR linéaire ; bloom et tone mapping restent dans
 * l'EffectComposer, en aval — rien ne change pour les shaders existants.
 */

/**
 * Amplitude maximale de la ligne d'eau autour de sa hauteur moyenne, en
 * fraction d'écran : main.js borne le profil de houle à cette valeur, et les
 * cibles de rendu prennent cette marge pour ne jamais être agrandies.
 */
export const PROFILE_LIMIT = 0.05

const VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const FRAG = /* glsl */ `
precision highp float;
#define PROFILE_N 128
${NOISE_GLSL}
${WATER_SCATTER_GLSL}

uniform sampler2D tAbove;
uniform sampler2D tBelow;
uniform float uLine;      // hauteur écran MOYENNE de la ligne d'eau (0 = bas)
uniform float uTime;
uniform float uBelowGain; // compense l'exposition unique du composite : l'œil
                          // (et l'ancien tone mapping) donnait ~2× plus de
                          // sensibilité au monde immergé qu'au ciel du soir
uniform float uProfile[PROFILE_N]; // profil de la houle en fraction d'écran,
                                   // échantillonné sur la vraie surface (CPU)
uniform vec3  uFoamColor; // crête d'écume — blanche saine, beige quand l'eau se charge
uniform float uAboveMargin; // marge rendue SOUS la ligne moyenne par la caméra émergée
uniform float uAboveRigid;  // 1 = monde émergé découpé par la houle ; 0 = étiré (ancien)
uniform float uAboveSpan;   // part d'écran couverte par la texture émergée (bande + marge + ciel de la plongée)
uniform float uDive;        // plongée du parcours : part d'écran dont la ligne est descendue (0 = décor)
uniform sampler2D tBelowDepth;
uniform mat4  uBelowInvProj;  // caméra immergée : projection inverse
uniform mat4  uBelowCamWorld; // et sa matrice monde, pour retrouver le rayon de vue
uniform vec3  uSunApparent;   // direction apparente du soleil sous l'eau
uniform vec3  uScatterColor;  // lumière du soleil filtrée par l'eau
uniform vec3  uScatter;       // x = lueur, y = rayons, z = 1 / distance du voile
uniform vec3  uVeilWater;     // teinte du large (celle du fond d'eau et du brouillard)
uniform vec2  uVeil;          // x = force du voile (0 = coupé), y = éclaircissement vers la surface
uniform float uGlareCap;   // luminance maximale laissée au ciel et à la mer (0 = pas de plafond)
uniform vec3  uGlare;       // x = force (0 = brut), y = genou, z = plage au-dessus du genou

in vec2 vUv;
out vec4 fragColor;

// Anti-éblouissement du monde émergé. Autour du soleil, le ciel et son reflet
// montent à 2–5 fois le blanc sur un quart de la bande : le tone mapping en
// faisait une nappe blanche et le halo l'étalait. On replie la LUMINANCE
// au-dessus du genou (la teinte or est gardée) ; un reste linéaire laisse au
// disque solaire et aux éclats de l'eau de quoi rester les seuls points blancs.
vec3 softenGlare(vec3 c) {
  // borné à 0 : une luminance négative (artefact HDR) inverserait le rapport
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0);
  float over = max(l - uGlare.y, 0.0);
  float folded = min(l, uGlare.y) + over / (1.0 + over / uGlare.z) + over * 0.02;
  float keep = mix(1.0, folded / max(l, 1e-4), uGlare.x);
  // Plafond : le disque du soleil de midi sortait à des centaines de fois le
  // blanc ; le halo (noyau tronqué, séparable) en faisait une tache carrée.
  if (uGlareCap > 0.0) keep *= min(1.0, uGlareCap / max(l * keep, 1e-4));
  return c * keep;
}

// Interpolation manuelle : robuste partout, aucun prérequis de filtrage float.
float waveProfile(float x) {
  float p = clamp(x, 0.0, 1.0) * float(PROFILE_N - 1);
  float i = floor(p);
  float f = p - i;
  int a = int(i);
  int b = int(min(i + 1.0, float(PROFILE_N - 1)));
  return mix(uProfile[a], uProfile[b], f);
}

void main() {
  // La ligne d'eau n'est pas droite : c'est le PROFIL de la houle vu de côté.
  float line = uLine + waveProfile(vUv.x);
  float d = vUv.y - line;

  // Juste sous la ligne, l'eau réfracte : léger tremblement horizontal-dépendant.
  vec2 uvBelow = vUv;
  uvBelow.y += smoothstep(0.05, 0.0, abs(d)) * 0.004
             * sin(uTime * 1.4 + vUv.x * 34.0);

  // Chaque texture contient le rendu de sa bande (caméra à aspect dédié).
  vec3 color;
  if (d > 0.0) {
    // Monde émergé : la texture couvre sa bande PLUS une marge sous la ligne
    // moyenne. La houle la DÉCOUPE sans l'étirer — étirée colonne par
    // colonne, tout ce qui flotte (collerettes des cages) se tordait avec
    // le profil. La marge fournit l'image que les creux découvrent.
    // Pendant la plongée la texture porte en plus le ciel au-dessus de la
    // bande : elle garde son échelle, on en voit seulement davantage.
    float band = 1.0 - uLine;
    float v0 = uAboveMargin / uAboveSpan;
    float rigid = (vUv.y - uLine + uAboveMargin) / uAboveSpan;
    float stretched = v0 + (vUv.y - line) / max(1.0 - line, 1e-3) * band / uAboveSpan;
    color = softenGlare(texture(tAbove, vec2(vUv.x, mix(stretched, rigid, uAboveRigid))).rgb);
  } else {
    // Monde immergé : étiré jusqu'à la ligne, le haut des filets suit la houle.
    // (plongée : l'image descend sans s'écraser, on n'en voit que le haut)
    float vb = (uvBelow.y + uDive) / max(line + uDive, 1e-3);
    color = texture(tBelow, vec2(uvBelow.x, vb)).rgb;
    // Brume de distance : l'eau entre l'œil et un objet le voile et diffuse le
    // soleil. Plus l'objet est loin, plus il se fond dans l'eau, lueur et
    // rayons compris — sans ça ils restent peints sur le fond et l'eau se lit
    // comme de l'air.
    if (uVeil.x > 0.0) {
      float z = texture(tBelowDepth, vec2(uvBelow.x, vb)).r;
      if (z < 1.0) { // le fond d'eau porte déjà toute sa lumière
        vec4 p = uBelowInvProj * vec4(vec3(uvBelow.x, vb, z) * 2.0 - 1.0, 1.0);
        vec3 view = p.xyz / p.w;
        float veil = (1.0 - exp(-length(view) * uScatter.z)) * uVeil.x;
        // L'objet se dissout dans l'eau qu'on verrait derrière lui dans cette
        // direction : exactement la couleur du fond (scene/WaterVolume.js).
        vec3 dir = normalize(mat3(uBelowCamWorld) * view);
        vec2 s = sunScatter(dir, uSunApparent, uTime);
        vec3 water = uVeilWater * (1.0 + uVeil.y * smoothstep(0.0, 0.62, clamp(dir.y, 0.0, 1.0)))
                   + uScatterColor * (uScatter.x * s.x + uScatter.y * s.y);
        color = mix(color, water, veil);
      }
    }
    color *= uBelowGain;
    // La lumière entre par la surface : sans le plafond de vagues (retiré),
    // c'est ce dégradé qui dit « on est juste sous l'eau ».
    float depthBelow = clamp((line - vUv.y) / max(line + uDive, 1e-3), 0.0, 1.0);
    color *= mix(1.45, 1.0, smoothstep(0.0, 0.38, depthBelow));
  }

  // Crête d'écume : une fine frange posée SUR la ligne, comme sur une vague
  // vue de profil. Elle suit l'état du milieu via uFoamColor.
  float foam = (1.0 - smoothstep(0.0005, 0.0065, d)) * step(0.0, d);
  color = mix(color, uFoamColor * 1.15, foam * 0.85);

  // Ménisque : une bande fine et claire côté immergé.
  float glow = smoothstep(0.0032, 0.0, abs(d + 0.0022));
  color += vec3(0.30, 0.52, 0.58) * glow * 0.6;

  fragColor = vec4(color, 1.0);
}
`

export class WaterlineSplit {
  constructor({ line = 1 / 3, samples = 4 } = {}) {
    // uLine est en uv depuis le BAS : 1/3 d'écran pour le ciel → ligne à 2/3.
    this.baseLine = 1 - line
    // Chaque cible à la hauteur de SA bande (voir setSize) ; false = ancien
    // comportement, deux cibles plein écran — A/B au panneau debug.
    this.fitBands = true
    // Anti-éblouissement du monde émergé : 0 = image brute (A/B au panneau debug).
    this.glare = 1
    // Plongée du parcours : `lift` = ciel rendu en plus au-dessus de la bande
    // émergée (part d'écran), `dive` = descente de la ligne d'eau (≤ lift).
    this.lift = 0
    this.dive = 0
    this._size = null

    // Anticrénelage : l'`antialias` du renderer ne lisse que le canvas, or
    // tout le décor est dessiné dans ces deux cibles — c'est donc ICI que les
    // bords (poissons, filets, roches) se lissent. Réglable à chaud.
    const options = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      samples,
    }
    this.rtAbove = new THREE.WebGLRenderTarget(1, 1, options)
    // La passe immergée garde sa profondeur : le voile lumineux du recollage
    // a besoin de la distance de chaque objet.
    this.rtBelow = new THREE.WebGLRenderTarget(1, 1, { ...options, depthTexture: new THREE.DepthTexture(1, 1) })

    this.profileSize = 128
    this.profile = new Float32Array(this.profileSize)

    this.uniforms = {
      tAbove: { value: this.rtAbove.texture },
      tBelow: { value: this.rtBelow.texture },
      uLine: { value: this.baseLine },
      uTime: { value: 0 },
      uBelowGain: { value: 2.0 },
      uProfile: { value: this.profile },
      uFoamColor: { value: new THREE.Color(0.94, 0.97, 1.0) },
      uAboveMargin: { value: PROFILE_LIMIT },
      uAboveRigid: { value: 1 },
      uAboveSpan: { value: 1 - this.baseLine + PROFILE_LIMIT },
      uDive: { value: 0 },
      uGlare: { value: new THREE.Vector3(1, 0.5, 0.7) },
      uGlareCap: { value: 20 },
      tBelowDepth: { value: this.rtBelow.depthTexture },
      uBelowInvProj: { value: new THREE.Matrix4() },
      uBelowCamWorld: { value: new THREE.Matrix4() },
      uSunApparent: { value: new THREE.Vector3(0, 1, 0) },
      uScatterColor: { value: new THREE.Color(1, 1, 1) },
      uScatter: { value: new THREE.Vector3(0, 0, 1 / 30) },
      uVeilWater: { value: new THREE.Color(0, 0, 0) },
      uVeil: { value: new THREE.Vector2(0, 0) },
    }

    // Scène minimale que l'EffectComposer rend en première passe.
    this.scene = new THREE.Scene()
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: this.uniforms,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    )
    quad.frustumCulled = false
    this.scene.add(quad)
  }

  setSize(width, height, pixelRatio) {
    const w = Math.round(width * pixelRatio)
    const h = Math.round(height * pixelRatio)
    // Le composite écrase chaque texture dans sa bande d'écran : rendre les
    // deux mondes en pleine hauteur calculait ~2 fois trop de pixels. Chaque
    // cible prend la hauteur de sa bande, plus la marge de houle (là où la
    // ligne s'écarte le plus, la texture est affichée à 1:1, jamais agrandie).
    this._size = [width, height, pixelRatio]
    const above = (this.fitBands ? 1 - this.baseLine + PROFILE_LIMIT : 1) + this.lift
    const below = this.fitBands ? this.baseLine + PROFILE_LIMIT : 1
    this.rtAbove.setSize(w, Math.round(h * above))
    this.rtBelow.setSize(w, Math.round(h * below))
    this._clipBelow()
  }

  /**
   * En surface, l'image immergée glisse sous le bas de l'écran : on n'en voit
   * que le haut. Le reste n'est pas rendu (ciseau), sinon les deux premiers
   * écrans paient tout le monde sous-marin pour 17 % d'écran.
   */
  _clipBelow() {
    const { width, height } = this.rtBelow
    // bas visible de la texture, là où la houle porte la ligne au plus haut ; 2 px de garde
    const hidden = Math.max(0, Math.floor(height * this.dive / (this.baseLine + PROFILE_LIMIT)) - 2)
    this.rtBelow.scissor.set(0, hidden, width, height - hidden)
    this.rtBelow.scissorTest = hidden > 0
  }

  /**
   * Plongée du parcours. La cible émergée ne s'agrandit que le temps où on
   * est en surface (`lift`), pas à chaque image de la descente.
   * @param dive part d'écran dont la ligne d'eau descend (0 = décor)
   * @param lift ciel rendu en plus au-dessus de la bande ; la caméra émergée
   *             doit s'ouvrir d'autant (StaticShot.openAboveMargin)
   */
  setDive(dive, lift) {
    this.dive = Math.min(dive, lift)
    this.uniforms.uDive.value = this.dive
    this.uniforms.uLine.value = this.baseLine - this.dive
    this._clipBelow()
    if (lift === this.lift) return
    this.lift = lift
    this.uniforms.uAboveSpan.value = 1 - this.baseLine + PROFILE_LIMIT + lift
    if (this._size) this.setSize(...this._size)
  }

  /**
   * Voile lumineux de l'eau, posé devant les objets selon leur distance.
   * @param volume le fond d'eau (WaterVolume) : mêmes lueur, rayons et soleil
   * @param camera la caméra immergée, telle qu'elle vient de rendre
   */
  setScatter(volume, camera) {
    const u = this.uniforms
    const v = volume.uniforms
    u.uScatter.value.set(v.uGlow.value, v.uRays.value, 1 / Math.max(volume.veilDistance, 1))
    u.uVeil.value.set(Math.min(Math.max(volume.veil, 0), 1), v.uLift.value)
    u.uVeilWater.value.copy(v.uWaterColor.value)
    u.uScatterColor.value.copy(v.uGlowColor.value)
    u.uSunApparent.value.copy(v.uSunApparent.value)
    u.uBelowInvProj.value.copy(camera.projectionMatrixInverse)
    u.uBelowCamWorld.value.copy(camera.matrixWorld)
  }

  get samples() { return this.rtBelow.samples }

  /**
   * Nombre d'échantillons MSAA (0, 2, 4). Le `dispose()` libère les
   * framebuffers : three les recrée au prochain rendu avec la nouvelle valeur.
   */
  setSamples(samples) {
    for (const rt of [this.rtAbove, this.rtBelow]) {
      if (rt.samples === samples) continue
      rt.samples = samples
      rt.dispose()
    }
  }

  update(elapsed, sunElevation = 0) {
    this.uniforms.uTime.value = elapsed
    // Plein tant que le soleil est bas ou près du cadre (jusqu'à ~24°) ;
    // relâché en plein jour, où l'horizon doit rester clair et l'eau scintiller.
    const highSun = Math.min(1, Math.max(0, (sunElevation - 24) / 10))
    this.uniforms.uGlare.value.x = this.glare * (1 - 0.4 * highSun)
    // Plus de respiration artificielle : la ligne vit par le profil de houle
    // réel que main.js écrit chaque frame dans uProfile.
  }

  dispose() {
    this.rtAbove.dispose()
    this.rtBelow.dispose()
  }
}
