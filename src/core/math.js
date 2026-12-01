export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a))

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Lissage exponentiel indépendant du framerate. */
export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt))
}

export const DEG = Math.PI / 180

/** Direction du regard dans le plan xz du monde, pour un cap caméra ψ (regard = (−sin ψ, −cos ψ)). */
export const viewAngleOf = (heading) => Math.atan2(-Math.cos(heading), -Math.sin(heading))

/** Générateur déterministe (LCG) : même décor à chaque chargement, mêmes captures. */
export function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
