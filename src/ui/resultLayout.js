/**
 * Écran G, colonne de gauche (cadrage interface, lot 3) : le panneau
 * d'impact déplié en haut, le récap replié juste dessous. Les deux sont en
 * position fixe et la hauteur de l'impact varie (déplié, replié, petit
 * écran) : on publie son bas dans `--g-stack-top`, que recap.css lit.
 * offsetTop ignore les translations d'arrivée : le récap ne saute pas.
 */
const GAP = 12

export function stackUnder(top) {
  const place = () => {
    const bottom = top.offsetTop + top.offsetHeight
    document.body.style.setProperty('--g-stack-top', `${bottom + GAP}px`)
  }
  new ResizeObserver(place).observe(top)
  window.addEventListener('resize', place)
  place()
}
