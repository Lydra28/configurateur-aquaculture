import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MOMENTS, shortestTurn, momentAt, DayDirector } from '../src/state/dayCycle.js'
import { createEcosystemStore, DEFAULT_TIMELINE } from '../src/state/ecosystem.js'

const near = (a, b) => Math.abs(a - b) < 1e-9

test('la journée est le décor d’arrivée ; le soir garde son heure', () => {
  assert.equal(MOMENTS.journee.timeOfDay, DEFAULT_TIMELINE.timeOfDay)
  assert.equal(momentAt(DEFAULT_TIMELINE.timeOfDay), 'journee')
  assert.equal(MOMENTS.soir.timeOfDay, 0.715)
})

test('chaque moment est reconnu, une heure entre deux ne l’est pas', () => {
  for (const [key, moment] of Object.entries(MOMENTS)) assert.equal(momentAt(moment.timeOfDay), key)
  assert.equal(momentAt(0.6), null)
})

test('le trajet le plus court passe par minuit quand c’est plus près', () => {
  assert.ok(near(shortestTurn(0.7, 0.8), 0.1))
  assert.ok(near(shortestTurn(0.8, 0.7), -0.1))
  assert.ok(near(shortestTurn(0.9, 0.1), 0.2))
  assert.ok(near(shortestTurn(0.1, 0.9), -0.2))
})

test('le directeur arrive exactement sur le moment, en restant dans [0, 1[', () => {
  const store = createEcosystemStore()
  const day = new DayDirector(store, { duration: 1 })
  store.setTimeline({ timeOfDay: MOMENTS.nuit.timeOfDay })
  day.go('matin')
  assert.equal(day.moment, 'matin', 'le moment visé est annoncé dès le départ')
  for (let i = 0; i < 20; i++) {
    day.update(0.1)
    const t = store.timeline.timeOfDay
    assert.ok(t >= 0 && t < 1, `heure hors cadran : ${t}`)
  }
  assert.equal(store.timeline.timeOfDay, MOMENTS.matin.timeOfDay)
  assert.equal(day.moment, 'matin')
})

test('un saut immédiat n’attend pas d’image, un moment inconnu ne fait rien', () => {
  const store = createEcosystemStore()
  const day = new DayDirector(store)
  day.go('journee', { instant: true })
  assert.equal(store.timeline.timeOfDay, MOMENTS.journee.timeOfDay)
  day.go('minuit')
  day.update(1)
  assert.equal(store.timeline.timeOfDay, MOMENTS.journee.timeOfDay)
})

test('une heure réglée ailleurs pendant le trajet n’est pas écrasée', () => {
  const store = createEcosystemStore()
  const day = new DayDirector(store, { duration: 1 })
  day.go('journee')
  day.update(0.3)
  store.setTimeline({ timeOfDay: 0.6 })
  day.update(0.3)
  assert.equal(store.timeline.timeOfDay, 0.6)
  assert.equal(day.moment, null)
})

test('changer de cible en route repart de l’heure courante', () => {
  const store = createEcosystemStore()
  const day = new DayDirector(store, { duration: 1 })
  day.go('journee')
  day.update(0.5)
  const midway = store.timeline.timeOfDay
  day.go('nuit')
  assert.equal(day.moment, 'nuit')
  day.update(1e-6)
  assert.ok(Math.abs(store.timeline.timeOfDay - midway) < 1e-3, 'pas de saut au changement de cible')
  day.update(2)
  assert.equal(store.timeline.timeOfDay, MOMENTS.nuit.timeOfDay)
})
