/**
 * Tests de la qualité adaptative : on simule des machines (temps d'image en
 * fonction du cran de qualité) et on vérifie où l'échelle se stabilise.
 *
 * Lancement : `npm test` (node:test, aucune dépendance).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.devicePixelRatio = 1.5
globalThis.innerWidth = 1707
globalThis.innerHeight = 960
globalThis.document = { hidden: false }

const { AdaptiveResolution } = await import('../src/render/AdaptiveResolution.js')

function makeResolution(options) {
  const split = {
    samples: 4,
    setSize() {},
    setSamples(n) { this.samples = n },
  }
  const sink = { setPixelRatio() {} }
  return new AdaptiveResolution(sink, sink, split, options)
}

const levelOf = (r) => `${r.pixelRatio}/${r.samples}`

/** Fait tourner `seconds` de simulation ; `frameTimeOf(resolution, elapsed)` = temps d'image (s). */
function run(resolution, frameTimeOf, seconds, elapsed = 0) {
  const changes = []
  const end = elapsed + seconds
  while (elapsed < end) {
    const dt = frameTimeOf(resolution, elapsed)
    elapsed += dt
    const before = levelOf(resolution)
    resolution.update(Math.min(dt, 1 / 20), elapsed)
    if (levelOf(resolution) !== before) changes.push({ at: elapsed, level: levelOf(resolution) })
  }
  return { changes, elapsed }
}

// Machine de Romain, mesurée le 25/11/2026 en 2560×1440 (ms par image).
const MEASURED = { '1.5/4': 21.8, '1.5/2': 18.7, '1.25/2': 13.6, '1/2': 10.4, '1/0': 6.3 }
const cost = (r, factor = 1) => (MEASURED[levelOf(r)] * factor) / 1000
const romain = (r) => cost(r)

test('machine à 46 images/s : descend au premier cran fluide et s\'y tient', () => {
  const r = makeResolution()
  const first = run(r, romain, 30)
  assert.equal(levelOf(r), '1.25/2')
  assert.ok(first.changes.at(-1).at < 15, 'la descente doit aboutir en moins de 15 s')

  // Sur 10 minutes de plus : deux essais de remontée au plus, puis plus rien.
  const later = run(r, romain, 600, first.elapsed)
  assert.equal(levelOf(r), '1.25/2')
  assert.ok(later.changes.length <= 4, `yo-yo : ${later.changes.length} changements de cran`)
  const last = later.changes.at(-1)
  assert.ok(!last || last.at < first.elapsed + 300, 'plus aucun essai après 5 minutes')
})

test('même machine avec synchro verticale à 60 Hz (temps d\'image par paliers)', () => {
  const r = makeResolution()
  const vsync = (res) => Math.ceil(cost(res) / (1 / 60) - 1e-9) / 60
  run(r, vsync, 30)
  assert.equal(levelOf(r), '1.25/2')
  const later = run(r, vsync, 900, 30)
  assert.equal(levelOf(r), '1.25/2')
  assert.ok(later.changes.length <= 4, `yo-yo : ${later.changes.length} changements de cran`)
})

test('machine qui rame franchement : fluide en moins de 8 s, pas 25', () => {
  // 60 ms par image en haut, fluide seulement tout en bas de la définition
  const slow = (r) => (r.pixelRatio > 1 ? 0.06 : 1 / 60)
  const r = makeResolution()
  const { changes } = run(r, slow, 30, 5)
  assert.equal(r.pixelRatio, 1)
  assert.ok(changes.at(-1).at - 5 < 8, `fluide après ${(changes.at(-1).at - 5).toFixed(1)} s`)
})

test('le cran tenu 10 s est retenu pour le chargement suivant, pas un cran de passage', () => {
  const store = new Map()
  const memory = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  const first = makeResolution({ memory })
  const slow = (r) => (r.pixelRatio > 1 ? 0.06 : 1 / 60)
  // 4 s de descente : des crans de passage, rien n'est encore écrit
  const { elapsed } = run(first, slow, 4, 5)
  assert.notEqual(levelOf(first), '1.5/4')
  assert.equal(store.size, 0)
  run(first, slow, 30, elapsed)
  assert.equal(JSON.parse(store.get('nemo-quality')).pixelRatio, 1)
  const again = makeResolution({ memory })
  assert.equal(levelOf(again), levelOf(first))
  // au rechargement, pas de tentative de remontée dans les 30 premières secondes
  assert.equal(run(again, () => 1 / 70, 30, 5).changes.length, 0)
})

test('mémoire abîmée, autre écran, champ manquant ou stockage refusé : départ en pleine qualité', () => {
  const pixels = 1707 * 960 * 1.5 ** 2
  const recall = (value) => levelOf(makeResolution({ memory: { getItem: () => value, setItem() {} } }))
  assert.equal(recall(JSON.stringify({ pixels, pixelRatio: 1, samples: 2 })), '1/2') // témoin : une valeur saine est appliquée
  assert.equal(recall('{pas du json'), '1.5/4')
  assert.equal(recall(JSON.stringify({ pixels: 1, pixelRatio: 1, samples: 2 })), '1.5/4')
  assert.equal(recall(JSON.stringify({ pixelRatio: 1, samples: 2 })), '1.5/4')
  assert.equal(recall(JSON.stringify({ pixels, pixelRatio: 'x', samples: 2 })), '1.5/4')
  // valeurs hors bornes : écrêtées, pas appliquées telles quelles
  assert.equal(recall(JSON.stringify({ pixels, pixelRatio: 0.2, samples: 7 })), '1/4')
  const refusing = { getItem() { throw new Error('refusé') }, setItem() { throw new Error('refusé') } }
  const r = makeResolution({ memory: refusing })
  assert.equal(levelOf(r), '1.5/4')
  run(r, () => 1 / 60, 20, 5) // l'écriture refusée ne casse pas la boucle
})

test('machine rapide : la qualité ne bouge pas', () => {
  const r = makeResolution()
  const { changes } = run(r, () => 1 / 120, 120)
  assert.equal(changes.length, 0)
  assert.equal(levelOf(r), '1.5/4')
})

test('écran bridé à 50 Hz : la descente ne sert à rien, la qualité est rendue et y reste', () => {
  const r = makeResolution()
  run(r, () => 1 / 50, 60)
  assert.equal(levelOf(r), '1.5/4')
  const { changes } = run(r, () => 1 / 50, 300, 60)
  assert.equal(changes.length, 0)
})

test('GPU lent sur écran 50 Hz : s\'arrête au cran le plus haut qui atteint le palier', () => {
  const r = makeResolution()
  const capped = (res) => Math.max(1 / 50, cost(res, 1.4))
  run(r, capped, 60)
  assert.equal(levelOf(r), '1.25/2')
  const { changes } = run(r, capped, 300, 60)
  assert.equal(changes.length, 0)
})

test('machine très faible : reste en bas, sans rendre la qualité', () => {
  const r = makeResolution()
  run(r, (res) => cost(res, 4), 60)
  assert.equal(levelOf(r), '1/0')
  // Mesure saturée (plus de 50 ms à tous les crans) : on reste en bas aussi.
  const s = makeResolution()
  run(s, (res) => cost(res, 12), 150) // à 4 images/s, chaque cran prend ~20 s à juger
  assert.equal(levelOf(s), '1/0')
})

test('démarrage laborieux puis machine à l\'aise : la qualité remonte jusqu\'en haut', () => {
  const r = makeResolution()
  const { elapsed } = run(r, (res) => cost(res, 4), 40)
  assert.equal(levelOf(r), '1/0')
  run(r, () => 1 / 120, 400, elapsed)
  assert.equal(levelOf(r), '1.5/4')
})

test('un essai de remontée raté compte une fois, même suivi de plusieurs descentes', () => {
  const r = makeResolution()
  const { elapsed } = run(r, romain, 30)
  assert.equal(levelOf(r), '1.25/2')
  // La charge monte au moment de la remontée : il faudra descendre deux crans.
  let loaded = false
  const { changes } = run(r, (res) => {
    if (levelOf(res) === '1.5/2') loaded = true
    return cost(res, loaded ? 1.6 : 1)
  }, 60, elapsed)
  assert.deepEqual(changes.map((c) => c.level), ['1.5/2', '1.25/2', '1/2'])
  assert.equal(r._failedClimbs, 1)
  r.rearm()
  assert.equal(r._failedClimbs, 0)
})

test('redimensionnement : réarme si la surface change vraiment, pas sinon', () => {
  const r = makeResolution()
  run(r, () => 1 / 50, 60) // écran 50 Hz : palier accepté en pleine qualité
  assert.ok(r._settled > 0)
  for (let i = 0; i < 20; i++) r.onResize() // rafale sans changement de taille
  innerHeight = 930 // barre d'adresse qui se replie : −3 %
  r.onResize()
  assert.ok(r._settled > 0, 'un petit changement ne relance rien')
  innerHeight = 600
  r.onResize()
  assert.equal(r._settled, 0)
  innerHeight = 960
})

test('échauffement et onglet masqué : ignorés, retour d\'onglet compris', () => {
  const r = makeResolution()
  run(r, () => 1 / 20, 4) // 4 s très lentes, avant la fin de l'échauffement (5 s)
  assert.equal(levelOf(r), '1.5/4')
  const { elapsed } = run(r, () => 1 / 60, 10, 5)
  const average = r.frameTime
  document.hidden = true
  run(r, () => 1 / 20, 60, elapsed)
  document.hidden = false
  r.update(1 / 20, elapsed + 61) // première image au retour : son dt ne mesure rien
  assert.equal(r.frameTime, average)
  assert.equal(levelOf(r), '1.5/4')
})

/* --- Supplément de netteté : écran à 100 % (un point de calcul par pixel) --- */

function onScreen(dpr, scenario) {
  globalThis.devicePixelRatio = dpr
  try { scenario() } finally { globalThis.devicePixelRatio = 1.5 }
}
const fast = () => 1 / 60
const barely = (r) => (r.pixelRatio > 1 ? 1 / 40 : 1 / 60) // tient l'écran, rien de plus

test('écran à 100 %, machine rapide : démarre à 1 puis calcule plus fin que l\'écran', () => {
  onScreen(1, () => {
    const r = makeResolution()
    assert.equal(levelOf(r), '1/4')
    const { changes } = run(r, fast, 30)
    assert.equal(levelOf(r), '1.5/4')
    assert.ok(changes.at(-1).at < 13, `net après ${changes.at(-1).at.toFixed(1)} s`)
  })
})

test('écran à 100 %, machine juste : deux essais, puis la pleine qualité de l\'écran', () => {
  onScreen(1, () => {
    const r = makeResolution()
    const { changes, elapsed } = run(r, barely, 300)
    assert.equal(levelOf(r), '1/4')
    assert.equal(changes.length, 4, 'deux montées, deux retours')
    r.rearm() // aller-retour surface / décor : ne redonne pas droit à deux essais
    assert.equal(run(r, barely, 300, elapsed).changes.length, 0)
  })
})

test('supplément refusé : un à-coup ensuite n\'empêche pas de retrouver l\'anticrénelage', () => {
  onScreen(1, () => {
    const r = makeResolution()
    const { elapsed } = run(r, barely, 120)
    const hiccup = run(r, () => 1 / 45, 4, elapsed)
    assert.equal(levelOf(r), '1/2')
    run(r, barely, 200, hiccup.elapsed)
    assert.equal(levelOf(r), '1/4')
  })
})

test('plongée pendant un essai : l\'échec rend quand même la pleine qualité', () => {
  onScreen(1, () => {
    const r = makeResolution()
    let elapsed = 0
    while (r.pixelRatio === 1) ({ elapsed } = run(r, fast, 0.1, elapsed))
    r.rearm()
    run(r, barely, 5, elapsed)
    assert.equal(levelOf(r), '1/4')
  })
})

test('le refus du supplément et l\'échelle de l\'écran sont mémorisés', () => {
  const store = new Map()
  const memory = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  onScreen(1, () => {
    run(makeResolution({ memory }), barely, 120)
    assert.equal(run(makeResolution({ memory }), barely, 120).changes.length, 0)
  })
  // même surface en pixels, autre échelle : le cran retenu ne s'applique pas
  store.set('nemo-quality', JSON.stringify({ ...JSON.parse(store.get('nemo-quality')), pixels: 1707 * 960 * 2.25 }))
  assert.equal(levelOf(makeResolution({ memory })), '1.5/4')
})

test('navigateur dézoomé : le supplément reste proportionné à l\'écran', () => {
  onScreen(0.5, () => {
    const r = makeResolution()
    run(r, fast, 60)
    assert.equal(levelOf(r), '0.75/4')
  })
})

test('navigateur dézoomé : un cran bas mémorisé n\'est pas remonté au chargement', () => {
  onScreen(0.8, () => {
    const saved = { pixels: 1707 * 960 * 0.64, dpr: 0.8, pixelRatio: 0.8, samples: 0, sharpFails: 2 }
    const memory = { getItem: () => JSON.stringify(saved), setItem() {} }
    assert.equal(levelOf(makeResolution({ memory })), '0.8/0')
  })
})

test('changement d\'échelle à surface égale : l\'écran à 150 % retrouve sa pleine qualité', () => {
  const [w, h] = [innerWidth, innerHeight]
  onScreen(1, () => {
    const r = makeResolution()
    Object.assign(globalThis, { devicePixelRatio: 1.5, innerWidth: w / 1.5, innerHeight: h / 1.5 })
    r.onResize()
    run(r, fast, 60)
    assert.equal(r.max, 1.5)
    assert.equal(levelOf(r), '1.5/4')
  })
  Object.assign(globalThis, { innerWidth: w, innerHeight: h })
})

test('deux à-coups éloignés ne privent pas une machine rapide du supplément', () => {
  onScreen(1, () => {
    const r = makeResolution()
    let { elapsed } = run(r, fast, 120)
    for (let i = 0; i < 3; i++) {
      ({ elapsed } = run(r, () => 1 / 40, 2.6, elapsed))
      assert.equal(levelOf(r), '1/4')
      ;({ elapsed } = run(r, fast, 120, elapsed))
      assert.equal(levelOf(r), '1.5/4')
    }
  })
})
