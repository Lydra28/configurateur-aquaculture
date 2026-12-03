import { impactTier } from '../state/scenario.js'

/**
 * Jauge d'impact en trois paliers, coupée à 30 et 60 comme les niveaux du
 * barème (impactTier). Chaque palier prend la couleur réelle de l'eau à ce
 * niveau (cadrage interface du 2026-12-02, theme.css) ; le palier atteint
 * s'allume, un repère d'écume marque le score exact.
 * Partagée par le panneau d'impact et les cartes des fermes réelles.
 */

const TIERS = ['Préservé', 'Fragile', 'Dégradé']

/** Gabarit de la jauge ; `className` la classe du conteneur. */
export function gaugeMarkup(className) {
  return `
    <span class="tier-gauge ${className}" aria-hidden="true">
      <span data-tier="0"></span><span data-tier="1"></span><span data-tier="2"></span>
      <i class="tier-gauge-marker"></i>
    </span>`
}

/** Allume le palier du score et place le repère ; score null = aucun choix. */
export function paintGauge(root, score) {
  const current = score === null ? -1 : TIERS.indexOf(impactTier(score))
  root.querySelectorAll('[data-tier]').forEach((segment) => {
    segment.classList.toggle('is-current', Number(segment.dataset.tier) === current)
  })
  const marker = root.querySelector('.tier-gauge-marker')
  marker.hidden = score === null
  if (score !== null) marker.style.left = `${Math.max(0, Math.min(100, score))}%`
}
