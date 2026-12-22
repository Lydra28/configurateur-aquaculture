import * as THREE from 'three'
import { clamp, lerp, seededRandom } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { ROCK_RIDGES } from './Rocks.js'
import { leafLight } from './leafLight.js'
import { createSwayMaterial, currentYaw } from './swayMaterial.js'
import { buildLaminariaGeometry, buildFucusGeometry } from './algae.js'
import { buildDigitataGeometry } from './laminaria.js'
import { buildZosteraGeometry } from './zostera.js'

/**
 * Flore atlantique — famille d'assets reconstruits d'après références.
 *
 * Trois espèces, trois récits :
 * - **Laminaria digitata** (réfs « laminaria digitata 1 & 2 », « algue-… ») :
 *   tige, palme, puis lanières couchées par le courant (`laminaria.js`).
 *   L'algue des eaux claires : jaunit avec la turbidité, disparaît avec la
 *   biodiversité. Forêts serrées au pied des blocs, sur les arêtes rocheuses.
 * - **Fucus vésiculeux** (réf « fucus vésiculeux », « algue-fucus-… ») :
 *   buissons olive à pointes jaunes fourchues. La coriace de l'estran : elle
 *   brunit mais résiste plus longtemps que les autres. Sur substrat dur.
 * - **Zostère marine** (réf « zostère marine ») : herbier de brins fins sur
 *   SABLE, vert vif à pointes brunes. La sentinelle de la lumière : l'herbier
 *   recule dès que la turbidité monte — le premier signal visible du déclin.
 *
 * Technique commune : chaque plant est UNE géométrie fusionnée, 3 variantes
 * par espèce, instanciées. Le fucus vient de `algae.js`, la laminaire de
 * `laminaria.js` (`?flore=0` : celle de `algae.js`, en étoile), la zostère
 * de `zostera.js`. La houle est celle de `swayMaterial.js`, partagée avec tout ce
 * qui est planté : même courant, même onde, aucun coût CPU.
 */

// Les arêtes rocheuses (partagées avec Rocks.js) : substrat dur.
const RIDGES = ROCK_RIDGES

// Plaines de sable ENTRE les arêtes, en couronne elles aussi : quel que soit
// le cap caméra, au moins un herbier reste dans le champ.
const MEADOWS = [
  { x: 58, z: 42, radius: 30 },
  { x: -65, z: 29, radius: 28 },
  { x: 7, z: -71, radius: 30 },
]

// Écart de cap entre deux laminaires voisines (rad) : le courant les range sans les aligner.
const LAMINARIA_SPREAD = 1.1

/** Un pied au bord d'un bloc choisi par `angle` ; `spread` de 0 (contre la roche) à 1 (au large). */
function besideRock(hosts, angle, spread) {
  const turn = angle / (Math.PI * 2)
  const host = hosts[Math.floor(turn * hosts.length) % hosts.length]
  // les décimales suivantes du même tirage : aucun appel de plus, le reste du décor ne bouge pas
  const around = ((turn * hosts.length) % 1) * Math.PI * 2
  const away = host.radius * (0.85 + 1.8 * spread * spread)
  return { x: host.x + Math.cos(around) * away, z: host.z + Math.sin(around) * away }
}

export class Flora {
  constructor({ laminariaCount = 1250, fucusCount = 680, zosteraCount = 1850, caustics = null,
    current = { value: new THREE.Vector2(1, 0) }, detailed = true, rocks = [] } = {}) {
    this.group = new THREE.Group()
    // `detailed: false` : les laminaires en étoile d'avant, pour comparer (`?flore=0`)
    this._detailed = detailed
    this._time = { value: 0 }
    // Contre-jour des lames (réglage debug) : 0 = l'éclairage d'avant.
    this.glow = 0.2
    this._light = { value: new THREE.Color() }
    // houle et courant partagés avec le kelp, l'herbier et le récif (swayMaterial.js)
    this._uniforms = {
      uTime: this._time, uCurrent: current, uGrassSway: { value: 1 }, uGrassLean: { value: 0.12 },
      uGrassLight: this._light,
    }
    this._species = { laminaria: [], fucus: [], zostera: [] }
    const rnd = seededRandom(20260918)
    const dummy = new THREE.Object3D()

    const plant = (kind, builderSeeds, builder, total, place, scaleRange) => {
      const perVariant = Math.ceil(total / builderSeeds.length)
      for (const seed of builderSeeds) {
        const material = createSwayMaterial(this._uniforms, caustics)
        const mesh = new THREE.InstancedMesh(builder(seed), material, perVariant)
        const vigors = []
        const shades = []
        const turns = []
        for (let i = 0; i < perVariant; i++) {
          const p = place()
          const scale = (scaleRange[0] + rnd() * (scaleRange[1] - scaleRange[0]))
            * (p.scaleMul ?? 1)
          dummy.position.set(p.x, FLOOR_Y + floorHeight(p.x, p.z) - 0.04, p.z)
          dummy.scale.setScalar(scale)
          const turn = rnd()
          turns.push(turn)
          dummy.rotation.y = turn * Math.PI * 2
          dummy.updateMatrix()
          mesh.setMatrixAt(i, dummy.matrix)
          vigors.push(rnd())
          // ombrage de plan : le premier plan est plus sombre (contre-jour),
          // l'arrière-plan légèrement éteint — la profondeur se lit en valeurs
          shades.push(p.shade ?? 1)
        }
        mesh.instanceMatrix.needsUpdate = true
        const colors = new Float32Array(perVariant * 3)
        mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
        this._species[kind].push({ mesh, colors, vigors, shades, turns, baseCount: perVariant })
        this.group.add(mesh)
      }
    }

    // seuls les blocs des arêtes : semées sur tous, les laminaires se diluaient hors du cadre
    const hosts = detailed ? rocks.filter((r) => RIDGES.some((k) => Math.hypot(r.x - k.x, r.z - k.z) < 32)) : []

    // Laminaires : deux plans de profondeur.
    // (Le PREMIER PLAN — grandes lames sombres montant du bas du cadre — a
    // été retiré à la demande de Romain : il masquait la bande de sable et
    // sa faune. Le tirage se redistribue sur les plans restants.)
    // - forêts sur les arêtes (52 %) et pieds épars (15 %) — le plan moyen ;
    // - ARRIÈRE-PLAN (33 %) : masses en silhouette dans le voile, au large.
    plant('laminaria', [7, 31, 73], detailed ? buildDigitataGeometry : buildLaminariaGeometry, laminariaCount, () => {
      const roll = rnd()
      const angle = rnd() * Math.PI * 2
      if (roll < 0.33) {
        const radius = 95 + Math.sqrt(rnd()) * 65
        return {
          x: Math.cos(angle) * radius, z: Math.sin(angle) * radius,
          scaleMul: 1.6 + rnd() * 0.8, shade: 0.9,
        }
      }
      if (roll < 0.85) {
        const ridge = RIDGES[Math.floor(rnd() * RIDGES.length)]
        const radius = Math.sqrt(rnd()) * 32
        // la laminaire s'accroche à la roche : quatre sur cinq se serrent autour d'un bloc
        if (hosts.length && radius < 28.6) return besideRock(hosts, angle, radius / 28.6)
        return { x: ridge.x + Math.cos(angle) * radius, z: ridge.z + Math.sin(angle) * radius }
      }
      const radius = 40 + Math.sqrt(rnd()) * 260
      return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius }
    }, [1.5, 3.2])

    // Fucus : serré CONTRE les blocs — la touffe de l'estran sur substrat dur.
    plant('fucus', [13, 41, 97], buildFucusGeometry, fucusCount, () => {
      const ridge = RIDGES[Math.floor(rnd() * RIDGES.length)]
      const radius = Math.sqrt(rnd()) * 16
      const angle = rnd() * Math.PI * 2
      return { x: ridge.x + Math.cos(angle) * radius, z: ridge.z + Math.sin(angle) * radius }
    }, [1.2, 2.4])

    // Zostère : herbiers en nappes sur les plaines de sable, loin des roches.
    // Nappes élargies (+35 %) et un liseré d'arrière-plan au large.
    plant('zostera', [19, 53, 101], buildZosteraGeometry, zosteraCount, () => {
      const angle = rnd() * Math.PI * 2
      if (rnd() < 0.15) {
        const radius = 100 + Math.sqrt(rnd()) * 55
        return {
          x: Math.cos(angle) * radius, z: Math.sin(angle) * radius,
          scaleMul: 1.4 + rnd() * 0.6, shade: 0.9,
        }
      }
      const m = MEADOWS[Math.floor(rnd() * MEADOWS.length)]
      // double tirage : les nappes ont un cœur dense et des bords diffus
      const radius = Math.sqrt(rnd() * rnd()) * m.radius * 1.35
      return { x: m.x + Math.cos(angle) * radius, z: m.z + Math.sin(angle) * radius }
    }, [1.3, 2.6])
  }

  /** Couche les laminaires dans le sens du courant, une fois le cap verrouillé. */
  alignToView(viewHeading) {
    if (!this._detailed) return
    const yaw = currentYaw(viewHeading)
    const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3()
    const quaternion = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    for (const { mesh, turns } of this._species.laminaria) {
      turns.forEach((turn, i) => {
        mesh.getMatrixAt(i, matrix)
        matrix.decompose(position, quaternion, scale)
        quaternion.setFromAxisAngle(up, yaw + (turn - 0.5) * LAMINARIA_SPREAD)
        mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale))
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  applyEcosystem(state) {
    const { biodiversity, turbidity, sediment, clarity } = state

    // Laminaire : eaux claires — jaunit (turbidité) puis disparaît (biodiversité).
    const lamAlive = clamp(biodiversity * 1.2, 0, 1)
    const lamStress = clamp(0.65 * (1 - lamAlive) + 0.5 * turbidity, 0, 1)
    this._tint('laminaria', lamAlive * 1.15, lamStress, (s) => [
      lerp(1.0, 0.55, s * s), lerp(1.0, 0.42, s * s), lerp(1.0, 0.22, s),
    ])

    // Fucus : la coriace — brunit avec le sédiment mais résiste plus longtemps.
    const fucusAlive = clamp(biodiversity * 1.45 + 0.08, 0, 1)
    const fucusStress = clamp(0.5 * (1 - fucusAlive) + 0.6 * sediment, 0, 1)
    this._tint('fucus', fucusAlive, fucusStress, (s) => [
      lerp(1.0, 0.62, s), lerp(1.0, 0.48, s), lerp(1.0, 0.30, s),
    ])

    // Zostère : la sentinelle — l'herbier recule dès que la lumière manque.
    const meadow = clamp(clarity * 1.25 - 0.12, 0, 1) * clamp(biodiversity * 1.35, 0, 1)
    const zosteraStress = clamp(1 - meadow, 0, 1)
    this._tint('zostera', meadow, zosteraStress, (s) => [
      lerp(1.0, 0.72, s), lerp(1.0, 0.55, s * s), lerp(1.0, 0.30, s),
    ])
  }

  _tint(kind, aliveRatio, stress, tintOf) {
    for (const { mesh, colors, vigors, shades, baseCount } of this._species[kind]) {
      mesh.count = Math.round(baseCount * clamp(aliveRatio, 0.03, 1))
      for (let i = 0; i < baseCount; i++) {
        const s = clamp(stress * (0.7 + 0.6 * vigors[i]), 0, 1)
        const t = tintOf(s)
        const shade = shades[i]
        colors[i * 3] = t[0] * shade
        colors[i * 3 + 1] = t[1] * shade
        colors[i * 3 + 2] = t[2] * shade
      }
      mesh.instanceColor.needsUpdate = true
    }
  }

  /** Les touffes de zostère d'origine s'effacent quand l'herbier détaillé (Seagrass) est affiché. */
  setZosteraVisible(visible) {
    for (const { mesh } of this._species.zostera) mesh.visible = visible
  }

  /** @param lightColor, ambientColor lumière filtrée par la colonne d'eau (Underwater) */
  update(elapsed, lightColor, ambientColor) {
    this._time.value = elapsed
    leafLight(this._light.value, lightColor, ambientColor, this.glow)
  }

  dispose() {
    for (const kind of Object.values(this._species)) {
      for (const { mesh } of kind) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}
