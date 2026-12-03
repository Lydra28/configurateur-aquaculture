import './recap.css'
import { decisionPoints, scoreRange } from '../state/recap.js'
import { impactTier } from '../state/scenario.js'
import { SECTIONS } from './configurator.js'

/**
 * Récap de l'écran G (décision Romain du 2026-12-01 : « un récap rapide
 * des choix qui ont été décidés ») : la place de la ferme entre la
 * meilleure et la pire possibles, puis ses choix du plus lourd au plus
 * léger. Repliable : G reste une vue épurée de l'océan.
 */

const labelOf = (key, option) => {
  const section = SECTIONS.find((s) => s.key === key)
  return {
    topic: section?.pill ?? key,
    choice: section?.options.find((o) => o.id === option)?.label ?? option,
  }
}

const TEMPLATE = `
  <button type="button" class="recap-header" aria-expanded="false" aria-controls="recap-body">
    <span>Ce qui fait votre score</span>
    <svg class="recap-chevron" aria-hidden="true" width="13" height="8" viewBox="0 0 12.7 7.06" fill="none"><path d="M0.35 0.35L6.35 6.35L12.35 0.35" stroke="white" stroke-opacity="0.6"/></svg>
  </button>
  <div class="recap-body" id="recap-body">
    <div class="recap-range">
      <div class="recap-track"><span class="recap-marker"></span></div>
      <div class="recap-ends">
        <span data-min></span>
        <span data-max></span>
      </div>
    </div>
    <ol class="recap-lines"></ol>
  </div>`

function buildBox() {
  const box = document.createElement('aside')
  box.id = 'recap'
  // replié à l'arrivée : l'impact déplié au-dessus porte la lecture (cadrage interface, lot 3)
  box.className = 'cfg-surface is-collapsed'
  box.setAttribute('aria-label', 'Récapitulatif de votre ferme')
  box.innerHTML = TEMPLATE
  document.body.appendChild(box)
  const header = box.querySelector('.recap-header')
  header.addEventListener('click', () => {
    const open = box.classList.toggle('is-collapsed') === false
    header.setAttribute('aria-expanded', String(open))
  })
  return box
}

/** Place la ferme sur la barre : 0 % = la meilleure possible, 100 % = la pire. */
function renderRange(box, score) {
  const { min, max } = scoreRange()
  box.querySelector('[data-min]').textContent = `${min} · la meilleure ferme possible`
  box.querySelector('[data-max]').textContent = `${max} · la pire`
  const position = ((score - min) / (max - min)) * 100
  const marker = box.querySelector('.recap-marker')
  marker.style.left = `${position}%`
  marker.textContent = `Votre ferme · ${score} · ${impactTier(score)}`
  marker.classList.toggle('is-right', position > 60) // l'étiquette passe à gauche du point
}

function renderLines(box, choices) {
  box.querySelector('.recap-lines').innerHTML = decisionPoints(choices).map(({ key, option, points }) => {
    const { topic, choice } = labelOf(key, option)
    return `
      <li>
        <span class="recap-topic">${topic}</span>
        <span class="recap-choice">${choice}</span>
        <span class="recap-points">+${points}</span>
      </li>`
  }).join('')
}

export function mountRecap() {
  const box = buildBox()
  /** Remplit le récap avec les choix du moment (appelé à l'arrivée en G). */
  function render() {
    renderRange(box, window.NEMO.scenario.score)
    renderLines(box, window.NEMO.scenario.choices)
  }
  return { render }
}
