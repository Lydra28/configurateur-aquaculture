/**
 * La souris « nage » dans le verre liquide (demande de Romain, 2026-12-03).
 * Sous le pointeur, une goutte bombée grossit le décor vu au travers ; elle
 * suit la souris avec un temps de retard, comme freinée par l'eau, et
 * s'enfle quand on bouge vite, puis se calme. En sortant, elle se résorbe.
 *
 * Technique : la goutte est une petite carte de déplacement (feImage) que
 * l'on déplace dans le filtre de la vitre (liquidGlass.js) ; seule la vitre
 * survolée est animée, et rien ne tourne quand la souris est ailleurs.
 */

const FOLLOW = 0.16 // part du chemin rattrapée à chaque image : le retard de l'eau
const SETTLE = 0.1 // vitesse à laquelle la goutte enfle ou se résorbe
const CALM = 0.93 // perte d'élan par image
const REST = 0.45 // ampleur de la goutte souris immobile (0..1)
const maps = new Map()

/** Rayon de la goutte selon la taille de la vitre : plus petite sur un bouton. */
export function dropRadius(width, height) {
  return Math.round(Math.max(24, Math.min(90, Math.min(width, height) * 0.45)))
}

/** Force maximale (px) de la goutte : bornée pour garder le texte lisible. */
export function dropStrength(radius) {
  return Math.round(radius * 0.5)
}

/**
 * Carte d'une goutte de rayon r : au centre et au bord, rien ; entre les
 * deux, on va chercher le décor plus près du centre (effet loupe).
 */
export function dropMap(radius) {
  if (maps.has(radius)) return maps.get(radius)
  const size = radius * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - radius) / radius
      const dy = (y + 0.5 - radius) / radius
      const fall = Math.max(0, 1 - (dx * dx + dy * dy)) ** 2
      const i = (y * size + x) * 4
      image.data[i] = 128 - dx * fall * 200
      image.data[i + 1] = 128 - dy * fall * 200
      image.data[i + 2] = 128
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  const url = canvas.toDataURL()
  maps.set(radius, url)
  return url
}

/** Primitives SVG de la goutte, à placer après la réfraction du biseau. */
export function dropMarkup(id, width, height) {
  const radius = dropRadius(width, height)
  return `
      <feFlood flood-color="rgb(128,128,128)" result="calm" />
      <feImage id="${id}-drop" href="${dropMap(radius)}" x="-9999" y="-9999"
               width="${radius * 2}" height="${radius * 2}" preserveAspectRatio="none" result="drop" />
      <feMerge result="water"><feMergeNode in="calm" /><feMergeNode in="drop" /></feMerge>
      <feDisplacementMap id="${id}-swim" in="bent" in2="water" scale="0" xChannelSelector="R" yChannelSelector="G" />`
}

/** Position du pointeur dans la vitre ; souris et stylet seulement. */
function listen(element, onMove, onLeave) {
  const at = (event) => {
    const box = element.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  element.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') onMove(at(event), true)
  })
  element.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch') onMove(at(event), false)
  })
  element.addEventListener('pointerleave', onLeave)
}

/** Anime la goutte d'une vitre ; `id` est celui de son filtre. */
export function swim(element, svg, id) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const pos = { x: 0, y: 0 }
  const target = { x: 0, y: 0 }
  let inside = false
  let energy = 0
  let amp = 0
  let frame = 0

  const step = () => {
    const drop = svg.querySelector(`#${id}-drop`)
    const shift = svg.querySelector(`#${id}-swim`)
    if (!drop || !shift) { frame = 0; return }
    // vitre masquée sous le pointeur (passage G → H-1) : pointerleave peut
    // ne jamais partir, la goutte se résorbe comme si la souris était sortie
    if (inside && getComputedStyle(element).visibility === 'hidden') inside = false
    pos.x += (target.x - pos.x) * FOLLOW
    pos.y += (target.y - pos.y) * FOLLOW
    energy *= CALM
    amp += ((inside ? REST + (1 - REST) * energy : 0) - amp) * SETTLE
    const radius = Number(drop.getAttribute('width')) / 2
    drop.setAttribute('x', (pos.x - radius).toFixed(1))
    drop.setAttribute('y', (pos.y - radius).toFixed(1))
    // goutte résorbée et souris partie : on s'arrête
    frame = !inside && amp < 0.01 ? 0 : requestAnimationFrame(step)
    shift.setAttribute('scale', frame ? (dropStrength(radius) * 2 * amp).toFixed(2) : '0')
  }

  listen(element, (point, entering) => {
    // l'élan vient de la distance parcourue : on nage plus fort en allant vite
    if (entering) Object.assign(pos, point)
    else energy = Math.min(1, energy + Math.hypot(point.x - target.x, point.y - target.y) / 80)
    Object.assign(target, point)
    inside = true
    if (!frame) frame = requestAnimationFrame(step)
  }, () => {
    inside = false
    if (!frame) frame = requestAnimationFrame(step)
  })
}
