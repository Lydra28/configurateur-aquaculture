/**
 * Cadence du rendu : une image tous les N rafraîchissements de l'écran, N fixe,
 * pour viser ~60 images/s (demande de Romain, 03/12/2026).
 *
 * En roue libre sur un écran à 240 Hz, une image qui coûte ~13 ms tombe tantôt
 * sur 3 rafraîchissements, tantôt sur 4 : 46 % des images n'ont pas la durée
 * de la précédente et le mouvement saccade (mesuré). Avec N fixe, la durée ne
 * bouge plus tant que le rendu tient dans son créneau.
 *
 * La période de l'écran s'apprend en continu, sur les derniers écarts entre
 * deux appels : on en garde un quantile bas. Une mesure au démarrage se trompe
 * (pendant le chargement les appels sautent des rafraîchissements : 80 Hz lus
 * sur un écran à 240) ; un minimum absolu aussi (un seul écart parasite le
 * fausse pour de bon, et il ne suit pas un changement d'écran).
 *
 * Sans DOM : testable sous Node.
 */

const TARGET = 1000 / 60  // durée d'image visée (ms)
const SHORTEST = 2        // en deçà (500 Hz), un écart est une erreur d'horloge
const LONGEST = 50        // au-delà, onglet masqué ou blocage : ne dit rien de l'écran
const WINDOW = 60         // écarts gardés pour estimer la période

export class FramePacer {
  constructor() {
    this.period = TARGET   // période de l'écran (ms) ; 60 Hz supposés tant qu'on n'a rien vu de plus court
    this.interval = TARGET // durée d'une image rendue : multiple entier de la période
    this._lastTick = null
    this._lastRender = -Infinity
    this._deltas = []
  }

  /**
   * À appeler à chaque requestAnimationFrame avec son horodatage (ms).
   * @returns true si cette image doit être rendue
   */
  tick(now = performance.now()) {
    if (this._lastTick !== null) this._learn(now - this._lastTick)
    this._lastTick = now
    // tolérance : les horodatages gigotent autour du rafraîchissement, mais
    // jamais au point de confondre deux rafraîchissements voisins
    if (now - this._lastRender < this.interval - Math.min(this.period / 2, 1.5)) return false
    this._lastRender = now
    return true
  }

  /** Réestime la période de l'écran toutes les WINDOW mesures. */
  _learn(delta) {
    if (!(delta > SHORTEST && delta < LONGEST)) return
    this._deltas.push(delta)
    if (this._deltas.length < WINDOW) return
    // Quantile bas : quand on saute des rafraîchissements, la plupart des
    // écarts valent une période ; quelques écarts parasites n'y changent rien.
    this.period = this._deltas.sort((a, b) => a - b)[WINDOW >> 3]
    this._deltas.length = 0
    // Le plus grand multiple qui ne dépasse pas 60 images/s de plus d'un poil :
    // arrondir au plus proche ferait tomber un écran à 90 Hz à 45 images/s.
    this.interval = Math.max(1, Math.floor((TARGET + 0.5) / this.period)) * this.period
  }
}
