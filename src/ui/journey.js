import './journey.css'
import { STEPS, INTRO_STEPS, nextStep, isIntro, isSurface, screenOf } from '../state/journey.js'
import { mountGuide } from './guide.js'
import { mountRecap } from './recap.js'

/**
 * Parcours d'expérience : écrans d'introduction A → E (wireframes de
 * Romain), posés en voile au-dessus du décor et du configurateur.
 *
 * Le configurateur est monté dès le départ mais rendu INERTE pendant
 * l'introduction : il apparaît en D sous le voile, sans être cliquable, pour
 * que le visiteur voie l'outil avant de s'en servir.
 *
 * Textes : brouillons de l'agent (wording-web), à valider par Romain.
 * Public : grand public, mis aux commandes de la ferme ; vouvoiement.
 */

const SCREENS = {
  accueil: `
    <h1 class="jr-title">Ce que la surface ne montre pas</h1>
    <p class="jr-lead">Une ferme aquacole se juge souvent depuis le rivage. Ce qu'elle change se joue sous la ligne d'eau.</p>
    <button type="button" class="jr-button" data-action="next">Démarrer l'expérience</button>`,
  surface: `
    <p class="jr-phrase">Depuis la côte, une ferme aquacole, ce sont des cages, des bouées, parfois un bateau.</p>
    <p class="jr-lead">Le reste ne se voit pas d'ici.</p>
    <button type="button" class="jr-button" data-action="next">Continuer</button>`,
  plongee: `
    <p class="jr-phrase">Sous la surface vivent les herbiers, les poissons sauvages, le fond.</p>
    <p class="jr-lead">C'est là que chaque façon d'élever laisse une trace.</p>
    <button type="button" class="jr-button" data-action="next">Continuer</button>`,
  role: `
    <p class="jr-phrase">Cette ferme est la vôtre.</p>
    <p class="jr-lead">Vous allez prendre cinq décisions, une à une : la taille, l'élevage et ses rejets, l'alimentation, la santé des poissons, l'énergie. À chaque choix, regardez ce qui change sous l'eau.</p>
    <button type="button" class="jr-button" data-action="next">Continuer</button>`,
  score: `
    <p class="jr-phrase">Le score d'impact</p>
    <p class="jr-lead">Il mesure, sur 100, ce que votre ferme fait au milieu marin. 0, c'est la mer sans ferme ; 100, la pire ferme possible.</p>
    <ul class="jr-tiers">
      <li><b>Jusqu'à 30</b> Préservé</li>
      <li><b>De 31 à 60</b> Fragile</li>
      <li><b>Au-delà</b> Dégradé</li>
    </ul>
    <p class="jr-note">Il bouge à chaque décision et ne compte que les choix déjà faits : au début, il paraît bas.</p>
    <button type="button" class="jr-button" data-action="next">Composer ma ferme</button>`,
}

/* Éléments du configurateur rendus inertes pendant l'introduction */
const CONFIGURATOR_PARTS = ['cfg-panel', 'impact-panel', 'day-picker', 'gbar', 'cta-veil']
/* Ce qui prend le focus en arrivant sur G et H : l'action suivante */
const FOCUS_OF = { resultat: '#gbar [data-action="conclude"]', conclusion: '#cta-veil [data-action="petition"]' }
/* Boutons de configurator.js (←, « Conclure », retour de H) : ils changent
   l'écran eux-mêmes, le parcours suit */
const FOLLOW = { 'back-config': 'choix', conclude: 'conclusion', 'back-result': 'resultat' }

/**
 * Focus sur un élément qui sort d'un fondu : tant que sa transition de
 * `visibility` n'a pas démarré, il reste caché et refuse le focus. On
 * réessaie quelques images.
 */
function focusSoon(element, frames = 20) {
  if (!element) return
  element.focus({ preventScroll: true })
  if (document.activeElement !== element && frames > 0) {
    requestAnimationFrame(() => focusSoon(element, frames - 1))
  }
}

function buildRoot() {
  const root = document.createElement('div')
  root.id = 'journey'
  root.innerHTML = `
    <div class="jr-veil" aria-hidden="true"></div>
    ${INTRO_STEPS.map((step) => `
      <section class="jr-screen" data-step="${step}" aria-hidden="true">${SCREENS[step]}</section>`).join('')}
    <section class="jr-small-screen" role="alert">
      <p class="jr-phrase">À découvrir sur ordinateur ou tablette</p>
      <p class="jr-lead">Cette expérience a besoin d'un grand écran pour plonger sous la surface.</p>
    </section>`
  document.body.appendChild(root)
  return root
}

function setInert(inert) {
  for (const id of CONFIGURATOR_PARTS) document.getElementById(id)?.toggleAttribute('inert', inert)
}

/** Affiche l'écran d'introduction de l'étape ; les autres sortent du clavier. */
function showScreen(root, step) {
  root.querySelectorAll('.jr-screen').forEach((screen) => {
    const active = screen.dataset.step === step
    screen.classList.toggle('is-active', active)
    screen.setAttribute('aria-hidden', String(!active))
    screen.toggleAttribute('inert', !active)
  })
}

/** Le focus suit l'étape : au clavier, Entrée fait avancer. */
function focusStep(root, step, guide) {
  if (step === 'choix') guide.goTo(guide.index) // la question en cours
  else if (FOCUS_OF[step]) focusSoon(document.querySelector(FOCUS_OF[step]))
  else root.querySelector(`.jr-screen[data-step="${step}"] .jr-button`)?.focus({ preventScroll: true })
}

function followConfigurator(go, currentStep) {
  const follow = (event) => {
    const step = FOLLOW[event.target.closest('[data-action]')?.dataset.action]
    if (step) go(step)
  }
  document.getElementById('gbar')?.addEventListener('click', follow)
  document.getElementById('cta-veil')?.addEventListener('click', follow)
  // Échap ferme H (configurator.js) : le parcours revient aussi sur G
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && currentStep() === 'conclusion') go('resultat')
  })
}

export function mountJourney() {
  const root = buildRoot()
  const recap = mountRecap()
  let current = null
  let guide = null

  function go(step) {
    if (!STEPS.includes(step)) throw new Error(`Étape inconnue : ${step}`)
    if (current) document.body.classList.remove(`jr-at-${current}`)
    // la première étape se pose sans transition : on arrive déjà en surface
    window.NEMO.dive.go(isSurface(step), { instant: current === null })
    current = step
    document.body.classList.add(`jr-at-${step}`)
    const intro = isIntro(step)
    document.body.classList.toggle('jr-intro', intro)
    setInert(intro)
    showScreen(root, step)
    // configurator.js est monté avant : son absence doit casser, pas désynchroniser
    if (screenOf(step)) window.NEMO.setScreen(screenOf(step))
    if (step === 'resultat') recap.render()
    focusStep(root, step, guide)
  }

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="next"]')) go(nextStep(current))
  })
  guide = mountGuide({ onFinish: () => go('resultat') })
  followConfigurator(go, () => current)

  go(STEPS[0])
  window.NEMO.journey = { go, get step() { return current } }
  return { go }
}
