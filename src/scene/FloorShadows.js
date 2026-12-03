import * as THREE from 'three'
import { clamp, smoothstep } from '../core/math.js'

/**
 * Ombres des blocs, des roches et des cages sur le sable.
 *
 * Chaque module qui fait de l'ombre déclare ses obstacles
 * (`set('reef', [{ x, z, radius, height, opacity }])`). Pas de carte d'ombres
 * au sens habituel : chaque obstacle est un disque posé à une hauteur, et son
 * ombre est ce disque glissé à l'opposé du soleil. À 50 m de fond la lumière
 * est déjà diffusée, donc une ombre nette serait fausse : plus l'obstacle est
 * haut, plus l'ombre est large et pâle.
 *
 * Les disques sont cuits dans une petite texture, refaite seulement quand un
 * obstacle ou le soleil bouge : les additionner dans le shader du sable
 * coûtait 1,5 ms par image (mesuré le 03/12/2026, 48 obstacles, 1080p).
 *
 * Additif et débrayable : `strength` et `contact` à 0 rendent le sable d'avant.
 */

// Indice de réfraction de l'eau de mer : sous la surface, le soleil paraît
// toujours plus haut qu'il ne l'est (jamais à plus de 48,6° de la verticale).
const WATER_INDEX = 1.33
// Carré de monde couvert, centré sur l'origine (l'œil) : au-delà, le voile de
// l'eau a déjà mangé le sable.
export const SHADOW_EXTENT = 400
// 0,8 m par texel : les ombres sont floues de plus d'un mètre, et la cuisson
// reste à quelques millisecondes (elle se rejoue pendant un changement d'heure).
const MAP_SIZE = 512
// Soleil : on ne recuit que s'il a déplacé l'ombre d'une cage de ~1 m
// (20 cm pour un bloc) — invisible dans une pénombre de plusieurs mètres.
const SHIFT_STEP = 0.02

/**
 * Glissement horizontal de l'ombre, en mètres par mètre de hauteur d'obstacle,
 * à l'opposé du soleil réfracté. Écrit dans `target` (Vector2, plan xz).
 */
export function shadowShift(sunDirection, target) {
  const flat = Math.hypot(sunDirection.x, sunDirection.z)
  if (flat < 1e-6) return target.set(0, 0)
  // sinus de l'angle à la verticale, dans l'eau (loi de Snell)
  const sine = Math.min(flat / sunDirection.length(), 1) / WATER_INDEX
  const slide = sine / Math.sqrt(1 - sine * sine)
  return target.set(-sunDirection.x / flat * slide, -sunDirection.z / flat * slide)
}

/**
 * Assombrit un canal de la carte jusqu'à `1 - amount(distance)` dans le disque
 * de rayon `reach`. On garde le plus sombre, sans multiplier : deux blocs
 * serrés d'un massif cachent le même soleil, leur recouvrement n'est pas plus noir.
 */
function stamp(data, size, extent, channel, cx, cz, reach, amount) {
  const scale = size / extent, half = size / 2
  const x0 = Math.max(0, Math.floor((cx - reach) * scale + half)), x1 = Math.min(size - 1, Math.ceil((cx + reach) * scale + half))
  const z0 = Math.max(0, Math.floor((cz - reach) * scale + half)), z1 = Math.min(size - 1, Math.ceil((cz + reach) * scale + half))
  for (let j = z0; j <= z1; j++) {
    for (let i = x0; i <= x1; i++) {
      // centre du texel, en mètres (pas de Math.hypot : la cuisson passait de 6 à 30 ms)
      const dx = (i + 0.5 - half) / scale - cx, dz = (j + 0.5 - half) / scale - cz
      const square = dx * dx + dz * dz
      if (square >= reach * reach) continue
      const at = (j * size + i) * 2 + channel
      data[at] = Math.min(data[at], Math.round(255 * (1 - amount(Math.sqrt(square)))))
    }
  }
}

/**
 * Cuit les ombres dans `data` (deux octets par texel : lumière directe gardée,
 * lumière gardée au pied des blocs ; 255 = pleine lumière).
 * @param casters [{ x, z, radius, height: au-dessus du sable, opacity = 1 }]
 * @param shift glissement par mètre de hauteur (voir shadowShift)
 */
export function bakeShadows(casters, shift, data, size, extent) {
  data.fill(255)
  for (const c of casters) {
    const opacity = c.opacity ?? 1, height = Math.max(c.height, 0)
    if (!(c.radius > 0) || opacity <= 0) continue
    // pénombre : s'élargit avec la hauteur de l'obstacle...
    const soft = c.radius * 0.35 + height * 0.4
    // ... et pâlit : la lumière diffuse passe par les côtés
    const dark = opacity * c.radius / (c.radius + height * 0.3)
    const inner = Math.max(c.radius - soft, 0), outer = c.radius + soft
    stamp(data, size, extent, 0, c.x + shift.x * height, c.z + shift.y * height, outer,
      (dist) => dark * (1 - smoothstep(inner, outer, dist)))
    // Au pied d'un bloc, le sable ne voit plus tout le ciel : halo sombre,
    // sans direction, réservé aux obstacles posés (pas aux cages, en surface).
    const grounded = opacity * (1 - smoothstep(4, 14, height))
    if (grounded <= 0) continue
    stamp(data, size, extent, 1, c.x, c.z, c.radius * 1.35,
      (dist) => grounded * (1 - smoothstep(c.radius * 0.6, c.radius * 1.35, dist)) ** 2)
  }
  return data
}

export class FloorShadows {
  constructor() {
    this.strength = 1 // réglage debug : ombre portée
    this.contact = 0.7 // réglage debug : halo sombre au pied des blocs
    this._sources = new Map()
    this._shift = new THREE.Vector2()
    this._baked = new THREE.Vector2(Infinity, Infinity) // glissement de la dernière cuisson
    this._stale = true
    this.map = new THREE.DataTexture(new Uint8Array(MAP_SIZE * MAP_SIZE * 2).fill(255), MAP_SIZE, MAP_SIZE, THREE.RGFormat)
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter
    this.map.needsUpdate = true
    this.uniforms = {
      uShadowMap: { value: this.map },
      uShadowExtent: { value: SHADOW_EXTENT },
      uShadowStrength: { value: 0 },
      uShadowContact: { value: 0 },
    }
  }

  /**
   * Déclare (ou remplace) les obstacles d'une source. À rejouer si la source
   * replace ses obstacles (nouvel `alignToView`) : la carte ne le devine pas.
   */
  set(source, casters) {
    this._sources.set(source, casters)
    this._stale = true
  }

  /** @param turbidity 0–1 : en eau chargée la lumière vient de partout, l'ombre se dissout */
  update(sunDirection, turbidity) {
    // soleil sous l'horizon : plus d'ombre portée, le halo de pied reste
    const sun = clamp((sunDirection.y + 0.02) / 0.2, 0, 1)
    const clear = 1 - 0.7 * clamp(turbidity, 0, 1)
    this.uniforms.uShadowStrength.value = this.strength * sun * clear
    this.uniforms.uShadowContact.value = this.contact * clear

    // De nuit l'ombre portée est éteinte : inutile de la recuire pendant que le
    // soleil tourne sous l'horizon (`_stale` attend le retour du jour).
    if (sun === 0 && this._baked.x !== Infinity) return
    shadowShift(sunDirection, this._shift)
    if (!this._stale && this._shift.distanceTo(this._baked) < SHIFT_STEP) return
    bakeShadows([...this._sources.values()].flat(), this._shift, this.map.image.data, MAP_SIZE, SHADOW_EXTENT)
    this.map.needsUpdate = true
    this._baked.copy(this._shift)
    this._stale = false
  }
}
