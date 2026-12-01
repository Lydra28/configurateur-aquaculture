import { COMPONENTS, resolveScenario } from './scenario.js'
import { interplay } from './interplay.js'

/**
 * Récap du résultat (écran G) : ce que pèse chaque décision et où se place
 * la ferme entre la meilleure et la pire possibles. Sans DOM, testable.
 *
 * Message du parcours (cadrage du 2026-12-01) : « ce n'est pas la ferme qui
 * abîme la mer, ce sont les choix qu'on y fait » — le récap le prouve en
 * montrant quels choix ont fait le score.
 */

/**
 * Points de chaque décision prise, interactions comprises → [{ key,
 * option, points }], du plus lourd au plus léger. Entiers dont la somme est
 * EXACTEMENT le score affiché (arrondi aux plus grands restes, comme le
 * détail par critère).
 */
export function decisionPoints(choices = {}) {
  const weights = interplay(choices)
  const raw = Object.entries(COMPONENTS)
    .filter(([key, component]) => component.options[choices[key]])
    .map(([key, component]) => ({
      key,
      option: choices[key],
      value: component.options[choices[key]].impact * weights[key],
    }))
  const total = resolveScenario(choices).score
  const floors = raw.map((line) => Math.floor(line.value))
  let remainder = total - floors.reduce((a, b) => a + b, 0)
  const order = raw.map((line, i) => [line.value - floors[i], i]).sort((a, b) => b[0] - a[0])
  for (let k = 0; k < order.length && remainder > 0; k++, remainder--) floors[order[k][1]]++
  return raw
    .map((line, i) => ({ key: line.key, option: line.option, points: floors[i] }))
    .sort((a, b) => b.points - a.points)
}

/** Toutes les fermes complètes possibles (3^5), pour borner le score. */
function* allFarms(keys = Object.keys(COMPONENTS), farm = {}) {
  if (keys.length === 0) { yield farm; return }
  const [key, ...rest] = keys
  for (const option of Object.keys(COMPONENTS[key].options)) {
    yield* allFarms(rest, { ...farm, [key]: option })
  }
}

let range = null
/** Score de la meilleure et de la pire ferme complètes (calculé une fois). */
export function scoreRange() {
  if (range) return range
  let min = Infinity
  let max = -Infinity
  for (const farm of allFarms()) {
    const { score } = resolveScenario(farm)
    min = Math.min(min, score)
    max = Math.max(max, score)
  }
  range = { min, max }
  return range
}
