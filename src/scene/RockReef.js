import * as THREE from 'three'
import { clamp, lerp, seededRandom, viewAngleOf } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { aimReefPattern, createBoulder, createReefMaterial, reefUniforms } from './reefRock.js'
import { buildLaminariaGeometry, buildFucusGeometry, buildAnemoneGeometry } from './algae.js'
import { buildDigitataGeometry } from './laminaria.js'
import { buildUrchinGeometry } from './FixedLife.js'
import { createSwayMaterial, currentYaw } from './swayMaterial.js'
import { populateReef } from './reefLife.js'
import { leafLight } from './leafLight.js'

/**
 * Récif rocheux — des MASSIFS composés, d'après les photos fournies par
 * Romain le 30/11/2026 (« roche-… », « roche-vie-… », « oursins-roche-… »).
 *
 * Les roches d'origine (`Rocks.js`) sont des blocs isolés, semés. Ici les
 * blocs se serrent, avec un éboulis au pied. La roche est vivante (matière de
 * `reefRock.js`) et porte ce qui s'y accroche (`reefLife.js`) : laminaires
 * sur le dessus, fucus, anémones, oursins dans les creux.
 *
 * Planté par rapport au regard, une fois le cap verrouillé : deux massifs à
 * droite du cadre et trois simples silhouettes au large. S'AJOUTE au décor :
 * `group.visible = false` le retire.
 * (Retiré le 30/11/2026 à la demande de Romain : un grand massif au centre,
 * deux blocs portant une dalle — « un peu trop ».)
 *
 * Récit : quand le milieu se dégrade, la roche perd ses couleurs et s'envase,
 * les laminaires reculent, les anémones se ferment.
 */

// u = mètres vers la droite de l'écran, v = vers le large, autour du centre
// du massif ; s = demi-axes du bloc ; size = facteur d'échelle du gabarit.
const MASSIF = {
  da: 0.7, r: 86, size: 1.25, life: true, scree: 8, pebbles: 14,
  blocks: [
    { u: 0, v: 0, s: [5, 4.6, 4.6] },
    { u: 7, v: 3, s: [4, 5.6, 4.2] },
    { u: -6.5, v: 2, s: [3.6, 2.6, 3.4] },
    { u: 2, v: -5, s: [2.4, 1.8, 2.2] },
  ],
}
// Tout à droite du cadre : la zone restait vide (retour de Romain, 01/12/2026).
// (La hauteur à l'écran dépend de r·cos(da), pas de r : à cet angle il faut
// ~100 m pour tomber dans la bande de sable visible.)
const RIGHT = {
  da: 0.9, r: 100, size: 1.2, life: true, scree: 7, pebbles: 12,
  blocks: [
    { u: 0, v: 0, s: [3.8, 3.4, 3.6] },
    { u: 6, v: 2.5, s: [3, 4.2, 3.2] },
    { u: -5.5, v: 1.5, s: [2.8, 2.1, 2.6] },
    { u: 1.5, v: -4.5, s: [2.3, 1.7, 2.2] },
  ],
}
// Au large : de simples masses, que le voile réduit à des silhouettes.
const FAR = [{ da: -0.7, r: 112 }, { da: 0.02, r: 126 }, { da: 0.52, r: 134 }]
const VARIANTS = [11, 23, 47, 89]
// Dans la matière, un bloc compte comme substrat à partir de cette taille (m).
const HOST_SIZE = 2.2

export class RockReef {
  constructor({ caustics = null, current = { value: new THREE.Vector2(1, 0) }, flora = true, rough = true } = {}) {
    this._flora = flora // false : laminaires d'avant (`?flore=0`)
    this.group = new THREE.Group()
    this.footprints = []
    this.casters = [] // ombres sur le sable (FloorShadows)
    this.shade = 1 // réglage debug : contraste dessus éclairé / flancs dans l'ombre
    this.glow = 0.45
    this._caustics = caustics
    this._state = { biodiversity: 1, clarity: 1, sediment: 0, health: 1 }
    this._life = null
    this.rockUniforms = reefUniforms()
    this.rockUniforms.uReefRough.value = rough ? 1 : 0
    this._rough = rough
    this.plantUniforms = {
      uTime: { value: 0 }, uCurrent: current, uGrassSway: { value: 1 }, uGrassLean: { value: 0.12 },
      uGrassLight: { value: new THREE.Color() },
    }
  }

  /** Blocs d'un massif, du gabarit vers le monde. */
  _layout(spec, viewAngle, rnd) {
    const angle = viewAngle + spec.da
    const cx = Math.cos(angle) * spec.r, cz = Math.sin(angle) * spec.r
    const place = (u, v) => ({ x: cx - Math.sin(angle) * u + Math.cos(angle) * v, z: cz + Math.cos(angle) * u + Math.sin(angle) * v })
    const k = spec.size ?? 1
    // Au bord du cadre, la perspective grand-angle étire tout en largeur :
    // le massif est resserré d'autant le long de la largeur de l'écran (u).
    const slim = Math.max(0.5, Math.cos(spec.da))
    const pieces = spec.blocks.map((b) => ({ ...place(b.u * k * slim, b.v * k), s: b.s.map((axis) => axis * k) }))
    for (let i = 0; i < (spec.scree ?? 0) + (spec.pebbles ?? 0); i++) {
      const size = i < spec.scree ? 0.7 + rnd() * 1.1 : 0.22 + rnd() * 0.33
      pieces.push({ ...place((-24 + rnd() * 46) * k * slim, (-10 + rnd() * 13) * k), s: [size, size * 0.75, size * (0.8 + rnd() * 0.4)] })
    }
    // cap qui couche le +x d'un bloc le long de u
    const alongU = Math.atan2(-Math.cos(angle), -Math.sin(angle))
    const dummy = new THREE.Object3D()
    return pieces.map((p) => {
      // posé sur le sable, enterré d'un quart
      dummy.position.set(p.x, FLOOR_Y + floorHeight(p.x, p.z) + p.s[1] * 0.72, p.z)
      // Tourné par quarts de tour : l'un de ses axes reste le long de u, et
      // c'est celui-là qu'on amincit (une rotation libre l'en empêcherait).
      const quarter = Math.floor(rnd() * 4)
      dummy.rotation.set((rnd() - 0.5) * 0.3, alongU + quarter * Math.PI / 2, (rnd() - 0.5) * 0.3)
      dummy.scale.set(p.s[0] * (quarter % 2 ? 1 : slim), p.s[1], p.s[2] * (quarter % 2 ? slim : 1))
      dummy.updateMatrix()
      return {
        matrix: dummy.matrix.clone(), inverse: dummy.matrix.clone().invert(),
        quaternion: dummy.quaternion.clone(), scale: dummy.scale.clone(),
        host: !!spec.life && Math.min(p.s[0], p.s[2]) >= HOST_SIZE, shade: spec.shade ?? 1,
        // le bloc déborde de ses demi-axes (bosses jusqu'à ×1,44)
        footprint: { x: p.x, z: p.z, radius: Math.max(p.s[0], p.s[2]) * 1.4 },
        // ombre sur le sable : disque moyen du bloc, à la hauteur de son centre
        caster: { x: p.x, z: p.z, radius: (dummy.scale.x + dummy.scale.z) * 0.5, height: p.s[1] * 0.72 },
      }
    })
  }

  /** Plante le récif une fois le cap verrouillé (même repère que le kelp et les cages). */
  alignToView(viewHeading) {
    const viewAngle = viewAngleOf(viewHeading)
    const rnd = seededRandom(20261201)
    aimReefPattern(this.rockUniforms, viewHeading)
    this.group.clear() // un second appel replante, il n'empile pas
    const far = FAR.map((spot) => ({
      ...spot, shade: 0.9,
      blocks: Array.from({ length: 6 }, () => ({
        u: (rnd() - 0.5) * 44, v: (rnd() - 0.5) * 14, s: [6 + rnd() * 6, 5 + rnd() * 8, 6 + rnd() * 5],
      })),
    }))
    const boulders = VARIANTS.map((seed) => createBoulder(seed, this._rough))
    const blocks = [MASSIF, RIGHT, ...far].flatMap((spec) => this._layout(spec, viewAngle, rnd))
    blocks.forEach((block, i) => { block.radiusAt = boulders[i % boulders.length].radiusAt })
    this.footprints = blocks.filter((b) => b.footprint.radius > 2).map((b) => b.footprint)
    this.casters = blocks.map((b) => b.caster)

    const material = createReefMaterial(this.rockUniforms)
    this._caustics?.patch(material)
    boulders.forEach(({ geometry }, v) => {
      const mine = blocks.filter((_, i) => i % boulders.length === v)
      const mesh = new THREE.InstancedMesh(geometry, material, mine.length)
      mine.forEach((block, i) => {
        mesh.setMatrixAt(i, block.matrix)
        mesh.setColorAt(i, new THREE.Color(block.shade, block.shade, block.shade))
      })
      mesh.frustumCulled = false
      this.group.add(mesh)
    })

    const spots = populateReef(blocks, rnd, (x, z) => FLOOR_Y + floorHeight(x, z),
      this._flora ? currentYaw(viewHeading) : null)
    const plants = createSwayMaterial(this.plantUniforms, this._caustics)
    // même pointe d'émissif que les oursins du sable (FixedLife) : sans elle le violet s'éteint
    const urchinMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide, emissive: 0x14040f, emissiveIntensity: 0.55,
    })
    this._caustics?.patch(urchinMaterial)
    const grow = (geometry, mat, matrices) => {
      const mesh = new THREE.InstancedMesh(geometry, mat, Math.max(1, matrices.length))
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, matrices.length) * 3).fill(1), 3)
      mesh.frustumCulled = false
      mesh.count = matrices.length
      this.group.add(mesh)
      return { mesh, total: matrices.length }
    }
    this._life = {
      laminaria: grow((this._flora ? buildDigitataGeometry : buildLaminariaGeometry)(31), plants, spots.laminaria),
      fucus: grow(buildFucusGeometry(41), plants, spots.fucus),
      anemones: grow(buildAnemoneGeometry(53), plants, spots.anemones),
      urchins: grow(buildUrchinGeometry(17), urchinMaterial, spots.urchins),
    }
    this._apply()
  }

  applyEcosystem(state) {
    const { biodiversity, clarity, sediment, health } = state
    this._state = { biodiversity, clarity, sediment, health }
    this._apply()
  }

  _apply() {
    const { biodiversity, clarity, sediment, health } = this._state
    this.rockUniforms.uReefLife.value = clamp(biodiversity * 1.15, 0, 1)
    this.rockUniforms.uReefSilt.value = clamp(sediment * 1.4, 0, 1)
    if (!this._life) return
    // Même règle que la forêt de kelp : lumière ET vivant comptent.
    const kelp = Math.pow(clamp(clarity * 1.2 - 0.1, 0, 1) * clamp(biodiversity * 1.3, 0, 1), 0.6)
    const show = ({ mesh, total }, ratio, stress, tired) => {
      mesh.count = Math.round(total * clamp(ratio, 0, 1))
      const color = mesh.instanceColor.array
      for (let i = 0; i < total; i++) {
        color[i * 3] = lerp(1, tired[0], stress)
        color[i * 3 + 1] = lerp(1, tired[1], stress)
        color[i * 3 + 2] = lerp(1, tired[2], stress)
      }
      mesh.instanceColor.needsUpdate = true
    }
    show(this._life.laminaria, Math.max(0.1, kelp * 1.05), 1 - kelp, [0.62, 0.46, 0.3])
    show(this._life.fucus, biodiversity * 1.45 + 0.08, clamp(sediment * 0.9 + (1 - biodiversity) * 0.5, 0, 1), [0.62, 0.48, 0.3])
    show(this._life.anemones, health * 1.2, 1 - clamp(health * 1.2, 0, 1), [0.6, 0.5, 0.45])
    show(this._life.urchins, Math.max(0.2, biodiversity * 1.3), 0, [1, 1, 1])
  }

  /** @param lightColor, ambientColor lumière filtrée par la colonne d'eau (Underwater) */
  update(elapsed, lightColor, ambientColor) {
    this.rockUniforms.uReefShade.value = this.shade
    this.plantUniforms.uTime.value = elapsed
    leafLight(this.plantUniforms.uGrassLight.value, lightColor, ambientColor, this.glow)
  }

  dispose() {
    const materials = new Set()
    this.group.traverse((object) => {
      object.geometry?.dispose()
      if (object.material) materials.add(object.material)
      object.dispose?.()
    })
    for (const material of materials) material.dispose()
  }
}
