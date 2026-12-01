import './guide.css'
import { GUIDE_LAST, guideKey, canAdvance, countDecisions, progressLabel } from '../state/journey.js'

/**
 * Configurateur GUIDÉ (étape F du parcours) : une rubrique à la fois, avec
 * un niveau d'étapes « 1/5 » (décision Romain du 2026-12-01 : le visiteur
 * n'est pas un expert). Greffé sur le panneau de configurator.js sans le
 * reconstruire : on masque les rubriques inactives et on ajoute la
 * progression et la navigation.
 *
 * Le score continue de bouger à chaque choix ; le panneau impact dit
 * combien de décisions il compte, car il ne note que les choix faits.
 */
export function mountGuide({ onFinish }) {
  const panel = document.getElementById('cfg-panel')
  const scenario = window.NEMO.scenario
  document.body.classList.add('guide-on')

  const sectionFor = (key) => key === 'depart'
    ? panel.querySelector('section[data-guide="depart"]')
    : panel.querySelector(`section[data-component="${key}"]`)

  const progress = document.createElement('div')
  progress.className = 'guide-progress'
  progress.innerHTML = `
    <span class="guide-progress-label" aria-live="polite"></span>
    <span class="guide-progress-bar">${'<span></span>'.repeat(GUIDE_LAST)}</span>`
  panel.prepend(progress)

  const nav = document.createElement('div')
  nav.className = 'guide-nav'
  nav.innerHTML = `
    <button type="button" class="cfg-button secondary" data-guide-action="previous">← Précédent</button>
    <p class="guide-hint" id="guide-hint">Choisissez une réponse pour continuer.</p>
    <button type="button" class="cfg-button primary" data-guide-action="next" aria-describedby="guide-hint"></button>`
  panel.appendChild(nav)

  const count = document.createElement('span')
  count.className = 'guide-count'
  // sous le titre du panneau impact : sur la même ligne, il écrasait le titre
  document.querySelector('#impact-panel .impact-header .cfg-overline')?.appendChild(count)

  const previous = nav.querySelector('[data-guide-action="previous"]')
  const next = nav.querySelector('[data-guide-action="next"]')
  const hint = nav.querySelector('.guide-hint')
  let index = 0

  function nextLabel() {
    if (index === GUIDE_LAST) return 'Voir le résultat →'
    if (index > 0) return 'Suivant →'
    return panel.querySelector('.cfg-card.is-selected') ? 'Continuer avec cette ferme →' : 'Choisir moi-même →'
  }

  function update() {
    const choices = scenario.choices
    const active = sectionFor(guideKey(index))
    panel.dataset.guideStep = String(index)
    panel.querySelectorAll('section').forEach((section) =>
      section.classList.toggle('is-guide-active', section === active))

    progress.querySelector('.guide-progress-label').textContent =
      index === 0 ? 'Avant de commencer' : `Décision ${progressLabel(index)}`
    progress.querySelectorAll('.guide-progress-bar span').forEach((segment, i) =>
      segment.classList.toggle('is-done', i < index))

    previous.hidden = index === 0
    next.textContent = nextLabel()
    const blocked = !canAdvance(index, choices)
    next.disabled = blocked
    hint.hidden = !blocked

    const decided = countDecisions(choices)
    count.textContent = decided > 0 && decided < GUIDE_LAST ? `${decided} choix sur ${GUIDE_LAST}` : ''
  }

  function goTo(target) {
    index = Math.max(0, Math.min(GUIDE_LAST, target))
    update()
    panel.scrollTop = 0
    // au clavier comme au lecteur d'écran, on repart de la nouvelle question
    const question = sectionFor(guideKey(index))?.querySelector('.cfg-question')
    question?.setAttribute('tabindex', '-1')
    question?.focus({ preventScroll: true })
  }

  nav.addEventListener('click', (event) => {
    const action = event.target.closest('[data-guide-action]')?.dataset.guideAction
    if (action === 'previous') goTo(index - 1)
    if (action === 'next' && !next.disabled) {
      if (index === GUIDE_LAST) onFinish()
      else goTo(index + 1)
    }
  })
  // après le gestionnaire de configurator.js (inscrit avant) : l'état est à jour
  panel.addEventListener('click', update)

  update()
  return { goTo, update, get index() { return index } }
}
