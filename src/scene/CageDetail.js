import * as THREE from 'three'
import { trialMaterial } from '../render/PbrTrial.js'

/**
 * Détail des collerettes — d'après quatre photos fournies par Romain le
 * 30/11/2026 (cages circulaires à double tube : supports moulés en A posés à
 * cheval sur les tubes, main courante orange, caillebotis orange par
 * sections, filet de retenue noir jusqu'à la main courante, filet
 * anti-oiseaux vert tendu vers un anneau central surélevé).
 *
 * La collerette validée (tubes, montants, bouées) ne change pas : tout ce qui
 * est ici s'AJOUTE dans un groupe à part, que `FarmCages.setDetail(false)`
 * masque. Ce sont des surfaces plus larges et colorées — c'est ce qui manquait
 * pour que la cage accroche la lumière et se lise de loin.
 *
 * Un feu de signalisation par cage : éteint le jour, il s'allume quand le
 * soleil baisse (couleur au-delà de 1, le halo du post-traitement le fait
 * rayonner). L'océan en dessine le reflet (voir ocean.frag.js).
 */

const BRACKETS = 20
export const ROPE_COLOR = 0x3f9a80
const LAMP_COLORS = [[7, 0.45, 0.3], [6, 5.6, 4.6], [0.4, 6, 1.4]] // rouge, blanc, vert

/** Matériaux partagés par les trois cages. */
export function cageDetailMaterials() {
  const veil = { transparent: true, side: THREE.DoubleSide, depthWrite: false }
  return {
    bracket: trialMaterial({ color: 0x5f8fc9 }, { roughness: 0.3, metalness: 0 }),
    orange: trialMaterial({ color: 0xe07a18 }, { roughness: 0.35, metalness: 0 }),
    deck: trialMaterial({ color: 0xd98a1e, side: THREE.DoubleSide }, { roughness: 0.6, metalness: 0 }),
    dark: trialMaterial({ color: 0x15181b }, { roughness: 0.25, metalness: 0 }),
    jumpNet: new THREE.MeshLambertMaterial({ color: 0x0e1214, opacity: 0.5, ...veil }),
    birdNet: new THREE.MeshLambertMaterial({ color: 0x3fa888, opacity: 0.1, ...veil }),
    // non éclairées (des lignes) : FarmCages les assombrit avec le jour
    ropes: new THREE.LineBasicMaterial({ color: ROPE_COLOR, transparent: true, opacity: 0.4 }),
  }
}

/** Support moulé : selle à cheval sur les deux tubes, montant en A jusqu'à la main courante. */
function buildBracketGeometry(span) {
  const half = span / 2
  const shape = new THREE.Shape()
  shape.moveTo(-half, -0.05)
  shape.lineTo(half, -0.05)
  shape.lineTo(half, 0.5)
  shape.lineTo(0.17, 1.5)
  shape.lineTo(-0.17, 1.5)
  shape.lineTo(-half, 0.5)
  shape.closePath()
  const hole = new THREE.Path()
  hole.moveTo(-half + 0.3, 0.62)
  hole.lineTo(half - 0.3, 0.62)
  hole.lineTo(0, 1.2)
  hole.closePath()
  shape.holes.push(hole)
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false })
  geometry.translate(0, 0, -0.15) // x = radial, y = haut, z = tangent
  return geometry
}

/**
 * @param R rayon du tube extérieur (m) — mêmes proportions que FarmCages
 * @returns { group, lamp, lampColor } ; `lampColor` = couleur pleine du feu
 */
export function buildCageDetail(R, index, mats) {
  const group = new THREE.Group()
  const mid = R * 0.93 // rayon de la main courante, entre les deux tubes
  const dummy = new THREE.Object3D()
  const slot = (Math.PI * 2) / BRACKETS

  const brackets = new THREE.InstancedMesh(buildBracketGeometry(R * 0.14 + 0.7), mats.bracket, BRACKETS)
  for (let i = 0; i < BRACKETS; i++) {
    const a = i * slot
    dummy.position.set(Math.cos(a) * mid, 0, Math.sin(a) * mid)
    dummy.rotation.set(0, -a, 0)
    dummy.updateMatrix()
    brackets.setMatrixAt(i, dummy.matrix)
  }
  group.add(brackets)

  const rail = new THREE.Mesh(new THREE.TorusGeometry(mid, 0.13, 6, 64), mats.orange)
  rail.rotation.x = Math.PI / 2
  rail.position.y = 1.35
  group.add(rail)

  // Caillebotis : deux travées sur quatre, posées sur les tubes entre les supports.
  const panelGeometry = new THREE.RingGeometry(R * 0.86 + 0.05, R - 0.05, 4, 1, 0, slot * 0.78)
  panelGeometry.rotateX(-Math.PI / 2)
  const panels = new THREE.InstancedMesh(panelGeometry, mats.deck, BRACKETS / 2)
  let placed = 0
  for (let i = 0; i < BRACKETS; i++) {
    if (i % 4 >= 2) continue
    dummy.position.set(0, 0.44, 0)
    dummy.rotation.set(0, -(i * slot + slot * 0.5 + slot * 0.39), 0)
    dummy.updateMatrix()
    panels.setMatrixAt(placed++, dummy.matrix)
  }
  group.add(panels)

  // Filet de retenue : il dépasse de l'eau jusqu'à la main courante.
  const jumpNet = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.88, R * 0.88, 1.15, 48, 1, true), mats.jumpNet)
  jumpNet.position.y = 0.78
  group.add(jumpNet)

  // Filet anti-oiseaux : tendu de la main courante vers un anneau central surélevé.
  const hub = R * 0.3, top = 2.3
  const ring = new THREE.Mesh(new THREE.TorusGeometry(hub, 0.08, 5, 32), mats.dark)
  ring.rotation.x = Math.PI / 2
  ring.position.y = top
  const float = new THREE.Mesh(new THREE.TorusGeometry(hub, 0.16, 6, 32), mats.dark)
  float.rotation.x = Math.PI / 2
  float.position.y = 0.08
  group.add(ring, float)
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, top, 5), mats.dark, 6)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    dummy.position.set(Math.cos(a) * hub, top / 2, Math.sin(a) * hub)
    dummy.rotation.set(0, 0, 0)
    dummy.updateMatrix()
    posts.setMatrixAt(i, dummy.matrix)
  }
  group.add(posts)
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(hub, mid, top - 1.35, 48, 1, true), mats.birdNet)
  cone.position.y = (top + 1.35) / 2
  const cap = new THREE.Mesh(new THREE.CircleGeometry(hub, 32), mats.birdNet)
  cap.rotation.x = -Math.PI / 2
  cap.position.y = top
  group.add(cone, cap)
  // Ralingues du filet : ce sont elles qui le font lire comme un filet tendu.
  const lines = []
  for (let i = 0; i < BRACKETS; i++) {
    const a = (i + 0.5) * slot
    lines.push(Math.cos(a) * mid, 1.35, Math.sin(a) * mid, Math.cos(a) * hub, top, Math.sin(a) * hub)
  }
  const ropes = new THREE.LineSegments(new THREE.BufferGeometry(), mats.ropes)
  ropes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  group.add(ropes)

  // Feu de signalisation, sur un mât au-dessus de la main courante.
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.07), mats.dark)
  mast.position.set(mid, 1.75, 0)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0c0c0c }))
  lamp.position.set(mid, 2.2, 0)
  group.add(mast, lamp)

  return { group, lamp, lampColor: LAMP_COLORS[index % LAMP_COLORS.length] }
}
