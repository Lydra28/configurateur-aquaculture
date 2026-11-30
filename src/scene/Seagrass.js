import * as THREE from 'three'
import { fbm2D } from '../core/valueNoise.js'
import { clamp, lerp } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { leafLight } from './leafLight.js'

/**
 * Herbier de zostère — d'après les photos fournies par Romain le 30/11/2026
 * (herbiers vus sous l'eau) et la référence « zostère marine ».
 *
 * Ce que montrent les photos, et que les touffes d'origine n'avaient pas :
 * - un herbier est une NAPPE dense, pas des pieds isolés ;
 * - tous les brins penchent du même côté, couchés par le courant, et une onde
 *   les traverse ensemble ;
 * - à contre-jour, les pointes s'allument en jaune-vert.
 *
 * L'herbier est vu de 40 m et plus : un brin fait un pixel de large. Le
 * réalisme se joue donc sur la masse, la silhouette et le mouvement, pas sur
 * le détail du brin — d'où des brins un peu plus larges que nature, chacun
 * orienté et vrillé à sa façon (des rubans tous parallèles disparaissent vus
 * par la tranche et se lisent en éventail plat vus de face).
 *
 * Planté par rapport au regard, une fois le cap verrouillé (comme le kelp) :
 * tout le tirage est dans le champ. Remplace les touffes de `Flora` tant qu'il
 * est affiché ; `group.visible = false` + `flora.setZosteraVisible(true)`
 * redonne le décor d'avant.
 */

const TUFTS_PER_VARIANT = 1200
const BLADE_SEGMENTS = 4
// Zone plantée, relative au regard : toute la largeur du champ (±1,05 rad),
// du bas du cadre (~36 m) jusqu'au voile.
const FIELD = { halfAngle: 1.08, near: 34, far: 128 }
// Cap du courant par rapport au regard : vers la droite de l'écran, un peu
// vers la caméra — les brins se voient de profil, en arcs.
const CURRENT_HEADING = 1.9
// On ne plante pas contre la roche : marge autour de l'emprise d'un bloc (m).
const ROCK_MARGIN = 1.5

const BASE = [0.06, 0.2, 0.06]
const TIP_GREEN = [0.5, 0.66, 0.18]
const TIP_BROWN = [0.45, 0.36, 0.14]

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Une touffe : une quinzaine de brins couchés vers +x (le courant, en repère local). */
function buildTuftGeometry(seed) {
  const rnd = seededRandom(seed)
  const positions = [], colors = [], heights = [], phases = [], indices = []
  const blades = 13 + Math.floor(rnd() * 4)
  for (let b = 0; b < blades; b++) {
    const rootAngle = rnd() * Math.PI * 2
    const rootRadius = Math.sqrt(rnd()) * 0.22
    const rx = Math.cos(rootAngle) * rootRadius, rz = Math.sin(rootAngle) * rootRadius
    const height = 0.6 + rnd() * 0.55
    // la plupart suivent le courant, quelques-uns s'en écartent franchement
    const yaw = rnd() < 0.12 ? rnd() * Math.PI * 2 : (rnd() - 0.5) * 1.3
    const lean = 0.35 + rnd() * 0.55
    const droop = 0.1 + rnd() * 0.25
    const twist = rnd() * Math.PI, twistRate = (rnd() - 0.5) * 1.2
    const tip = rnd() < 0.2 ? TIP_BROWN : TIP_GREEN
    const phase = rnd() * 6.2832
    const first = positions.length / 3
    for (let i = 0; i <= BLADE_SEGMENTS; i++) {
      const t = i / BLADE_SEGMENTS
      const along = lean * height * t * t
      const y = height * (t - droop * t * t * t)
      const cx = rx + Math.cos(yaw) * along, cz = rz + Math.sin(yaw) * along
      const across = yaw + Math.PI / 2 + twist * 0.3 + twistRate * t
      const halfWidth = lerp(0.03, 0.02, t) * (1 - 0.75 * t ** 4)
      const wx = Math.cos(across) * halfWidth, wz = Math.sin(across) * halfWidth
      positions.push(cx - wx, y, cz - wz, cx + wx, y, cz + wz)
      const c = BASE.map((v, k) => lerp(v, tip[k], Math.pow(t, 0.8)))
      colors.push(...c, ...c)
      heights.push(t * t, t * t)
      phases.push(phase, phase)
      if (i > 0) {
        const a = first + (i - 1) * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aH', new THREE.Float32BufferAttribute(heights, 1))
  geometry.setAttribute('aSway', new THREE.Float32BufferAttribute(phases, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export class Seagrass {
  /** @param rocks emprises des blocs rocheux, `[{ x, z, radius }]` (Rocks.footprints) */
  constructor({ caustics = null, rocks = [] } = {}) {
    this.group = new THREE.Group()
    this._rocks = rocks
    this.uniforms = {
      uTime: { value: 0 },
      uGrassSway: { value: 1 }, // réglage debug ; 0 = herbier figé
      uGrassLight: { value: new THREE.Color() },
    }
    this.glow = 0.9 // réglage debug : pointes allumées à contre-jour
    this._alive = 1
    this._stress = 0
    this._placed = false
    this._tinted = -1

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uGrassSway;
          attribute float aH;
          attribute float aSway;
          varying float vGrassGlow;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 gRoot = instanceMatrix[3].xz;
          // La houle de fond traverse l'herbier : la phase vient de la POSITION
          // de la touffe, donc les voisines se couchent ensemble.
          float gWave = sin(dot(gRoot, vec2(0.21, 0.13)) - uTime * 0.9) * 0.6
                      + sin(dot(gRoot, vec2(-0.08, 0.17)) - uTime * 0.55 + 1.7) * 0.4;
          float gFlutter = sin(uTime * 1.7 + aSway + gRoot.x * 0.9);
          float gBend = aH * uGrassSway;
          transformed.x += (gWave * 0.34 + gFlutter * 0.06) * gBend;
          transformed.z += cos(uTime * 0.8 + aSway * 1.3 + gRoot.y * 0.7) * 0.1 * gBend;
          // en se couchant, le brin descend : sans cela il s'allonge
          transformed.y -= abs(gWave) * 0.1 * gBend;
          vGrassGlow = aH;`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uGrassLight;
          varying float vGrassGlow;`)
        .replace('#include <opaque_fragment>', `
          // Contre-jour : la lumière traverse le brin, surtout vers la pointe.
          outgoingLight += diffuseColor.rgb * uGrassLight * (0.25 + 0.75 * vGrassGlow);
          #include <opaque_fragment>`)
    }
    caustics?.patch(material)

    this._pops = [23, 59, 113].map((seed) => {
      const mesh = new THREE.InstancedMesh(buildTuftGeometry(seed), material, TUFTS_PER_VARIANT)
      mesh.frustumCulled = false
      mesh.count = 0 // rien avant le placement par rapport au regard
      const colors = new Float32Array(TUFTS_PER_VARIANT * 3)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      return { mesh, colors, shades: new Float32Array(TUFTS_PER_VARIANT) }
    })
  }

  /** Même récit que la zostère d'origine : l'herbier recule dès que la lumière manque. */
  applyEcosystem(state) {
    const { biodiversity, clarity } = state
    this._alive = clamp(clarity * 1.25 - 0.12, 0, 1) * clamp(biodiversity * 1.35, 0, 1)
    this._stress = 1 - this._alive
    // appelé à chaque image pendant une transition de scénario : on ne
    // réécrit les 3 600 couleurs que si l'état a bougé
    if (Math.abs(this._alive - this._tinted) > 1e-3) this._tint()
  }

  _onRock(x, z) {
    return this._rocks.some((r) => Math.hypot(x - r.x, z - r.z) < r.radius + ROCK_MARGIN)
  }

  _tint() {
    this._tinted = this._alive
    const s = this._stress
    for (const { mesh, colors, shades } of this._pops) {
      // les touffes sont tirées au hasard : en réduire le nombre éclaircit toute la nappe
      if (this._placed) mesh.count = Math.round(TUFTS_PER_VARIANT * clamp(this._alive, 0.03, 1))
      for (let i = 0; i < TUFTS_PER_VARIANT; i++) {
        const shade = shades[i]
        colors[i * 3] = lerp(1.0, 0.72, s) * shade
        colors[i * 3 + 1] = lerp(1.0, 0.55, s * s) * shade
        colors[i * 3 + 2] = lerp(1.0, 0.3, s) * shade
      }
      mesh.instanceColor.needsUpdate = true
    }
  }

  /** Plante l'herbier une fois le cap verrouillé (même repère que le kelp et les cages). */
  alignToView(viewHeading) {
    const viewAngle = Math.atan2(-Math.cos(viewHeading), -Math.sin(viewHeading))
    // tirage repris de zéro : un second appel redonne le même herbier
    const rnd = seededRandom(20261130)
    const dummy = new THREE.Object3D()
    for (const { mesh, shades } of this._pops) {
      for (let i = 0; i < TUFTS_PER_VARIANT; i++) {
        let x = 0, z = 0, da = 0, placed = false
        // Tirage par rejet : des nappes aux contours naturels (bruit), plus
        // denses près de l'œil, jamais sur un bloc. Borné : une touffe qui
        // ne trouve pas sa place n'est pas plantée (échelle nulle).
        for (let attempt = 0; attempt < 40 && !placed; attempt++) {
          da = (rnd() * 2 - 1) * FIELD.halfAngle
          const a = viewAngle + da
          const r = FIELD.near + Math.pow(rnd(), 1.5) * (FIELD.far - FIELD.near)
          x = Math.cos(a) * r
          z = Math.sin(a) * r
          const patch = fbm2D(x * 0.034 + 11.3, z * 0.034 - 4.7, 3)
          // cœur dense, lisière diffuse : la probabilité monte avec le bruit
          placed = rnd() < clamp((patch + 0.02) * 9, 0, 1) && !this._onRock(x, z)
        }
        dummy.position.set(x, FLOOR_Y + floorHeight(x, z) - 0.03, z)
        // rotation Y de θ : le +x local part vers (cos θ, 0, −sin θ)
        dummy.rotation.y = -(viewAngle + CURRENT_HEADING) + (rnd() - 0.5) * 0.6
        // Agrandi, comme toute la flore du décor (vue de loin, façon coupe
        // illustrée) : à l'échelle réelle, une touffe ferait dix pixels.
        // amincie au bord du cadre, où la perspective étire tout en largeur
        const size = placed ? 2.4 + rnd() * 2.0 : 0
        const slim = Math.max(0.5, Math.cos(da))
        dummy.scale.set(size * slim, size, size * slim)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        shades[i] = 0.78 + rnd() * 0.34
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    this._placed = true
    this._tint()
  }

  /** @param lightColor, ambientColor lumière filtrée par la colonne d'eau (Underwater) */
  update(elapsed, lightColor, ambientColor) {
    this.uniforms.uTime.value = elapsed
    leafLight(this.uniforms.uGrassLight.value, lightColor, ambientColor, this.glow * (0.35 + 0.65 * this._alive))
  }

  dispose() {
    for (const { mesh } of this._pops) { mesh.geometry.dispose(); mesh.dispose() }
    this._pops[0].mesh.material.dispose()
  }
}
