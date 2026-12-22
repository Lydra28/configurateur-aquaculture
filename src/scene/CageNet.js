import * as THREE from 'three'
import { DEG } from '../core/math.js'

/**
 * Le filet sous la collerette — références « filet 1/4 » et « saumon-cage-filet » :
 * une poche droite, maillée, cerclée, fermée par un cône lesté.
 *
 * Deux corrections par rapport au premier filet (`?cages=0` le rend tel quel) :
 * - il était un voile uni : la maille est dessinée dans le shader, sans texture ;
 * - il paraissait penché. La caméra immergée couvre ~127° en largeur : loin de
 *   l'axe, un cercle horizontal s'y projette de travers, et les cerclages
 *   ondulaient en S. Chaque filet est donc cisaillé (`netFit`) pour se projeter
 *   comme s'il était face à la caméra, puis remis à la largeur de sa collerette.
 */

const NET_RATIO = 0.92     // rayon du filet / rayon du tube extérieur
const CONE_HEIGHT = 0.16   // en fraction de la hauteur de jupe
const CELLS_AROUND = 60    // mailles sur le tour : ~1 m, agrandies pour rester lisibles à 60 m
const HOOPS = [0.34, 0.67]
const HOOPS_NETTED = [0.25, 0.5, 0.75, 1]

/**
 * Correction de perspective d'un filet vu à l'angle `da` du regard.
 * `lean` : glissement latéral par mètre de profondeur qui annule l'inclinaison.
 * `widen` : ramène le filet redressé à la largeur écran de sa collerette, rendue
 * par l'autre caméra (`shift` = rapport d'ouverture émergée / immergée).
 */
export function netFit(da, shift) {
  const aboveTan = Math.tan(da) * shift
  return { lean: Math.tan(da), widen: Math.cos(da) * (1 + aboveTan * aboveTan) }
}

/** Applique au vecteur horizontal (dx, dz) le glissement du filet `frame`. */
export function leanVector(frame, dx, dz, out) {
  const depth = dx * frame.axisX + dz * frame.axisZ
  out.x = dx + frame.leanX * depth
  out.z = dz + frame.leanZ * depth
  return out
}

/** Pose la jupe : position, étirement vertical, puis cisaillement — d'où la matrice écrite à la main. */
export function poseSkirt(skirt, frame) {
  const scale = new THREE.Matrix4().makeScale(frame.widen, frame.skirtH, frame.widen)
  const { axisX, axisZ, leanX, leanZ } = frame
  skirt.matrix.set(
    1 + leanX * axisX, 0, leanX * axisZ, frame.x,
    0, 1, 0, frame.topY,
    leanZ * axisX, 0, 1 + leanZ * axisZ, frame.z,
    0, 0, 0, 1,
  ).multiply(scale)
  skirt.matrixAutoUpdate = false
  skirt.matrixWorldNeedsUpdate = true
}

/** Le voile uni d'origine. */
export function veilMaterial() {
  return new THREE.MeshLambertMaterial({
    color: 0x0d3038,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
}

/**
 * Le voile maillé. Le fil est filtré selon la taille d'une maille à l'écran :
 * trop fine pour être dessinée, elle devient une teinte moyenne au lieu de
 * scintiller. Sur les bords du cylindre les fils verticaux se resserrent, le
 * filet y paraît donc plus dense, comme un vrai.
 */
export function netMaterial() {
  const material = veilMaterial()
  material.opacity = 1 // la transparence est décidée fil par fil dans le shader
  // Sans ça, three dessine un transparent double face en deux passes et retourne
  // les faces de la première : gl_FrontFacing serait vrai aussi sur la paroi du fond.
  material.forceSinglePass = true
  const uniforms = { uTwine: { value: 0.1 }, uTwineAlpha: { value: 0.64 }, uHaze: { value: 0.09 } }
  material.userData.uniforms = uniforms
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aCell;
        varying vec2 vCell;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCell = aCell;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTwine, uTwineAlpha, uHaze;
        varying vec2 vCell;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 nPixel = clamp(fwidth(vCell), 1e-4, 1.0);
        float nFacing = max(abs(dot(normal, normalize(vViewPosition))), 0.15);
        vec2 nWidth = clamp(vec2(uTwine / nFacing, uTwine), 0.0, 0.8);
        // jamais plus fin qu'un pixel : on élargit le fil et on l'allège d'autant
        vec2 nDrawn = clamp(nWidth, nPixel, vec2(0.8));
        vec2 nDist = abs(fract(vCell - 0.5) - 0.5) * 2.0;
        vec2 nLine = 1.0 - smoothstep(nDrawn - nPixel, nDrawn + nPixel, nDist);
        nLine *= nWidth / nDrawn;
        nLine = mix(nLine, nWidth, smoothstep(0.3, 0.6, nPixel));
        float nCover = 1.0 - (1.0 - nLine.x) * (1.0 - nLine.y);
        // la paroi du fond s'efface derrière celle de devant : deux mailles de
        // même force superposées feraient un moiré
        float nWall = gl_FrontFacing ? 1.0 : 0.45;
        diffuseColor.a = (uHaze + (1.0 - uHaze) * nCover * uTwineAlpha) * nWall;`)
  }
  return material
}

/** Coordonnées comptées en mailles : le shader n'a plus qu'à tracer les entiers. */
function setCells(mesh, along) {
  const uv = mesh.geometry.attributes.uv
  const cells = new Float32Array(uv.count * 2)
  for (let i = 0; i < uv.count; i++) {
    cells[i * 2] = uv.getX(i) * CELLS_AROUND
    cells[i * 2 + 1] = uv.getY(i) * along
  }
  mesh.geometry.setAttribute('aCell', new THREE.BufferAttribute(cells, 2))
}

/**
 * Jupe (voile + cordages + cerclages) + cône, de hauteur 1 : l'étirement du
 * groupe lui donne sa hauteur. Origine = sommet de jupe.
 */
export function buildSkirt(R, { netMat, ropeMat, structMat }, netted) {
  const group = new THREE.Group()
  const r = R * NET_RATIO
  const veil = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 32, 1, true), netMat)
  veil.position.y = -0.5
  group.add(veil)
  const ropeGeometry = new THREE.CylinderGeometry(0.055, 0.055, 1, 4)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    const rope = new THREE.Mesh(ropeGeometry, ropeMat)
    rope.position.set(Math.cos(a) * r, -0.5, Math.sin(a) * r)
    group.add(rope)
  }
  // Cerclages et lest : leur ÉPAISSEUR ne doit pas suivre l'étirement vertical
  // du groupe, `fitSkirt` leur redonne une échelle unitaire.
  const unscaled = []
  for (const level of netted ? HOOPS_NETTED : HOOPS) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 5, 40), ropeMat)
    hoop.rotation.x = Math.PI / 2
    hoop.position.y = -level
    group.add(hoop)
    unscaled.push(hoop)
  }
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(r, R * 0.18, CONE_HEIGHT, 32, 1, true), netMat)
  cone.position.y = -1 - CONE_HEIGHT / 2
  group.add(cone)
  const weight = new THREE.Mesh(new THREE.TorusGeometry(R * 0.2, 0.14, 5, 20), structMat)
  weight.rotation.x = Math.PI / 2
  weight.position.y = -1.17
  group.add(weight)
  unscaled.push(weight)
  return { group, veil, cone, unscaled, radius: r }
}

/** Tout ce qui dépend de la hauteur réelle : épaisseur des cerclages, mailles carrées. */
export function fitSkirt({ veil, cone, unscaled, radius }, frame) {
  // des tores tournés de 90° : leur axe vertical est le z LOCAL
  for (const o of unscaled) o.scale.z = 1 / frame.skirtH
  const cell = 2 * Math.PI * radius * frame.widen / CELLS_AROUND
  setCells(veil, Math.round(frame.skirtH / cell))
  setCells(cone, Math.round(Math.hypot(CONE_HEIGHT * frame.skirtH, radius * 0.8) / cell))
}

/** Repère d'un filet pour la caméra immergée : où il est, combien il mesure, comment il se redresse. */
export function skirtFrame(slot, viewAngle, belowCam, shift, netted) {
  const { da, d, radius } = slot
  const { lean, widen } = netted ? netFit(da, shift) : { lean: 0, widen: 1 }
  const tanHalfV = Math.tan(belowCam.fov * DEG * 0.5)
  // La projection verticale dépend de la profondeur PERPENDICULAIRE à l'axe de
  // visée (d·cos da), pas de la distance radiale — sans ça les cages excentrées
  // avaient une jupe trop courte et un volume décalé.
  const zPerp = d * Math.cos(da)
  return {
    x: Math.cos(viewAngle + da) * d,
    z: Math.sin(viewAngle + da) * d,
    // sommet au-dessus du haut du cadre immergé : la ligne du composite ondule
    // de ±5 % d'écran, la marge la couvre. Elle se calcule sur le bord LOIN de
    // l'ouverture (+ rayon) : vu par en dessous, c'est lui qui redescend.
    topY: belowCam.position.y + tanHalfV * (zPerp + radius * widen) * 1.08,
    // hauteur en unités de collage : ~28 % de bande de jupe + cône court
    skirtH: 0.28 * 2 * tanHalfV * zPerp,
    // hauteur qui projette SUR la ligne au centre de la cage : le volume utile
    // (visible) va de là au bas — les poissons s'y calent
    lineY: belowCam.position.y + tanHalfV * zPerp,
    radius,                      // la vraie cage : son ombre, son dépôt au fond
    netRadius: radius * widen,   // le filet dessiné : ce qui nage ou tombe dedans
    widen,
    axisX: Math.cos(viewAngle),
    axisZ: Math.sin(viewAngle),
    leanX: -Math.sin(viewAngle) * lean,
    leanZ: Math.cos(viewAngle) * lean,
  }
}
