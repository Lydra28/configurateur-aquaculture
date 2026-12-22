import * as THREE from 'three'
import { NOISE_GLSL } from '../shaders/noise.glsl.js'
import { Underwater } from './Underwater.js'
import { clamp } from '../core/math.js'
import { murkLift } from '../render/murk.js'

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

  float mu = max(dot(dir, uSunApparent), 0.0);
  // Un cœur serré + une nappe large : le soleil reste au-dessus du cadre, on
  // n'en voit que ce qui descend.
  float glow = pow(mu, 5.0) * 0.55 + pow(mu, 36.0);

  // Rayons : du bruit selon l'ANGLE autour de la direction du soleil, donc des
  // stries qui en rayonnent. Le bruit est lu sur un CERCLE (cos, sin) : pas de
  // couture là où l'angle reboucle. Le 1e-4 évite un vecteur nul si le soleil
  // apparent était à la verticale.
  vec3 down = normalize(vec3(1e-4, -1.0, 0.0) + uSunApparent * uSunApparent.y);
  vec3 side = cross(down, uSunApparent);
  vec2 around = normalize(vec2(dot(dir, side), dot(dir, down)) + 1e-5);
  float wide = 0.5 + 0.5 * noised(around * 9.0 + uTime * 0.07).x;
  float fine = 0.5 + 0.5 * noised(around * 31.0 + 7.0 - uTime * 0.11).x;
  float rays = smoothstep(0.42, 0.85, wide) * (0.45 + 0.55 * fine) * pow(mu, 3.0);

  // Lueur et rayons s'éteignent AVANT l'horizon : dessous, le fond doit être
  // exactement la teinte du brouillard, sinon le bord lointain du sol (fondu
  // dans cette teinte) se découpe en un trait sur une eau plus claire.
  float aboveHorizon = smoothstep(0.0, 0.3, dir.y);
  color += uGlowColor * (uGlow * glow + uRays * rays) * aboveHorizon;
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
    this.rays = 0.3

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

    this.murk = 0 // eau chargée, 0..1 (Underwater.murk)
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
    // Une eau chargée arrête la lumière : lueur et rayons s'y éteignent. Il reste
    // la clarté accrochée à la surface (murkLift), qui dit que le noir vient d'en bas.
    // La nuit, il ne reste qu'un reste de dégradé, ni lueur ni rayons.
    const clear = Math.pow(this._clarity, 1.5)
    const day = clamp(this._sunElevation / 8, 0, 1)
    u.uLift.value = murkLift(this.murk, this.lift * clear) * (0.2 + 0.8 * day)
    u.uGlow.value = this.glow * clear * day
    u.uRays.value = this.rays * clear * day
    u.uTime.value = elapsed
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
