import * as THREE from 'three'
import { clamp, lerp } from '../core/math.js'
import { leanVector } from './CageNet.js'
import { buildFishGeometry } from './fishBody.js'

/**
 * Poissons d'élevage — le contenu des cages (FarmCages). Une espèce par
 * cage : saumon atlantique (réfs « saumon 1/2 »), truite arc-en-ciel
 * (réfs « truite 1/3 », décision de Romain), esturgeon (réfs « esturgeon
 * 1-3 ») — chaque espèce arrive dans sa propre passe de validation.
 *
 * Comportement : le CARROUSEL, la nage réelle des poissons en cage — tous
 * tournent lentement dans le même sens, en orbites étagées autour de l'axe
 * de la jupe, confinés dans son volume. Les orbites vivent dans les unités
 * du collage (la jupe est étirée verticalement par le compositeur) : les
 * poissons lisent le repère de leur cage via farm.getSkirtFrames().
 *
 * Même fabrique que DemersalFish (`fishBody.js`), même battement de nage en
 * vertex shader. Tailles stylisées assumées, cohérentes du bar.
 */

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const SPECIES = {
  // Salmo salar : fusiforme allongé, dos gris-bleu SOMBRE (la silhouette
  // porte la lecture), flanc argenté, ventre clair — réfs « saumon 1/2 ».
  saumon: {
    cage: 0,
    count: 150,        // capacité max (échelle continentale, 3 cages)
    defaultCount: 62,  // effectif du décor validé (hors scénario)
    length: 1.9,
    stations: [
      [0.50, 0.022, 0.012],
      [0.32, 0.080, 0.046],
      [0.06, 0.095, 0.055],
      [-0.17, 0.078, 0.046],
      [-0.36, 0.034, 0.019],
      [-0.46, 0.013, 0.009],
    ],
    back: [0.10, 0.13, 0.13],
    flank: [0.62, 0.66, 0.68],
    belly: [0.88, 0.90, 0.90],
    fin: [0.18, 0.21, 0.22],
    adipose: true,
  },
  // Truite arc-en-ciel (décision Romain — réfs « truite 1/3 ») : corps plus
  // trapu et haut que le saumon, dos olive sombre, BANDE ROSE latérale (le
  // marqueur de l'espèce, saturée un cran au-dessus du réel : le voile de
  // distance éteint le rouge — même compromis que l'étoile de mer), ventre
  // clair. La bande vit sur les sommets de flanc de la fabrique.
  truite: {
    cage: 1,
    count: 140,
    defaultCount: 58,
    length: 1.7,
    stations: [
      [0.48, 0.026, 0.014],
      [0.30, 0.092, 0.050],
      [0.04, 0.112, 0.058],
      [-0.18, 0.088, 0.048],
      [-0.36, 0.040, 0.020],
      [-0.45, 0.015, 0.010],
    ],
    back: [0.17, 0.20, 0.12],
    flank: [0.62, 0.62, 0.52],
    band: [0.84, 0.40, 0.46], // la bande rose le long du flanc
    adipose: true,
    belly: [0.74, 0.73, 0.68],
    fin: [0.30, 0.26, 0.20],
    // le voile éteint le rouge à 70 m : pointe d'émissif rosé (contrôlé de
    // nuit — même dose que l'étoile de mer)
    emissive: 0x3a1216,
    emissiveIntensity: 0.4,
  },
  // Esturgeon (réfs « esturgeon 1-3 ») : corps long et bas, rostre pointu,
  // rangée de scutelles dorsales claires, queue hétérocerque — la silhouette
  // la plus reconnaissable des trois. Benthique : pas de carrousel de
  // surface, une croisière LENTE dans le bas de la jupe, gros individus
  // moins nombreux.
  esturgeon: {
    cage: 2,
    count: 45,         // les gros restent moins nombreux
    defaultCount: 14,
    length: 2.7,
    stations: [
      [0.52, 0.010, 0.008],   // pointe du rostre
      [0.38, 0.030, 0.026],   // rostre
      [0.20, 0.062, 0.055],   // tête
      [0.00, 0.070, 0.060],   // tronc bas et large
      [-0.22, 0.058, 0.048],
      [-0.40, 0.030, 0.022],
      [-0.48, 0.014, 0.010],  // pédoncule
    ],
    // gris-brun, ventre pâle, nageoires rousses (références « esturgeon-nage-… »)
    back: [0.26, 0.25, 0.21],
    flank: [0.48, 0.47, 0.42],
    belly: [0.80, 0.78, 0.70],
    fin: [0.50, 0.30, 0.18],
    tail: 'heterocercal',
    scutes: 8,
    dorsal: 'rear',
    pectoralX: 0.15, // derrière la tête, pas sur le rostre
    depthRange: [0.55, 0.92],
    speedRange: [0.05, 0.10],
  },
}

export class CagedFish {
  /** @param farm le module FarmCages — source des repères de jupes. */
  constructor(farm, { sheen = null } = {}) {
    this.group = new THREE.Group()
    this._farm = farm
    this._time = { value: 0 }
    this._pops = []
    this._ready = false
    const rnd = seededRandom(20260923)
    this._rnd = rnd
    this._dummy = new THREE.Object3D()
    this._dummy.rotation.order = 'YZX'
    this._offset = { x: 0, z: 0 }
    this._heading = { x: 0, z: 0 }

    for (const key of Object.keys(SPECIES)) {
      const species = SPECIES[key]
      const material = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        emissive: species.emissive ?? 0x000000,
        emissiveIntensity: species.emissiveIntensity ?? 0,
      })
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this._time
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uTime;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float tailness = clamp(0.35 - position.x, 0.0, 1.0);
            float phase = float(gl_InstanceID) * 1.91;
            transformed.z += sin(uTime * 3.8 + phase + position.x * 3.2)
                           * tailness * tailness * 0.15;`)
      }
      sheen?.patch(material)
      const mesh = new THREE.InstancedMesh(
        buildFishGeometry(species), material, species.count)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      const fish = []
      const [dMin, dMax] = species.depthRange ?? [0.10, 0.90]
      const [sMin, sMax] = species.speedRange ?? [0.14, 0.24]
      for (let i = 0; i < species.count; i++) {
        fish.push({
          // carrousel : orbite autour de l'axe de la cage, MÊME SENS pour
          // tous (le comportement d'élevage), rayons et vitesses étagés —
          // profondeurs et rythme par espèce (l'esturgeon croise au fond)
          orbitFrac: 0.30 + Math.sqrt(rnd()) * 0.52,   // fraction du rayon
          depthFrac: dMin + rnd() * (dMax - dMin),      // fraction du volume visible
          speed: sMin + rnd() * (sMax - sMin),
          phase: rnd() * 6.28,
          bob: rnd() * 6.28,
          scale: species.length * (0.85 + rnd() * 0.3),
        })
      }
      this._pops.push({ key, mesh, fish, species, baseCount: species.count })
      this.group.add(mesh)
    }
    this._visibleRatio = 1
    this._pace = 1
    this._activeSpecies = null
  }

  /**
   * Mode CONFIGURATEUR : UNE espèce peuple TOUTES les cages présentes
   * (retour Romain : Atlantic Sapphire = 3 bassins de saumons). null =
   * mode décor validé, chaque espèce garde sa cage et son effectif.
   */
  setSpecies(key) {
    this._activeSpecies = key ?? null
  }

  update(dt, elapsed) {
    this._time.value = elapsed
    const frames = this._farm.getSkirtFrames()
    if (!frames) return
    const presentFrames = frames.filter((frame) => frame && frame.present)
    for (const pop of this._pops) {
      // mode configurateur : l'espèce active peuple TOUTES les cages
      // présentes (répartition round-robin), les autres espèces s'effacent ;
      // mode décor (null) : chaque espèce sa cage, effectif d'origine
      const active = this._activeSpecies
      let visible
      if (active) {
        if (pop.key !== active || presentFrames.length === 0) { pop.mesh.count = 0; continue }
        visible = Math.round(pop.baseCount * this._visibleRatio)
      } else {
        const home = frames[pop.species.cage]
        if (!home || !home.present) { pop.mesh.count = 0; continue }
        visible = Math.round((pop.species.defaultCount ?? pop.baseCount) * this._visibleRatio)
      }
      let drawn = 0
      for (let i = 0; i < pop.fish.length && drawn < visible; i++) {
        const f = pop.fish[i]
        const frame = active ? presentFrames[i % presentFrames.length] : frames[pop.species.cage]
        const a = f.phase + elapsed * f.speed * this._pace
        const orbitR = f.orbitFrac * frame.netRadius * 0.92
        // orbite redressée comme le filet, sinon les poissons en sortiraient
        const offset = leanVector(frame, Math.cos(a) * orbitR, Math.sin(a) * orbitR, this._offset)
        // profondeur dans le volume VISIBLE de la jupe : de la ligne d'eau
        // (lineY) au bas — le haut réel de la jupe est hors cadre (marge)
        const visibleH = frame.lineY - (frame.topY - frame.skirtH)
        const y = frame.lineY - f.depthFrac * visibleH
          + Math.sin(elapsed * 0.5 + f.bob) * 0.35
        // cap tangent au carrousel (sens unique) : direction (-sin a, cos a),
        // convention yaw = atan2(-dirZ, dirX) comme DemersalFish
        const heading = leanVector(frame, -Math.sin(a), Math.cos(a), this._heading)
        const yaw = Math.atan2(-heading.z, heading.x)
        this._dummy.position.set(frame.x + offset.x, y, frame.z + offset.z)
        this._dummy.rotation.set(0, yaw, 0)
        this._dummy.scale.setScalar(f.scale)
        this._dummy.updateMatrix()
        pop.mesh.setMatrixAt(drawn, this._dummy.matrix)
        drawn++
      }
      pop.mesh.count = drawn
      pop.mesh.instanceMatrix.needsUpdate = true
    }
  }

  /** Contrat famille — le rythme de nage suit l'oxygène du milieu. */
  applyEcosystem(state) {
    const { oxygen, clarity = 1 } = state
    this._pace = lerp(0.35, 1, clamp(oxygen * 1.3, 0, 1))
    // l'émissif (bande rose de la truite) s'éteint avec la clarté : sans ça,
    // les poissons deviennent des lucioles dans une eau trouble
    for (const pop of this._pops) {
      const base = pop.species.emissiveIntensity ?? 0
      if (base > 0) pop.mesh.material.emissiveIntensity = base * clamp(clarity * 1.2, 0, 1)
    }
  }

  /**
   * Densité d'élevage (0..1) — pilotée par le scénario du configurateur
   * (composante « échelle de production »).
   */
  setDensity(ratio) {
    this._visibleRatio = clamp(ratio, 0.05, 1)
  }

  dispose() {
    for (const { mesh } of this._pops) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
