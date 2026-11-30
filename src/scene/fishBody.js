import * as THREE from 'three'
import { lerp } from '../core/math.js'

/**
 * Fabrique de poisson partagée (poissons de fond et d'élevage) — tête vers
 * +X, longueur 1.
 *
 * Refaite le 30/11/2026 (retour de Romain : « les poissons n'ont pas
 * changé ») : l'ancienne faisait un fuseau à section en LOSANGE avec une
 * queue et une dorsale en triangles. Vu de profil, tout se ressemblait. Un
 * poisson se reconnaît à sa silhouette : ici le corps est rond (12 côtés,
 * ombrage lisse), contre-ombré en cinq bandes du dos au ventre, et il porte
 * ses nageoires — dorsale propre à l'espèce, anale, pectorales, pelviennes,
 * adipeuse des salmonidés, queue fourchue ou asymétrique.
 */

const RING = 12

/**
 * @param spec {
 *   stations: [[x, demi-hauteur, demi-largeur], …] du nez au pédoncule,
 *   back, flank, belly, fin: couleurs [r, g, b],
 *   band?: couleur d'une bande le long du flanc (truite),
 *   tail?: 'forked' (défaut) | 'heterocercal' (lobe haut long : esturgeon),
 *   tailSpan?: demi-envergure de la queue,
 *   dorsal?: 'soft' (défaut) | 'spiny' (bar : épines puis partie molle) |
 *            'long' (daurade : basse, sur tout le dos) | 'rear' (esturgeon),
 *   adipose?: petite nageoire derrière la dorsale (saumon, truite),
 *   scutes?: nombre de plaques claires sur le dos (esturgeon),
 *   pectoralX?: abscisse des pectorales (défaut 0,24 ; plus en arrière si le museau est long)
 * }
 */
export function buildFishGeometry(spec) {
  const { stations, back, flank, belly, fin, band = null, tail = 'forked', tailSpan = 0.15,
    dorsal = 'soft', adipose = false, scutes = 0, pectoralX = 0.24 } = spec
  const positions = [], colors = [], indices = []
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

  // Du dos au ventre : dos, haut de flanc, flanc (ou bande), bas de flanc, ventre.
  const colorAt = (v) => {
    if (v > 0.7) return back
    if (v > 0.25) return mix(back, flank, 0.6)
    if (v > -0.25) return band ?? flank
    if (v > -0.7) return mix(flank, belly, 0.6)
    return belly
  }
  for (const [x, h, w] of stations) {
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * Math.PI * 2
      positions.push(x, Math.cos(a) * h, Math.sin(a) * w)
      colors.push(...colorAt(Math.cos(a)))
    }
  }
  for (let s = 0; s < stations.length - 1; s++) {
    for (let k = 0; k < RING; k++) {
      const a = s * RING + k, a2 = s * RING + ((k + 1) % RING)
      indices.push(a, a + RING, a2 + RING, a, a2 + RING, a2)
    }
  }

  // Profil du corps à l'abscisse x : [demi-hauteur, demi-largeur].
  const profile = (x) => {
    for (let s = 0; s < stations.length - 1; s++) {
      const [x0, h0, w0] = stations[s], [x1, h1, w1] = stations[s + 1]
      if (x <= x0 && x >= x1) {
        const t = (x0 - x) / (x0 - x1)
        return [lerp(h0, h1, t), lerp(w0, w1, t)]
      }
    }
    const end = x > stations[0][0] ? stations[0] : stations[stations.length - 1]
    return [end[1], end[2]]
  }
  const triangle = (p0, p1, p2, color = fin) => {
    const base = positions.length / 3
    positions.push(...p0, ...p1, ...p2)
    colors.push(...color, ...color, ...color)
    indices.push(base, base + 1, base + 2)
  }
  /** Nageoire dressée sur le dos (side = 1) ou sous le ventre (side = −1), de hauteurs données. */
  const sail = (from, to, heights, side = 1) => {
    const n = heights.length - 1
    for (let i = 0; i < n; i++) {
      const xa = lerp(from, to, i / n), xb = lerp(from, to, (i + 1) / n)
      const ya = side * (profile(xa)[0] - 0.006), yb = side * (profile(xb)[0] - 0.006)
      triangle([xa, ya, 0], [xa, ya + side * heights[i], 0], [xb, yb + side * heights[i + 1], 0])
      triangle([xa, ya, 0], [xb, yb + side * heights[i + 1], 0], [xb, yb, 0])
    }
  }

  // Queue : deux lobes autour d'une échancrure.
  const [px, ph] = stations[stations.length - 1]
  const upper = tail === 'heterocercal' ? [px - 0.26, tailSpan * 1.25, 0] : [px - 0.19, tailSpan, 0]
  const lower = tail === 'heterocercal' ? [px - 0.11, -tailSpan * 0.55, 0] : [px - 0.19, -tailSpan, 0]
  const notch = [px - 0.09, 0, 0]
  triangle([px, ph, 0], upper, notch)
  triangle([px, ph, 0], notch, [px, -ph, 0])
  triangle([px, -ph, 0], notch, lower)

  if (dorsal === 'spiny') {
    sail(0.20, -0.02, [0.01, 0.10, 0.06, 0.10, 0.06, 0.09, 0.02]) // épines en dents de scie
    sail(-0.05, -0.24, [0.01, 0.085, 0.06, 0.02])                 // partie molle
  } else if (dorsal === 'long') {
    sail(0.22, -0.30, [0.01, 0.055, 0.06, 0.055, 0.05, 0.02])
  } else if (dorsal === 'rear') {
    sail(-0.22, -0.36, [0.0, 0.085, 0.03])
  } else {
    sail(0.10, -0.12, [0.01, 0.10, 0.075, 0.02])
  }
  if (adipose) sail(-0.26, -0.33, [0.0, 0.04, 0.005])
  sail(-0.16, -0.32, [0.0, 0.075, 0.02], -1) // anale

  // Paires : pectorales derrière la tête, pelviennes sous le ventre.
  for (const side of [1, -1]) {
    const [hp, wp] = profile(pectoralX)
    triangle([pectoralX + 0.02, -hp * 0.45, wp * 0.9 * side], [pectoralX - 0.16, -hp * 1.25, (wp + 0.085) * side],
      [pectoralX - 0.05, -hp * 0.5, wp * 0.9 * side])
    const [hv, wv] = profile(0.0)
    triangle([0.03, -hv * 0.9, wv * 0.4 * side], [-0.10, -hv * 1.45, (wv * 0.4 + 0.04) * side], [-0.05, -hv * 0.92, wv * 0.4 * side])
  }

  // Plaques osseuses claires en dents de scie : la marque de l'esturgeon.
  if (scutes) {
    const SCUTE = [0.80, 0.79, 0.70]
    // arrêtées avant la dorsale reculée : dans le même plan, elles se disputeraient l'affichage
    const x0 = stations[1][0], x1 = Math.max(stations[stations.length - 2][0], -0.2)
    for (let k = 0; k < scutes; k++) {
      const x = lerp(x0, x1, (k + 0.5) / scutes)
      const h = profile(x)[0]
      triangle([x + 0.024, h - 0.005, 0], [x - 0.024, h - 0.005, 0], [x, h + 0.036, 0], SCUTE)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
