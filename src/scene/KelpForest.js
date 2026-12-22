import * as THREE from 'three'
import { clamp, lerp, seededRandom, viewAngleOf } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { currentYaw } from './swayMaterial.js'
import { KELP_HEIGHT as HEIGHT, buildKelpPlant } from './kelpPlant.js'
import { buildClassicKelp } from './kelpClassic.js'
import { createKelpMaterial } from './kelpMaterial.js'
import { KELP_SLOTS as SLOTS } from './kelpSlots.js'

/**
 * Forêt de kelp géant (références fournies par Romain le 25/11/2026 : forêts
 * de Macrocystis vues en plongée — colonnes montant du fond à la surface,
 * lames dorées en rétro-éclairage, panache au sommet).
 *
 * Un plant = UNE géométrie fusionnée (`kelpPlant.js` : brins torsadés,
 * flotteurs, lames portées par le courant, refait le 22/12/2026), trois
 * variantes instanciées. Matière et mouvement : `kelpMaterial.js`. L'ancien
 * plant reste dans `kelpClassic.js` (`?kelp=1`).
 *
 * Mouvement (vertex shader, aucun coût CPU), refait le 01/12/2026 d'après
 * quatre vidéos fournies par Romain : toutes les colonnes PENCHENT du même
 * côté, celui du courant, et se balancent ensemble, lentement et peu — la
 * houle partagée de `swayMaterial.js`, qui remonte le stipe avec un léger
 * retard. Les lames traînent sous le courant, suivent la houle en retard et
 * frémissent à peine. (Avant : chaque colonne avait sa phase et sa direction,
 * avec jusqu'à 4 m de débattement — la forêt s'agitait en désordre.)
 *
 * Cadrage : les colonnes sont plantées PAR RAPPORT AU REGARD (comme les
 * poissons garantis), surtout dans la moitié gauche et au lointain — la
 * moitié droite est réservée aux cages. Fines, elles ne masquent pas la
 * bande de sable (le premier plan de laminaires avait été retiré pour ça).
 *
 * Récit (applyEcosystem) : le kelp vit de lumière. Eau chargée ou vivant en
 * recul : les colonnes brunissent, perdent leur lueur, puis se raréfient
 * (il en reste toujours quelques-unes, ternes — un milieu mort n'est pas vide).
 */

export class KelpForest {
  /**
   * @param current uniform partagé `{ value: Vector2 }` : sens du courant dans le monde
   * @param version 2 = le kelp actuel ; 1 = celui du 03/12/2026 ; 0 = celui d'avant (pour comparer)
   */
  constructor({ current = { value: new THREE.Vector2(1, 0) }, version = 2 } = {}) {
    this.group = new THREE.Group()
    this._real = version >= 2
    this.uniforms = {
      uTime: { value: 0 },
      uCurrent: current,
      uKelpSway: { value: 1 }, // réglage debug ; 0 = colonnes figées
      uKelpLean: { value: 1 }, // réglage debug ; 0 = plus de pente permanente (la houle pousse encore)
      uKelpLight: { value: new THREE.Color() },
      // Matière des lames (03/12/2026, références « kelp-mouvement-reel-lames ») :
      // 0 = l'aplat d'avant, 1 = bords, plis, contre-jour (nervure : `?kelp=1` seulement).
      uKelpDetail: { value: version >= 1 ? 1 : 0 },
      uKelpReal: { value: version >= 2 ? 1 : 0 },
      uKelpSun: { value: new THREE.Vector3(0, 1, 0) }, // soleil vu depuis le fond
    }
    this.glow = 0.55 // réglage debug : lueur des lames en rétro-éclairage
    this._vigor = 1
    this._alive = 1
    this._placed = false
    this._rnd = seededRandom(20261125)

    const material = createKelpMaterial(this.uniforms)

    this._pops = [101, 211, 307].map((seed, v) => {
      const slots = SLOTS.filter((_, i) => i % 3 === v)
      const mesh = new THREE.InstancedMesh(this._real ? buildKelpPlant(seed) : buildClassicKelp(seed, version >= 1), material, slots.length)
      mesh.frustumCulled = false
      mesh.count = 0 // rien avant le placement par rapport au regard
      const colors = new Float32Array(slots.length * 3)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      return { mesh, slots, colors }
    })
  }

  applyEcosystem(state) {
    const { biodiversity, clarity } = state
    // Lumière ET vivant comptent, mais leur produit brut était trop sévère :
    // une seule variable (20 points) rasait 44 % de la forêt. L'exposant
    // ramène ce recul à ~20 %, et laisse le pire scénario presque nu.
    this._alive = Math.pow(clamp(clarity * 1.2 - 0.1, 0, 1) * clamp(biodiversity * 1.3, 0, 1), 0.6)
    this._vigor = clamp(0.25 + 0.75 * this._alive, 0, 1)
    this._tint()
  }

  _tint() {
    const stress = 1 - this._vigor
    for (const { mesh, slots, colors } of this._pops) {
      // Marge de 5 % seulement : la forêt est pleine à l'état d'arrivée du
      // décor (alive ≈ 0,95) et recule dès la première variable choisie.
      if (this._placed) mesh.count = Math.round(slots.length * clamp(this._alive * 1.05, 0.12, 1))
      slots.forEach((slot, i) => {
        const shade = slot.far ? 0.85 : 1
        colors[i * 3] = lerp(1.0, 0.62, stress) * shade
        colors[i * 3 + 1] = lerp(1.0, 0.46, stress) * shade
        colors[i * 3 + 2] = lerp(1.0, 0.30, stress) * shade
      })
      mesh.instanceColor.needsUpdate = true
    }
  }

  /** Plante les colonnes une fois le cap verrouillé (même repère que les cages). */
  alignToView(viewHeading) {
    const viewAngle = viewAngleOf(viewHeading)
    const dummy = new THREE.Object3D()
    for (const { mesh, slots } of this._pops) {
      slots.forEach((slot, i) => {
        const a = viewAngle + slot.da
        const x = Math.cos(a) * slot.r, z = Math.sin(a) * slot.r
        const foot = FLOOR_Y + floorHeight(x, z) - 0.3
        // Marge sous la surface : le panache et l'ondulation montent encore de ~3 m.
        const top = -5 - this._rnd() * 7
        dummy.position.set(x, foot, z)
        // Au bord du cadre, la perspective grand-angle étire tout en largeur
        // (×1,85 à 1 rad) : la colonne y est amincie d'autant, sinon ses
        // lames s'étalent à plat.
        const height = (top - foot) / HEIGHT
        const slim = Math.max(0.5, Math.cos(slot.da))
        dummy.scale.set(height * slim, height, height * slim)
        // le plant actuel est dissymétrique : ses lames filent dans le courant (+x local)
        const turn = this._rnd()
        dummy.rotation.y = this._real ? currentYaw(viewHeading) + (turn - 0.5) * 1.2 : turn * Math.PI * 2
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
    this._placed = true
    this._tint()
  }

  /**
   * @param lightColor, ambientColor lumière filtrée par la colonne d'eau (Underwater)
   * @param sunApparent direction apparente du soleil sous l'eau (WaterVolume)
   */
  update(elapsed, lightColor, ambientColor, sunApparent) {
    this.uniforms.uTime.value = elapsed
    if (sunApparent) this.uniforms.uKelpSun.value.copy(sunApparent)
    this.uniforms.uKelpLight.value.copy(ambientColor).lerp(lightColor, 0.5)
      .multiplyScalar(this.glow * this._vigor)
  }

  dispose() {
    for (const { mesh } of this._pops) { mesh.geometry.dispose(); mesh.dispose() }
    this._pops[0].mesh.material.dispose()
  }
}
