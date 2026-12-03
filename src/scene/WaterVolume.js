import * as THREE from 'three'
import { NOISE_GLSL } from '../shaders/noise.glsl.js'
import { WATER_SCATTER_GLSL } from '../shaders/waterScatter.glsl.js'
import { Underwater } from './Underwater.js'
import { clamp } from '../core/math.js'

/**
 * Le volume d'eau vu de dessous — d'après les références fournies par Romain
 * le 30/11/2026 (eaux peu profondes, herbiers, forêts de kelp).
 *
 * Avant, l'eau du fond était UN aplat : même teinte vers la surface et vers
 * le large. Sur toutes les références, elle s'éclaircit vers la surface, le
 * soleil y fait une lueur, et des rayons fins en descendent. C'est ce dégradé
 * qui donne le volume : les objets lointains, eux, continuent de fondre vers
 * la teinte du large (le brouillard ne change pas) et se détachent donc en
 * silhouettes sur une eau plus claire.
 *
 * Un quad plein écran, dessiné en premier dans la passe immergée : il ne
 * remplace que la couleur de fond. Tout à 0 = l'aplat d'avant.
 */

const VERT = /* glsl */ `
uniform mat4 uInverseProjection;
uniform mat4 uCameraWorld;
out vec3 vDirection;
void main() {
  // Même principe que le ciel : le rayon de vue remonté par la projection
  // inverse, pas de dôme à faire suivre la caméra.
  vec4 viewRay = uInverseProjection * vec4(position.xy, -1.0, 1.0);
  vDirection = mat3(uCameraWorld) * (viewRay.xyz / viewRay.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

const FRAG = /* glsl */ `
precision highp float;
${NOISE_GLSL}
${WATER_SCATTER_GLSL}

uniform vec3  uWaterColor;  // teinte du large = couleur du brouillard
uniform vec3  uGlowColor;   // lumière du soleil filtrée par quelques mètres d'eau
uniform vec3  uSunApparent; // où le soleil se voit depuis le fond (réfracté)
uniform float uLift;        // éclaircissement vers la surface
uniform float uGlow;        // lueur autour du soleil
uniform float uRays;        // rayons qui en descendent
uniform float uTime;

in vec3 vDirection;
out vec4 fragColor;

void main() {
  vec3 dir = normalize(vDirection);
  float up = clamp(dir.y, 0.0, 1.0);

  // Vers la surface, de plus en plus de lumière diffusée. Sous l'horizon on
  // reste sur la teinte du large : c'est celle du brouillard du sol, qui s'y
  // raccorde.
  vec3 color = uWaterColor * (1.0 + uLift * smoothstep(0.0, 0.62, up));

  vec2 scatter = sunScatter(dir, uSunApparent, uTime);
  color += uGlowColor * (uGlow * scatter.x + uRays * scatter.y);
  fragColor = vec4(color, 1.0);
}
`

// La lueur vient de la surface : sa lumière a traversé peu d'eau.
const GLOW_DEPTH = 6

export class WaterVolume {
  /** @param waterColor couleur de l'eau partagée avec le brouillard (Underwater.waterColor) */
  constructor(waterColor) {
    // Réglages (panneau debug « Eau ») : 0 = coupé.
    this.lift = 2
    this.glow = 0.35
    this.rays = 0.7
    // Brume de distance : un objet lointain se dissout dans l'eau qu'on voit
    // derrière lui, lueur et rayons compris (render/WaterlineSplit.js).
    // 0 = coupé : la lumière reste derrière tout, comme un décor peint.
    // 1 = un objet très lointain disparaît tout à fait dans l'eau.
    this.veil = 1
    // Distance (unités de la scène) où la brume est installée aux deux tiers.
    // La scène est à grande échelle : à 40 même le kelp du premier plan disparaît.
    this.veilDistance = 220
    // Lumière du soleil qui arrive dans l'eau, 0 à 1 (nuit ou eau chargée = 0).
    this.light = 0

    this.uniforms = {
      uWaterColor: { value: waterColor },
      uGlowColor: { value: new THREE.Color(1, 1, 1) },
      uSunApparent: { value: new THREE.Vector3(0, 1, 0) },
      uLift: { value: 0 },
      uGlow: { value: 0 },
      uRays: { value: 0 },
      uTime: { value: 0 },
      uInverseProjection: { value: new THREE.Matrix4() },
      uCameraWorld: { value: new THREE.Matrix4() },
    }
    this.mesh = new THREE.Mesh(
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
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1000
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      this.uniforms.uInverseProjection.value.copy(camera.projectionMatrixInverse)
      this.uniforms.uCameraWorld.value.copy(camera.matrixWorld)
    }

    this._clarity = 1
    this._sunElevation = 10
  }

  applyEcosystem(state) {
    this._clarity = state.clarity
    this._sunElevation = state.sunElevation
  }

  update(elapsed, sky) {
    const u = this.uniforms
    // Direction apparente du soleil sous l'eau (Snell, n = 1,333) : plus
    // haute que dans l'air, il reste donc au-dessus du cadre.
    const eta = 1 / 1.333
    const sun = sky.sunDirection
    const cosI = clamp(sun.y, 0.001, 1)
    const cosT = Math.sqrt(Math.max(1 - eta * eta * (1 - cosI * cosI), 0))
    u.uSunApparent.value.set(sun.x * eta, cosT, sun.z * eta).normalize()

    const c = sky.sunColor
    u.uGlowColor.value.setRGB(
      c.r * Math.exp(-Underwater.ABSORPTION[0] * GLOW_DEPTH),
      c.g * Math.exp(-Underwater.ABSORPTION[1] * GLOW_DEPTH),
      c.b * Math.exp(-Underwater.ABSORPTION[2] * GLOW_DEPTH),
    )
    // Une eau chargée arrête la lumière : tout s'y éteint et le fond redevient
    // l'aplat du brouillard (une eau trouble est opaque, pas claire en haut).
    // La nuit, il ne reste qu'un reste de dégradé, ni lueur ni rayons.
    const clear = Math.pow(this._clarity, 1.5)
    const day = clamp(this._sunElevation / 8, 0, 1)
    this.light = clear * day
    u.uLift.value = this.lift * clear * (0.2 + 0.8 * day)
    u.uGlow.value = this.glow * clear * day
    u.uRays.value = this.rays * clear * day
    u.uTime.value = elapsed
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
