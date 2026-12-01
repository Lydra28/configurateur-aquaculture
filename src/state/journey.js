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

/** Étape précédente ; la première reste la première. */
export function previousStep(step) {
  return STEPS[Math.max(indexOf(step) - 1, 0)]
}

export function isIntro(step) {
  return INTRO_STEPS.includes(step)
}
