/**
 * Parcours d'expérience — l'ordre des écrans, sans DOM (testable sous Node).
 *
 * Cadrage du 2026-12-01 (cadrage/2026-12-01-cadrage-parcours.md) : un
 * parcours LINÉAIRE, sans raccourci pour sauter l'introduction — l'immersion
 * prime sur la vitesse. Les lettres renvoient aux wireframes de Romain.
 */

export const STEPS = [
  'accueil',     // A : titre au-dessus de la surface
  'surface',     // B : ce qu'on voit d'une ferme depuis la côte
  'plongee',     // C : le regard passe sous la ligne d'eau
  'role',        // D : le panneau apparaît, « cette ferme est la vôtre »
  'score',       // E : ce que mesure le score d'impact
  'choix',       // F : les cinq décisions, une à une
  'resultat',    // G : l'océan dégagé, le score, le récap
  'conclusion',  // H : le message retenu et l'appel à l'action
]

/** Étapes d'introduction : voile posé, configurateur inerte. */
export const INTRO_STEPS = STEPS.slice(0, STEPS.indexOf('choix'))

function indexOf(step) {
  const index = STEPS.indexOf(step)
  if (index < 0) throw new Error(`Étape inconnue : ${step}`)
  return index
}

/** Étape suivante ; la dernière reste la dernière. */
export function nextStep(step) {
  return STEPS[Math.min(indexOf(step) + 1, STEPS.length - 1)]
}

export function isIntro(step) {
  return INTRO_STEPS.includes(step)
}

/* Vue de surface : A et B se regardent depuis la côte, la ligne d'eau en bas
   de l'écran ; le regard plonge en arrivant sur C (demande de Romain). */
const SURFACE_STEPS = ['accueil', 'surface']

/** L'étape se regarde-t-elle depuis la surface ? */
export function isSurface(step) {
  return SURFACE_STEPS.includes(STEPS[indexOf(step)])
}

/* Écran de configurator.js (setScreen) qui correspond à chaque étape après
   l'introduction : le parcours mène, la machine d'écrans F/G/H suit. */
const SCREEN_OF = { choix: 'config', resultat: 'result', conclusion: 'cta' }

/** Écran de configurator.js de l'étape ; null pendant l'introduction. */
export function screenOf(step) {
  indexOf(step)
  return SCREEN_OF[step] ?? null
}

/* ---- configurateur guidé (étape F) ----------------------------------
   Une rubrique à la fois (décision Romain). Étape 0 : partir d'une ferme
   réelle, facultatif. Étapes 1 à 5 : les cinq variables du barème, dans
   l'ordre de SECTIONS (configurator.js). */

export const DECISIONS = ['echelle', 'rejets', 'alimentation', 'sante', 'energie']
export const GUIDE_LAST = DECISIONS.length

/** Clé de la rubrique affichée à l'étape `index` (0 = ferme réelle). */
export function guideKey(index) {
  return index === 0 ? 'depart' : DECISIONS[index - 1]
}

/** Décisions déjà prises — l'espèce d'un préréglage ne compte pas. */
export function countDecisions(choices = {}) {
  return DECISIONS.filter((key) => choices[key]).length
}

/** On avance quand la rubrique a sa réponse ; l'étape 0 est facultative. */
export function canAdvance(index, choices = {}) {
  if (index === 0) return true
  return Boolean(choices[DECISIONS[index - 1]])
}

/** Libellé de progression : « 2/5 » ; rien avant la première décision. */
export function progressLabel(index) {
  return index === 0 ? '' : `${index}/${GUIDE_LAST}`
}
