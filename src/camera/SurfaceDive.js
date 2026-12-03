/**
 * La plongée du parcours : au début on regarde la mer depuis la surface (la
 * ligne d'eau est tout en bas de l'écran), puis le regard descend jusqu'au
 * cadrage du décor, 1/3 émergé et 2/3 immergés (demande de Romain, 03/12/2026).
 *
 * Les caméras ne bougent pas : c'est l'image composée qui glisse vers le haut
 * (render/WaterlineSplit.js). Cages, kelp et faune restent donc placés comme
 * dans le décor validé.
 *
 * Sans DOM ni three : testable sous Node.
 */

/** Part d'écran dont la ligne d'eau descend quand on est « en surface ». */
export const DIVE_LIFT = 0.5

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export class SurfaceDive {
  /** @param duration durée de la descente, en secondes */
  constructor({ duration = 3.2 } = {}) {
    this.duration = duration
    this.value = 0 // 1 = en surface, 0 = cadrage du décor
    this._from = 0
    this._to = 0
    this._progress = 1
  }

  /** @param surface 1 = en surface, 0 = sous l'eau ; `instant` : sans transition */
  go(surface, { instant = false } = {}) {
    const target = surface ? 1 : 0
    if (target === this._to && !instant) return
    this._from = this.value
    this._to = target
    this._progress = instant ? 1 : 0
    if (instant) this.value = target
  }

  /** Avance la transition ; renvoie la valeur courante. */
  update(dt) {
    if (this._progress >= 1) return this.value
    this._progress = Math.min(1, this._progress + dt / this.duration)
    // à l'arrivée, la valeur exacte : l'interpolation peut laisser un reliquat flottant
    this.value = this._progress >= 1 ? this._to : this._from + (this._to - this._from) * easeInOut(this._progress)
    return this.value
  }
}
