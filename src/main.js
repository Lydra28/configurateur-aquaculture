import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

import { Sky } from './scene/Sky.js'
import { Ocean } from './scene/Ocean.js'
import { Underwater, FLOOR_Y, floorHeight } from './scene/Underwater.js'
import { WaterVolume } from './scene/WaterVolume.js'
import { PBR_TRIAL, UnderwaterEnvironment, SurfaceTrial } from './render/PbrTrial.js'
import { Rocks } from './scene/Rocks.js'
import { Flora } from './scene/Flora.js'
import { setCurrentFromView } from './scene/swayMaterial.js'
import { Seagrass } from './scene/Seagrass.js'
import { RockReef } from './scene/RockReef.js'
import { KelpForest } from './scene/KelpForest.js'
import { Sardines, MACKEREL_PALETTE } from './scene/Sardines.js'
import { Shark } from './scene/Shark.js'
import { Jellyfish } from './scene/Jellyfish.js'
import { FixedLife } from './scene/FixedLife.js'
import { DemersalFish } from './scene/DemersalFish.js'
import { FarmCages } from './scene/FarmCages.js'
import { CagedFish } from './scene/CagedFish.js'
import { FarmWaste } from './scene/FarmWaste.js'
import { LightShafts } from './scene/LightShafts.js'
import { CrossingBubbles } from './scene/CrossingBubbles.js'
import { StaticShot } from './camera/StaticShot.js'
import { WaterlineSplit, PROFILE_LIMIT } from './render/WaterlineSplit.js'
import { GradingPass } from './render/GradingPass.js'
import { AdaptiveResolution } from './render/AdaptiveResolution.js'
import { createEcosystemStore } from './state/ecosystem.js'
import { ScenarioDirector, resolveScenario, PRESETS } from './state/scenario.js'
import { composeImpact } from './state/impact.js'
import { DayDirector } from './state/dayCycle.js'
import { SurfaceDive, DIVE_LIFT } from './camera/SurfaceDive.js'
import { murkLight } from './render/murk.js'
import { compositeLight, formerCompositeLight } from './render/dayLight.js'
import { FramePacer } from './render/FramePacer.js'
import { createDebugPanel } from './ui/DebugPanel.js'
import { mountConfigurator } from './ui/configurator.js'
import { mountDayPicker } from './ui/dayPicker.js'
import { mountJourney } from './ui/journey.js'
import { DEG, clamp, lerp } from './core/math.js'

/* ------------------------------------------------------------------ */
/* Rendu                                                               */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('gl')
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
})
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
// ACES : la seule courbe qui tienne un soleil à 400 et une eau à 0.05 dans la
// même image sans écrêter le halo en disque blanc franc.
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.85
renderer.outputColorSpace = THREE.SRGBColorSpace

const scene = new THREE.Scene()

/* ------------------------------------------------------------------ */
/* Contenu                                                             */
/* ------------------------------------------------------------------ */

const sky = new Sky(renderer, { envSize: 128 })
scene.add(sky.mesh)

const ocean = new Ocean({ sky })
scene.add(ocean.mesh)

// Les monticules ET les algues génériques (les « triangles noirs ») laissent
// place aux assets reconstruits d'après références — le minéral est en place,
// la flore atlantique (laminaire, fucus, zostère) arrive par le même chemin.
const underwater = new Underwater({ moundCount: 0, kelpCount: 0 })
// `?degrade=0` : l'eau chargée d'avant (vert pâle), pour comparer deux onglets.
underwater.darkMurk = new URLSearchParams(location.search).get('degrade') !== '0'
// `?sable=0` : le sable turquoise d'avant, pour comparer deux onglets.
if (new URLSearchParams(location.search).get('sable') === '0') underwater.floorUniforms.uSand.value = 0
scene.add(underwater.group)
// L'eau elle-même : dégradé vers la surface, lueur et rayons du soleil.
const waterVolume = new WaterVolume(underwater.waterColor)
underwater.group.add(waterVolume.mesh) // hérite du masquage par passe
// Essai « rendu réaliste » : rien n'est créé sans `?pbr` dans l'URL.
const pbrEnvironment = PBR_TRIAL ? new UnderwaterEnvironment(renderer) : null

// Les objets du fond reçoivent le même réseau de caustiques que le sol.
// `?roches=0` : les dalles et la roche d'avant, pour comparer deux onglets.
const DETAILED_ROCKS = new URLSearchParams(location.search).get('roches') !== '0' && !PBR_TRIAL
const rocks = new Rocks({ caustics: underwater.caustics, detailed: DETAILED_ROCKS })
underwater.group.add(rocks.group) // hérite du masquage par passe

// Le courant de fond : un seul sens pour tout ce qui est planté, fixé une fois le cap verrouillé.
// (valeur provisoire jusqu'à la première image : le cap n'est connu qu'au démarrage de la boucle)
const current = { value: new THREE.Vector2(1, 0) }
// `?flore=0` : les laminaires d'avant (lanières en étoile), pour comparer deux onglets.
const DETAILED_FLORA = new URLSearchParams(location.search).get('flore') !== '0'
const flora = new Flora({ caustics: underwater.caustics, current, detailed: DETAILED_FLORA, rocks: rocks.footprints })
underwater.group.add(flora.group)
// Herbier dense, planté par rapport au regard : il remplace les touffes de zostère de Flora.
// `?herbier=0` : les touffes d'avant (courtes, vert menthe), pour comparer deux onglets.
const seagrass = new Seagrass({
  caustics: underwater.caustics, rocks: rocks.footprints, current,
  detailed: new URLSearchParams(location.search).get('herbier') !== '0',
})
underwater.group.add(seagrass.group)
flora.setZosteraVisible(false)
// Massifs rocheux composés, couverts de vie, plantés par rapport au regard.
const reef = new RockReef({ caustics: underwater.caustics, current, flora: DETAILED_FLORA, rough: DETAILED_ROCKS })
rocks.blockUniforms.uReefShade = reef.rockUniforms.uReefShade // un seul réglage de contraste pour toute la roche
underwater.group.add(reef.group)

// Forêt de kelp géant : colonnes du fond à la surface, plantées par rapport au regard.
// `?kelp=1` : le kelp d'avant ; `?kelp=0` : celui d'avant le 03/12/2026. Pour comparer deux onglets.
const kelp = new KelpForest({ current, version: { 0: 0, 1: 1 }[new URLSearchParams(location.search).get('kelp')] ?? 2 })
underwater.group.add(kelp.group)

const sardines = new Sardines({ count: 520, sheen: underwater.sheen })
underwater.group.add(sardines.mesh)

// Second banc : maquereaux, plus gros, plus profonds, plus au large.
const mackerel = new Sardines({
  count: 220, schools: 1, fishLength: 1.5, seed: 20261126, stripes: true,
  palette: MACKEREL_PALETTE, radius: 52, depth: -30, sheen: underwater.sheen,
})
underwater.group.add(mackerel.mesh)

// Un requin qui patrouille au large, et des méduses en pleine eau.
const shark = new Shark({ sheen: underwater.sheen })
underwater.group.add(shark.group)
const jellyfish = new Jellyfish()
underwater.group.add(jellyfish.group)

const fixedLife = new FixedLife({ caustics: underwater.caustics })
underwater.group.add(fixedLife.group)

const demersals = new DemersalFish({ sheen: underwater.sheen })
underwater.group.add(demersals.group)

// Cages aquacoles : semi-immergées, une moitié par passe de rendu (la
// visibilité est basculée dans renderAbove/renderBelow, comme underwater).
// `?cages=0` : le filet d'avant (voile uni, penché), pour comparer deux onglets.
const farm = new FarmCages({ netted: new URLSearchParams(location.search).get('cages') !== '0' })
scene.add(farm.above, farm.below)
const surfaceTrial = PBR_TRIAL ? new SurfaceTrial(renderer, farm) : null
ocean.bindReflections(farm.reflection)

// Poissons d'élevage : dans le monde immergé (masquage par passe hérité).
const cagedFish = new CagedFish(farm, { sheen: underwater.sheen })
underwater.group.add(cagedFish.group)

// Déchets de la ferme (granulés + dépôt) — invisibles à intensité 0.
const farmWaste = new FarmWaste(farm)
underwater.group.add(farmWaste.group)

const shafts = new LightShafts()
scene.add(shafts.mesh)

// Dormantes en vue statique (plus de traversée), gardées pour un futur usage
// événementiel : NEMO.three.bubbles.trigger(...) reste disponible.
const bubbles = new CrossingBubbles()
scene.add(bubbles.points)

// Éclairage des instances (coraux, algues) : matériaux Lambert, vraies lumières.
const SURFACE_AMBIENT = new THREE.Color(0x89b6c8)
const sunLight = new THREE.DirectionalLight(0xffffff, 1.4)
const ambientLight = new THREE.HemisphereLight(0x89b6c8, 0x1d2a26, 0.9)
scene.add(sunLight, ambientLight)

/* ------------------------------------------------------------------ */
/* Caméras fixes + compositeur de ligne de flottaison                  */
/* ------------------------------------------------------------------ */

// Le décor est UN cadrage : 1/3 de ciel, 2/3 de monde sous-marin.
// L'œil immergé se place au MILIEU de la colonne : toute la profondeur entre
// dans la bande, et c'est FLOOR_Y qui règle l'échelle perçue du monde.
const shot = new StaticShot({ aboveHeight: 11, belowDepth: -FLOOR_Y / 2 })
const split = new WaterlineSplit({ line: 1 / 3 })
split.setSize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2))
// Où le soleil se pose dans le tiers émergé, à l'opposé du texte.
const SUN_FRAMING = 0.45

/* ------------------------------------------------------------------ */
/* Post-traitement : le composer rend le composite, puis bloom + sortie */
/* ------------------------------------------------------------------ */

const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(split.scene, split.camera))
const bloom = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.62, 1.05,
)
// `?lumiere=0` : la lumière d'avant (halo, dessous du soir, ligne d'eau), pour comparer deux onglets.
const DAY_LIGHT = new URLSearchParams(location.search).get('lumiere') !== '0'
// Le seuil du halo est une marche nette (0,01) : le ciel clair le franchissait
// d'un coup et dessinait un dôme pâle à bord franc sous le soleil.
if (DAY_LIGHT) bloom.highPassUniforms.smoothWidth.value = 1.2
composer.addPass(bloom)
composer.addPass(new OutputPass())
// Étalonnage : dernier mot sur l'image, après tone mapping — débrayable
// (grading.enabled = false) pour comparer avec le rendu validé à l'identique.
const grading = new GradingPass()
composer.addPass(grading)

// Résolution adaptative : descend quand ça rame vraiment, remonte quand ça
// respire, ignore l'échauffement et l'onglet masqué — voir le module.
let qualityMemory = null
try { qualityMemory = localStorage } catch { /* navigation privée stricte : pas de mémoire */ }
const resolution = new AdaptiveResolution(renderer, composer, split, { memory: qualityMemory })

/* ------------------------------------------------------------------ */
/* État                                                                */
/* ------------------------------------------------------------------ */

const store = createEcosystemStore()
// Le décor est UN cadrage : quand l'heure change, le soleil garde l'azimut de
// l'arrivée et seule sa hauteur bouge. Avant, la caméra tournait pour le
// suivre — à l'écran il restait au même endroit, mais cages, kelp et faune
// placés par rapport au regard sortaient du champ.
const FRAMING_AZIMUTH = store.derived.sunAzimuth
const day = new DayDirector(store)
// Plongée du parcours : en surface aux premiers écrans, puis le regard descend.
const dive = new SurfaceDive()
const STILL = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
let divePublished = -1

/** Applique la plongée au recollage et donne la ligne d'eau aux écrans du parcours (CSS). */
function applyDive(dt) {
  const value = dive.update(dt)
  // la cible émergée ne porte le ciel en plus que tant qu'on n'est pas arrivé
  const lifted = split.lift > 0
  split.setDive(value * DIVE_LIFT, value > 0 ? DIVE_LIFT : 0)
  // La vue de surface rend 2,3 fois plus de ciel : ce que la résolution
  // adaptative a conclu pendant ce temps ne vaut pas pour le décor.
  if (lifted && split.lift === 0) resolution.rearm()
  if (value === divePublished) return
  divePublished = value
  // sur le parcours seul (son unique lecteur) : écrit sur :root, chaque image
  // de la descente invaliderait le style de toute la page
  const root = (document.getElementById('journey') ?? document.documentElement).style
  root.setProperty('--jr-waterline', `${((1 - split.uniforms.uLine.value) * 100).toFixed(3)}vh`)
  root.setProperty('--jr-dive', value.toFixed(4))
}

/**
 * Distribution des grandeurs d'IMPACT au décor — chemin unique, emprunté
 * par le store (temps qui passe) ET par le scénario du configurateur.
 */
function applyImpact(state) {
  ocean.applyEcosystem(state)
  underwater.applyEcosystem(state)
  waterVolume.applyEcosystem(state)
  waterVolume.murk = underwater.murk
  rocks.applyEcosystem(state)
  flora.applyEcosystem(state)
  seagrass.applyEcosystem(state)
  reef.applyEcosystem(state)
  kelp.applyEcosystem(state)
  sardines.applyEcosystem(state)
  mackerel.applyEcosystem(state)
  shark.applyEcosystem(state)
  jellyfish.applyEcosystem(state)
  fixedLife.applyEcosystem(state)
  demersals.applyEcosystem(state)
  cagedFish.applyEcosystem(state)
  shafts.applyEcosystem(state)

  // L'écume de la crête raconte l'état du milieu : blanche saine, beige chargée.
  const dirty = clamp(1 - state.health, 0, 1)
  split.uniforms.uFoamColor.value.setRGB(
    lerp(0.94, 0.78, dirty), lerp(0.97, 0.73, dirty), lerp(1.00, 0.60, dirty),
  )
}

/**
 * SCÉNARIO du configurateur : fusionne ses canaux avec l'état du store (le
 * temps, le soleil et la houle restent au store — le scénario ne pilote que
 * l'impact) et recalcule les dérivés directs des shaders.
 */
const scenarioDirector = new ScenarioDirector()
function mergeScenario(scenarioState) {
  const base = store.derived
  const merged = composeImpact(base, scenarioState)
  merged.clarity = clamp(1 - merged.turbidity, 0.05, 1)
  merged.surfaceScum = clamp(0.75 * merged.bloom + 0.3 * base.chemical - 0.2 * base.storminess, 0, 1)
  merged.algaeHue = clamp(merged.bloom * (1 - 0.4 * base.chemical), 0, 1)
  return merged
}

const CAGE_SHADOW_DEPTH = -8 // milieu d'une poche de filet, en mètres sous la surface

/**
 * Ombre des cages sur le sable : un filet plein de poissons laisse passer une
 * partie de la lumière, d'où l'opacité partielle. Rejoué quand une cage
 * apparaît ou disparaît.
 */
function syncCageShadows() {
  const frames = farm.getSkirtFrames()
  if (!frames) return // cap pas encore verrouillé
  underwater.shadows.set('cages', frames.filter((f) => f.present).map((f) => ({
    x: f.x, z: f.z, radius: f.radius, opacity: 0.6,
    // La jupe est étirée pour le cadrage (son sommet dépasse la surface) :
    // on prend la profondeur d'une vraie cage, mesurée depuis le sable.
    height: CAGE_SHADOW_DEPTH - (FLOOR_Y + floorHeight(f.x, f.z)),
  })))
}

function applyScenario(scenarioState) {
  const cages = scenarioState.cages ?? 3
  // la cage de l'ESPÈCE choisie (préréglage) est la première servie
  const speciesCage = { saumon: 0, truite: 1, esturgeon: 2 }[scenarioState.species] ?? 0
  const order = [speciesCage, ...[0, 1, 2].filter((i) => i !== speciesCage)]
  const presence = [false, false, false]
  for (let i = 0; i < cages; i++) presence[order[i]] = true
  farm.setPresence(presence)
  syncCageShadows()
  cagedFish.setSpecies(scenarioState.species ?? null)
  cagedFish.setDensity(scenarioState.density ?? 0.55)
  farmWaste.setIntensity(scenarioState.waste ?? 0)
  farmWaste.setPresence(presence)
  applyImpact(mergeScenario(scenarioState))
}

store.subscribe((state) => {
  sky.setSun(state.sunElevation, FRAMING_AZIMUTH)
  sky.setTurbidity(state.atmosphereTurbidity)
  sunLight.position.copy(sky.sunDirection).multiplyScalar(500)
  shot.setSunHeading(FRAMING_AZIMUTH)
  // scénario actif : ses canaux d'impact priment sur ceux du store
  applyImpact(scenarioDirector.active ? mergeScenario(scenarioDirector._current) : state)
})

const panel = createDebugPanel(store, { grading, resolution, caustics: underwater.caustics, rockDetail: rocks.detail, floor: underwater.floorUniforms, sheen: underwater.sheen, kelp, farm, ocean, shafts, waterVolume, underwater, flora, seagrass, reef,
  life: { 'Banc de maquereaux': mackerel.mesh, Requin: shark.group, 'Méduses': jellyfish.group },
  schools: [sardines, mackerel],
})

/* ------------------------------------------------------------------ */
/* Interface                                                           */
/* ------------------------------------------------------------------ */

document.getElementById('c-hero')?.classList.add('is-visible')
const hud = {
  season: document.getElementById('hud-season'),
  health: document.getElementById('hud-health'),
  week: document.getElementById('hud-week'),
}

let hudAccumulator = 0
function updateInterface(dt) {
  hudAccumulator += dt
  if (hudAccumulator < 0.15) return
  hudAccumulator = 0
  const s = store.derived
  hud.season.textContent = `${s.seasonName} · an ${Math.floor(s.years) + 1}`
  hud.health.textContent = `${Math.round(s.health * 100)} %`
  hud.week.textContent = `${Math.round(s.week)}`
}

/* ------------------------------------------------------------------ */
/* Boucle : deux passes par frame, recollées à la ligne d'eau           */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock()
const pacer = new FramePacer()
let elapsed = 0
let shaftsOn = false // shafts.update décide ; les passes masquent puis restaurent
const underwaterFog = new THREE.FogExp2(0x0a2b33, 0.012)
const _right = new THREE.Vector3()
const _fwd = new THREE.Vector3()

/**
 * La ligne d'eau du composite est le PROFIL RÉEL de la houle vu de côté :
 * on échantillonne la hauteur de surface (Gerstner inversé) le long de la
 * ligne latérale visible à la distance de scène, et on l'écrit en fraction
 * d'écran dans le shader de recollage. La ligne ondule donc exactement comme
 * la mer du moment — mer d'huile ou tempête, c'est le même état qui pilote.
 */
function updateWaterProfile() {
  const cam = shot.below
  _right.set(1, 0, 0).applyQuaternion(cam.quaternion)
  _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion)
  const tanHalf = Math.tan(cam.fov * DEG * 0.5)
  // Distance à laquelle la surface touche le haut du cadre immergé — c'est là
  // que vit la ligne. Dérivée de la caméra : rester juste quel que soit le fov.
  const dist = Math.abs(cam.position.y) / tanHalf
  const halfWidth = dist * tanHalf * cam.aspect
  // 1 m de houle → fraction d'écran, via la projection de la caméra immergée.
  const metersToScreen = split.baseLine / (2 * dist * tanHalf)
  const n = split.profileSize
  for (let i = 0; i < n; i++) {
    const sx = ((i / (n - 1)) * 2 - 1) * halfWidth
    const x = cam.position.x + _right.x * sx + _fwd.x * dist
    const z = cam.position.z + _right.z * sx + _fwd.z * dist
    const h = ocean.sampleHeight(x, z, elapsed)
    split.profile[i] = clamp(h * metersToScreen * 0.85, -PROFILE_LIMIT, PROFILE_LIMIT)
  }
}

function renderAbove() {
  sky.mesh.visible = true
  ocean.mesh.visible = true
  underwater.group.visible = false
  farm.above.visible = true
  farm.below.visible = false
  shafts.mesh.visible = false
  bubbles.points.visible = false
  scene.fog = null
  scene.background = null
  sunLight.color.copy(sky.sunColor)
  sunLight.intensity = 1.4
  ambientLight.color.copy(SURFACE_AMBIENT)
  ambientLight.intensity = 0.9
  ocean.update(elapsed, shot.above)
  shot.openAboveMargin(PROFILE_LIMIT, split.lift)
  renderer.setRenderTarget(split.rtAbove)
  renderer.render(scene, shot.above)
  shot.closeAboveMargin()
}

function renderBelow() {
  sky.mesh.visible = false
  // Pas de surface vue du dessous : sous la ligne, l'eau est un volume propre
  // (fond + brouillard + rais), comme sur les coupes illustrées de référence —
  // le plafond ondulant brouillait la lecture sans rien raconter.
  ocean.mesh.visible = false
  underwater.group.visible = true
  farm.above.visible = false
  farm.below.visible = true
  shafts.mesh.visible = shaftsOn
  bubbles.points.visible = true
  underwaterFog.color.copy(underwater.waterColor)
  underwaterFog.density = underwater.floorUniforms.uFogDensity.value
  scene.fog = underwaterFog
  scene.background = underwater.waterColor
  // Lumière filtrée par la colonne d'eau (Underwater.update l'a recalculée) ;
  // l'ambiante représente la lumière déjà diffusée, qui porte la visibilité.
  sunLight.color.copy(underwater.lightColor)
  sunLight.intensity = 2.6
  ambientLight.color.copy(underwater.ambientColor)
  ambientLight.intensity = 1.15
  renderer.setRenderTarget(split.rtBelow)
  renderer.render(scene, shot.below)
}

function frame(now) {
  // ~60 images/s sur un diviseur fixe de la fréquence de l'écran (render/FramePacer.js)
  if (!pacer.tick(now)) { requestAnimationFrame(frame); return }
  const dt = Math.min(clock.getDelta(), 1 / 20)
  elapsed += dt

  panel?.tick(dt)
  day.update(dt)
  applyDive(dt)
  shot.update(dt)
  shot.aimSun(sky.sunDirection, SUN_FRAMING, dt, store.derived.sunElevation)

  const skyChanged = sky.update(renderer)
  surfaceTrial?.update(sky, skyChanged)
  underwater.update(elapsed, shot.below, sky, resolution.pixelRatio)
  waterVolume.update(elapsed, sky)
  pbrEnvironment?.update(scene, underwater, elapsed)
  flora.update(elapsed, underwater.lightColor, underwater.ambientColor)
  seagrass.update(elapsed, underwater.lightColor, underwater.ambientColor)
  reef.update(elapsed, underwater.lightColor, underwater.ambientColor)
  kelp.update(elapsed, underwater.lightColor, underwater.ambientColor, waterVolume.uniforms.uSunApparent.value)
  sardines.update(dt, elapsed, shot.heading)
  mackerel.update(dt, elapsed, shot.heading)
  shark.update(dt, elapsed, shot.heading)
  jellyfish.update(dt, elapsed, shot.heading, shot.below, underwater.ambientColor)
  demersals.update(dt, elapsed, shot.heading)
  farm.update(dt, elapsed, ocean, store.derived.sunElevation)
  cagedFish.update(dt, elapsed)
  farmWaste.update(elapsed)
  const scenarioState = scenarioDirector.update(dt)
  if (scenarioState) applyScenario(scenarioState)
  shafts.update(elapsed, shot.below, sky, underwater.lightColor)
  shaftsOn = shafts.mesh.visible
  bubbles.update(elapsed, resolution.pixelRatio)

  renderAbove()
  renderBelow()
  renderer.setRenderTarget(null)

  updateWaterProfile()
  split.update(elapsed, store.derived.sunElevation)
  const light = (DAY_LIGHT ? compositeLight : formerCompositeLight)(store.derived.sunElevation)
  split.uniforms.uBelowGain.value.fromArray(light.below).multiplyScalar(murkLight(underwater.murk, store.derived.sunElevation))
  split.uniforms.uLineLight.value.fromArray(light.line)
  updateInterface(dt)
  composer.render()

  resolution.update(dt, elapsed)

  requestAnimationFrame(frame)
}

addEventListener('resize', () => {
  shot.resize()
  renderer.setSize(innerWidth, innerHeight)
  composer.setSize(innerWidth, innerHeight)
  split.setSize(innerWidth, innerHeight, resolution.pixelRatio)
  // Autre taille ou autre écran : ce que l'adaptation avait conclu ne vaut plus.
  resolution.onResize()
})

requestAnimationFrame(() => {
  // Convergence du cadrage solaire AVANT la première image : pas de dérive
  // ni de chasse visibles au chargement.
  shot.settleSun(sky.sunDirection, SUN_FRAMING, store.derived.sunElevation)
  // Présence garantie : un contingent de vie fixe est replacé dans le champ,
  // maintenant que le cap est verrouillé.
  setCurrentFromView(current.value, shot.heading)
  kelp.alignToView(shot.heading)
  flora.alignToView(shot.heading)
  rocks.alignToView(shot.heading)
  reef.alignToView(shot.heading)
  fixedLife.alignToView(shot.heading, shot.below, reef.footprints) // la faune du sable évite les blocs
  seagrass.alignToView(shot.heading, reef.footprints) // l'herbier contourne le récif
  farm.alignToView(shot.heading, shot.below, shot.above)
  underwater.shadows.set('rocks', rocks.casters)
  underwater.shadows.set('reef', reef.casters)
  syncCageShadows()
  frame(performance.now())
  document.getElementById('loader')?.classList.add('done')
})

// Points d'entrée pour la suite : le configurateur du site appellera ceci.
window.NEMO = {
  store,
  seek: (week) => store.seek(week),
  configure: (patch) => store.setConfig(patch),
  get state() { return store.derived },
  /** Accès direct aux objets de scène — réglage, tests, captures de référence. */
  three: {
    scene, renderer, sky, ocean, underwater, waterVolume, rocks, flora, seagrass, reef, kelp, sardines, mackerel, shark, jellyfish, fixedLife, demersals, farm, cagedFish, farmWaste, shafts, bubbles,
    shot, split, composer, grading, resolution, pacer,
    // Compat : « la caméra » par défaut est celle du monde submergé.
    get camera() { return shot.below },
  },
  /**
   * SCÉNARIO du configurateur (écran F) : l'UI appelle ceci.
   * set({ echelle: 'continentale', ... }) — cumulatif, transition ~3 s ;
   * preset('atlanticSapphire') — charge une ferme réelle ;
   * onScore(cb) — score /100 en temps réel.
   */
  scenario: {
    set: (patch) => scenarioDirector.set(patch),
    preset: (key) => scenarioDirector.set(PRESETS[key].choices),
    get score() { return scenarioDirector.score },
    get scoreMax() { return scenarioDirector.scoreMax },
    get choices() { return scenarioDirector.choices },
    onScore: (cb) => { scenarioDirector.onScore = cb },
    reset: () => scenarioDirector.reset(),
    /** saut direct à l'état cible (préréglage à l'arrivée, captures) */
    snap: () => { scenarioDirector.snap(); const s = scenarioDirector.update(1); if (s) applyScenario(s) },
    resolve: resolveScenario,
    presets: PRESETS,
  },
  /** Moment de la journée : day.go('matin' | 'journee' | 'soir' | 'nuit'). */
  day,
  /** Convergence immédiate du cap et de la parallaxe (ancres, captures). */
  snap() { shot.settleSun(sky.sunDirection, SUN_FRAMING, store.derived.sunElevation) },
  sunScreenPosition() {
    const v = sky.sunDirection.clone().multiplyScalar(1000).add(shot.above.position)
    v.project(shot.above)
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, z: v.z }
  },
  /** Plongée du parcours : go(true) = vue de surface, go(false) = cadrage du décor. */
  dive: { go: (surface, options) => dive.go(surface, { ...options, instant: options?.instant || STILL }) },
}

// ÉCRAN F : le panneau du configurateur, câblé sur NEMO.scenario.
mountConfigurator()
mountDayPicker(day, store)
// PARCOURS : introduction A → E posée au-dessus du configurateur.
mountJourney()
