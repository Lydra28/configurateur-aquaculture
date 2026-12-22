import * as THREE from 'three'

/**
 * Ce qui vit accroché au récif : où le poser, et dans quel sens.
 *
 * Règles tirées des photos (30/11/2026) :
 * - les laminaires poussent en bouquet sur le DESSUS des blocs ;
 * - le fucus garnit le haut des flancs ;
 * - les anémones font des taches rouges sur les flancs, par petits groupes ;
 * - les oursins se serrent dans les creux, au bas des blocs, à plusieurs —
 *   et là où ils broutent, pas de laminaires : un bloc porte l'un ou l'autre.
 *
 * Tout est posé sur la surface réelle du bloc (`radiusAt`), jamais à
 * l'intérieur d'un bloc voisin ni sous le sable.
 */

const UP = new THREE.Vector3(0, 1, 0)
const _local = new THREE.Vector3()

const _side = new THREE.Vector3(), _other = new THREE.Vector3()
const EPSILON = 0.05

/** Point de la surface d'un bloc dans une direction locale, et sa normale dans le monde. */
function surfaceAt(block, dir) {
  const local = (d) => d.clone().multiplyScalar(block.radiusAt(d.x, d.y, d.z))
  const here = local(dir)
  // Normale RÉELLE (bosses et cassures comprises), par deux points voisins
  // de la surface ; celle d'un simple ellipsoïde faisait pencher à côté.
  _side.set(dir.y, dir.z, dir.x).cross(dir)
  if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0).cross(dir)
  _side.normalize()
  _other.crossVectors(dir, _side)
  const a = local(dir.clone().addScaledVector(_side, EPSILON).normalize()).sub(here)
  const b = local(dir.clone().addScaledVector(_other, EPSILON).normalize()).sub(here)
  const normal = a.cross(b)
  if (normal.dot(dir) < 0) normal.negate()
  // passage au monde : une normale se divise par l'échelle, puis tourne
  normal.divide(block.scale).normalize().applyQuaternion(block.quaternion)
  return { point: here.applyMatrix4(block.matrix), normal }
}

function buried(blocks, self, point) {
  for (const block of blocks) {
    if (block === self) continue
    _local.copy(point).applyMatrix4(block.inverse)
    const length = _local.length()
    if (length < 1e-4) return true
    if (length < block.radiusAt(_local.x / length, _local.y / length, _local.z / length) * 0.98) return true
  }
  return false
}

/** Matrice d'un objet posé en `point`, dressé entre la verticale et la normale. */
function seat(point, normal, lean, scale, yaw) {
  const axis = UP.clone().lerp(normal, lean).normalize()
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, axis)
    .multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
  // légèrement enfoncé : pas de jour entre le pied et la roche
  const position = point.clone().addScaledVector(axis, -0.06 * scale)
  return new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(scale, scale, scale))
}

/**
 * @param blocks  [{ matrix, inverse, quaternion, scale, radiusAt, host }]
 * @param floorAt (x, z) → hauteur du sable
 * @param laminariaYaw cap commun des laminaires (le courant) ; null = au hasard
 * @returns { laminaria, fucus, urchins, anemones } : tableaux de Matrix4, mélangés
 */
export function populateReef(blocks, rnd, floorAt, laminariaYaw = null) {
  const out = { laminaria: [], fucus: [], urchins: [], anemones: [] }
  const dir = new THREE.Vector3()
  const randomDir = () => {
    const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, h = Math.sqrt(1 - y * y)
    return dir.set(Math.cos(a) * h, y, Math.sin(a) * h)
  }
  /** Tire un point du bloc dont la normale monte entre minUp et maxUp ; null si rien de libre. */
  const pick = (block, minUp, maxUp, around = null, spread = 0) => {
    for (let attempt = 0; attempt < 30; attempt++) {
      if (around) dir.copy(around).add(_local.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(spread)).normalize()
      else randomDir()
      const spot = surfaceAt(block, dir)
      if (spot.normal.y < minUp || spot.normal.y > maxUp) continue
      if (spot.point.y < floorAt(spot.point.x, spot.point.z) + 0.3) continue
      if (buried(blocks, block, spot.point)) continue
      return { ...spot, dir: dir.clone() }
    }
    return null
  }
  const group = (block, list, { groups, members, minUp, maxUp, lean, scale, yaw = null }) => {
    for (let g = 0; g < groups; g++) {
      const head = pick(block, minUp, maxUp)
      if (!head) continue
      const count = members[0] + Math.floor(rnd() * (members[1] - members[0] + 1))
      for (let m = 0; m < count; m++) {
        const spot = m === 0 ? head : pick(block, minUp - 0.25, maxUp + 0.25, head.dir, 0.3)
        if (!spot) continue
        const size = scale[0] + rnd() * (scale[1] - scale[0]), turn = rnd()
        list.push(seat(spot.point, spot.normal, lean, size, yaw === null ? turn * Math.PI * 2 : yaw + (turn - 0.5) * 1.1))
      }
    }
  }

  for (const block of blocks.filter((b) => b.host)) {
    const size = (block.scale.x + block.scale.z) / 2
    const grazed = rnd() < 0.4 // bloc à oursins : pelé, sans laminaires
    if (grazed) {
      group(block, out.urchins, { groups: Math.round(size * 0.6), members: [3, 5], minUp: -0.3, maxUp: 0.3, lean: 1, scale: [1.8, 2.6] })
    } else {
      group(block, out.laminaria, { groups: Math.round(size * 0.9), members: [1, 2], minUp: 0.55, maxUp: 1, lean: 0.25, scale: [1.1, 1.8], yaw: laminariaYaw })
    }
    group(block, out.fucus, { groups: Math.round(size * (grazed ? 0.5 : 1.2)), members: [1, 2], minUp: 0.15, maxUp: 0.8, lean: 0.7, scale: [1.2, 2] })
    group(block, out.anemones, { groups: size > 4 ? 2 : 1, members: [3, 6], minUp: -0.1, maxUp: 0.55, lean: 1, scale: [1.2, 2] })
  }
  // Mélangées : réduire le nombre affiché éclaircit tout le récif, pas un seul bloc.
  for (const list of Object.values(out)) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      const swap = list[i]; list[i] = list[j]; list[j] = swap
    }
  }
  return out
}
