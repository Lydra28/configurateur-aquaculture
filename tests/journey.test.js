import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STEPS, INTRO_STEPS, nextStep, previousStep, isIntro } from '../src/state/journey.js'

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
