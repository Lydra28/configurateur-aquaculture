/**
 * Verre liquide : chaque panneau `.cfg-surface` devient une LENTILLE.
 * Le centre reste net ; seul le biseau (les bords arrondis) tord le décor
 * vu au travers.
 * Retour Romain du 2026-12-02 : le bruit aléatoire faisait
 * « glassmorphisme », pas « liquid glass ».
 *
 * La souris y « nage » : voir glassSwim.js.
 *
 * Technique : un filtre SVG par panneau, branché en `backdrop-filter`.
 * Sa carte de déplacement est calculée à la taille exacte du panneau
 * (rayon compris) et recalculée quand il change de taille. Seuls Chrome et
 * Edge appliquent un filtre SVG au décor de fond : ailleurs, on ne fait rien
 * et theme.css garde le verre flou.
 */

import { dropMarkup, swim } from './glassSwim.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const BEZEL = 48 // px : largeur du biseau qui réfracte
const STRENGTH = 40 // px : déplacement maximal au bord
const SMALL_BEZEL = 0.33 // part de la plus petite dimension, plafond du biseau
// paliers du score (écran E) et boutons en verre blanc : du verre sans
// porter la classe des panneaux
const GLASS = '.cfg-surface, .jr-tiers li, .cfg-button, .cta-back, .jr-button'
const TAIL = 'blur(2px) saturate(1.5)'

/** Chrome et Edge : seuls à appliquer un filtre SVG en backdrop-filter. */
function supportsRefraction() {
  const brands = navigator.userAgentData?.brands
  if (brands) return brands.some((b) => b.brand === 'Chromium')
  return /Chrome\//.test(navigator.userAgent) && !/Firefox|FxiOS/.test(navigator.userAgent)
}

/**
 * Carte de déplacement d'un rectangle arrondi : rouge = décalage horizontal,
 * vert = vertical, 128 = aucun. Dans le biseau, on va chercher le décor plus
 * à l'INTÉRIEUR du panneau, d'autant plus qu'on est près du bord : le bord
 * agit comme le rebord bombé d'une vitre épaisse.
 */
export function displacementMap(width, height, radius, bezel = BEZEL) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(width, height)
  const data = image.data
  const hx = width / 2 - radius
  const hy = height / 2 - radius
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [dx, dy] = refraction(x + 0.5 - width / 2, y + 0.5 - height / 2, hx, hy, radius, bezel)
      const i = (y * width + x) * 4
      data[i] = 128 + dx * 127
      data[i + 1] = 128 + dy * 127
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

/** Vecteur de déplacement (-1..1) en un point, repère centré sur le panneau. */
function refraction(px, py, hx, hy, radius, bezel) {
  const qx = Math.abs(px) - hx
  const qy = Math.abs(py) - hy
  let nx = 0
  let ny = 0
  let inside // distance au bord, vers l'intérieur
  if (qx > 0 && qy > 0) {
    const len = Math.hypot(qx, qy)
    inside = radius - len
    nx = qx / len
    ny = qy / len
  } else if (qx > qy) {
    inside = radius - qx
    nx = 1
  } else {
    inside = radius - qy
    ny = 1
  }
  if (inside >= bezel || inside < 0) return [0, 0]
  // profil bombé : nul au fond du biseau, maximal au bord
  const m = (1 - inside / bezel) ** 2
  return [-Math.sign(px) * nx * m, -Math.sign(py) * ny * m]
}

function filterMarkup(id, width, height, map, strength) {
  // biseau d'abord (« bent »), puis la goutte qui suit la souris (glassSwim.js)
  return `
    <filter id="${id}" x="0" y="0" width="${width}" height="${height}"
            filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feImage href="${map}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map" />
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${strength * 2}"
                         xChannelSelector="R" yChannelSelector="G" result="bent" />
      ${dropMarkup(id, width, height)}
    </filter>`
}

function lens(svg, element, index) {
  const id = `nemo-lens-${index}`
  let size = { width: 0, height: 0 }
  let queued = false
  const update = () => {
    queued = false
    const width = Math.round(element.offsetWidth)
    const height = Math.round(element.offsetHeight)
    // la carte se recalcule pixel par pixel (≈ 400 000 sur un panneau) :
    // on ignore les écarts de 2 px qu'un défilement ou une transition produit
    if (!width || !height) return
    if (Math.abs(width - size.width) <= 2 && Math.abs(height - size.height) <= 2) return
    size = { width, height }
    const radius = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0, width / 2, height / 2)
    // petite pièce (sélecteur, paliers) : biseau réduit au tiers de sa hauteur,
    // sinon tout est biseau et le verre devient un flou uniforme
    const bezel = Math.min(BEZEL, Math.min(width, height) * SMALL_BEZEL)
    const strength = STRENGTH * bezel / BEZEL
    svg.querySelector(`#${id}`)?.remove()
    svg.insertAdjacentHTML('beforeend', filterMarkup(id, width, height, displacementMap(width, height, radius, bezel), strength))
    element.style.backdropFilter = `url(#${id}) ${TAIL}`
  }
  // un recalcul par image au plus, même si la fenêtre change de taille en continu
  new ResizeObserver(() => {
    if (!queued) { queued = true; requestAnimationFrame(update) }
  }).observe(element)
  update()
  swim(element, svg, id)
}

/** Branche le verre liquide sur toutes les surfaces, présentes et à venir. */
export function mountLiquidGlass() {
  if (!supportsRefraction()) return
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  document.body.appendChild(svg)

  const seen = new WeakSet()
  let count = 0
  const scan = () => document.querySelectorAll(GLASS).forEach((element) => {
    if (seen.has(element)) return
    seen.add(element)
    lens(svg, element, count++)
  })
  scan()
  // le parcours, le guide et le récap montent leurs surfaces plus tard, parfois
  // à l'intérieur d'un panneau : on observe tout l'arbre, un scan par image au plus
  let pending = false
  // shortcut: une vitre retirée du DOM garde son filtre et ses écouteurs ;
  // aucune ne l'est aujourd'hui, revoir si le guide ou le récap se démontent
  new MutationObserver((mutations) => {
    // nos propres écritures dans le <svg> des filtres ne demandent pas de scan
    if (pending || mutations.every((m) => svg.contains(m.target))) return
    pending = true
    requestAnimationFrame(() => { pending = false; scan() })
  }).observe(document.body, { childList: true, subtree: true })
}
