import * as THREE from 'three'

/**
 * ESSAI « rendu réaliste » (30/11/2026, demande de Romain d'après une démo
 * Three.js vue sur X) — DÉBRAYÉ par défaut, activé par `?pbr` dans l'URL.
 *
 * Question posée : que gagne-t-on à passer des matériaux Lambert (diffus
 * seulement) à des matériaux physiques (reflets, rugosité) éclairés par leur
 * environnement, et pour quel coût ? L'essai ne touche que les roches et les
 * poissons de fond ; sans le paramètre, le décor validé est strictement
 * inchangé (mêmes matériaux, aucune texture d'environnement).
 */
export const PBR_TRIAL = new URLSearchParams(globalThis.location?.search ?? '').has('pbr')

/** Matériau du décor : Lambert validé, ou son équivalent physique pendant l'essai. */
export function trialMaterial(params, physical) {
  return PBR_TRIAL
    ? new THREE.MeshStandardMaterial({ ...params, ...physical })
    : new THREE.MeshLambertMaterial(params)
}

const ENV_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const ENV_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uSide;
uniform vec3 uBottom;
varying vec3 vDir;
void main() {
  float h = normalize(vDir).y;
  vec3 c = h > 0.0 ? mix(uSide, uTop, pow(h, 0.6)) : mix(uSide, uBottom, pow(-h, 0.5));
  gl_FragColor = vec4(c, 1.0);
}
`

/**
 * Partie ÉMERGÉE de l'essai : les collerettes et les bouées, mouillées,
 * reflètent le ciel et accrochent le soleil.
 */
export class SurfaceTrial {
  constructor(renderer, farm) {
    this._pmrem = new THREE.PMREMGenerator(renderer)
    this._materials = new Set()
    farm.above.traverse((o) => { if (o.material?.isMeshStandardMaterial) this._materials.add(o.material) })
    this._target = null
  }

  /** @param skyChanged vrai quand le ciel vient d'être recalculé (Sky.update) */
  update(sky, skyChanged) {
    if (skyChanged || !this._target) {
      const target = this._pmrem.fromCubemap(sky.envMap)
      for (const material of this._materials) material.envMap = target.texture
      this._target?.dispose()
      this._target = target
    }
  }
}

/**
 * Environnement lumineux du monde immergé : ce qu'un objet « voit » autour de
 * lui sous l'eau — la surface claire au-dessus, le volume d'eau sur les côtés,
 * l'ombre du fond. C'est ce que les matériaux physiques reflètent ; les
 * Lambert l'ignorent. Recalculé quand la couleur de l'eau change.
 */
export class UnderwaterEnvironment {
  constructor(renderer) {
    this._pmrem = new THREE.PMREMGenerator(renderer)
    this._uniforms = {
      uTop: { value: new THREE.Color() },
      uSide: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
    }
    this._scene = new THREE.Scene()
    this._scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: this._uniforms, vertexShader: ENV_VERT, fragmentShader: ENV_FRAG,
      }),
    ))
    this._seen = new THREE.Color(-1, -1, -1)
    this._at = -Infinity
    this._target = null
  }

  /** À appeler chaque image après Underwater.update ; ne recuit que si l'eau a changé. */
  update(scene, underwater, elapsed) {
    const water = underwater.waterColor
    const drift = Math.abs(water.r - this._seen.r) + Math.abs(water.g - this._seen.g) + Math.abs(water.b - this._seen.b)
    if (drift < 0.004 || elapsed - this._at < 0.5) return
    this._seen.copy(water)
    this._at = elapsed
    const { uTop, uSide, uBottom } = this._uniforms
    // Dosé bas : la lumière d'hémisphère éclaire déjà ces matériaux, l'environnement
    // ne doit apporter que les reflets (à pleine dose, tout sortait surexposé).
    const ambient = underwater.ambientColor, light = underwater.lightColor
    uTop.value.setRGB(ambient.r * 0.3 + light.r * 0.35, ambient.g * 0.3 + light.g * 0.35, ambient.b * 0.3 + light.b * 0.35)
    uSide.value.copy(underwater.ambientColor).multiplyScalar(0.12)
    uBottom.value.copy(underwater.ambientColor).multiplyScalar(0.03)
    const target = this._pmrem.fromScene(this._scene, 0.03)
    scene.environment = target.texture
    this._target?.dispose()
    this._target = target
  }
}
