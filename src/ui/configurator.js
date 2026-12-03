import './configurator.css'
import './impact.css'
import './result.css'
import { PRESETS, impactTier } from '../state/scenario.js'
import { ICONS } from './icons.js'
import { mountLiquidGlass } from './liquidGlass.js'
import { gaugeMarkup, paintGauge } from './gauge.js'
import { mountImpactPanel } from './impactPanel.js'
import { mountResultScreens } from './resultScreens.js'
import './inputModality.js'

/**
 * UI de l'ÉCRAN F — le panneau de configuration et le panneau impact,
 * fidèles à la maquette Figma « à valider — dev-ready », câblés sur
 * NEMO.scenario. Vanilla JS : le DOM est construit une fois, seuls le
 * score, les jauges et les états sélectionnés changent ensuite.
 *
 * Textes : wording-parcours.md pour les libellés d'origine, revus avec les
 * aides par l'audit du 26/11/2026 (voir SECTIONS) ; la maquette pour les
 * pills de rubrique. Décisions Romain : pas de
 * champ recherche en V1 ; sens du score = IMPACT depuis le 26/11/2026
 * (0 = tout va bien, 100 = tout va mal) : niveaux Préservé / Fragile /
 * Dégradé, seuils 0-30 / 31-60 / 61+ (miroir des anciens 70+ / 40-69 / <40).
 * Panneau impact : impactPanel.js ; écrans G et H-1 : resultScreens.js.
 */

/* Contenu — libellés d'après wording-parcours.md, variables revues par
   l'audit du 26/11/2026 (fusion Méthode + Eaux usées, ajout Santé). Règle
   des aides : ne décrire que ce que le décor montre VRAIMENT (mesuré sur
   scenario.js), et la meilleure option comme « la meilleure », jamais
   comme « sans effet ». Clés et ids = ceux de COMPONENTS. */
export const SECTIONS = [
  {
    key: 'echelle', pill: 'Échelle de production', icon: 'echelle',
    question: 'Combien de poissons produisez-vous ?',
    options: [
      { id: 'locale', label: 'Moins de 1 000 tonnes par an', help: 'Une seule cage, peu de poissons. La meilleure option.' },
      { id: 'nationale', label: 'De 1 000 à 10 000 tonnes par an', help: 'Deux cages, densité modérée, un dépôt commence sous la ferme.' },
      { id: 'continentale', label: 'Plus de 10 000 tonnes par an', help: 'Trois cages pleines, fond chargé de dépôts sous la ferme.' },
    ],
  },
  {
    key: 'rejets', pill: 'Élevage et rejets', icon: 'eaux',
    question: 'Où vivent vos poissons, et où va leur eau ?',
    options: [
      { id: 'cagesOuvertes', label: 'En mer, dans des cages ouvertes', help: 'Tout part en mer : eau trouble et verdâtre, lumière et herbiers qui reculent, granulés.' },
      { id: 'rejetFiltre', label: 'À terre, eau filtrée puis rendue à la nature', help: 'Une partie des rejets est retenue : eau un peu trouble, quelques granulés.' },
      { id: 'circuitFerme', label: "À terre, en circuit fermé : l'eau filtrée est réutilisée", help: 'La meilleure option pour la mer. Les boues restent à gérer à terre.' },
    ],
  },
  {
    key: 'alimentation', pill: 'Alimentation', icon: 'alimentation',
    question: 'Que mangent vos poissons ?',
    options: [
      { id: 'farine', label: 'Farine et huile de poissons sauvages', help: 'Des poissons sauvages pêchés pour nourrir l’élevage : vie marine affaiblie, granulés, vase au fond.' },
      { id: 'soja', label: 'Surtout végétale (soja)', help: 'Moins de pêche, mais un phosphore mal digéré enrichit l’eau : elle verdit.' },
      { id: 'insectes', label: "À base d'insectes ou d'algues", help: 'La meilleure option pour la mer. Leur bilan carbone reste discuté.' },
    ],
  },
  {
    key: 'sante', pill: 'Santé et parasites', icon: 'elevage',
    question: 'Comment soignez-vous vos poissons ?',
    options: [
      { id: 'chimique', label: 'Traitements chimiques et antibiotiques réguliers', help: 'Résidus au fond, vie sauvage affaiblie autour de la ferme, neige marine plus dense.' },
      { id: 'soinsMecaniques', label: 'Soins sans médicaments, mais pertes fréquentes', help: 'Manipulations et poissons morts : vie autour de la ferme un peu affaiblie.' },
      { id: 'prevention', label: 'Prévention : densité modérée, surveillance', help: 'La meilleure option : peu de traitements, peu de pertes.' },
    ],
  },
  {
    key: 'energie', pill: 'Fonctionnement du site', icon: 'site',
    question: 'De quoi votre site a-t-il besoin pour fonctionner ?',
    options: [
      { id: 'peuMachines', label: 'Peu de machines', help: 'La meilleure option : peu d’électricité, peu d’émissions.' },
      { id: 'continu', label: 'Des machines en fonctionnement continu', help: 'Les émissions réchauffent l’océan entier ; le décor le montre par une vie un peu plus fragile.' },
      { id: 'artificiel', label: 'Un fonctionnement presque entièrement artificiel', help: 'Émissions lourdes, pour tout l’océan ; le décor les montre par une vie fragilisée et une eau qui verdit.' },
    ],
  },
]

/* Cartes des fermes réelles — choix sourcés ou hypothèses (voir PRESETS) :
   la carte le dit par une mention « estimation ». */
const PROFILE_CARDS = [
  { key: 'esturgeonniere', title: "L'Esturgeonnière", subtitle: 'Esturgeons · bassins à terre' },
  { key: 'frea', title: 'FREA', subtitle: 'Truites · circuit fermé' },
  { key: 'atlanticSapphire', title: 'Atlantic Sapphire', subtitle: 'Saumons · circuit fermé' },
]

/** Note d'une ferme réelle : ses cinq choix résolus ENSEMBLE (ils s'influencent). */
function presetScore(key) {
  return window.NEMO.scenario.resolve(PRESETS[key].choices).score
}

/** Rubrique de choix : pill, question, options radio. */
function sectionMarkup(section) {
  return `
  <hr class="cfg-separator">
  <section data-component="${section.key}">
    <span class="cfg-pill">${ICONS[section.icon]}${section.pill}</span>
    <h2 class="cfg-question">${section.question}</h2>
    <div class="cfg-options" role="radiogroup" aria-label="${section.question}">
      ${section.options.map((option) => `
        <button type="button" class="cfg-option" role="radio" aria-checked="false"
                data-component="${section.key}" data-option="${option.id}">
          <span class="cfg-option-indicator">${ICONS.radio}</span>
          <span>
            <p class="cfg-option-label">${option.label}</p>
            <p class="cfg-option-help">${option.help}</p>
          </span>
        </button>`).join('')}
    </div>
  </section>`
}

/** Carte d'une ferme réelle : note remplie au montage (presetScore). */
function cardMarkup(card) {
  return `
  <button type="button" class="cfg-card" data-preset="${card.key}">
    <span>
      <p class="cfg-card-title">${card.title}</p>
      <p class="cfg-card-subtitle">${card.subtitle}</p>
      <p class="cfg-card-note">Estimation d'après sources publiques</p>
    </span>
    <span>
      <span class="cfg-card-score" data-card-score></span>
      ${gaugeMarkup('cfg-card-gauge')}
    </span>
  </button>`
}

/** Gabarit du panneau F : en-tête, fermes réelles, rubriques, actions. */
function panelMarkup() {
  return `
    <h1 class="cfg-title">Composez votre exploitation</h1>
    <p class="cfg-subtitle">Chaque choix laisse une trace sous la surface. Composez la ferme, puis descendez voir ce qu'elle produit.</p>
    <hr class="cfg-separator">
    <section data-guide="depart">
      <span class="cfg-pill">${ICONS.profils}Profils existants</span>
      <h2 class="cfg-question">Partir d'une ferme réelle ?</h2>
      <p class="cfg-guide-help">Facultatif. Ses cinq choix seront remplis d'avance : vous pourrez les garder ou les changer.</p>
      <div class="cfg-profiles">
        ${PROFILE_CARDS.map(cardMarkup).join('')}
      </div>
    </section>
    ${SECTIONS.map(sectionMarkup).join('')}
    <div class="cfg-actions">
      <button type="button" class="cfg-button secondary" data-action="reset">Réinitialiser mes choix</button>
      <button type="button" class="cfg-button primary" data-action="score">Consulter le score final</button>
    </div>`
}

/** Options et carte de ferme réelle correspondant aux choix courants. */
function paintSelection(panel, choices) {
  panel.querySelectorAll('.cfg-option').forEach((option) => {
    const selected = choices[option.dataset.component] === option.dataset.option
    option.classList.toggle('is-selected', selected)
    option.setAttribute('aria-checked', String(selected))
  })
  const activePreset = Object.entries(PRESETS).find(([, preset]) =>
    Object.entries(preset.choices).every(([k, v]) => choices[k] === v))?.[0]
  panel.querySelectorAll('.cfg-card').forEach((card) =>
    card.classList.toggle('is-selected', card.dataset.preset === activePreset))
}

/** Clics du panneau F : option, ferme réelle (re-clic = remise à zéro), actions. */
function onPanelClick(event, scenario, render, setScreen) {
  const option = event.target.closest('.cfg-option')
  if (option) {
    scenario.set({ [option.dataset.component]: option.dataset.option })
    render()
    return
  }
  const card = event.target.closest('.cfg-card')
  if (card) {
    // re-clic sur le préréglage actif : désélection = remise à zéro
    if (card.classList.contains('is-selected')) {
      scenario.reset()
    } else {
      scenario.preset(card.dataset.preset)
      scenario.set({ species: PRESETS[card.dataset.preset].species })
    }
    render()
    return
  }
  const action = event.target.closest('[data-action]')
  if (action?.dataset.action === 'reset') {
    scenario.reset()
    render()
  }
  if (action?.dataset.action === 'score') setScreen('result')
}

export function mountConfigurator() {
  const scenario = window.NEMO.scenario
  document.body.classList.add('configurator-active')

  /* ---- panneau de configuration ---------------------------------- */
  const panel = document.createElement('aside')
  panel.id = 'cfg-panel'
  panel.className = 'cfg-surface'
  panel.setAttribute('aria-label', 'Configurateur d’exploitation aquacole')
  panel.innerHTML = panelMarkup()
  document.body.appendChild(panel)

  // scores réels des cartes profils, sur la même jauge à paliers que l'impact
  panel.querySelectorAll('.cfg-card').forEach((card) => {
    const score = presetScore(card.dataset.preset)
    card.querySelector('[data-card-score]').innerHTML =
      `${score}<small>/100 · ${impactTier(score)}</small>`
    paintGauge(card.querySelector('.tier-gauge'), score)
  })

  const impactPanel = mountImpactPanel()
  const setScreen = mountResultScreens(impactPanel.setCollapsed)

  function render() {
    const choices = scenario.choices
    const done = Object.keys(choices).length
    const score = scenario.score

    paintSelection(panel, choices)
    impactPanel.render(choices, score, done)
  }

  panel.addEventListener('click', (event) => onPanelClick(event, scenario, render, setScreen))

  render()
  mountLiquidGlass()
  window.NEMO.setScreen = setScreen
  return { render, setScreen }
}
