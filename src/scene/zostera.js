import * as THREE from 'three'
import { lerp, seededRandom } from '../core/math.js'

/** Accumulateur de géométrie : rubans + petits volumes, attributs de houle. */
function createAccumulator() {
  const positions = [], colors = [], sways = [], heights = [], indices = []
  let base = 0
  return {
    /** Ruban vertical extrudé en largeur le long de points successifs. */
    strip(points, halfWidths, color0, color1, swayPhase, swayScale = 1) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i]
        const t = i / (points.length - 1)
        const w = halfWidths[i]
        positions.push(p.x - w, p.y, p.z, p.x + w, p.y, p.z)
        const c = [
          lerp(color0[0], color1[0], t),
          lerp(color0[1], color1[1], t),
          lerp(color0[2], color1[2], t),
        ]
        colors.push(...c, ...c)
        sways.push(swayPhase, swayPhase)
        const h = t * t * swayScale
        heights.push(h, h)
        if (i > 0) {
          const a = base + (i - 1) * 2
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
      }
      base += points.length * 2
    },
    build() {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geometry.setAttribute('aSway', new THREE.Float32BufferAttribute(sways, 1))
      geometry.setAttribute('aH', new THREE.Float32BufferAttribute(heights, 1))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

/* ------------------------------------------------------------------ */
/* Zostère marine                                                      */
/* ------------------------------------------------------------------ */

const ZOSTERA_BASE = [0.08, 0.24, 0.08]
const ZOSTERA_GREEN = [0.20, 0.46, 0.14]
const ZOSTERA_BROWN = [0.42, 0.36, 0.16]

/** Touffe de zostère d'origine, masquée tant que l'herbier dense (`Seagrass`) est affiché. */
export function buildZosteraGeometry(seed) {
  const rnd = seededRandom(seed)
  const acc = createAccumulator()

  const blades = 6 + Math.floor(rnd() * 4)
  for (let b = 0; b < blades; b++) {
    const a = rnd() * Math.PI * 2
    const leanX = Math.cos(a) * (0.15 + rnd() * 0.4)
    const leanZ = Math.sin(a) * (0.15 + rnd() * 0.4)
    const height = 0.5 + rnd() * 0.55
    const points = []
    const widths = []
    for (let i = 0; i <= 5; i++) {
      const t = i / 5
      points.push({
        x: leanX * t * t * height,
        y: t * height,
        z: leanZ * t * t * height + b * 0.004,
      })
      widths.push(lerp(0.011, 0.006, t))
    }
    // certaines pointes brunissent, comme sur la référence
    const tip = rnd() < 0.4 ? ZOSTERA_BROWN : ZOSTERA_GREEN
    acc.strip(points, widths, ZOSTERA_BASE, tip, rnd() * 6.28, 1.3)
  }
  return acc.build()
}
