import { projectCriteria, impactTier } from '../state/scenario.js'
import { ICONS } from './icons.js'
import { gaugeMarkup, paintGauge } from './gauge.js'
import { odometer } from './odometer.js'
import { stackUnder } from './resultLayout.js'

/**
 * Panneau impact : pill replié en F (bas droite), déplié en G (colonne de
 * gauche). DOM construit une fois : les barres GLISSENT, rien n'est
 * reconstruit, condition des animations demandées.
 */

/** Gabarit du panneau : en-tête pliable, score, jauge et détail. */
function impactMarkup() {
  return `
    <button type="button" class="impact-header" aria-expanded="false">
      <span class="impact-header-left">
        <span class="impact-chevron">${ICONS.chevron}</span>
        <span class="cfg-overline">Impact estimé sur l'écosystème</span>
      </span>
      <span class="impact-mini-score"><span class="odo" data-mini-score>—</span><small>/100</small></span>
    </button>
    <div class="impact-body">
      <div class="impact-score-row">
        <span class="impact-score"><span class="odo" data-score>—</span><small>/100</small></span>
        <span class="impact-tier" data-tier></span>
      </div>
      ${gaugeMarkup('impact-gauge')}
      <div class="impact-scale"><span>0</span><span>30</span><span>60</span><span>100</span></div>
      <div class="impact-detail-header">
        <span class="cfg-overline">Détail de la notation</span>
        <span class="right">pondéré sur 100</span>
      </div>
      <div data-criteria>
        ${projectCriteria({}).map((criterion) => `
          <div class="impact-line" data-criterion="${criterion.key}">
            <div class="impact-line-row">
              <span>${criterion.label}</span>
              <span class="value">0/${criterion.max}</span>
            </div>
            <div class="impact-line-track">
              <div class="impact-line-fill" style="width:0%"></div>
            </div>
          </div>`).join('')}
      </div>
    </div>`
}

/** Valeur et barre d'un critère. */
function paintCriterion(line, criterion) {
  line.querySelector('.value').textContent = `${criterion.value}/${criterion.max}`
  const share = (criterion.value / criterion.max) * 100
  const fill = line.querySelector('.impact-line-fill')
  fill.style.width = `${share}%`
  // le dégradé d'eau couvre toute la piste : une barre courte reste bleue,
  // une barre pleine finit dans le vert du palier « Dégradé »
  fill.style.backgroundSize = share > 0 ? `${(10000 / share).toFixed(1)}% 100%` : ''
}

/** Rendu du panneau : score, palier, jauge et détail des critères ; garde
    les valeurs précédentes pour allumer la ligne qui vient de changer. */
function impactRenderer(impact) {
  const scoreBox = impact.querySelector('[data-score]')
  const miniBox = impact.querySelector('[data-mini-score]')
  const gauge = impact.querySelector('.impact-gauge')
  const criteriaLines = new Map([...impact.querySelectorAll('[data-criterion]')]
    .map((line) => [line.dataset.criterion, line]))
  const previousCriteria = new Map(projectCriteria({}).map((c) => [c.key, c.value]))
  const hotTimers = new Map()

  return function render(choices, score, done) {
    // score en odomètre (— tant qu'aucun choix)
    odometer(scoreBox, done ? score : null)
    odometer(miniBox, done ? score : null)
    // Le score ne compte que les choix faits : le niveau s'affiche dès le
    // premier.
    impact.querySelector('[data-tier]').textContent = done ? impactTier(score) : ''

    paintGauge(gauge, done ? score : null)

    // détail : mise à jour EN PLACE — la barre glisse, la ligne modifiée
    // s'illumine brièvement (highlight demandé)
    for (const criterion of projectCriteria(choices)) {
      const line = criteriaLines.get(criterion.key)
      paintCriterion(line, criterion)
      if (previousCriteria.get(criterion.key) !== criterion.value) {
        line.classList.add('is-hot')
        clearTimeout(hotTimers.get(criterion.key))
        hotTimers.set(criterion.key, setTimeout(() => line.classList.remove('is-hot'), 1500))
      }
      previousCriteria.set(criterion.key, criterion.value)
    }
  }
}

export function mountImpactPanel() {
  const impact = document.createElement('aside')
  impact.id = 'impact-panel'
  impact.className = 'cfg-surface is-collapsed'
  impact.innerHTML = impactMarkup()
  document.body.appendChild(impact)
  // écran G : le récap se pose juste sous ce panneau (colonne de gauche)
  stackUnder(impact)

  const header = impact.querySelector('.impact-header')
  const setCollapsed = (collapsed) => {
    impact.classList.toggle('is-collapsed', collapsed)
    header.setAttribute('aria-expanded', String(!collapsed))
  }
  header.addEventListener('click', () => setCollapsed(!impact.classList.contains('is-collapsed')))

  return { setCollapsed, render: impactRenderer(impact) }
}
