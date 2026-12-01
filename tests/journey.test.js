import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  STEPS, INTRO_STEPS, nextStep, previousStep, isIntro,
  DECISIONS, guideKey, countDecisions, canAdvance, progressLabel,
} from '../src/state/journey.js'
import { COMPONENTS } from '../src/state/scenario.js'

test('le parcours suit les wireframes A → H, dans l’ordre', () => {
  assert.deepEqual(STEPS, ['accueil', 'surface', 'plongee', 'role', 'score', 'choix', 'resultat', 'conclusion'])
})

test('chaque étape mène à la suivante, sans en sauter', () => {
  for (let i = 0; i < STEPS.length - 1; i++) assert.equal(nextStep(STEPS[i]), STEPS[i + 1])
  assert.equal(nextStep('conclusion'), 'conclusion')
})

test('on peut revenir en arrière, jamais avant l’accueil', () => {
  assert.equal(previousStep('choix'), 'score')
  assert.equal(previousStep('accueil'), 'accueil')
})

test('l’introduction s’arrête au configurateur', () => {
  assert.deepEqual(INTRO_STEPS, ['accueil', 'surface', 'plongee', 'role', 'score'])
  assert.equal(isIntro('score'), true)
  assert.equal(isIntro('choix'), false)
})

test('une étape inconnue est une erreur, pas un saut silencieux', () => {
  assert.throws(() => nextStep('raccourci'), /Étape inconnue/)
})

test('le guidage couvre exactement les variables du barème', () => {
  assert.deepEqual([...DECISIONS].sort(), Object.keys(COMPONENTS).sort())
  assert.equal(guideKey(0), 'depart')
  assert.equal(guideKey(1), 'echelle')
  assert.equal(guideKey(5), 'energie')
})

test('on n’avance qu’une fois la rubrique répondue, sauf la ferme réelle', () => {
  assert.equal(canAdvance(0, {}), true)
  assert.equal(canAdvance(1, {}), false)
  assert.equal(canAdvance(1, { echelle: 'locale' }), true)
  assert.equal(canAdvance(2, { echelle: 'locale' }), false)
})

test('l’espèce d’un préréglage ne compte pas comme une décision', () => {
  assert.equal(countDecisions({ echelle: 'locale', species: 'saumon' }), 1)
  assert.equal(countDecisions({}), 0)
})

test('la progression se lit sur 5, et pas avant la première décision', () => {
  assert.equal(progressLabel(0), '')
  assert.equal(progressLabel(1), '1/5')
  assert.equal(progressLabel(5), '5/5')
})
