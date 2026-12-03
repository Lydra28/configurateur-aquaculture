import * as THREE from 'three'
import { clamp, lerp, viewAngleOf } from '../core/math.js'
import { FLOOR_Y, floorHeight } from './Underwater.js'
import { SURGE_GLSL } from './swayMaterial.js'
import { KELP_SLOTS as SLOTS } from './kelpSlots.js'

/**
 * Forêt de kelp géant (références fournies par Romain le 25/11/2026 : forêts
 * de Macrocystis vues en plongée — colonnes montant du fond à la surface,
 * lames dorées en rétro-éclairage, panache au sommet).
 *
 * Un plant = UNE géométrie fusionnée : trois stipes fins qui s'enroulent, des
 * lames attachées en spirale tout du long (rubans vrillés, plus longs et
 * plus denses vers le haut), un panache sommital. Trois variantes, instanciées.
 *
 * Mouvement (vertex shader, aucun coût CPU), refait le 01/12/2026 d'après
 * quatre vidéos fournies par Romain : toutes les colonnes PENCHENT du même
 * côté, celui du courant, et se balancent ensemble, lentement et peu — la
 * houle partagée de `swayMaterial.js`, qui remonte le stipe avec un léger
 * retard. Les lames traînent sous le courant, suivent la houle en retard et
 * frémissent à peine. (Avant : chaque colonne avait sa phase et sa direction,
 * avec jusqu'à 4 m de débattement — la forêt s'agitait en désordre.)
 *
 * Cadrage : les colonnes sont plantées PAR RAPPORT AU REGARD (comme les
 * poissons garantis), surtout dans la moitié gauche et au lointain — la
 * moitié droite est réservée aux cages. Fines, elles ne masquent pas la
 * bande de sable (le premier plan de laminaires avait été retiré pour ça).
 *
 * Récit (applyEcosystem) : le kelp vit de lumière. Eau chargée ou vivant en
 * recul : les colonnes brunissent, perdent leur lueur, puis se raréfient
 * (il en reste toujours quelques-unes, ternes — un milieu mort n'est pas vide).
 */

const HEIGHT = 40 // hauteur de la géométrie, en mètres ; l'instance la remet à l'échelle

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * Un plant entier, pied à l'origine, sommet vers +Y.
 * @param rich lames plus larges, plus longues et plus nombreuses (03/12/2026) ;
 *             false = le plant d'avant
 */
function buildKelpGeometry(seed, rich = true) {
  const rnd = seededRandom(seed)
  const positions = [], colors = [], kelp = [], sides = [], indices = []
  // Un pied porte plusieurs stipes qui s'enroulent : la colonne est une
  // gerbe hirsute, pas une tige à barreaux. Chacun serpente à sa façon.
  const makeStipe = () => {
    const px = rnd() * 6.28, pz = rnd() * 6.28
    const ox = (rnd() - 0.5) * 0.5, oz = (rnd() - 0.5) * 0.5
    const wander = 0.8 + rnd() * 0.7
    return (t) => new THREE.Vector3(
      ox + Math.sin(t * 5.2 + px) * wander * t, t * HEIGHT, oz + Math.cos(t * 4.1 + pz) * wander * t)
  }
  const stipes = [makeStipe(), makeStipe(), makeStipe()]

  // Ruban : `points` + vecteur de largeur par point ; attributs de mouvement.
  // `blade` : le ruban est une lame (matière détaillée), pas un stipe.
  const ribbon = (points, widths, colorAt, heightAt, phase, alongAt, blade = false) => {
    const base = positions.length / 3
    points.forEach((p, i) => {
      const w = widths[i]
      positions.push(p.x - w.x, p.y - w.y, p.z - w.z, p.x + w.x, p.y + w.y, p.z + w.z)
      const c = colorAt(i / (points.length - 1))
      colors.push(...c, ...c)
      const h = heightAt(i), b = alongAt(i)
      kelp.push(h, b, phase, h, b, phase)
      // bord gauche -1, bord droit +1 ; 3 = stipe (pas de matière de lame)
      sides.push(blade ? -1 : 3, blade ? 1 : 3)
      if (i > 0) {
        const a = base + (i - 1) * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    })
  }

  // --- Stipes : deux rubans croisés chacun, lisibles sous tous les angles --
  const STIPE = [0.13, 0.13, 0.06]
  for (const stipeAt of stipes) {
    for (const axis of [new THREE.Vector3(0.06, 0, 0), new THREE.Vector3(0, 0, 0.06)]) {
      const points = [], widths = []
      for (let i = 0; i <= 40; i++) { points.push(stipeAt(i / 40)); widths.push(axis) }
      ribbon(points, widths, () => STIPE, (i) => i / 40, 0, () => 0)
    }
  }

  // --- Lames : en spirale le long des stipes, panache au sommet -----------
  const up = new THREE.Vector3(0, 1, 0)
  const blade = (stipeAt, t, azimuth, length, lift) => {
    const root = stipeAt(t)
    const out = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth))
    const side = new THREE.Vector3(-out.z, 0, out.x)
    const phase = rnd()
    const twist = (rnd() - 0.5) * 3.4
    const droop = 0.45 + rnd() * 0.75  // poids de la lame : aucune ne retombe pareil
    const curl = (rnd() - 0.5) * 0.9   // elle part aussi de travers
    const ruffle = rnd() * 6.28
    const points = [], widths = []
    const N = 6
    for (let i = 0; i <= N; i++) {
      const s = i / N
      // La lame part de son attache, puis retombe et s'incurve.
      points.push(root.clone()
        .addScaledVector(out, length * s * (0.55 + 0.45 * Math.cos(lift)))
        .addScaledVector(side, length * curl * s * s)
        .addScaledVector(up, length * (Math.sin(lift) * s - droop * s * s
          + Math.sin(s * 8.0 + ruffle) * 0.035)))
      // Profil lancéolé, face plutôt verticale (visible de côté), vrillée.
      const half = length * (rich ? 0.17 : 0.105) * Math.sin(Math.PI * Math.pow(0.06 + 0.94 * s, 0.75))
      const angle = 1.15 + twist * s
      widths.push(up.clone().multiplyScalar(Math.sin(angle) * half)
        .addScaledVector(side, Math.cos(angle) * half))
    }
    // Brun olive à l'attache, doré au bout (références) ; quelques lames
    // vieillies, plus jaunes. Le haut de la colonne reçoit plus de lumière.
    const tone = 0.7 + rnd() * 0.6
    const aged = rnd() < 0.18
    // Rouge poussé : la lumière ambiante est cyan, un albédo « doré » neutre
    // ressortirait vert vif.
    const root0 = [0.13 * tone, 0.10 * tone, 0.04 * tone]
    const tip = aged
      ? [0.68 * tone, 0.40 * tone, 0.08 * tone]
      : [lerp(0.36, 0.60, t) * tone, lerp(0.27, 0.38, t) * tone, 0.07 * tone]
    ribbon(points, widths,
      (s) => [lerp(root0[0], tip[0], s), lerp(root0[1], tip[1], s), lerp(root0[2], tip[2], s)],
      () => t, phase, (i) => i / N, true)
  }
  const perStipe = rich ? 70 : 52
  const reach = rich ? 1.2 : 1
  for (const stipeAt of stipes) {
    for (let k = 0; k < perStipe; k++) {
      const t = 0.04 + 0.94 * Math.pow((k + rnd()) / perStipe, 0.8)
      blade(stipeAt, t, k * 2.4 + rnd() * 1.6,
        lerp(1.3, 3.0, t) * (0.55 + rnd() * 0.9) * reach, -0.35 + rnd() * 1.4)
    }
    for (let k = 0; k < 7; k++) {
      blade(stipeAt, 0.94 + rnd() * 0.06, rnd() * 6.28, 2.6 + rnd() * 2.2, 0.5 + rnd() * 0.9)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aKelp', new THREE.Float32BufferAttribute(kelp, 3))
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export class KelpForest {
  /**
   * @param current uniform partagé `{ value: Vector2 }` : sens du courant dans le monde
   * @param detailed false = le kelp d'avant (plant et matière), pour comparer
   */
  constructor({ current = { value: new THREE.Vector2(1, 0) }, detailed = true } = {}) {
    this.group = new THREE.Group()
    this.uniforms = {
      uTime: { value: 0 },
      uCurrent: current,
      uKelpSway: { value: 1 }, // réglage debug ; 0 = colonnes figées
      uKelpLean: { value: 1 }, // réglage debug ; 0 = plus de pente permanente (la houle pousse encore)
      uKelpLight: { value: new THREE.Color() },
      // Matière des lames (03/12/2026, références « kelp-mouvement-reel-lames ») :
      // 0 = l'aplat d'avant, 1 = bords ondulés, nervure, plis, contre-jour.
      uKelpDetail: { value: detailed ? 1 : 0 },
      uKelpSun: { value: new THREE.Vector3(0, 1, 0) }, // soleil vu depuis le fond
    }
    this.glow = 0.55 // réglage debug : lueur des lames en rétro-éclairage
    this._vigor = 1
    this._alive = 1
    this._placed = false
    this._rnd = seededRandom(20261125)

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform vec2 uCurrent;
          uniform float uKelpSway;
          uniform float uKelpLean;
          attribute vec3 aKelp; // (hauteur 0-1, abscisse sur la lame 0-1, phase)
          attribute float aSide; // -1 / +1 d'un bord à l'autre de la lame ; 3 = stipe
          uniform vec3 uKelpSun;
          varying float vKelpGlow;
          varying vec4 vKelpUv;  // (travers, long de la lame, phase, hauteur sur la colonne)
          varying float vKelpBack; // 1 quand on regarde vers le soleil à travers la lame
          ${SURGE_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 kRoot = instanceMatrix[3].xz;
          vec2 kAcross = vec2(-uCurrent.y, uCurrent.x);
          float kBend = aKelp.x * aKelp.x;
          // La colonne : penchée par le courant, balancée par la houle (qui
          // remonte le stipe avec retard). Mètres dans le monde.
          float kSurge = surge(kRoot, uCurrent, uTime, aKelp.x * 1.1);
          vec2 kPush = uCurrent * (uKelpLean * 3.2 + kSurge * 1.1 * uKelpSway) * kBend
                     + kAcross * sin(uTime * 0.41 + dot(kRoot, kAcross) * 0.06 + 2.1) * 0.3 * uKelpSway * kBend;
          // Les lames : elles traînent sous le courant, suivent la houle en
          // retard, et frémissent à leur propre phase.
          float kTip = aKelp.y * aKelp.y;
          float kPhase = aKelp.z * 6.2832;
          float kLate = surge(kRoot, uCurrent, uTime, aKelp.x * 1.1 + 0.9);
          kPush += uCurrent * (uKelpLean * 0.5 + kLate * 0.45 * uKelpSway) * kTip
                 + kAcross * sin(uTime * 2.1 + kPhase) * 0.1 * uKelpSway * kTip;
          float kDrop = (uKelpLean * 0.25 + abs(kLate) * 0.12 * uKelpSway) * kTip
                      - sin(uTime * 1.6 + kPhase * 1.7) * 0.06 * uKelpSway * aKelp.y;
          transformed += surgeToLocal(instanceMatrix, vec3(kPush.x, -kDrop, kPush.y));
          vKelpGlow = (0.35 + 0.65 * aKelp.x) * (0.4 + 0.6 * aKelp.y);
          vKelpUv = vec4(aSide, aKelp.y, aKelp.z, aKelp.x);
          vec3 kWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vKelpBack = max(dot(normalize(kWorld - cameraPosition), uKelpSun), 0.0);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uKelpLight;
          uniform float uKelpDetail;
          varying float vKelpGlow;
          varying vec4 vKelpUv;
          varying float vKelpBack;`)
        .replace('#include <opaque_fragment>', `
          // Rétro-éclairage : la lumière traverse les lames, surtout vers la surface.
          vec3 kFlat = outgoingLight + diffuseColor.rgb * uKelpLight * vKelpGlow;
          float kCover = 1.0;
          float kAcross = abs(vKelpUv.x);
          // Dérivée prise hors de la branche (indéfinie dedans) et bornée : une
          // lame vue de chant ou de très loin ne doit pas s'effacer par paquets.
          float kSoft = clamp(fwidth(kAcross), 1e-4, 0.5);
          if (uKelpDetail > 0.0 && kAcross < 1.5) {
            float kAlong = vKelpUv.y, kPh = vKelpUv.z * 40.0;
            // Bord ondulé et un peu déchiqueté : une lame n'est pas une feuille de bambou.
            // (la dentelure fine s'éteint au loin : sous le pixel elle scintillerait)
            float kFine = 1.0 - smoothstep(0.05, 0.25, kSoft);
            float kEdge = clamp(1.0 - uKelpDetail * (0.10 + 0.07 * sin(kAlong * 31.0 + kPh) + 0.05 * kFine * sin(kAlong * 83.0 + kPh * 1.7)), 0.5, 1.0);
            kCover = 1.0 - smoothstep(kEdge - kSoft, kEdge + kSoft, kAcross);
            if (kCover < 0.08) discard;
            // Nervure sombre au centre, plis en travers, lame plus fine vers le bord.
            float kRib = smoothstep(0.0, 0.14, kAcross);
            float kFold = 0.5 + 0.5 * sin(kAlong * 44.0 + vKelpUv.x * 4.0 + kPh + 2.5 * sin(kAlong * 9.0 + kPh * 0.3));
            float kThin = mix(0.55, 1.0, kAcross / max(kEdge, 0.2));
            // Moins de lumière en bas de la colonne qu'au sommet.
            float kDeep = mix(0.68, 1.0, vKelpUv.w);
            vec3 kBody = outgoingLight * vec3(1.0, 0.82, 0.5) * (0.68 + 0.32 * kRib) * (0.88 + 0.12 * kFold) * kDeep;
            // Contre-jour : la lame s'allume quand le soleil est derrière elle.
            float kBack = vKelpBack * vKelpBack;
            vec3 kThrough = diffuseColor.rgb * vec3(1.15, 0.9, 0.5) * uKelpLight * (0.6 + 3.0 * kBack) * kThin * (0.86 + 0.14 * kFold) * kDeep;
            outgoingLight = mix(kFlat, kBody + kThrough, uKelpDetail);
          } else {
            outgoingLight = kFlat;
          }
          #include <opaque_fragment>
          gl_FragColor.a = kCover; // bord lissé par l'anticrénelage (alphaToCoverage)`)
    }

    this._pops = [101, 211, 307].map((seed, v) => {
      const slots = SLOTS.filter((_, i) => i % 3 === v)
      const mesh = new THREE.InstancedMesh(buildKelpGeometry(seed, detailed), material, slots.length)
      mesh.frustumCulled = false
      mesh.count = 0 // rien avant le placement par rapport au regard
      const colors = new Float32Array(slots.length * 3)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      return { mesh, slots, colors }
    })
  }

  applyEcosystem(state) {
    const { biodiversity, clarity } = state
    // Lumière ET vivant comptent, mais leur produit brut était trop sévère :
    // une seule variable (20 points) rasait 44 % de la forêt. L'exposant
    // ramène ce recul à ~20 %, et laisse le pire scénario presque nu.
    this._alive = Math.pow(clamp(clarity * 1.2 - 0.1, 0, 1) * clamp(biodiversity * 1.3, 0, 1), 0.6)
    this._vigor = clamp(0.25 + 0.75 * this._alive, 0, 1)
    this._tint()
  }

  _tint() {
    const stress = 1 - this._vigor
    for (const { mesh, slots, colors } of this._pops) {
      // Marge de 5 % seulement : la forêt est pleine à l'état d'arrivée du
      // décor (alive ≈ 0,95) et recule dès la première variable choisie.
      if (this._placed) mesh.count = Math.round(slots.length * clamp(this._alive * 1.05, 0.12, 1))
      slots.forEach((slot, i) => {
        const shade = slot.far ? 0.85 : 1
        colors[i * 3] = lerp(1.0, 0.62, stress) * shade
        colors[i * 3 + 1] = lerp(1.0, 0.46, stress) * shade
        colors[i * 3 + 2] = lerp(1.0, 0.30, stress) * shade
      })
      mesh.instanceColor.needsUpdate = true
    }
  }

  /** Plante les colonnes une fois le cap verrouillé (même repère que les cages). */
  alignToView(viewHeading) {
    const viewAngle = viewAngleOf(viewHeading)
    const dummy = new THREE.Object3D()
    for (const { mesh, slots } of this._pops) {
      slots.forEach((slot, i) => {
        const a = viewAngle + slot.da
        const x = Math.cos(a) * slot.r, z = Math.sin(a) * slot.r
        const foot = FLOOR_Y + floorHeight(x, z) - 0.3
        // Marge sous la surface : le panache et l'ondulation montent encore de ~3 m.
        const top = -5 - this._rnd() * 7
        dummy.position.set(x, foot, z)
        // Au bord du cadre, la perspective grand-angle étire tout en largeur
        // (×1,85 à 1 rad) : la colonne y est amincie d'autant, sinon ses
        // lames s'étalent à plat.
        const height = (top - foot) / HEIGHT
        const slim = Math.max(0.5, Math.cos(slot.da))
        dummy.scale.set(height * slim, height, height * slim)
        dummy.rotation.y = this._rnd() * Math.PI * 2
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
    this._placed = true
    this._tint()
  }

  /**
   * @param lightColor, ambientColor lumière filtrée par la colonne d'eau (Underwater)
   * @param sunApparent direction apparente du soleil sous l'eau (WaterVolume)
   */
  update(elapsed, lightColor, ambientColor, sunApparent) {
    this.uniforms.uTime.value = elapsed
    if (sunApparent) this.uniforms.uKelpSun.value.copy(sunApparent)
    this.uniforms.uKelpLight.value.copy(ambientColor).lerp(lightColor, 0.5)
      .multiplyScalar(this.glow * this._vigor)
  }

  dispose() {
    for (const { mesh } of this._pops) { mesh.geometry.dispose(); mesh.dispose() }
    this._pops[0].mesh.material.dispose()
  }
}
