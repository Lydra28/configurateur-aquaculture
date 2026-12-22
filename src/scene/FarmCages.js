import * as THREE from 'three'
import { DEG, clamp, lerp } from '../core/math.js'
import { trialMaterial } from '../render/PbrTrial.js'
import { buildCageDetail, cageDetailMaterials, ROPE_COLOR } from './CageDetail.js'
import { buildSkirt, fitSkirt, netMaterial, poseSkirt, skirtFrame, veilMaterial } from './CageNet.js'

/**
 * Cages aquacoles semi-immergées — d'après les références « filet 1/3/4/5 » :
 * cage circulaire type norvégien. Collerette flottante à double tube noir,
 * montants et main courante, bouées ; sous l'eau, jupe de filet cylindrique
 * (voile + cordages verticaux + cerclages) fermée par un cône lesté.
 *
 * SEMI-IMMERGÉE = à cheval sur la ligne d'eau du composite. Or les deux
 * bandes de l'écran sont rendues par DEUX caméras aux fov très différents
 * (above 30°, below 66°) : un même objet ne peut pas traverser la ligne.
 * Chaque cage est donc coupée en deux moitiés indépendantes, accordées :
 * - la MOITIÉ ÉMERGÉE (collerette) vit dans le monde de la caméra above,
 *   posée sur la houle réelle (ocean.sampleHeight), sur un cap et une
 *   largeur CORRIGÉS du ratio de perspective entre les deux caméras, pour
 *   tomber exactement au-dessus de sa jupe à l'écran ;
 * - la MOITIÉ IMMERGÉE (jupe) vit dans le monde de la caméra below : son
 *   sommet dépasse légèrement le haut du cadre immergé, la découpe à la
 *   ligne ondulante est donc faite par le compositeur lui-même.
 * Chaque moitié n'est visible que dans sa passe (masquage dans main.js,
 * comme underwater.group).
 *
 * 3 cages (saumons / truites / esturgeons — peuplées dans les passes
 * suivantes), placées PAR RAPPORT AU REGARD comme la vie fixe : angles
 * résolus une fois le cap verrouillé (alignToView). En fonction des futures
 * variables du configurateur, chaque cage peut être absente : setPresence().
 */

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// { da: angle relatif au regard (rad), d: distance (m), radius: rayon (m) }
// Alignées sur la MOITIÉ DROITE du cadre (retour Romain) : le panneau du
// configurateur occupe la gauche de l'écran, les cages restent dégagées.
// La taille À L'ÉCRAN dépend de la profondeur PERPENDICULAIRE d·cos(da),
// pas de la distance radiale : une cage excentrée à distance égale paraît
// plus grosse (retour Romain : « le filet de droite est trop large »). Les
// distances sont donc choisies pour des profondeurs comparables
// (d·cos(da) ≈ 58/65/62 m) — tailles écran homogènes.
// Angles choisis pour un espacement égal À L'ÉCRAN (x écran ∝ tan(da),
// pas ∝ da : des angles équidistants donnaient des écarts inégaux).
const CAGE_SLOTS = [
  { da: 0.10, d: 58, radius: 9.0, buoy: 0xd8a018 },
  { da: 0.545, d: 76, radius: 10.0, buoy: 0xa03020 },
  { da: 0.836, d: 92, radius: 8.5, buoy: 0xd8a018 },
]

export class FarmCages {
  /** @param netted filet maillé et redressé ; false = la jupe d'avant (voir CageNet). */
  constructor({ netted = true } = {}) {
    this._netted = netted
    /** Moitiés émergées — rendues UNIQUEMENT dans la passe above. */
    this.above = new THREE.Group()
    /** Moitiés immergées — rendues UNIQUEMENT dans la passe below. */
    this.below = new THREE.Group()
    this._rnd = seededRandom(20260922)
    this._cages = []
    this._aligned = false
    this._presence = [true, true, true]

    // Essai PBR (?pbr) : tube plastique mouillé (lisse, non métallique), rambarde en acier.
    const structMat = trialMaterial({ color: 0x15181b }, { roughness: 0.22, metalness: 0 })
    const railMat = trialMaterial({ color: 0x2a2f33 }, { roughness: 0.3, metalness: 0.85 })
    const netVeilMat = netted ? netMaterial() : veilMaterial()
    /** Réglages de la maille (panneau de debug) ; absents sur la jupe d'avant. */
    this.netUniforms = netVeilMat.userData.uniforms ?? null
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0x8fa8b2 })
    const detailMats = cageDetailMaterials()
    this._mats = [structMat, railMat, netVeilMat, ropeMat, ...Object.values(detailMats)]
    this._detail = true
    this._ropes = detailMats.ropes
    /** Ce que l'océan reflète : collerettes (x, z, rayon, présence) et feux. Lu par Ocean. */
    this.reflection = {
      cages: CAGE_SLOTS.map(() => new THREE.Vector4()),
      lampPos: CAGE_SLOTS.map(() => new THREE.Vector3()),
      lampColor: CAGE_SLOTS.map(() => new THREE.Color(0, 0, 0)),
    }

    for (let c = 0; c < CAGE_SLOTS.length; c++) {
      const slot = CAGE_SLOTS[c]
      const R = slot.radius

      /* ---- moitié émergée : collerette double tube + montants + bouées -- */
      const top = new THREE.Group()
      const torusOut = new THREE.Mesh(
        new THREE.TorusGeometry(R, 0.34, 8, 48), structMat)
      torusOut.rotation.x = Math.PI / 2
      const torusIn = new THREE.Mesh(
        new THREE.TorusGeometry(R * 0.86, 0.30, 8, 48), structMat)
      torusIn.rotation.x = Math.PI / 2
      torusIn.position.y = 0.1
      const rail = new THREE.Mesh(
        new THREE.TorusGeometry(R * 0.93, 0.10, 6, 48), railMat)
      rail.rotation.x = Math.PI / 2
      rail.position.y = 1.35
      top.add(torusOut, torusIn, rail)
      const postGeometry = new THREE.BoxGeometry(0.16, 1.35, 0.16)
      for (let p = 0; p < 20; p++) {
        const a = (p / 20) * Math.PI * 2
        const post = new THREE.Mesh(postGeometry, structMat)
        post.position.set(Math.cos(a) * R * 0.93, 0.68, Math.sin(a) * R * 0.93)
        top.add(post)
      }
      const buoyMat = trialMaterial({ color: slot.buoy }, { roughness: 0.28, metalness: 0 })
      for (let b = 0; b < 2; b++) {
        const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), buoyMat)
        const a = b * Math.PI + 0.7
        buoy.position.set(Math.cos(a) * (R + 1.1), 0.15, Math.sin(a) * (R + 1.1))
        top.add(buoy)
      }
      // détail d'après photos (supports, caillebotis, filets, feu) — groupe à part, débrayable
      const detail = buildCageDetail(R, c, detailMats)
      top.add(detail.group)
      this.above.add(top)

      /* ---- moitié immergée : filet cerclé et lesté, dans CageNet -- */
      // Les hauteurs sont EN UNITÉS DU COLLAGE : le monde immergé est étiré
      // verticalement par le compositeur, la jupe est dimensionnée à l'écran
      // (fraction de bande) dans alignToView, pas en mètres physiques.
      const skirt = buildSkirt(R, { netMat: netVeilMat, ropeMat, structMat }, netted)
      this.below.add(skirt.group)

      this._cages.push({ slot, top, skirt, frame: null, detail, phase: this._rnd() * 6.28 })
    }
  }

  /**
   * Résolution des positions une fois le cap verrouillé (comme FixedLife).
   * C'est ici que se fait l'ACCORD entre les deux caméras : cap corrigé et
   * largeur corrigée pour la moitié émergée, sommet de jupe calé sur le haut
   * du cadre immergé pour la moitié immergée.
   */
  alignToView(viewHeading, belowCam, aboveCam) {
    const va = Math.atan2(-Math.cos(viewHeading), -Math.sin(viewHeading))
    // demi-tangentes horizontales des deux caméras : le ratio dit de combien
    // un même angle « glisse » d'une bande à l'autre
    const kBelow = Math.tan(belowCam.fov * DEG * 0.5) * belowCam.aspect
    const kAbove = Math.tan(aboveCam.fov * DEG * 0.5) * aboveCam.aspect
    const shift = kAbove / kBelow

    this._cages.forEach((cage, i) => {
      const { da, d } = cage.slot
      // moitié immergée : sur le cap vrai
      cage.frame = skirtFrame(cage.slot, va, belowCam, shift, this._netted)
      fitSkirt(cage.skirt, cage.frame)
      poseSkirt(cage.skirt.group, cage.frame)

      // moitié émergée : cap corrigé (même x écran que la jupe) + largeur
      // corrigée du ratio de perspective
      const tanA = Math.tan(da)
      const daAbove = Math.atan(tanA * shift)
      const aa = va + daAbove
      cage.top.position.set(Math.cos(aa) * d, 0, Math.sin(aa) * d)
      cage.top.scale.set(shift, 1, shift)
      cage.top.userData.baseX = Math.cos(aa) * d
      cage.top.userData.baseZ = Math.sin(aa) * d
    })
    this._aligned = true
  }

  /** Bob de houle réelle pour les collerettes ; la jupe reste stable. Feux allumés quand le soleil baisse. */
  update(dt, elapsed, ocean, sunElevation = 90) {
    if (!this._aligned) return
    // Feux éteints tant que le soleil est levé, pleins feux au crépuscule.
    const night = this._detail ? clamp((7 - sunElevation) / 9, 0, 1) : 0
    this._ropes.color.setHex(ROPE_COLOR).multiplyScalar(lerp(0.1, 1, clamp((sunElevation + 4) / 14, 0, 1)))
    this._cages.forEach((cage, i) => {
      const { baseX, baseZ } = cage.top.userData
      // suit EXACTEMENT la houle rendue : la surface visible au pied de la
      // collerette est ce même sampleHeight
      const h = ocean.sampleHeight(baseX, baseZ, elapsed)
      cage.top.position.y = h
      cage.top.rotation.z = Math.sin(elapsed * 0.5 + cage.phase) * 0.012
      cage.top.rotation.x = Math.cos(elapsed * 0.4 + cage.phase) * 0.012

      const lit = cage.top.visible ? night * (0.7 + 0.3 * Math.sin(elapsed * 1.6 + i * 2.1)) : 0
      const [r, g, b] = cage.detail.lampColor
      cage.detail.lamp.material.color.setRGB(0.05 + r * lit, 0.05 + g * lit, 0.05 + b * lit)
      this.reflection.lampColor[i].setRGB(r * lit, g * lit, b * lit)
      cage.detail.lamp.getWorldPosition(this.reflection.lampPos[i])
      this.reflection.cages[i].set(cage.top.position.x, cage.top.position.z,
        cage.slot.radius * cage.top.scale.x, cage.top.visible ? 1 : 0)
    })
  }

  /** Affiche ou masque le détail ajouté d'après photos (la collerette validée reste). */
  setDetail(on) {
    this._detail = on
    for (const cage of this._cages) cage.detail.group.visible = on
  }

  /**
   * Présence par cage (futures variables du configurateur) : les 3 ne seront
   * probablement pas là en même temps — mais pour les créneaux de validation,
   * les 3 sont affichées.
   */
  setPresence(flags) {
    this._presence = flags
    this._cages.forEach((cage, i) => {
      cage.top.visible = !!flags[i]
      cage.skirt.group.visible = !!flags[i]
    })
  }

  /**
   * Repères des jupes pour les modules de peuplement (CagedFish, FarmWaste) :
   * voir `skirtFrame` — null tant que le cap n'est pas résolu.
   */
  getSkirtFrames() {
    if (!this._aligned) return null
    for (const cage of this._cages) cage.frame.present = cage.skirt.group.visible
    return this._cages.map((cage) => cage.frame)
  }

  /** Même contrat que la famille — inactif pour l'instant (pas de récit). */
  applyEcosystem(state) {}

  dispose() {
    for (const m of this._mats) m.dispose()
    this.above.traverse((o) => o.geometry?.dispose())
    this.below.traverse((o) => o.geometry?.dispose())
  }
}
