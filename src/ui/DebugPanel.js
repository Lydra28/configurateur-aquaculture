import GUI from 'lil-gui'
import { WEEKS_PER_YEAR, DEFAULT_CONFIG, DEFAULT_TIMELINE } from '../state/ecosystem.js'

/**
 * Panneau de réglage. Deux blocs seulement, parce qu'il n'y a que deux
 * entrées dans le modèle : ce qu'on exploite, et depuis quand.
 * Se masque avec la touche H, et ne s'ouvre pas du tout si l'URL ne porte
 * pas `?debug` — la prod n'a pas à embarquer un panneau replié.
 */
export function createDebugPanel(store, { onReset, grading, resolution, caustics, rockDetail, floor, sheen, kelp, life, farm, ocean, shafts, waterVolume, underwater, flora, seagrass, schools, reef } = {}) {
  if (!new URLSearchParams(location.search).has('debug')) return null

  const gui = new GUI({ title: 'NEMO — écosystème' })
  gui.domElement.style.zIndex = '20'

  const exploitation = gui.addFolder("Configurateur d'exploitation")
  const refresh = () => store.refresh()

  exploitation.add(store.config, 'areaHa', 1, 80, 1).name('Superficie (ha)').onChange(refresh)
  exploitation.add(store.config, 'stockDensity', 2, 45, 0.5).name('Densité (kg/m³)').onChange(refresh)
  exploitation.add(store.config, 'feedConversion', 1, 2.6, 0.05).name('Indice de conversion').onChange(refresh)
  exploitation.add(store.config, 'treatments', 0, 1, 0.01).name('Traitements').onChange(refresh)
  exploitation.add(store.config, 'waterExchange', 0, 1, 0.01).name('Renouvellement').onChange(refresh)
  exploitation.add(store.config, 'mitigation', 0, 1, 0.01).name('Mesures correctives').onChange(refresh)
  exploitation.add(store.config, 'offshore', 0, 1, 0.01).name('Éloignement côte').onChange(refresh)

  const time = gui.addFolder('Timeline')
  const weekCtl = time.add(store.timeline, 'week', 0, WEEKS_PER_YEAR * 10, 1)
    .name('Semaine').onChange(refresh)
  time.add(store.timeline, 'timeOfDay', 0, 1, 0.005).name('Heure du jour').onChange(refresh)

  // Lecture automatique : c'est le mode de démonstration — on laisse tourner
  // et la dégradation se déroule toute seule sous les yeux.
  const playback = { playing: false, weeksPerSecond: 12 }
  time.add(playback, 'playing').name('Lecture')
  time.add(playback, 'weeksPerSecond', 1, 60, 1).name('Semaines / s')

  const scenarios = gui.addFolder('Scénarios')
  const presets = {
    'Extensif au large (IMTA)': { stockDensity: 6, feedConversion: 1.1, treatments: 0, waterExchange: 0.9, mitigation: 0.8, offshore: 0.8 },
    'Exploitation de référence': { ...DEFAULT_CONFIG },
    'Intensif en baie fermée': { stockDensity: 38, feedConversion: 2.2, treatments: 0.9, waterExchange: 0.15, mitigation: 0, offshore: 0 },
  }
  for (const [label, patch] of Object.entries(presets)) {
    scenarios.add({ go: () => { store.setConfig(patch); gui.controllersRecursive().forEach((c) => c.updateDisplay()) } }, 'go').name(label)
  }
  scenarios.add({
    reset: () => {
      store.setConfig({ ...DEFAULT_CONFIG })
      store.setTimeline({ ...DEFAULT_TIMELINE })
      gui.controllersRecursive().forEach((c) => c.updateDisplay())
      onReset?.()
    },
  }, 'reset').name('Réinitialiser')

  const readout = gui.addFolder('État du milieu').close()
  const view = { santé: 0, biodiversité: 0, turbidité: 0, oxygène: 0, sédiment: 0, bloom: 0 }
  const monitors = Object.keys(view).map((k) => readout.add(view, k).listen().disable())

  store.subscribe((d) => {
    view.santé = +d.health.toFixed(2)
    view.biodiversité = +d.biodiversity.toFixed(2)
    view.turbidité = +d.turbidity.toFixed(2)
    view.oxygène = +d.oxygen.toFixed(2)
    view.sédiment = +d.sediment.toFixed(2)
    view.bloom = +d.bloom.toFixed(2)
  })

  // Rendu : témoin de la qualité adaptative — si une valeur « actuelle » est
  // sous son plafond, la machine a été jugée à la peine (ça remonte tout seul
  // avec l'aisance). Le plafond d'anticrénelage sert d'A/B à l'œil.
  if (resolution) {
    const r = gui.addFolder('Rendu').close()
    r.add(resolution, 'pixelRatio').name('Résolution actuelle').listen().disable()
    r.add(resolution, 'max').name('Résolution max').disable()
    r.add(resolution, 'samples').name('Anticrénelage actuel').listen().disable()
    r.add(resolution, 'maxSamples', { Aucun: 0, '2×': 2, '4×': 4 })
      .name('Anticrénelage max').onChange((n) => resolution.setMaxSamples(n))
    r.add(resolution.split, 'fitBands').name('Rendus à la bande')
      .onChange(() => resolution.apply(resolution.pixelRatio))
    r.add({ rigid: true }, 'rigid').name('Dessus non étiré')
      .onChange((on) => { resolution.split.uniforms.uAboveRigid.value = on ? 1 : 0 })
    r.add(resolution.split, 'glare', 0, 1, 0.05).name('Anti-éblouissement')
  }

  // Caustiques : le réseau lumineux de la houle sur le fond et ses objets —
  // intensité 0 = coupé (image identique à avant), échelle = taille des cellules.
  if (caustics) {
    const c = gui.addFolder('Caustiques').close()
    c.add(caustics, 'gain', 0, 4, 0.05).name('Intensité')
    c.add(caustics, 'onObjects', 0, 1.5, 0.05).name('Sur les objets')
    c.add(caustics.uniforms.uCausticScale, 'value', 0.04, 0.5, 0.005).name('Échelle')
    if (shafts) c.add(shafts, 'gain', 0, 1.5, 0.05).name('Rais de lumière')
  }

  // Eau du fond : teinte du large, éclaircissement vers la surface, lueur et
  // rayons du soleil — tout à 0 = l'aplat turquoise d'avant.
  if (waterVolume && underwater) {
    const w = gui.addFolder('Eau').close()
    w.add(underwater, 'deepWater', 0, 1, 0.05).name('Teinte du large').onChange(refresh)
    w.add(waterVolume, 'lift', 0, 3, 0.05).name('Clarté vers la surface')
    w.add(waterVolume, 'glow', 0, 1, 0.01).name('Lueur du soleil')
    w.add(waterVolume, 'rays', 0, 1, 0.01).name('Rayons')
  }

  // Galets (et dalles de `?roches=0`) : détail de matière greffé (grain, strates, assise, relief) —
  // 0 = coupé, image identique au décor validé.
  if (rockDetail) {
    const k = gui.addFolder('Galets').close()
    k.add(rockDetail.uniforms.uRockDetail, 'value', 0, 1.5, 0.05).name('Détail')
    k.add(rockDetail.uniforms.uRockRelief, 'value', 0, 1, 0.05).name('Relief')
  }

  // Fond : rides et grain du sable (normale inclinée) — 0 = coupé.
  if (floor) {
    const f = gui.addFolder('Fond').close()
    f.add(floor.uFloorDetail, 'value', 0, 2, 0.05).name('Relief du sable')
    f.add(floor.uSand, 'value', 0, 1, 0.05).name('Sable beige (avant : 0)')
    // Ombres des blocs et des cages sur le sable ; 0 = le sable d'avant.
    if (underwater?.shadows) {
      f.add(underwater.shadows, 'strength', 0, 1.5, 0.05).name('Ombres portées')
      f.add(underwater.shadows, 'contact', 0, 1.5, 0.05).name('Ombre au pied des blocs')
    }
  }

  // Poissons : reflet d'écailles (éclat du flanc tourné vers la lumière) —
  // 0 = coupé ; « Finesse » haute = éclat plus étroit.
  if (sheen) {
    const p = gui.addFolder('Poissons').close()
    p.add(sheen, 'gain', 0, 2, 0.05).name('Reflet')
    p.add(sheen.uniforms.uSheenPower, 'value', 4, 60, 1).name('Finesse')
  }

  // Forêt de kelp : la case masque toutes les colonnes (décor d'avant) ;
  // « Mouvement » à 0 les fige, « Lueur » règle le rétro-éclairage des lames.
  if (kelp) {
    const k = gui.addFolder('Forêt de kelp').close()
    k.add(kelp.group, 'visible').name('Visible')
    k.add(kelp.uniforms.uKelpSway, 'value', 0, 2, 0.05).name('Mouvement')
    k.add(kelp.uniforms.uKelpLean, 'value', 0, 2, 0.05).name('Inclinaison (courant)')
    k.add(kelp, 'glow', 0, 1.5, 0.05).name('Lueur')
    k.add(kelp.uniforms.uKelpDetail, 'value', 0, 1, 0.05).name('Matière des lames (plant d’avant : ?kelp=0)')
  }

  // Flore basse : l'herbier détaillé remplace les touffes de zostère d'origine
  // (décocher = le décor d'avant) ; les lueurs à 0 coupent le contre-jour.
  if (flora && seagrass) {
    const f = gui.addFolder('Flore basse').close()
    f.add(seagrass.group, 'visible').name('Herbier détaillé')
      .onChange((on) => flora.setZosteraVisible(!on))
    f.add(seagrass.uniforms.uGrassSway, 'value', 0, 2, 0.05).name("Mouvement de l'herbier")
    f.add(seagrass, 'glow', 0, 1.5, 0.05).name("Lueur de l'herbier")
    f.add(flora, 'glow', 0, 1.5, 0.05).name('Lueur laminaires et fucus')
  }

  // Récif : massifs rocheux composés ; décocher = le décor d'avant.
  if (reef) {
    const k = gui.addFolder('Récif').close()
    k.add(reef.group, 'visible').name('Visible')
    k.add(reef, 'shade', 0, 1, 0.05).name('Contraste dessus / flancs')
    k.add(reef, 'glow', 0, 1.5, 0.05).name('Lueur des algues')
  }

  // Faune ajoutée : une case par famille, pour comparer avec le décor d'avant.
  if (life) {
    const l = gui.addFolder('Faune ajoutée').close()
    for (const [label, object] of Object.entries(life)) l.add(object, 'visible').name(label)
    // 0 = forme figée (un ellipsoïde qui glisse), 1 = banc qui tourne, s'étire et s'ouvre
    if (schools) {
      l.add({ live: 1 }, 'live', 0, 1.5, 0.05).name('Vie des bancs')
        .onChange((v) => { for (const school of schools) school.liveliness = v })
    }
    if (underwater) l.add(underwater, 'ambientNeutral', 0, 1, 0.05).name('Lumière neutre du fond')
  }

  // Surface : détail des cages d'après photos, rides fines et reflets dans
  // l'eau — tout à 0 ou décoché = la surface d'avant.
  if (farm && ocean) {
    const s = gui.addFolder('Surface').close()
    s.add({ detail: true }, 'detail').name('Cages détaillées').onChange((on) => farm.setDetail(on))
    if (farm.netUniforms) {
      s.add(farm.netUniforms.uTwine, 'value', 0.02, 0.4, 0.01).name('Filet : épaisseur du fil')
      s.add(farm.netUniforms.uTwineAlpha, 'value', 0, 1, 0.02).name('Filet : force (avant : ?cages=0)')
    }
    s.add(ocean.uniforms.uRipple, 'value', 0, 2, 0.05).name('Rides fines')
    s.add(ocean.uniforms.uReflect, 'value', 0, 1.5, 0.05).name('Feux et ombre des cages')
  }

  // Étalonnage : réglage à l'œil, en direct — la case « Actif » permet la
  // comparaison instantanée avec le rendu validé (strictement identique).
  if (grading) {
    const g = gui.addFolder('Étalonnage').close()
    const u = grading.uniforms
    g.add(grading, 'enabled').name('Actif')
    g.add(u.uExposure, 'value', 0.8, 1.3, 0.005).name('Exposition')
    g.add(u.uContrast, 'value', 0.9, 1.25, 0.005).name('Contraste')
    g.add(u.uSaturation, 'value', 0.7, 1.5, 0.005).name('Saturation')
    g.add(u.uSplitStrength, 'value', 0, 1, 0.01).name('Virage (force)')
    g.addColor(u.uShadowTint, 'value').name('Teinte ombres')
    g.addColor(u.uHighlightTint, 'value').name('Teinte lumières')
    g.add(u.uVignette, 'value', 0, 0.6, 0.01).name('Vignettage')
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') gui.show(gui._hidden)
  })

  return {
    gui,
    /** À appeler chaque frame pour la lecture automatique de la timeline. */
    tick(dt) {
      if (!playback.playing) return
      store.seek(store.timeline.week + playback.weeksPerSecond * dt)
      weekCtl.updateDisplay()
    },
    dispose() { gui.destroy(); monitors.length = 0 },
  }
}
