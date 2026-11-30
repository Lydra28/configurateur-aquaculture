import * as THREE from 'three'
import { clamp, lerp } from '../core/math.js'

/**
 * Méduses — ombrelles translucides qui pulsent en pleine eau.
 *
 * Deux espèces, deux rôles (références « meduse-… », 30/11/2026) :
 * - **méduse boussole** : quelques individus toujours là. Ombrelle crème à
 *   rayons bruns, quatre bras frangés épais, longs filaments fins ;
 * - **aurélie** : petite, plate, presque transparente, quatre anneaux clairs
 *   au centre. C'est elle qui PULLULE, en essaims serrés.
 *
 * Chaque espèce est une géométrie fusionnée (ombrelle, bras, filaments en
 * rubans), instanciée. La pulsation est en vertex shader : le bord de
 * l'ombrelle se contracte, ce qui pend suit avec retard ; le CPU ne fait que
 * la dérive lente de chaque individu, calée sur la même phase.
 *
 * Récit (applyEcosystem) : c'est la seule vie qui AUGMENTE quand le milieu
 * se dégrade. Quand la santé chute (excès de nutriments, moins d'oxygène,
 * moins de poissons), les aurélies prolifèrent — le visiteur voit le vivant
 * changer de nature, pas seulement s'éteindre.
 * Lien plausible mais DÉBATTU : eutrophisation, pêche et structures
 * aquacoles peuvent favoriser les méduses (Purcell et al. 2007), mais aucune
 * hausse mondiale n'est démontrée (Condon et al. 2013). Sources et nuances :
 * `references/2026-11-26-audit-variables.md` du projet, § 3.4.
 */

const COMPASS = 5 // toujours présentes
const SWARM = 110 // aurélies au pire de la dégradation
const CLUSTERS = 5
const PHASE_STEP = 2.399 // même pas de phase dans le shader (gl_InstanceID) et sur CPU
const PUSH_LAG = 1.2     // retard de la poussée sur la contraction, idem des deux côtés

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Accumulateur commun : ombrelle de révolution + rubans pendants. */
function createJellyBuilder(seed) {
  const rnd = seededRandom(seed)
  const positions = [], colors = [], jelly = [], indices = []
  return {
    rnd,
    /** Ombrelle vers +Y ; `colorAt(t, k)` : t = 0 au sommet, 1 au bord, k = méridien. */
    dome(segments, rings, spread, height, colorAt) {
      const base = positions.length / 3
      for (let i = 0; i <= rings; i++) {
        const t = i / rings
        const phi = t * spread
        for (let k = 0; k < segments; k++) {
          const a = (k / segments) * Math.PI * 2
          positions.push(Math.cos(a) * Math.sin(phi) * 0.5, Math.cos(phi) * height, Math.sin(a) * Math.sin(phi) * 0.5)
          colors.push(...colorAt(t, k))
          jelly.push(t * t, 0, 0)
        }
      }
      for (let i = 0; i < rings; i++) {
        for (let k = 0; k < segments; k++) {
          const a = base + i * segments + k, a2 = base + i * segments + ((k + 1) % segments)
          indices.push(a, a + segments, a2 + segments, a, a2 + segments, a2)
        }
      }
    },
    /**
     * Ruban pendant. `squeeze` = part de la contraction du bord qu'il suit,
     * `lagScale` = ampleur de son retard, `frill` = bord festonné (bras oraux).
     */
    ribbon({ angle, radius, halfWidth, length, color, squeeze, lagScale, frill = 0, segments = 6 }) {
      const base = positions.length / 3
      const phase = rnd() * 6.28
      const ax = Math.cos(angle), az = Math.sin(angle)
      for (let i = 0; i <= segments; i++) {
        const s = i / segments
        const w = halfWidth * (1 - 0.6 * s) * (1 + frill * Math.sin(s * 19 + phase))
        const y = -0.05 - length * s
        positions.push(ax * radius - az * w, y, az * radius + ax * w, ax * radius + az * w, y, az * radius - ax * w)
        colors.push(...color, ...color)
        jelly.push(squeeze, s * lagScale, phase, squeeze, s * lagScale, phase)
        if (i > 0) {
          const a = base + (i - 1) * 2
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
      }
    },
    build() {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geometry.setAttribute('aJelly', new THREE.Float32BufferAttribute(jelly, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

const CREAM = [0.95, 0.84, 0.64]
const BROWN = [0.36, 0.15, 0.05]
const FRILL = [0.96, 0.76, 0.52]
const THREAD = [0.95, 0.93, 0.88]

/** Méduse boussole, diamètre 1 : rayons bruns en V, bord sombre, bras frangés, longs filaments. */
function buildCompassGeometry() {
  const b = createJellyBuilder(4242)
  const mix = (a, c, t) => a.map((v, i) => lerp(v, c[i], t))
  // un méridien sur deux porte un rayon brun, du tiers de l'ombrelle au bord
  b.dome(16, 6, 1.75, 0.38, (t, k) => {
    const ray = k % 2 === 1 ? clamp((t - 0.25) / 0.2, 0, 1) * 0.8 : 0
    return mix(CREAM, BROWN, Math.max(ray, t > 0.95 ? 0.7 : 0))
  })
  for (let k = 0; k < 16; k++) {
    b.ribbon({ angle: (k / 16) * Math.PI * 2 + 0.2, radius: 0.46, halfWidth: 0.012, length: 2.4 + b.rnd() * 1.4, color: THREAD, squeeze: 1, lagScale: 1, segments: 8 })
  }
  for (let k = 0; k < 4; k++) {
    b.ribbon({ angle: (k / 4) * Math.PI * 2, radius: 0.09, halfWidth: 0.13, length: 1.7 + b.rnd() * 0.7, color: FRILL, squeeze: 0.3, lagScale: 0.6, frill: 0.45, segments: 10 })
  }
  return b.build()
}

const GLASS = [0.72, 0.86, 1.0]
const GLASS_RIM = [0.95, 0.98, 1.0]
const GONAD = [1.0, 0.88, 0.94]

/** Aurélie, diamètre 1 : disque plat translucide, bord clair, quatre anneaux au centre, bras courts. */
function buildAureliaGeometry() {
  const b = createJellyBuilder(977)
  // quatre taches claires autour du centre : les « anneaux » qui la font reconnaître
  b.dome(12, 5, 1.45, 0.2, (t, k) => {
    if (t > 0.15 && t < 0.45 && k % 3 !== 0) return GONAD
    return GLASS.map((v, i) => lerp(v, GLASS_RIM[i], t * t))
  })
  for (let k = 0; k < 4; k++) {
    b.ribbon({ angle: (k / 4) * Math.PI * 2 + 0.4, radius: 0.08, halfWidth: 0.06, length: 0.45 + b.rnd() * 0.2, color: GLASS_RIM, squeeze: 0.3, lagScale: 0.6, frill: 0.3 })
  }
  return b.build()
}

export class Jellyfish {
  constructor() {
    this.group = new THREE.Group()
    this.uniforms = {
      uTime: { value: 0 },
      uJellyGlow: { value: new THREE.Color() },
    }
    this.glow = 0.4 // lueur propre : la lumière traverse l'ombrelle

    const rnd = seededRandom(20261126)
    // Emplacements relatifs au regard. Boussoles : réparties dans la largeur
    // du cadre. Aurélies : en essaims, serrées autour de quelques centres.
    const compass = []
    for (let i = 0; i < COMPASS; i++) {
      compass.push({
        da: -0.8 + i * 0.4 + (rnd() - 0.5) * 0.15, r: 26 + rnd() * 40, depth: -8 - rnd() * 22,
        size: 2.2 + rnd() * 1.4, yaw: rnd() * 6.28, drift: rnd() * 6.28,
      })
    }
    const centers = []
    for (let c = 0; c < CLUSTERS; c++) {
      centers.push({ da: (rnd() * 2 - 1) * 0.9, r: 30 + rnd() * 40, depth: -8 - rnd() * 20 })
    }
    const swarm = []
    for (let i = 0; i < SWARM; i++) {
      const c = centers[i % CLUSTERS]
      swarm.push({
        da: c.da + (rnd() + rnd() - 1) * 0.16, r: c.r + (rnd() + rnd() - 1) * 9, depth: c.depth + (rnd() + rnd() - 1) * 7,
        size: 0.9 + rnd() * 0.9, yaw: rnd() * 6.28, drift: rnd() * 6.28,
      })
    }

    this._compass = this._population(buildCompassGeometry(), 0.78, compass)
    this._swarm = this._population(buildAureliaGeometry(), 0.5, swarm)
    this._dummy = new THREE.Object3D()
    this._placed = false
    this._target = 0 // part de l'essaim présente, 0 à 1
    this._shown = null
  }

  _population(geometry, opacity, jellies) {
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false,
    })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          attribute vec3 aJelly; // (suivi de la contraction, retard le long du ruban, phase)
          varying float vJellyAlpha;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float jPhase = float(gl_InstanceID) * ${PHASE_STEP};
          float jBeat = 0.5 + 0.5 * sin(uTime * 1.5 + jPhase); // 1 = ombrelle contractée
          transformed.xz *= 1.0 - 0.24 * aJelly.x * jBeat;
          transformed.y -= 0.06 * aJelly.x * jBeat;
          // Ce qui pend traîne : l'onde de la pulsation le parcourt avec retard.
          float jLag = aJelly.y;
          transformed.x += sin(uTime * 1.5 + jPhase - jLag * 3.5 + aJelly.z) * jLag * 0.30;
          transformed.z += cos(uTime * 1.1 + jPhase - jLag * 2.8 + aJelly.z * 1.7) * jLag * 0.26;
          transformed.y += (0.5 + 0.5 * sin(uTime * 1.5 + jPhase - ${PUSH_LAG})) * jLag * 0.35;
          vJellyAlpha = mix(0.5, 1.0, aJelly.x);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uJellyGlow;
          varying float vJellyAlpha;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.a *= vJellyAlpha;`)
        .replace('#include <opaque_fragment>', `
          outgoingLight += diffuseColor.rgb * uJellyGlow;
          #include <opaque_fragment>`)
    }
    const mesh = new THREE.InstancedMesh(geometry, material, jellies.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    this.group.add(mesh)
    return { mesh, jellies }
  }

  applyEcosystem(state) {
    const bloom = clamp((1 - state.health) * 1.3, 0, 1)
    // Petite marge : à l'état d'arrivée du décor, aucune aurélie.
    this._target = clamp((bloom * bloom - 0.03) / 0.97, 0, 1)
    if (this._shown === null) this._shown = this._target // pas d'apparition au chargement
  }

  _place(viewHeading, camera) {
    const viewAngle = Math.atan2(-Math.cos(viewHeading), -Math.sin(viewHeading))
    const tanHalf = Math.tan(camera.fov * Math.PI / 360)
    for (const j of [...this._compass.jellies, ...this._swarm.jellies]) {
      j.x = Math.cos(viewAngle + j.da) * j.r
      j.z = Math.sin(viewAngle + j.da) * j.r
      // Près de l'œil, le haut du cadre passe sous la surface : une méduse
      // plus haute n'y montrerait que ce qui pend, accroché à la ligne d'eau.
      const frameTop = camera.position.y + tanHalf * j.r * Math.cos(j.da)
      j.depth = Math.min(j.depth, frameTop - 3.5 - 0.4 * j.size)
    }
    this._placed = true
  }

  /** Écrit les `shown` premières méduses d'une population ; la dernière grandit au lieu d'apparaître. */
  _write({ mesh, jellies }, shown, elapsed) {
    // sous 1 % d'une méduse, plus rien à dessiner
    const count = shown < 0.01 ? 0 : Math.min(jellies.length, Math.ceil(shown))
    for (let i = 0; i < count; i++) {
      const j = jellies[i]
      const grow = clamp(shown - i, 0, 1)
      // Chaque contraction la pousse un peu vers le haut (phase du shader, en retard).
      const push = Math.sin(elapsed * 1.5 + i * PHASE_STEP - PUSH_LAG) * 0.12 * j.size
      this._dummy.position.set(
        j.x + Math.sin(elapsed * 0.05 + j.drift * 1.7) * 2.5,
        j.depth + Math.sin(elapsed * 0.11 + j.drift) * 2.0 + push,
        j.z + Math.cos(elapsed * 0.04 + j.drift) * 2.5,
      )
      this._dummy.rotation.set(
        Math.sin(elapsed * 0.17 + j.drift) * 0.22, j.yaw, Math.cos(elapsed * 0.13 + j.drift * 1.3) * 0.22)
      this._dummy.scale.setScalar(j.size * grow)
      this._dummy.updateMatrix()
      mesh.setMatrixAt(i, this._dummy.matrix)
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
  }

  /**
   * @param viewHeading cap caméra (rad) — place les méduses face au regard, une fois
   * @param camera caméra immergée : borne la profondeur au cadre
   * @param ambientColor lumière diffusée par l'eau (Underwater)
   */
  update(dt, elapsed, viewHeading, camera, ambientColor) {
    this.uniforms.uTime.value = elapsed
    this.uniforms.uJellyGlow.value.copy(ambientColor).multiplyScalar(this.glow)
    if (!this._placed) this._place(viewHeading, camera)
    if (this._shown === null) this._shown = this._target
    this._shown += (this._target - this._shown) * (1 - Math.exp(-dt * 0.4))

    this._write(this._compass, COMPASS, elapsed)
    this._write(this._swarm, this._shown * SWARM, elapsed)
  }

  dispose() {
    for (const { mesh } of [this._compass, this._swarm]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
  }
}
