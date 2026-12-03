import { DEFAULT_TIMELINE } from './ecosystem.js'

/**
 * Moments de la journée proposés au visiteur (sélecteur en haut à droite).
 *
 * Ce ne sont que des valeurs de `timeline.timeOfDay` : le ciel, l'eau, les
 * feux des cages et la lumière du fond en découlent déjà. « Journée » est le
 * décor d'arrivée. Le matin et le soir du modèle sont symétriques ; pour que
 * le matin se lise autrement, il est pris plus tard, soleil déjà sorti du
 * cadre par le haut.
 */
export const MOMENTS = {
  matin: { label: 'Matin', timeOfDay: 0.35 },
  journee: { label: 'Journée', timeOfDay: DEFAULT_TIMELINE.timeOfDay },
  // 0.715 place le soleil à ~7°, la hauteur du coucher des images de référence
  soir: { label: 'Soir', timeOfDay: 0.715 },
  nuit: { label: 'Nuit', timeOfDay: 0.81 },
}

const wrap = (t) => ((t % 1) + 1) % 1

/** Plus court trajet sur le cadran (la journée boucle) : résultat dans ]-0.5, 0.5]. */
export function shortestTurn(from, to) {
  const delta = wrap(to - from)
  return delta > 0.5 ? delta - 1 : delta
}

/** Clé du moment correspondant à cette heure, ou null entre deux moments. */
export function momentAt(timeOfDay) {
  for (const [key, moment] of Object.entries(MOMENTS)) {
    if (Math.abs(shortestTurn(timeOfDay, moment.timeOfDay)) < 0.004) return key
  }
  return null
}

/**
 * Conduit l'heure d'un moment à l'autre : le soleil monte ou descend sous les
 * yeux au lieu de sauter. Une seule écriture par image dans le store.
 */
export class DayDirector {
  constructor(store, { duration = 1.8 } = {}) {
    this.store = store
    this.duration = duration
    this.onChange = null
    this._move = null
  }

  /** Moment visé pendant un trajet, sinon celui où l'on se trouve (ou null). */
  get moment() {
    return this._move?.key ?? momentAt(this.store.timeline.timeOfDay)
  }

  go(key, { instant = false } = {}) {
    const moment = MOMENTS[key]
    if (!moment) return
    const from = this.store.timeline.timeOfDay
    this._move = { key, from, turn: shortestTurn(from, moment.timeOfDay), progress: 0, written: from }
    this.onChange?.(key)
    if (instant || this.duration <= 0) this.update(Infinity)
  }

  update(dt) {
    const move = this._move
    if (!move) return
    // L'heure a été changée ailleurs pendant le trajet (curseur du panneau
    // debug) : c'est elle qui gagne, on ne l'écrase pas à l'image suivante.
    if (this.store.timeline.timeOfDay !== move.written) {
      this._move = null
      this.onChange?.(this.moment)
      return
    }
    move.progress = Math.min(1, move.progress + dt / this.duration)
    const p = move.progress
    const eased = p * p * (3 - 2 * p)
    // À l'arrivée, la valeur exacte du moment : pas d'écart d'arrondi qui
    // laisserait le sélecteur sans bouton actif.
    const timeOfDay = p >= 1 ? MOMENTS[move.key].timeOfDay : wrap(move.from + move.turn * eased)
    move.written = timeOfDay
    if (p >= 1) this._move = null
    this.store.setTimeline({ timeOfDay })
  }
}
