import * as THREE from 'three'
import { fbm2D } from '../core/valueNoise.js'
import { clamp, lerp, smoothstep, viewAngleOf } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { leafLight } from './leafLight.js'
import { createSwayMaterial, currentYaw } from './swayMaterial.js'
import { buildSeagrassTuft, tuftTint } from './seagrassTuft.js'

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
 * le tirage couvre le champ et ce que la parallaxe à la souris découvre. Remplace les touffes de `Flora` tant qu'il
 * est affiché ; `group.visible = false` + `flora.setZosteraVisible(true)`
 * redonne le décor d'avant.
 */

const TUFTS_PER_VARIANT = 1500
const BLADE_SEGMENTS = 4
// Zone plantée, relative au regard : au-delà des bords du champ (±1,05 rad,
// plus ce que la parallaxe à la souris découvre), et en PROFONDEUR le long du
// regard — du bas du cadre (~36 m) jusqu'au voile. Tirer la distance au lieu
// de la profondeur plantait presque la moitié de l'herbier sous le cadre,
// surtout sur les côtés (compté avant correction : 1 618 touffes sur 3 600).
const FIELD = { halfAngle: 1.2, near: 36, far: 124, reach: 175 }
// Nappes garanties à droite du cadre : angle (rad), profondeur de champ (m,
// mesurée le long du regard), supplément de densité.
const RIGHT_MEADOW = { from: 0.45, reach: 90, boost: 0.3 }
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

/** Touffe d'avant, `?herbier=0` seulement (l'actuelle : `seagrassTuft.js`) : une quinzaine de brins couchés vers +x (le courant, en repère local). */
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
  /**
   * @param rocks emprises des blocs rocheux, `[{ x, z, radius }]` (Rocks.footprints)
   * @param detailed false = la touffe et les teintes d'avant, pour comparer (`?herbier=0`)
   */
  constructor({ caustics = null, rocks = [], current = { value: new THREE.Vector2(1, 0) }, detailed = true } = {}) {
    this._detailed = detailed
    this.group = new THREE.Group()
    this._rocks = rocks
    this._avoid = rocks
    this.uniforms = {
      uTime: { value: 0 },
      uGrassSway: { value: 1 }, // réglage debug ; 0 = herbier figé
      uGrassLight: { value: new THREE.Color() },
      uCurrent: current,
      uGrassLean: { value: 0 }, // les brins sont déjà couchés dans leur géométrie
    }
    this.glow = detailed ? 0.6 : 0.9 // réglage debug : pointes allumées à contre-jour
    this._alive = 1
    this._stress = 0
    this._placed = false
    this._tinted = -1

    const material = createSwayMaterial(this.uniforms, caustics)

    this._pops = [23, 59, 113].map((seed) => {
      const mesh = new THREE.InstancedMesh((detailed ? buildSeagrassTuft : buildTuftGeometry)(seed), material, TUFTS_PER_VARIANT)
      mesh.frustumCulled = false
      mesh.count = 0 // rien avant le placement par rapport au regard
      const colors = new Float32Array(TUFTS_PER_VARIANT * 3)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      return { mesh, colors, shades: new Float32Array(TUFTS_PER_VARIANT), tints: Array(TUFTS_PER_VARIANT).fill([1, 1, 1]) }
    })
  }

  /** Même récit que la zostère d'origine : l'herbier recule dès que la lumière manque. */
  applyEcosystem(state) {
    const { biodiversity, clarity } = state
    this._alive = clamp(clarity * 1.25 - 0.12, 0, 1) * clamp(biodiversity * 1.35, 0, 1)
    this._stress = 1 - this._alive
    // appelé à chaque image pendant une transition de scénario : on ne
    // réécrit les couleurs de toutes les touffes que si l'état a bougé
    if (Math.abs(this._alive - this._tinted) > 1e-3) this._tint()
  }

  _onRock(x, z) {
    return this._avoid.some((r) => Math.hypot(x - r.x, z - r.z) < r.radius + ROCK_MARGIN)
  }

  _tint() {
    this._tinted = this._alive
    const s = this._stress
    for (const { mesh, colors, shades, tints } of this._pops) {
      // les touffes sont tirées au hasard : en réduire le nombre éclaircit toute la nappe
      if (this._placed) mesh.count = Math.round(TUFTS_PER_VARIANT * clamp(this._alive, 0.03, 1))
      for (let i = 0; i < TUFTS_PER_VARIANT; i++) {
        const shade = shades[i], tint = tints[i]
        colors[i * 3] = lerp(1.0, 0.72, s) * shade * tint[0]
        colors[i * 3 + 1] = lerp(1.0, 0.55, s * s) * shade * tint[1]
        colors[i * 3 + 2] = lerp(1.0, 0.3, s) * shade * tint[2]
      }
      mesh.instanceColor.needsUpdate = true
    }
  }

  /** Plante l'herbier une fois le cap verrouillé (même repère que le kelp et les cages). */
  /** @param extraRocks emprises à éviter en plus (récif planté juste avant) */
  alignToView(viewHeading, extraRocks = []) {
    this._avoid = [...this._rocks, ...extraRocks]
    const viewAngle = viewAngleOf(viewHeading)
    // tirage repris de zéro : un second appel redonne le même herbier
    const rnd = seededRandom(20261130)
    const dummy = new THREE.Object3D()
    for (const { mesh, shades, tints } of this._pops) {
      for (let i = 0; i < TUFTS_PER_VARIANT; i++) {
        let x = 0, z = 0, da = 0, heart = 1, placed = false
        // Tirage par rejet : des nappes aux contours naturels (bruit), plus
        // denses près de l'œil, jamais sur un bloc. Borné : une touffe qui
        // ne trouve pas sa place n'est pas plantée (échelle nulle).
        for (let attempt = 0; attempt < 40 && !placed; attempt++) {
          // un tirage sur trois vise la droite : au bord, une même tranche
          // d'angle couvre bien plus de sable (1 / cos²), l'herbier s'y diluait
          da = rnd() < 0.33
            ? RIGHT_MEADOW.from + rnd() * (FIELD.halfAngle - RIGHT_MEADOW.from)
            : (rnd() * 2 - 1) * FIELD.halfAngle
          const a = viewAngle + da
          const depth = FIELD.near + Math.pow(rnd(), 1.5) * (FIELD.far - FIELD.near)
          const r = depth / Math.cos(da)
          // trop loin sur le côté : on retire (ramener sur la portée ferait un amas en arc)
          if (r > FIELD.reach) continue
          x = Math.cos(a) * r
          z = Math.sin(a) * r
          // À droite du cadre le bruit laissait le sable nu : on y garantit des nappes.
          // (fondu sur l'angle et sur la profondeur : pas de lisière en ligne droite)
          const rightSide = RIGHT_MEADOW.boost * smoothstep(RIGHT_MEADOW.from, RIGHT_MEADOW.from + 0.25, da)
            * (1 - smoothstep(RIGHT_MEADOW.reach - 20, RIGHT_MEADOW.reach, r * Math.cos(da)))
          const patch = fbm2D(x * 0.034 + 11.3, z * 0.034 - 4.7, 3) + rightSide
          // cœur dense, lisière diffuse : la probabilité monte avec le bruit
          heart = clamp((patch + 0.02) * 4.5, 0, 1)
          placed = rnd() < clamp((patch + 0.02) * 9, 0, 1) && !this._onRock(x, z)
        }
        dummy.position.set(x, FLOOR_Y + floorHeight(x, z) - 0.03, z)
        dummy.rotation.y = currentYaw(viewHeading) + (rnd() - 0.5) * 0.6
        // Agrandi, comme toute la flore du décor (vue de loin, façon coupe
        // illustrée) : à l'échelle réelle, une touffe ferait dix pixels.
        // (l'amincissement au bord du cadre est fait par le matériau)
        // (touffes plus basses en lisière : la nappe s'arrêtait comme un mur)
        const edge = this._detailed ? lerp(0.45, 1, heart) : 1
        dummy.scale.setScalar(placed ? (2.4 + rnd() * 2.0) * edge : 0)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        shades[i] = 0.78 + rnd() * 0.34
        // des plages plus vertes et d'autres vieillies : une nappe n'est jamais d'une seule teinte
        if (this._detailed) tints[i] = tuftTint(clamp(0.45 + fbm2D(x * 0.09 - 3.1, z * 0.09 + 8.7, 2) * 1.6, 0, 1))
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
