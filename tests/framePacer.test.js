import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FramePacer } from '../src/render/FramePacer.js'

/**
 * Fait défiler un écran à `hz` pendant `seconds`. Un rendu qui dure `cost` ms
 * fait sauter les rafraîchissements qu'il recouvre, comme dans un navigateur.
 * `stamp` déforme l'horodatage (arrondi à la milliseconde façon Safari, parasite).
 * Renvoie les écarts (ms, en temps réel) entre images rendues, la première seconde écartée.
 */
function play(hz, { seconds = 4, cost = 0, pacer = new FramePacer(), stamp = (t) => t, from = 0 } = {}) {
  const period = 1000 / hz
  const rendered = []
  let busyUntil = 0
  for (let i = 0; i < hz * seconds; i++) {
    const now = from + i * period
    if (now < busyUntil) continue
    if (pacer.tick(stamp(now, i))) { rendered.push(now); busyUntil = now + cost }
  }
  const late = rendered.filter((t) => t > from + 1000)
  return { pacer, gaps: late.slice(1).map((t, i) => t - late[i]), end: from + seconds * 1000 }
}

const regular = (gaps, expected) => gaps.length > 50 && gaps.every((g) => Math.abs(g - expected) < 0.01)
const SCREENS = [[60, 1], [75, 1], [90, 1], [100, 1], [120, 2], [144, 2], [165, 2], [240, 4]]

test('chaque écran rend sur un diviseur fixe de sa fréquence, jamais sous 60 images/s', () => {
  for (const [hz, every] of SCREENS) {
    const { gaps } = play(hz)
    assert.ok(regular(gaps, every * 1000 / hz), `${hz} Hz : une image tous les ${every}`)
    assert.ok(every * 1000 / hz <= 1000 / 58, `${hz} Hz reste fluide pour la qualité adaptative`)
  }
})

test('horodatages arrondis à la milliseconde : même cadence', () => {
  for (const [hz, every] of SCREENS) {
    const { gaps } = play(hz, { stamp: Math.round })
    assert.ok(regular(gaps, every * 1000 / hz), `${hz} Hz arrondi`)
  }
})

test('écran à 240 Hz et rendu à 13 ou 10 ms (le cas mesuré) : 60 images/s régulières, plus de bascule 12,5 / 16,7', () => {
  assert.ok(regular(play(240, { cost: 13 }).gaps, 1000 / 60))
  assert.ok(regular(play(240, { cost: 10 }).gaps, 1000 / 60))
})

test('quelques écarts parasites ne changent pas la cadence', () => {
  // un horodatage en avance de 3 ms toutes les 50 images : écarts de ~4 ms sur un écran à 144 Hz
  const { gaps } = play(144, { seconds: 6, stamp: (t, i) => (i % 50 === 0 ? t - 3 : t) })
  const off = gaps.filter((g) => Math.abs(g - 2000 / 144) > 0.01).length
  assert.ok(off / gaps.length < 0.05, `${off} images hors cadence sur ${gaps.length}`)
})

test('changement d’écran, dans les deux sens : la cadence suit', () => {
  const fast = play(240)
  const slower = play(90, { pacer: fast.pacer, from: fast.end })
  assert.ok(regular(slower.gaps, 1000 / 90))
  const back = play(240, { pacer: slower.pacer, from: slower.end })
  assert.ok(regular(back.gaps, 1000 / 60))
})

test('onglet masqué (1 appel par seconde), horloge figée, appel sans horodatage : rien ne casse', () => {
  const pacer = new FramePacer()
  for (let i = 0; i < 100; i++) assert.equal(pacer.tick(i * 1000), true)
  assert.equal(pacer.period, 1000 / 60)
  assert.equal(pacer.tick(99000), false)
  assert.equal(pacer.tick(99000.5), false)
  assert.equal(typeof new FramePacer().tick(), 'boolean')
  assert.ok(Number.isFinite(pacer.interval))
})
