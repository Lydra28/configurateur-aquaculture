import * as THREE from 'three'
import { clamp } from '../core/math.js'

/**
 * Particules en suspension : le plancton et les poussières qu'on voit dans
 * toute eau de mer dès qu'un rayon la traverse (références de Romain :
 * « roche-lumiere-rayons-blocs », « saumon-cage-interieur »). Sans elles
 * l'eau se lit comme de l'air teinté.
 *
 * Ce n'est PAS la neige marine (Underwater.js), qui tombe des cages et dit la
 * santé du milieu : celles-ci sont fines, claires, presque immobiles, et
 * brillent surtout à contre-jour. Même principe technique : une boîte de
 * points qui suit la caméra, aucun état.
 */

const VERT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3  uCameraPos;
uniform vec3  uBox;        // demi-dimensions de la boîte
uniform float uPixelRatio;
in vec3 seed;
out float vFade;
out vec3 vDir;
void main() {
  // Dérive lente, sans chute : ça flotte.
  vec3 p = position;
  p.x += sin(uTime * 0.11 + seed.x * 6.28) * 0.6 + uTime * 0.05;
  p.y += sin(uTime * 0.09 + seed.y * 6.28) * 0.35;
  p.z += cos(uTime * 0.13 + seed.z * 6.28) * 0.6;
  p = mod(p - uCameraPos + uBox, 2.0 * uBox) - uBox + uCameraPos;

  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  // rien collé à l'objectif (taches floues géantes), rien au loin (fourmillement)
  vFade = smoothstep(0.5, 1.6, dist) * (1.0 - smoothstep(uBox.z * 0.55, uBox.z, dist));
  // et rien d'opaque au bord de la boîte, où le modulo téléporte la particule
  vec3 q = abs(p - uCameraPos) / uBox;
  vFade *= 1.0 - smoothstep(0.7, 1.0, max(q.x, max(q.y, q.z)));
  // scintillement lent : une particule tourne et accroche la lumière par moments
  vFade *= 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.6 + seed.x) + seed.y * 40.0), 3.0);
  vDir = normalize(p - uCameraPos);
  // Jamais sous 2 px : à 1 px le grain doux devient un pixel qui clignote ;
  // on rend alors en opacité la surface qu'on lui a ajoutée.
  float size = (8.0 + seed.z * 14.0) * uPixelRatio / max(dist, 0.5);
  float floorSize = 2.0 * uPixelRatio;
  vFade *= min(1.0, (size * size) / (floorSize * floorSize));
  gl_PointSize = clamp(size, floorSize, 9.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;
}
`

const FRAG = /* glsl */ `
precision highp float;
uniform vec3  uColor;
uniform vec3  uSunApparent;
uniform float uOpacity;
in float vFade;
in vec3 vDir;
out vec4 fragColor;
void main() {
  float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
  // diffusion vers l'avant : une poussière brille quand on regarde vers le soleil
  float forward = pow(max(dot(vDir, uSunApparent), 0.0), 4.0);
  a *= vFade * uOpacity * (0.25 + 1.6 * forward);
  if (a < 0.004) discard;
  fragColor = vec4(uColor * a, 1.0);
}
`

export class WaterMotes {
  constructor({ count = 900, box = [16, 9, 16] } = {}) {
    // Réglage (panneau debug « Eau ») : 0 = coupé.
    this.amount = 1

    const positions = new Float32Array(count * 3)
    const seeds = new Float32Array(count * 3)
    // tirage fixe : même image d'un chargement à l'autre
    let s = 20261203
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
    for (let i = 0; i < count * 3; i++) {
      positions[i] = (rnd() * 2 - 1) * box[i % 3]
      seeds[i] = rnd()
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3))
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)

    this.uniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(...box) },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color(1, 1, 1) },
      uSunApparent: { value: new THREE.Vector3(0, 1, 0) },
      uOpacity: { value: 0 },
    }
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 5
  }

  /**
   * @param glowColor   lumière du soleil filtrée par l'eau (WaterVolume)
   * @param sunApparent direction apparente du soleil sous l'eau
   * @param daylight    lumière qui arrive dans l'eau, 0 à 1 (WaterVolume.light)
   */
  update(elapsed, camera, pixelRatio, glowColor, sunApparent, daylight) {
    const u = this.uniforms
    u.uOpacity.value = 1.3 * this.amount * clamp(daylight, 0, 1)
    u.uTime.value = elapsed // même invisible : pas de saut de dérive au retour du jour
    this.points.visible = u.uOpacity.value > 0.004
    if (!this.points.visible) return
    u.uCameraPos.value.copy(camera.position)
    u.uPixelRatio.value = pixelRatio
    u.uColor.value.copy(glowColor)
    u.uSunApparent.value.copy(sunApparent)
  }

  dispose() {
    this.points.geometry.dispose()
    this.points.material.dispose()
  }
}
