# Changelog — scène NEMO

## 15/09/2026 — passe d'amélioration (Claude, validée par Romain)

Corrections :
- **`Ocean.sampleHeight()` corrigée** : les vagues de Gerstner déplacent la surface
  horizontalement ; l'ancienne somme de cosinus donnait jusqu'à ~3 m d'erreur par
  mer formée. Inversion du déplacement par point fixe (4 itérations, résidu
  ~15 cm), atténuation par distance alignée sur le vertex shader. Prérequis pour
  poser cages et pontons flottants.
- **`valueNoise.js` re-documenté** : le bruit CPU (value noise) et le bruit GPU
  (gradient noise) ne sont PAS les mêmes — l'ancien commentaire promettait une
  correspondance inexistante. Sans conséquence tant que le relief reste cuit en
  géométrie côté CPU.

Ajouts visuels (tous branchés sur applyEcosystem / l'état du milieu) :
- **`scene/LightShafts.js`** : rais de lumière sous-marins fausse-volumétrique,
  inclinés selon la direction réfractée du soleil (Snell), teintés par la lumière
  filtrée par la colonne d'eau. Ils s'éteignent avec la turbidité et la
  profondeur — ils racontent l'état du milieu, pas juste un effet.
- **`scene/CrossingBubbles.js`** : bouffée de bulles à la traversée de la surface,
  dans les deux sens. Zéro allocation par burst.
- **`scene/Sky.js`** : nuit étoilée (champ d'étoiles procédural + airglow) quand
  le soleil passe sous l'horizon — la timeline nocturne ne donne plus un écran
  noir. Les étoiles sont aussi dans la cubemap : l'océan les reflète.

Robustesse :
- Algues : opaques tant qu'elles sont vigoureuses (plus d'artefacts de tri des
  instances transparentes), transparence réservée à la végétation mourante.
- `ScrollDive` respecte `prefers-reduced-motion` : la caméra colle au scroll au
  lieu de flotter (même trajectoire, moins de mal des transports).
- **`tests/ecosystem.test.js`** (`npm test`, node:test, zéro dépendance) :
  6 tests qui verrouillent la forme des courbes — déterminisme, bornes,
  effondrement intensif vs tenue extensif, sédiment cumulatif, bloom saisonnier,
  effet des mesures correctives.

Vérifié : build Vite OK, 6/6 tests, captures headless (surface, nuit, rais,
bulles, fond dégradé an 7).

## 16/09/2026 — décor statique en ligne de flottaison (Claude, décision du groupe)

Changement de parti pris : plus de plongée au scroll — le décor est UN cadrage
fixe montrant ciel + surface + fond marin ensemble, toujours 3D temps réel.

- **`camera/StaticShot.js`** (nouveau) : deux caméras jumelles fixes (émergée /
  submergée), cap asservi au soleil (aimSun hérité), micro-parallaxe souris
  ±2° lissée au lerp (désactivée si prefers-reduced-motion).
- **`render/WaterlineSplit.js`** (nouveau) : compositeur de coupe — deux rendus
  HDR recollés à la ligne d'eau (1/3 ciel, 2/3 immergé), ménisque lumineux,
  réfraction légère sous la ligne, respiration de la ligne. Le monde immergé
  s'éteint la nuit (gain piloté par l'élévation solaire).
- **Profondeur compressée** : `FLOOR_Y` -62 → -24 m (choix de mise en scène
  documenté — un fond réaliste est invisible depuis la surface).
- `main.js` : boucle en 2 passes/frame (états lumière/fog par passe),
  page plein écran sans scroll, HUD Profondeur → Semaine.
- `ScrollDive.js` conservé dans le repo (inutilisé) : la narration scroll
  reste ouverte — le scroll pourra piloter la timeline (semaines) plus tard.

Vérifié : build OK, 6/6 tests, captures headless jour / intensif an 7 / nuit.

### Ajustement (même jour) — plan de coupe droit
Retour de Romain : le fond ne doit pas se lire comme un plan incliné. La caméra
immergée passe au regard horizontal au milieu de la colonne (aquarium), le fond
devient une bande droite en bas d'image ; chaque caméra rend désormais SA bande
d'écran (fov + aspect dédiés, remappage dans le compositeur) — zéro distorsion.

### Ajustement 2 (même jour) — ligne d'eau en profil de houle
Retour de Romain (référence illustrée à l'appui) : la coupe droite faisait
« angle ». La ligne de flottaison du composite est désormais le PROFIL RÉEL de
la houle vu de côté — hauteur de surface échantillonnée chaque frame (Gerstner
inversé) le long de la ligne visible, écrite dans le shader de recollage — avec
une crête d'écume qui suit l'état du milieu (blanche saine → beige chargée).
Mer d'huile ou tempête : la ligne ondule comme la mer du moment.

### Ajustement 3 (même jour) — plus de vagues vues du dessous
Retour de Romain : le plafond de vagues sous la ligne brouillait la lecture.
La surface n'est plus rendue dans la passe immergée — sous la ligne : volume
d'eau propre (dégradé lumineux sous la surface dans le compositeur, rais,
neige marine, fond). La coupe se lit désormais comme l'illustration de référence.

### Ajustement 4 (même jour) — dézoom
FOV élargis (émergé 22°, immergé 52°) : la scène paraît plus vaste, le fond
s'étend, la flore respire. La ligne d'eau reste juste à tout fov : la distance
d'échantillonnage du profil est désormais dérivée de la caméra.

### Ajustement 5 (même jour) — dézoom renforcé, échelles accordées
Œil émergé rehaussé (7 m) + fov 30° : la houle rapetisse et l'horizon entre
dans le cadre, à la même échelle perçue que le monde immergé (fov 66°).

### Correctif (même jour) — tremblement du décor au repos
Deux causes : l'asservissement du cadrage solaire corrigeait à CHAQUE frame
(chasse perpétuelle autour de la cible — invisible en caméra mobile, visible en
plan fixe) et mesurait son erreur sur des matrices caméra périmées (mises à
jour seulement au rendu), d'où une convergence au mauvais cap. Désormais :
convergence complète avant la première image (settleSun), matrices rafraîchies
avant projection, puis VERROU — l'asservissement ne se réarme que si l'azimut
solaire change réellement. Dérive mesurée au repos : 0 rad sur 3 s.

### Ajustement 6 (même jour) — décor vu de loin (référence coupe illustrée)
La profondeur de mise en scène EST le zoom du monde immergé : FLOOR_Y -24 →
-50 m (colonne 2× plus haute dans la même bande → flore et relief 2× plus
petits, volume d'eau vaste), œil immergé asservi au milieu de la colonne
(-FLOOR_Y/2), œil émergé rehaussé à 11 m. Un seul chiffre à bouger pour
ajuster encore : FLOOR_Y.

## 17/09/2026 — asset minéral (pilote famille environnement)
`scene/Rocks.js` : blocs granitiques fracturés (4 variantes de géométrie
instanciées, implantés en arêtes comme la référence « granite marin ») + champ
de galets (palette de la référence « galets »). Posés sur le relief réel du
fond, remplacent les monticules génériques. applyEcosystem : biofilm olive +
coralline rosée suivant la biodiversité, voile de vase uniforme avec le
sédiment. Budget : 5 InstancedMesh, ~390 instances, matériaux Lambert
(brouillard et lumières de scène automatiques).

### Ajustement (17/09) — retrait des algues génériques
Les lanières sombres du proto (les « triangles noirs ») sont retirées
(kelpCount: 0) : la flore atlantique reconstruite d'après références
(laminaire, fucus, zostère) les remplacera. Le fond est temporairement
minéral-seul, c'est voulu.

## 17/09/2026 — flore : laminaires (pilote de la famille)
`scene/Flora.js` : pieds de Laminaria digitata reconstruits d'après références
(stipe sombre → éventail de 5-8 lanières dorées effilées, gradient de couleur
au sommet), 3 variantes instanciées (~660 pieds), houle en vertex shader
(phase par lanière, battement croissant avec la hauteur). Implantation
écologique : 75 % en forêts sur les arêtes rocheuses de Rocks.js.
applyEcosystem : jaunissement piloté par turbidité + stress, raréfaction avec
la biodiversité. Les algues génériques sont définitivement remplacées.

## 17/09/2026 — flore complète : fucus + zostère (GO laminaires acquis)
`Flora.js` étendu aux trois espèces : fucus vésiculeux (touffes en fourche à
flotteurs jaunes, serrées contre les blocs — la coriace qui brunit avec le
sédiment mais résiste), zostère marine (herbiers de brins fins en nappes sur
les plaines de sable — la sentinelle dont le tapis recule dès que la turbidité
monte). Implantation refondue en COURONNE autour du point de vue (arêtes
rocheuses partagées Rocks↔Flora via ROCK_RIDGES, herbiers intercalés, rayon
~50-75 m) : quel que soit le cap solaire, arêtes et herbiers restent en zone
de bonne visibilité. ~2000 plants instancés au total, houle en vertex shader.

## 17/09/2026 — faune : banc de sardines
`scene/Sardines.js` : sardine low-poly d'après référence (contre-ombrage dos
bleu-nuit / flanc argenté / ventre clair, queue fourchue, ~40 sommets),
ondulation de nage en vertex shader (phase par individu). Comportement :
pseudo-boids sans coût quadratique — 2 bancs déphasés en orbite lente autour
du point de vue (initialisés face caméra), ancrage ellipsoïdal + nage propre
bruitée. applyEcosystem : sous ~60 % d'O₂ le banc SE DISPERSE (cohésion
perdue) et ralentit, puis se raréfie avec la biodiversité (240 → 6 poissons
au scénario intensif an 4). 1 InstancedMesh, 240 instances.

### Ajustement (17/09) — bancs plus lisibles et captifs du cadre
Retour de Romain : bancs trop petits, souvent hors champ. Poissons agrandis
(longueur ×2), bancs rapprochés (30/41 m) et resserrés, 320 individus, et
surtout : plus d'orbite complète — chaque banc BALAIE le secteur visible en
aller-retour autour de la direction du regard (cap déduit du mouvement réel,
demi-tours compris). Seul Sardines.js est modifié.

## 17/09/2026 — vie fixe : la famille environnement est complète
`scene/FixedLife.js` (module autonome, main.js en ajouts purs) : étoiles de
mer Asterias (5 bras orange, ~52 sommets), oursins violets Paracentrotus
(dôme pourpre + 22 piquants lisibles en silhouette), crabes verts Carcinus
(carapace pentagonale + 8 pattes anguleuses) — d'après les références
validées. Implantation par substrat : oursins au pied des blocs, crabes près
des galets, étoiles partout. 3 InstancedMesh, ~137 instances, statique.
Contrat applyEcosystem présent mais inactif en milieu sain (le récit attendra
la validation complète de l'environnement, décision du groupe).

## 17/09/2026 — décor étoffé (validation d'ensemble acquise)
Demande du groupe : plus dense, premier ET arrière-plan, poissons près du
fond, pierres plus nombreuses et plus grosses — réalisme conservé.
- **`scene/DemersalFish.js`** (nouveau) : bar européen (fuselé, dorsale
  épineuse) et daurade royale (corps haut, front bombé) d'après les
  références « bar 1 » / « daurade 1 » — rôdeurs en solitaires et petits
  groupes (3-5) patrouillant à 1-4 m au-dessus du fond autour des arêtes.
- **Flora ×2** (~3800 plants) en TROIS PLANS : grands pieds de laminaires en
  premier plan dont la canopée monte du bas du cadre (assombris,
  contre-jour), forêts au plan moyen, masses en silhouette dans le voile au
  large ; herbiers élargis + liseré lointain.
- **Rocks ×2** (150 blocs, 650 galets) : sommets de blocs proches en bas de
  cadre, 8 blocs XXL au plan moyen (6-9 m), 14 silhouettes d'arrière-plan.
- Ombrage de plan par instance (premier plan 0.55, lointain 0.9) : la
  profondeur se lit en valeurs, pas seulement en tailles.
main.js : ajouts purs (câblage DemersalFish). ~6800 instances au total.

### Ajustement (17/09) — faune de fond enfin distinguable
Retour de Romain : bars/daurades et vie fixe invisibles à la distance du
décor. DemersalFish : tailles majorées (bar 2,2 m, daurade 1,8 m — stylisé
assumé, cohérent avec la sardine), moitié des ancrages sur un anneau proche
(26-44 m), nage plus haut dans la colonne (2,5-7 m — la silhouette se
détache sur l'eau, pas sur le fond), 26 individus. FixedLife : échelles
~×1,8, un tiers des individus sur la bande de fond proche (36-58 m),
effectifs 85/90/40. Seuls ces deux modules sont modifiés.

### Correctif (17/09) — présence garantie dans le cadre
Le 1er ajustement ne suffisait pas (20 s d'attente sans rien voir). Le debug
par projection écran a montré que tout passait SOUS le bord bas du cadre :
le sol n'est visible qu'au-delà de ~38 m, et le relief (±13 m) rendait
toute hauteur relative au sol imprévisible. Trois fixes, trois modules :
- **DemersalFish** : 2 ancrages par espèce définis PAR RAPPORT AU REGARD
  (angle relatif au cap caméra, résolu une fois le cap verrouillé) sur la
  bande 41-55 m — des groupes entiers, toujours dans le cadre. Ces garantis
  nagent à hauteur d'eau ABSOLUE (-35 à -43 m), indépendante du relief.
  Palettes assombries : sur sable pâle, c'est la silhouette qui fait lire
  un poisson.
- **FixedLife** : `alignToView(heading, camera)` place les garantis
  (10 étoiles, 10 oursins, 6 crabes) par LANCER DE RAYON caméra → relief :
  on vise un point du cadre dans la bande de sable, on prend l'impact au
  sol — visibilité par construction, quel que soit le relief. La bande
  visible étant loin (55-100 m), échelle proportionnée à la distance.
  Émissif de l'étoile renforcé (l'orange diffus s'éteint dans le voile) —
  contrôlé de nuit, pas de lueur parasite.
- **main.js** : passe la caméra sous-marine à `alignToView` (1 ligne).
Vérifié par projection NDC (26 garantis à y écran -0,44…-0,82, tous dans
le cadre) + captures jour/nuit. Aucun autre module touché.

### Ajustement (17/09) — répartition sur toute la largeur
Retour de Romain : les zones latérales (gauche/droite du cadre) restaient
vides, la vie garantie se concentrait au milieu. Cause : le champ HORIZONTAL
de la caméra sous-marine est très large (~120°) — des angles de ±0,3 rad ne
couvrent que le tiers central. DemersalFish : 3 ancrages garantis par espèce
(au lieu de 2), étalés jusqu'à ±0,85 rad, groupes de 2-4. FixedLife :
contingents garantis 12/12/8 (au lieu de 10/10/6), cibles écran élargies à
±0,92 de la largeur. Vérifié par projection (couverture x écran -0,86…+0,9)
et crops des deux zones signalées. Seuls ces deux modules sont modifiés.

### Ajustement (17/09) — premier plan d'algues retiré
Demande de Romain : les grandes lames de laminaires du premier plan
(canopée montant du bas du cadre) masquaient la bande de sable et sa
faune. Le plan « premier plan » (8 %, r 15-26 m) est supprimé, son tirage
se redistribue sur les plans restants (forêts d'arêtes / arrière-plan,
qui passe à 33 %). Effectif total inchangé. Seul Flora.js est modifié.

## 17/09/2026 — ✅ DÉCOR FINAL — VALIDÉ PAR ROMAIN
Cette version est la RÉFÉRENCE du décor (artifact v21, bundle
`index-smkpbO5x.js`). Environnement complet : ciel/surface/fond en plan de
coupe statique, ~6800 instances (roches, galets, laminaires, fucus,
zostère, 2 bancs de sardines, bars, daurades, étoiles, oursins, crabes),
présence garantie répartie sur toute la largeur, premier plan dégagé.
La capture de référence est `decor-final.png` à la racine.
Toute évolution future (ferme aquacole, UI du configurateur, récit
applyEcosystem) doit s'AJOUTER à ce décor sans le modifier — un changement
du décor lui-même repasse par une validation explicite du groupe.

## 17/09/2026 — ferme aquacole, asset 1 : les 3 cages (structure vide)
Phase ferme lancée sur références « filet 1-5 » (cage circulaire type
norvégien retenue — filet 2, cage carrée de ponton, écartée). Nouveau
module `scene/FarmCages.js`, AJOUT pur au décor final validé :
- Collerette flottante : double tore noir + montants + main courante +
  2 bouées (jaune/rouge), posée sur la houle réelle (ocean.sampleHeight),
  léger roulis.
- Jupe immergée : voile de filet semi-transparent, 18 cordages verticaux,
  2 cerclages, cône de fond + anneau de lest.
- SEMI-IMMERGÉE à cheval sur la ligne du composite : les deux bandes ayant
  des caméras aux fov très différents (30°/66°), chaque cage est COUPÉE EN
  DEUX moitiés accordées — collerette dans le monde above (cap et largeur
  corrigés du ratio de perspective kAbove/kBelow pour tomber au-dessus de
  sa jupe à l'écran), jupe dans le monde below (sommet au-delà du haut de
  cadre, marge calculée sur le bord loin de l'ouverture : la découpe à la
  ligne ondulante est faite par le compositeur). Masquage par passe dans
  main.js comme underwater.group.
- 3 cages placées par rapport au regard (alignToView, comme la vie fixe) :
  saumons g., truites c., esturgeons d. — plan moyen 58-70 m, réparties.
- `setPresence([b,b,b])` prêt pour les futures variables (cages absentes) ;
  pour la validation, les 3 sont affichées. applyEcosystem : inactif.
main.js : ajouts purs (import, création, update, alignToView, 4 lignes de
visibilité dans renderAbove/renderBelow, expose NEMO.three.farm).
Espèces (saumons, truites arc-en-ciel, esturgeons) : passes suivantes.

### Ferme, asset 2 (17/09) — les saumons peuplent la cage 1
Nouveau module `scene/CagedFish.js` : poissons d'élevage, générique 3
espèces (saumon livré, truite arc-en-ciel et esturgeon suivront chacun sa
passe). Salmo salar d'après réfs « saumon 1/2 » : fusiforme allongé, dos
gris-bleu sombre, flanc argenté, ventre clair — 62 individus, longueur
stylisée 1,9 m (cohérente du bar). Comportement : le CARROUSEL d'élevage —
tous tournent dans le même sens, orbites et profondeurs étagées, confinés
au volume VISIBLE de la jupe (de la ligne d'eau au cône), battement de
nage en vertex shader. applyEcosystem : le rythme suit déjà l'oxygène ;
densité/mortalité viendront avec le récit.
FarmCages.js : ajout du getter `getSkirtFrames()` (+ hauteur-ligne par
cage) — expose les repères des jupes aux modules de peuplement, aucune
géométrie ni comportement modifiés. main.js : ajouts purs.

### Ferme, asset 3 (17/09) — les truites arc-en-ciel peuplent la cage 2
CagedFish.js : espèce « truite » ajoutée (cage centrale, 58 individus,
1,7 m stylisé). Arc-en-ciel d'après réfs « truite 1/3 » (décision Romain) :
corps plus trapu et haut que le saumon, dos olive sombre, BANDE ROSE
latérale portée par les sommets de flanc, ventre clair. Le voile éteint le
rouge à 70 m : rose saturé un cran au-dessus du réel + pointe d'émissif
rosé par matériau d'espèce (contrôlé de nuit, pas de lueur). Même
carrousel confiné à la jupe. Seul CagedFish.js est modifié.

### Ferme, asset 4 (17/09) — les esturgeons peuplent la cage 3
CagedFish.js : espèce « esturgeon » (cage droite, 14 gros individus,
2,7 m stylisé — l'élevage d'esturgeons est moins dense). Réfs
« esturgeon 1-3 » : corps long et bas, rostre pointu, rangée de 7
scutelles dorsales claires en dents de scie, queue HÉTÉROCERQUE (lobe
supérieur long) — deux options ajoutées à la fabrique fusiforme (tail,
scutes). Benthique : pas de carrousel de surface — croisière LENTE dans
la moitié basse de la jupe (depthRange/speedRange par espèce).
CORRECTIF FarmCages (signalé) : le calage vertical des jupes utilisait la
distance radiale au lieu de la profondeur perpendiculaire à l'axe de visée
(d·cos da) — les cages excentrées avaient une jupe trop courte et un
volume utile décalé vers le haut. Géométrie et structure inchangées, seul
le calage : les trois jupes sont maintenant cohérentes à l'écran.
POINT OUVERT pour le groupe : le banc de sardines libre balaie parfois
DEVANT les cages (il traverse visuellement la cage droite) — le corriger
touche Sardines.js, module validé → à valider avant toute retouche.

## 17/09/2026 — ✅ V1 — DÉCOR + FERME AQUACOLE (VALIDÉE PAR ROMAIN)
Version de référence V1 : décor final + les 3 cages peuplées (saumons,
truites arc-en-ciel, esturgeons). Artifact v25, bundle
`index-D9YBwPrv.js`, capture `v1-reference.png`. Un snapshot complet du
code est figé dans `../scene V1/` — il ne se modifie plus. Le travail de
la V2 (améliorations à venir, brief de Romain) continue ici, dans
scene V0.

## 18/09/2026 — V2, passe 1 : parcelles PLANTÉES dans le sol (réf « filet 4 »)
Brief V2 de Romain : les parcelles ne sont plus suspendues, elles sont
plantées — le filet descend de la collerette jusqu'au FOND, comme sur la
référence « filet 4 ». FarmCages.js (modification demandée du module) :
- La jupe s'étire de la ligne d'eau au sol : son pied épouse le point le
  plus bas du relief sur le cercle (léger enfoncement, pas de jour
  lumineux sous le filet). Plus de cône ni de lest suspendus.
- Pied ancré : cerclage de lest au ras du sable + 10 blocs de béton posés
  au fond autour de chaque cage, chacun sur le relief LOCAL du sol.
- Voile allégé (0,22 → 0,14) : la jupe couvre trois fois plus de hauteur,
  sans ça les colonnes écrasaient le décor.
CagedFish suit automatiquement (le volume visible va maintenant de la
ligne au sol — les saumons occupent la colonne, les esturgeons le bas).
La V1 suspendue reste intacte dans ../scene V1/.

## 18/09/2026 — arbitrage : la V1 (cages suspendues) est RETENUE
La variante V2 « plantée » a été essayée et comparée (deux artifacts côte
à côte) ; le groupe retient la V1. scene V0 est restaurée sur le
FarmCages.js de la V1 (snapshot ../scene V1/) — la variante plantée reste
documentée ci-dessus si besoin d'y revenir.
PROCHAINE PHASE (brief Romain) : le décor devient le FOND DU SITE du
configurateur, développé ensemble — Hero au-dessus de la surface, CTA →
vue plan de coupe avec le panneau du configurateur, variables branchées
sur l'API NEMO (window.NEMO.configure/seek) qui pilotent le décor.
Composants visuels à récupérer depuis la maquette Figma (fidélité
maquette). Variables du configurateur : à venir.

## 18/09/2026 — configurateur, lot 1 : couche scénario + particules
Préparation du site V1 (écran F). Cadre acté avec Romain : vanilla JS +
Vite, transition douce ~3 s, cages toujours visibles (la méthode
d'élevage se raconte par la turbidité), saumons par défaut.
- **`state/scenario.js`** (nouveau) : les 5 composantes × 3 options du
  fichier « composantes.md » — score /100 conforme (Esturgeonnière 59,
  FREA 61, Atlantic Sapphire 51, borne basse 23 ; NB : le meilleur cas
  réel plafonne à 98, barème C2 max 18), canaux d'impact 0..1 par option
  (turb/sed/bloom/stress/waste + cages/density) projetés sur les
  grandeurs que les applyEcosystem consomment déjà. TOUT le calibrage
  visuel est dans ce fichier. ScenarioDirector : transition exponentielle
  (~3 s), cadence bornée, inactif par défaut (décor validé intact).
  Turbidité plafonnée à 0,7 : les cages restent lisibles au pire.
- **`scene/FarmWaste.js`** (nouveau asset) : pluie de granulés en vertex
  shader dans chaque jupe (beige « neige marine » : une particule se lit
  claire à contre-jour, jamais sombre) + tapis de dépôt sombre sur le
  sable sous chaque cage. Une intensité 0..1 (canal waste). Invisible à
  intensité 0.
- **CagedFish** : setDensity(0..1) (échelle de production) ; l'émissif de
  la truite s'éteint avec la clarté (sinon lucioles roses en eau trouble).
- **main.js** (refactor signalé) : le subscribe est scindé — applyImpact()
  devient le chemin UNIQUE de distribution des grandeurs d'impact,
  emprunté par le store (temps) et par le scénario (fusion : le scénario
  prime sur l'impact, le store garde temps/soleil/houle). API publique :
  NEMO.scenario { set, preset, snap, score, onScore, resolve, presets }.
NB : le HUD « santé » lit encore le store — il sera remplacé par le score
dans l'UI de l'écran F.

## 18/09/2026 — configurateur, lot 2 : l'UI de l'écran F (fidèle Figma)
Maquette « à valider — dev-ready » implémentée en vanilla JS/CSS
(`ui/configurator.js` + `ui/configurator.css`), par-dessus le décor :
- Panneau de configuration (gauche, verre fumé, tokens et typo exacts de
  la maquette — Inter + Playfair Display) : entête, 3 cartes de fermes
  réelles avec leurs vrais scores (59/61/51) et jauges, 5 sections
  d'options radio (libellés = wording-parcours.md qui fait foi, aides =
  effets visuels de composantes.md, pills = maquette), actions.
- Panneau Impact (bas droite, replié par défaut) : score Playfair
  76 px, niveau en italique, jauge 5 paliers (palier courant contouré),
  détail 6 critères pondérés. Décisions Romain appliquées : sens
  PRÉSERVATION (« État estimé de l'écosystème », Préservé/Fragile/Dégradé,
  seuils 70+/40-69/<40 du wording) ; pas de champ recherche ;
  « Consulter le score final » déplie le panneau.
- scenario.js : projection des 5 composantes sur les 6 critères de la
  maquette (matrice réglable, lignes Σ20, colonnes Σ25/20/20/15/12/8 —
  le détail somme EXACTEMENT au score, arrondi aux plus grands restes) ;
  reset() ; l'espèce du préréglage voyage jusqu'à la scène (la cage
  affichée est celle de l'espèce : Esturgeonnière → esturgeons…).
- Icônes = assets SVG exportés de Figma, inlinés ; états focus clavier
  ajoutés (manquants dans la maquette, note Figma).
- L'écran F remplace le titre démo et le HUD (masqués). Interactions :
  option → choix + transition du décor ~3 s + score en direct ; carte →
  préréglage complet ; réinitialiser → retour à l'état neutre.
main.js : câblage additif (mount, reset, espèce→présence des cages).
ÉCARTS maquette assumés (à faire valider) : libellés de question repris
du wording (la maquette reformulait), cartes = 3 fermes réelles (la
maquette montrait 6 placeholders), libellé du panneau impact renommé
(sens préservation).

### Corrections (18/09) — retour Romain sur l'écran F
- **Préréglages** : re-clic sur la carte active = désélection (remise à
  zéro complète, retour au décor neutre). configurator.js.
- **Une espèce par exploitation** : quand le configurateur est actif,
  l'espèce (du préréglage, saumon par défaut) peuple TOUTES les cages
  présentes — Atlantic Sapphire = 3 bassins de saumons. Capacités
  augmentées (saumon 150, truite 140, esturgeon 45), répartition
  round-robin sur les cages ; hors scénario, chaque espèce garde sa cage
  et son effectif d'origine (décor validé intact). CagedFish.setSpecies.
- **Densité par échelle bien contrastée** : ~15 poissons (locale, 1
  cage), ~30/cage (nationale, 2 cages), ~50/cage (continentale, 3 cages)
  — density 0,1/0,4/1,0 dans scenario.js.
- **Cages alignées à droite** (da 0,10/0,45/0,80) : dégagées du panneau
  du configurateur qui occupe la gauche. FarmCages (slots seuls).
- **Bancs de sardines confinés au secteur centre-gauche** (sweep -0,67…
  -0,23 rad) : ils ne passent plus devant/dans les filets (le
  « clipping » du retour). Sardines.js (constantes de balayage seules —
  modification du module validé demandée par Romain).
- **Sens du score reconfirmé par Romain : préservation** (il baisse
  quand les choix dégradent — continental 4/20). Aucun changement.

### Corrections (18/09) — retour 2 de Romain
- **Taille des cages homogène** : la taille à l'écran dépend de la
  profondeur perpendiculaire (d·cos da), pas de la distance radiale — la
  cage droite excentrée paraissait énorme. Distances recalées
  (58/72/89 m → profondeurs ≈ 58/65/62 m). FarmCages (slots seuls).
- **Sardines restaurées à l'identique** (balayage d'origine) : confinées
  à gauche elles disparaissaient derrière le panneau — Romain les
  préfère visibles, quitte à croiser les cages à l'écran.
- **Score en ODOMÈTRE** (grand + bandeau) : chiffres qui roulent façon
  réveil (rouleaux 0-9, crans 1,3 em pour contenir les débords de
  glyphes Playfair).
- **Barres animées** : DOM du détail STABLE (construit une fois, mis à
  jour en place) — les remplissages GLISSENT vers leur nouvelle valeur ;
  la jauge à paliers transitionne aussi.
- **Highlight des critères modifiés** : une ligne dont la note change
  s'épaissit et s'éclaircit ~1,5 s (classe is-hot), puis revient.
- **Couleurs Figma exactes des jauges** : grande jauge = dégradé de fond
  du plus sombre au plus clair (8/14/22/31/45 %), palier courant boosté
  72 % + contour blanc ; cartes profils = paliers atteints en dégradé
  (18→72 %), non-atteints éteints (12 %). (J'avais uniformisé à tort.)

### Ajustements (18/09) — retour 3 de Romain
- Odomètre du score ralenti (0,7 s → 1,6 s).
- Palier courant de la jauge : cadre plus large (2 px) qui déborde de la
  bande, comme le mock Figma.
- Espacement des cages égalisé À L'ÉCRAN : x écran ∝ tan(angle), pas à
  l'angle — angles recalés (0,10/0,545/0,836 rad, profondeurs 58/76/92 m).

## 02/10/2026 — flux de travail : branche `staging` + preview fixe (Claude + Romain)

- Branche `staging` créée via github.com (le push en ligne de commande
  était bloqué GH007 : e-mail privé dans le commit de tête, déjà public).
  Travail quotidien sur `staging` ; `main` = prod ; mise en prod par
  Pull Request `staging → main` ; ne jamais supprimer `staging`.
- URL de preview fixe pour l'équipe :
  `https://configurateur-aquaculture-git-staging-devonia.vercel.app`
- Deployment Protection (Vercel Authentication) désactivée : la preview
  s'ouvre sans compte Vercel (vérifié depuis un navigateur sans session).
- E-mail git global passé à l'adresse masquée GitHub
  (`291065423+Lydra28@users.noreply.github.com`) ; le réglage local du
  dépôt qui forçait l'adresse Gmail a été supprimé.
- `DEPLOIEMENT.md` réécrit : routine quotidienne + procédure de mise en prod.

## 05/10/2026 — rendu, levier 1 : passe d'étalonnage couleur (Claude, à valider par le groupe)

Chantier « amélioration du rendu » (suite au bench Komorebi — mêmes
techniques que nous, Three r180 ; son avantage = matières + étalonnage).
Levier 1 sur 4 : l'étalonnage, choisi car additif et débrayable.

- **`render/GradingPass.js` + `shaders/grading.frag.js`** : passe en bout
  de chaîne (après OutputPass, donc après tone mapping — on règle ce que
  l'œil voit). Contraste pivot gris, saturation par luminance, virage
  ombres/hautes lumières (split-toning : ombres bleu canard, lumières
  réchauffées), vignettage doux. AUCUN module validé retouché :
  `grading.enabled = false` restitue l'image d'avant à l'identique.
- Teintes stockées en espace écran (contournement de la gestion couleur
  de three) : la couleur du sélecteur est celle que le shader applique.
- Réglages en direct : `?debug` → dossier « Étalonnage » (case Actif pour
  l'A/B instantané). Accès script : `NEMO.three.grading`.
- `chantier-hero-video.md` : idée Hero vidéo au scroll parquée (décision
  groupe), rien à coder avant validation.
- Vérifié : 6/6 tests, build OK, A/B navigateur état sain + préréglage
  Atlantic Sapphire (captures avant/après transmises à Romain). Valeurs
  par défaut volontairement discrètes — le calibrage fin revient à Romain
  au panneau debug, puis validation du groupe sur la preview staging.

## 06/10/2026 — résolution adaptative réparée : fini les poissons pixelisés à vie (Claude, validé par Romain)

Diagnostic d'un flou signalé par Romain (« les poissons sont plus
pixélisés qu'avant ») : ce n'était PAS l'étalonnage — l'ancienne
résolution adaptative de `main.js` descendait d'un cran après ~3 s de
lenteur « sans jamais remonter ». Les premières secondes (compilation
des shaders) suffisaient à déclasser la définition pour TOUTE la
session ; mesuré en session : ratio 1 pour un écran à 1.5, image étirée.

- **`render/AdaptiveResolution.js`** (extrait de `main.js`, qui dépassait
  les 300 lignes) : trois garde-fous — échauffement ignoré (5 s),
  onglet masqué ignoré (le navigateur bride, ce n'est pas de la
  lenteur), et REMONTÉE après ~10 s d'aisance franche. Seuils
  asymétriques (descente < 32 fps, remontée > 50 fps) et patience
  doublée à chaque descente (600 → 1200 → … frames, plafond ~2 min) :
  une machine vraiment limite se stabilise en bas au lieu du yo-yo.
- Panneau debug : dossier « Rendu » (Résolution actuelle / max) pour que
  le déclassement soit VISIBLE au lieu de silencieux. Accès script :
  `NEMO.three.resolution`.
- Vérifié : 6/6 tests, build OK, les 4 branches exercées en navigateur
  (échauffement inerte, descente 2 → 1.75 → 1.5, patience 600 → 1200 →
  2400, remontée 0.75 → 1), état restauré après test.

## 02/11/2026 — anticrénelage MSAA sur les cibles de rendu, par crans (Claude, validé par Romain)

Origine : autopsie du skill « teardown » (00_inbox) — même pile de rendu que
nous, mais `samples: 8` sur ses cibles là où `WaterlineSplit` avait
`samples: 0`. L'`antialias: true` du renderer ne lisse que le canvas ; tout le
décor étant dessiné dans les deux cibles du composite, il n'était anticrénelé
nulle part — une part du « pixelisé » signalé par Romain.

- **`render/WaterlineSplit.js`** : cibles créées avec `samples: 4` (option du
  constructeur), `setSamples(n)` à chaud (dispose → three recrée les
  framebuffers au rendu suivant), getter `samples`.
- **`render/AdaptiveResolution.js`** : devient une échelle de QUALITÉ —
  descente 4× → 2× → définition par crans de 0,25 → 0× ; remontée en sens
  inverse ; `maxSamples` = plafond (panneau debug) que la remontée ne dépasse
  pas. Garde-fous inchangés (échauffement, onglet masqué, patience doublée).
- Panneau debug « Rendu » : « Anticrénelage actuel » (témoin) et
  « Anticrénelage max » (Aucun / 2× / 4×) pour l'A/B à l'œil.
- Mesures sur le GPU intégré de Romain (AMD Radeon, ANGLE D3D11), 1920×1080
  rendus : passe émergée 4,2 → 6,7 ms (4×), immergée 5,8 → 8,3 ms ; soit ~+6 ms
  par image en 4×, ~deux tiers de ça en 2× ; 8× (+10 ms) exclu. D'où
  l'anticrénelage en PREMIER cran sacrifié : en pleine définition sur cette
  machine le 4× dépasse le budget 60 fps, un cran plus bas il passe.
- Preuve du lissage, mesurée sur l'image finale lue pixel par pixel
  (800×450, ratio 1) : contours durs (saut de luminance > 40) −36,6 % en 4×,
  −25,6 % en 2× ; variation totale moyenne 9,93 → 7,97.
- Vérifié : 6/6 tests, build OK, chargement en 4×, échelle complète simulée
  (2×@1.5 › 2×@1.25 › 2×@1 › 0×@1, puis remontée inverse jusqu'à 4×@1.5),
  plafond 2× et 0× respectés, aucune géométrie NaN sur fenêtre valide.
- Au passage, cause de l'« écran d'eau uni » intermittent : chargement dans
  une fenêtre 0×0 (panneau navigateur masqué) → aspect NaN → placements NaN.
  Jamais dans un vrai onglet ; garde à ajouter (tâche séparée), piège consigné.

## 03/11/2026 — caustiques lisibles, partagées avec les objets du fond (Claude)

Levier n°2 du plan rendu. Les caustiques du sol existaient mais ne se
lisaient pas (puissance 4 → fils trop fins, cellules de ~2 m vues de 50 m) et
n'existaient QUE sur le sol : une roche posée sur du sable éclairé restait
mate, ce qui trahissait le calque. Additif et débrayable : intensité 0 =
rendu validé strictement identique.

- **`shaders/caustics.glsl.js`** : réseau à deux échelles — grandes cellules
  (~7 m, lentes) qui portent la lecture de loin, couche fine (×2,7, plus
  rapide) qui scintille ; carré au lieu de puissance 4 → cellules douces.
- **`scene/CausticLight.js`** : UNE lumière (couleur, force, échelle, horloge)
  partagée par le sol et les objets Lambert, sinon leurs réseaux ne
  coïncideraient pas. `patch(material)` greffe le réseau sur un
  `MeshLambertMaterial` (instancié ou non) en appelant d'abord son
  `onBeforeCompile` existant (balancement de la flore conservé) ; lumière
  pondérée par la normale tournée vers la surface et par l'albédo.
  `customProgramCacheKey` porte l'injection d'origine (piège consigné).
- Sol (`Underwater.js`) : même réseau, pondéré par `N.y` ; `Rocks`, `Flora`,
  `FixedLife` : option `caustics`, une ligne par matériau ; branchement dans
  `main.js`.
- Panneau debug « Caustiques » : Intensité, Sur les objets, Échelle.
  Défaut 1,2 / 0,8 / 0,14 (choisi sur captures : coupé, défaut, sol seul,
  fort 2, grandes cellules 0,08).
- Coût mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée seule, médiane
  de 60 rendus, A/B dans la même page) : 7,8 ms tout greffé, 8,1 ms objets
  dégreffés, 7,2 ms sans caustiques au sol → objets gratuits (dans le bruit),
  sol ≈ 0,6 ms dont la moitié existait déjà.
- Vérifié : 6/6 tests, build OK, captures headless sur le vrai GPU, aucune
  erreur console. Non vérifié : scintillement de la couche fine au loin, en
  mouvement, sur un vrai écran — réglable par « Échelle » si gênant.

## 25/11/2026 — matière des roches, option « stylisé, en mieux » (Claude)

Levier n°3 du plan rendu, option (a) choisie par Romain : pas de texture
photo sur des facettes low-poly, on enrichit la matière en code. Additif et
débrayable : « Détail » à 0 = décor validé strictement identique.

- **`shaders/rockDetail.glsl.js`** : marbrure du grain + moucheture, strates
  sombres ondulées, teinte chaude/froide tirée par bloc, flancs ramenés au
  minéral (la vie encroûtante reste sur le dessus), assise assombrie au
  contact du sable, micro-relief de normale sur les facettes.
- **`scene/RockDetail.js`** : greffe sur les Lambert des blocs et des galets
  (galets sans strates), posée AVANT celle des caustiques. Les teintes par
  instance pilotées par l'écosystème restent la base.
- `CausticLight.js` : bruit gardé par `#ifndef NEMO_NOISE` (deux greffes sur
  le même matériau l'incluaient deux fois).
- Panneau debug « Roches » : Détail (défaut 1), Relief (défaut 0,35).
- Vérifié : 6/6 tests, build OK, captures headless avant/après sur le vrai
  GPU, aucune erreur console. Non vérifié : coût GPU (non mesuré ; les roches
  couvrent peu d'écran), rendu en milieu dégradé (vase), avis du groupe.

## 25/11/2026 — micro-relief du sable (Claude)

Levier n°4 du plan rendu. Additif et débrayable : « Relief du sable » à 0 =
fond validé strictement identique.

- **`scene/Underwater.js`** (shader du sol) : rides parallèles (~1,5 m de
  longueur d'onde) tordues par un bruit large + grain bosselé, par simple
  inclinaison de la normale — aucune géométrie. À 25 m et plus le soleil
  filtré pèse peu face à l'ambiante : le relief est donc aussi ombré
  directement dans l'albédo (versant au soleil clair, creux sombres).
- Lien avec l'écosystème : la vase comble les rides (`uSediment`), un fond
  envasé redevient lisse. Fondu entre 35 et 95 m pour ne pas fourmiller.
- Panneau debug « Fond » : Relief du sable (défaut 1,5 ; 1 se lit à peine,
  2 fait tissu rayé sur les captures).
- Vérifié : 6/6 tests, build OK, captures headless coupé / 1 / 2 sur le vrai
  GPU, aucune erreur console. Non vérifié : coût GPU (2 bruits de plus par
  pixel de sol, non mesuré), fourmillement en mouvement, fond envasé.

## 25/11/2026 — rendus dimensionnés à leur bande d'écran (Claude)

Performance, sans changement de décor. Les deux mondes étaient rendus chacun
en pleine hauteur d'écran, puis écrasés par le composite dans leur bande
(1/3 haut, 2/3 bas) : environ deux fois trop de pixels calculés.

- **`render/WaterlineSplit.js`** : chaque cible prend la hauteur de sa bande
  plus la marge de houle (`PROFILE_LIMIT`, exporté, remplace le 0,05 en dur
  de `main.js`) — à 1080p : 1920×414 et 1920×774 au lieu de deux 1920×1080.
  `fitBands = false` rend l'ancien comportement.
- Panneau debug « Rendu » : case « Rendus à la bande » pour l'A/B.
- Mesuré en A/B dans la même page (GPU intégré AMD, 1920×1080, 4×, médiane
  de 60 rendus, deux allers-retours) : passe émergée 6,3 → 3,2 ms, immergée
  5,0 → 3,9 ms, image complète 15,1 → 12,9 ms (−15 %).
- Vérifié : 6/6 tests, build OK, captures avant/après du haut et du bas,
  aucune erreur console. Effet de bord attendu : les particules en points
  (neige marine, bulles) étaient aplaties verticalement d'un tiers par
  l'écrasement ; elles redeviennent presque rondes, donc un peu plus hautes.
  Non vérifié : rendu sur l'écran 1440p de Romain, redimensionnement à chaud.

## 25/11/2026 — reflet d'écailles des poissons (Claude)

Les poissons se lisaient comme des découpes sombres et plates. Leur palette
sombre est une décision validée (la silhouette fait lire le poisson sur le
sable) et le contre-ombrage existe déjà : on n'éclaircit donc rien, on ajoute
l'éclat du flanc. Additif et débrayable : « Reflet » à 0 = image identique.

- **`scene/FishSheen.js`** : terme spéculaire greffé sur les Lambert des
  poissons, après leur ondulation de nage — le haut du flanc tourné vers la
  surface et vers l'œil renvoie un éclat, qui passe quand le poisson vire.
  Une seule instance dans `Underwater` (`underwater.sheen`).
- Lien avec l'écosystème : l'éclat suit la clarté de l'eau et s'efface avec
  la profondeur (même mesure que les caustiques) — en eau chargée, les
  poissons ternissent.
- `Sardines`, `DemersalFish`, `CagedFish` : option `sheen`, une ligne chacun.
- Panneau debug « Poissons » : Reflet (défaut 1,2), Finesse (défaut 18).
- Vérifié : 6/6 tests, build OK, captures headless 0 / 0,6 / 0,9 / 1,5 (fond,
  banc, cages), aucune erreur console. Non vérifié : coût GPU (un `pow` par
  pixel de poisson, non mesuré), scintillement du banc en mouvement, eau
  chargée, nuit.

## 25/11/2026 — étalonnage « carte postale » (Claude, choix de Romain)

Choisi par Romain sur planche comparative (actuel + 3 ambiances : menthe,
carte postale, profond). Aucun coût GPU : ce sont les réglages de la passe
existante. Toujours débrayable (case « Actif » du dossier « Étalonnage »).

- **`render/GradingPass.js`** : nouveaux défauts — contraste 1,10,
  saturation 1,28, virage 0,55 (ombres bleues `0x30709c`, hautes lumières
  dorées `0xb8905a`), vignettage 0,26. Anciens défauts gardés en commentaire.
- **`shaders/grading.frag.js`** : uniform `uExposure` (gain sur l'image
  finale, défaut 1,04) — l'exposition du renderer n'est pas touchée, le
  rendu sans étalonnage reste donc celui d'avant.
- Panneau debug « Étalonnage » : curseur Exposition.
- Vérifié : 6/6 tests, build OK, luminance moyenne égale à la planche
  choisie (155,9 contre 153,9), captures soir / matin / midi / nuit / milieu
  dégradé à midi, aucune erreur console. Non vérifié : accord du groupe.

## 25/11/2026 — forêt de kelp géant (Claude, sur références de Romain)

Demande de Romain après le rejet de trois maquettes de premier plan (algues
existantes étirées : ni réalistes ni vivantes) : de longues algues comme sur
ses photos de forêts de kelp. Ajout au décor validé, à faire valider par le
groupe ; débrayable (case « Visible » du dossier debug « Forêt de kelp »).

- **`scene/KelpForest.js`** : 27 colonnes du fond jusque sous la surface.
  Un plant = trois stipes qui s'enroulent + ~180 lames en rubans vrillés
  (irrégulières, qui retombent, plus longues vers le haut) + panache ; trois
  variantes instanciées, ~70 000 triangles au total.
- Mouvement en vertex shader : la colonne penche et ondule (onde qui remonte
  le stipe, amplitude croissante avec la hauteur), chaque lame flotte à sa
  phase. Lueur de rétro-éclairage vers la surface.
- Placement par rapport au regard (`alignToView`, même repère que les
  cages) : plan moyen à gauche, bord droit au-delà de la dernière cage,
  silhouettes au lointain sur toute la largeur.
- Écosystème : le kelp vit de lumière — eau chargée ou vivant en recul, les
  colonnes brunissent, perdent leur lueur, se raréfient.
- Teintes : albédo tiré vers le rouge, la lumière ambiante étant cyan (un
  doré neutre sortait vert vif).
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée) : ~+1 ms par image
  (5,2 → 6,3 ms en moyenne de deux allers-retours).
- Vérifié : 6/6 tests, build OK, captures soir et midi, séquence de 16 images
  (le mouvement existe), aucune erreur console. Non vérifié : milieu dégradé,
  nuit, écran du configurateur (son panneau couvre la moitié gauche, donc la
  plupart des colonnes du plan moyen), accord du groupe. Espèce : le kelp
  géant des photos n'est pas une algue bretonne — parti pris assumé.

## 25/11/2026 — collerettes des cages non déformées (Claude, retour de Romain)

Romain : « les cages d'aquaculture ont été déformées ». Vérifié : défaut
ancien (identique en prod, jamais touchée), pas une régression. Les
collerettes sont rigides dans le code ; c'est le compositeur qui étirait
l'image émergée colonne par colonne, de la ligne d'eau jusqu'en haut — tout
ce qui flotte se tordait avec le profil de houle (jusqu'à ±15 % de la bande).

- **`render/WaterlineSplit.js`** : le monde émergé est DÉCOUPÉ par la houle,
  plus étiré. Uniform `uAboveRigid` (1 par défaut ; 0 = ancien étirement).
- **`camera/StaticShot.js`** : `openAboveMargin()` / `closeAboveMargin()` —
  le temps du rendu émergé, le cadre s'ouvre de 5 % d'écran vers le bas
  (l'image que les creux découvrent), puis se referme : cadrage, ancrages et
  asservissement solaire raisonnent toujours sur la bande seule.
- Monde immergé inchangé : il reste étiré jusqu'à la ligne, le haut des
  filets suit donc la houle.
- Panneau debug « Rendu » : case « Dessus non étiré ».
- Vérifié : 6/6 tests, build OK, A/B aux mêmes instants (collerettes en
  haricot avant, ellipses nettes après), ligne d'eau sans bavure, aucune
  erreur console. Non vérifié : mer forte (tempête), redimensionnement.

## 25/11/2026 — plus de vie : requin, méduses, banc de maquereaux (Claude, demande de Romain)

Ajouts au décor validé, à faire valider par le groupe ; chacun se masque au
panneau debug (dossier « Faune ajoutée »).

- **`scene/Shark.js`** : un requin (silhouette de peau bleue, 7,5 m stylisés)
  qui patrouille sur une boucle aplatie face au regard, entre 40 et 85 m.
  Écosystème : le grand prédateur signe un milieu qui tient — quand la
  biodiversité recule, sa boucle s'éloigne dans le voile puis il disparaît.
- **`scene/Jellyfish.js`** : méduses translucides (ombrelle qui pulse en
  vertex shader, tentacules en retard, dérive lente). Écosystème : la seule
  vie qui AUGMENTE quand le milieu se dégrade — 5 en eau saine, jusqu'à 40
  quand la santé chute. Choix narratif de Claude (pullulations liées à
  l'eutrophisation : généralement admis, à sourcer pour le dossier).
- **`scene/Sardines.js`** : options `seed`, `palette`, `radius`, `depth`
  (défauts = banc validé, inchangé) ; `main.js` crée un second banc, des
  maquereaux : 150 individus plus gros, vers 30 m de fond et 52 m de distance.
- Mesuré (GPU intégré AMD, 2560×1440, 4×, passe immergée, 40 méduses) :
  dans le bruit de mesure à l'affichage, moins de 0,05 ms de calcul.
- Vérifié : 6/6 tests, build OK, captures eau saine (requin proche et loin)
  et milieu dégradé (pullulation, requin parti), séquence animée, aucune
  erreur console. Non vérifié : nuit, écran du configurateur, accord du
  groupe. Limite connue : les placements relatifs au regard sont résolus une
  fois ; quand la saison fait tourner le cap, ils se décalent avec le reste
  du décor (comme les cages et les poissons garantis).

## 25/11/2026 — la qualité adaptative vise la fluidité (Claude, retour de Romain)

Romain : « les mouvements ne sont pas hyper fluides ». Mesuré à la définition
de son écran (2560×1440, GPU intégré AMD) : 21,8 ms par image en pleine
qualité (~46 images/s), or l'échelle ne descendait que sous 32 images/s.

- **`render/AdaptiveResolution.js`** : cible ~60 images/s — descente quand la
  moyenne glissante du temps d'image dépasse 1/54 s, aisance sous 1/58 s.
  Nouveaux garde-fous : probation après une remontée (essai raté annulé en
  ~0,5 s, compté une fois), deux essais ratés figent le plafond ; arrivé en
  bas encore lent, on garde le cran le plus haut qui faisait aussi bien
  (écran bridé à 50 Hz : la qualité est rendue) ; `rearm()` au
  redimensionnement et au changement de plafond ; première image ignorée
  au retour d'un onglet masqué. Première version rejetée en relecture
  (verrou posé à tort, essais comptés en double), réécrite.
- **`tests/adaptiveResolution.test.js`** : 9 scénarios simulés (machine de
  Romain d'après les temps mesurés, la même avec synchro verticale, machine
  rapide, écran 50 Hz, GPU lent sur 50 Hz, machine très faible, démarrage
  laborieux puis remontée, essai raté compté une fois, onglet masqué) ;
  `npm test` lance les deux fichiers.
- Résultat chez Romain, boucle réelle observée 45 s : 44 images/s au
  départ, 55 à 61 au cran 1,5 / 2×, puis 78 au cran 1,25 / 2×. Contrepartie : image un peu moins
  nette sur les machines qui n'atteignent pas 60 en pleine qualité.
- Kelp NON allégé, mesure à l'appui : les 12 colonnes lointaines ne coûtent
  que 0,3 ms, les 15 proches 1,4 ms (leurs lames couvrent l'écran) — les
  éclaircir se verrait pour un gain marginal.
- Vérifié : 16/16 tests, build OK. Non vérifié : vrai écran 240 Hz de Romain
  (mesures en Chrome headless sur le même GPU), autres machines du groupe.

## 26/11/2026 — barème du configurateur inversé et rendu cohérent (Claude, décision de Romain)

Constat de Romain : « les préconfigurations ont moins d'impact que des
variables seules ». Chiffré : une composante non choisie valait « parfait »
pour le décor mais 0 point pour le score — « rejet direct » seul affichait
4/100, pire que le pire scénario complet (23/100), et FREA (61/100, 5 choix)
avait une eau plus claire qu'une variable seule.

- **Sens du score inversé** : c'est désormais un score d'IMPACT, 0 = tout va
  bien, 100 = tout va mal. Niveaux 0-30 Préservé / 31-60 Fragile / 61+
  Dégradé (miroir des anciens seuils). Renverse la règle « préservation, ne
  jamais inverser » — décision explicite de Romain, SKILL.md mis à jour.
- **`state/scenario.js`** : chaque composante va de 0 (meilleure option,
  AUCUN effet visuel) à 20 (pire option) ; une composante non choisie vaut la
  meilleure, pour le score comme pour le décor ; options intermédiaires
  recalées (points : 10 / 13 / 11 / 8 / 10 ; canaux visuels remis à
  proportion). Le score va réellement de 0 à 100 (avant : 23 à 98).
- Fermes réelles, en impact : L'Esturgeonnière 53, FREA 48, Atlantic
  Sapphire 60 — même classement qu'avant, toutes « Fragile ».
- **`ui/configurator.js`** : seuils des niveaux, titre du panneau « Impact
  estimé sur l'écosystème », niveau affiché dès le premier choix.
- **`tests/scenario.test.js`** : 9 règles verrouillées sur les 243 fermes
  possibles (0 au mieux et milieu intact, 100 au pire, non choisi = au mieux,
  aggraver ne fait jamais baisser le score ni s'améliorer le milieu, une
  ferme réelle pèse au moins autant que chacune de ses variables, corrélation
  score / décor > 0,9, détail par critère = score).
- Vérifié : 25/25 tests, build OK, écran du configurateur dans la vraie page
  (départ —, « rejet direct » 20 Préservé, FREA 48 Fragile, tout au pire 100
  Dégradé, critères 25/20/20/15/12/8 au maximum). Non vérifié : accord du
  groupe sur les nouveaux points et le libellé du panneau (les documents
  `composantes.md` / `wording-parcours.md` font foi et ne sont pas à jour).
  Reste ouvert : sans choix d'échelle, le décor montre 3 cages pleines, donc
  une ferme « locale » (1 cage) paraît plus petite qu'une variable seule.

## 26/11/2026 — variables du configurateur revues d'après l'audit (Claude, validé par Romain)

Constat de Romain : variables incohérentes entre elles, et il en manque par
rapport à l'aquaculture réelle. Audit sourcé :
`references/2026-11-26-audit-variables.md` du projet (hors de ce dépôt).
Tableau B de l'audit appliqué ; les modules du décor ne changent pas.

- **Variables** (`state/scenario.js`) : « Méthode » et « Eaux usées »
  fusionnées en **« Élevage et rejets »** (en cage ouverte, tout part en mer :
  la combinaison « cages + eaux enfouies » n'existe plus) ; **« Santé et
  parasites »** ajoutée (alimente enfin le critère « Pression sanitaire ») ;
  Alimentation recadrée sur l'origine des ingrédients ; Énergie recadrée sur
  le climat. Points : 0/10/20, 20/12/0, 20/11/0, 20/10/0, 0/10/20.
- **Canaux rééquilibrés** : 20 points ≈ 1,0 de dégât visible pour chaque
  variable (avant : 0,77 à 1,58) ; aucun canal ne sature, même au pire
  (avant : 49 fermes sur 243 avaient la même eau, plafond de turbidité).
  `TURBIDITY_BASE` / `TURBIDITY_CAP` exportés pour les tests.
- **Matrice des critères** recalée ; critère « Bilan carbone · aliment,
  énergie » (au lieu de « transport »).
- **Fermes réelles** : `PRESETS` déplacé dans `state/presets.js` (ré-exporté
  par `scenario.js`, imports inchangés ; `scenario.js` repasse à 300 lignes),
  chaque choix sourcé ou marqué « hypothèse » ; L'Esturgeonnière n'est plus en « rejet direct » (contredit par
  The Fish Site, 2023) ; Atlantic Sapphire notée sur sa production réelle
  (5 096 t en 2025). Notes : L'Esturgeonnière 42, FREA 40, Atlantic
  Sapphire 51 (avant 53 / 48 / 60), toutes « Fragile ». Cartes : mention
  « Estimation d'après sources publiques » (`ui/configurator.css`).
- **Textes** (`ui/configurator.js`) : questions, libellés et aides réécrits
  pour ne décrire que ce que le décor montre (plus de « prolifération
  d'algues » sous l'eau ni de « changement thermique » ; « la meilleure
  option » au lieu de « sans effet ») ; échelle en tranches de tonnage
  (< 1 000 t, 1 000-10 000 t, > 10 000 t) ; espaces insécables avant « ? ».
  Icônes : « eaux » pour Élevage et rejets, « elevage » pour Santé.
- **Méduses** (`scene/Jellyfish.js`, commentaire seulement) : « peuvent
  proliférer localement », lien plausible mais débattu, sources citées.
- **Tests** (`tests/scenario.test.js`) : 9 règles inchangées + 3 nouvelles
  (option existante dans chaque préréglage ; à points égaux, dégât visible
  à ±15 % de la moyenne ; aucun canal au plafond, même au pire).
- Canaux orphelins laissés en place, signalés : `nutrientLevel`
  (`state/scenario.js`) et `algaeHue` (`main.js`) ne sont lus par aucun
  module du décor.
- Vérifié : 28/28 tests, build OK, vraie page à 1440 × 900 (départ —,
  « cages ouvertes » seule 20 Préservé, les 3 fermes 42 / 40 / 51 Fragile,
  tout au pire 100 Dégradé et critères au maximum, console sans erreur) ;
  cartes en 375 × 812 (mention lisible, pas de défilement horizontal) ;
  revue par le rôle `relecteur` : 4 remarques mineures, 3 traitées, la
  dernière reportée (`ui/configurator.js` dépassait déjà 300 lignes avant ce
  changement : extraire `SECTIONS` dans une passe à part).
  Non vérifié : accord du groupe sur les textes, les tranches de tonnage et
  les choix « hypothèse » des fermes ; maquette Figma (nouvelle section
  Santé, nouveaux libellés) ; `composantes.md` / `wording-parcours.md` pas à
  jour.

## 26/11/2026 — chaque variable se voit, et autant que les autres (Claude, décision de Romain)

Contrôle à l'écran après la refonte des variables : à 20 points chacune,
une seule variable sur cinq se voyait (« Rejets »). Les tests passaient parce
que leur indice additionnait les canaux à poids égal, alors que la turbidité
se voit dix fois plus que le reste. Romain a choisi de rendre visibles les
effets faibles dans le décor plutôt que de tout faire passer par la turbidité.

- **Cause de fond** (`state/impact.js`, nouveau ; `main.js`) : le premier
  choix REMPLAÇAIT l'état d'arrivée du décor (biodiversité 0,80, turbidité
  0,13) par un état idéal (1,0 ; 0,08). Choisir la meilleure option
  éclaircissait la mer, et le vivant — réglé pour paraître plein à 0,8 — ne
  réagissait à aucune variable seule. `composeImpact` pose désormais
  l'impact SUR l'état du store : « aucun impact » = le décor d'arrivée,
  exactement (écart mesuré 1,0, le bruit, contre 5,4 avant).
- **Décor** (`scene/Underwater.js`, validé — additif, inchangé à l'arrivée) :
  l'eau verdit sous l'eau avec les algues (au-delà du fond saisonnier,
  `ALGAE_FLOOR`) ; la vase assombrit le sol et éteint ses caustiques au-delà
  du dépôt naturel (`mud`, sediment > 0,1).
- **Vivant** : `KelpForest` réagit dès la première variable (marge ramenée
  de 15 à 5 %, recul adouci par un exposant 0,6 — sans lui une seule
  variable rasait 44 % de la forêt). `Jellyfish` inchangé : la composition
  suffit. Compté dans la page — arrivée 7 méduses / 27 kelps (comme avant) ;
  une variable au pire 7 à 12 / 21 à 24 ; fermes réelles 13 à 19 / 15 à 18 ;
  tout au pire 35 / 3.
- **Doses recalées sur mesure** (`state/scenario.js`) : chaque pire option
  porte une part de turbidité plus sa signature. Points inchangés.
- **Mesure** (écart de couleur et de contraste de la vue immergée avec le
  décor d'arrivée, 1920×1080, bruit ≈ 1) — chaque variable au pire, seule :

  | | Échelle | Rejets | Alimentation | Santé | Énergie |
  | --- | --- | --- | --- | --- | --- |
  | Avant | 4,3 | 30,6 | 3,5 | 5,9 | 2,0 |
  | Après | 16,2 | 18,2 | 16,4 | 14,9 | 19,1 |

  Fermes réelles, dans l'ordre des notes : FREA (40) 27,4 ; L'Esturgeonnière
  (42) 29,5 ; Atlantic Sapphire (51) 36,2 ; tout au pire (100) 65,3.
- **Tests** : l'indice `damage` de `tests/scenario.test.js` prend les poids
  mesurés (turbidité 108, algues 75, vase 3 ; vivant et granulés estimés) ;
  `tests/impact.test.js` (4 règles : aucun impact = état d'arrivée, chaque
  pire option se voit seule sans rien améliorer, seuils du décor inactifs
  à l'arrivée, bornes au pire).
- Vérifié : 32/32 tests, build OK, planches avant/après, aucune erreur
  console ; revue `relecteur` : 1 bloquant (une méduse de plus à l'arrivée)
  et 1 important (test bâti sur des valeurs recopiées, fausses) corrigés. Limites : la mesure capte les changements d'ensemble, mal les
  détails (bancs, méduses) ; un seul éclairage testé (soir) ; l'« Échelle »
  reste la moins lisible tant que le décor d'arrivée montre déjà 3 cages.

## 26/11/2026 — aucune option ne vaut zéro (Claude, retour de Romain)

Romain : « les meilleures options font monter le score de 0, ce qui n'est
pas logique ». Lecture retenue (hypothèse annoncée à Romain) : même au
mieux, une ferme a un impact ; 0/100 ne doit décrire que la mer sans ferme.
Constaté sur staging : les cinq meilleures options donnaient 0/100.

- **`state/scenario.js`** : chaque meilleure option vaut 2 points et porte un
  dixième de l'effet de la pire option de sa variable. La meilleure ferme
  possible fait 10/100 (« Préservé »), la pire toujours 100. Une composante
  non choisie ne compte pas (0 point, aucun effet).
- Fermes réelles : L'Esturgeonnière 46, FREA 44, Atlantic Sapphire 53
  (avant 42 / 40 / 51) — même classement, toutes « Fragile ».
- **`tests/scenario.test.js`** : quatre règles réécrites (meilleure option
  entre 1 et 4 points ; aucun choix = 0 et meilleure ferme > 0 mais
  « Préservé » ; aucune option sans effet ; non choisi = ne compte pas, et
  tout choix ajouté pèse).
- Vérifié : 33/33 tests, build OK, vraie page (clic sur les cinq meilleures
  options : 2, 4, 6, 8, 10 ; visibilité des pires options inchangée, 14,9 à
  19,1). Non vérifié : la valeur « 2 points » est un choix de Claude, à
  valider.

## 26/11/2026 — les variables s'influencent (Claude, demande de Romain)

Romain : « quand je sélectionne les meilleures options le score reste à 20 ;
il faut que les variables influent les unes sur les autres ». Reproduit sur
staging : une pire option (20), puis les quatre meilleures ailleurs → 28. Le
score n'était qu'une somme, un bon choix ne compensait jamais un mauvais.

- **`state/interplay.js`** (nouveau) : deux variables règlent ce que les
  autres pèsent vraiment. L'ÉCHELLE amplifie (×0,6 locale, ×0,8 nationale,
  ×1 continentale) rejets, alimentation, santé et énergie ; l'ÉLEVAGE filtre
  (×0,4 circuit fermé, ×0,7 rejet filtré, ×1 cages ouvertes) échelle,
  alimentation et santé — pas l'énergie, dont l'effet est climatique. Une
  variable non choisie ne module rien. Valeurs choisies par Claude, à valider.
- **`state/scenario.js`** : points ET effets visibles portent le même poids
  (`resolveScenario`, `projectCriteria`) ; score arrondi. Grande ferme en
  cages ouvertes : somme simple, inchangée (pire = 100).
- **`ui/configurator.js`** : la note d'une ferme réelle résout ses cinq choix
  ensemble.
- Effet : « farine » seule 20 → + circuit fermé 10 → + échelle locale 7. La
  pire ferme 100 → en circuit fermé 46 → petite et en circuit fermé 24. La
  meilleure ferme possible : 4. Décor, compté dans la page : kelps 3 → 15 →
  21 → 27, méduses 34 → 18 → 12 → 7.
- **Fermes réelles** : L'Esturgeonnière 24, FREA 21, Atlantic Sapphire 28
  (avant 46 / 44 / 53) — même classement, mais toutes passent de « Fragile »
  à « Préservé » : ce sont trois élevages à terre, que le modèle allège. Les
  seuils des niveaux (30 / 60) n'ont pas été retouchés : à décider.
- **`tests/scenario.test.js`** : règle « tout choix ajouté pèse » retirée
  (c'est désormais faux par construction) ; ajoutées : les variables
  s'influencent (facteurs ≤ 1, le pire ne module rien, l'énergie n'est pas
  filtrée, un bon choix fait baisser score et dégât, somme simple en cages
  ouvertes à grande échelle) et « une ferme ne dépasse jamais la somme de
  ses points, et n'est jamais à zéro ». La règle « une ferme réelle pèse au
  moins autant que chacune de ses variables seule » ne tient plus : un
  élevage à terre pèse moins que sa pire variable prise isolément.
- Vérifié : 35/35 tests (un premier passage a échoué sur le fichier
  `ecosystem.test.js`, non modifié et non reproduit sur trois passages
  suivants), build OK, vraie page (séquences ci-dessus, planche), aucune
  erreur console. Non vérifié : les facteurs et les seuils de niveau avec le
  groupe ; textes d'aide non retouchés (ils ne disent pas encore que les
  choix se compensent).

## 30/11/2026 — cages détaillées d'après photos, eau plus fine, feux (Claude, demande de Romain)

Point de départ : une démo Three.js « quasi jeu vidéo » vue sur X (mer de
nuit, plateforme, feux rouges). Deux essais d'abord, derrière `?pbr`
(`render/PbrTrial.js`, débrayé par défaut) : passer roches et poissons de
fond en matériaux physiques ne change presque rien sous l'eau (coût nul) ;
en surface, sur les tubes fins d'origine, guère plus. Le réalisme de la démo
tient à ses modèles et à ses lumières, pas au type de matériau. D'où ce lot,
en code, d'après quatre photos de cages fournies par Romain.

- **`scene/CageDetail.js`** (nouveau) : sur chaque collerette, supports
  moulés en A à cheval sur les tubes, main courante orange, caillebotis par
  sections, filet de retenue jusqu'à la main courante, filet anti-oiseaux
  tendu vers un anneau central surélevé, feu de signalisation (rouge, blanc,
  vert) allumé quand le soleil passe sous ~7°. Groupe à part : la collerette
  validée ne change pas, `FarmCages.setDetail(false)` masque le tout.
- **Océan** (`shaders/ocean.frag.js`, `scene/Ocean.js`) : `uRipple`, deux
  couches de rides (40 cm à 1 m) sous le clapot, effacées quand un pixel en
  couvre plus d'une demi (ce qui n'est plus dessiné passe en rugosité) ;
  `uReflect`, traînée de chaque feu sur l'eau et ombre au pied des tubes.
  Les deux à 0 = l'eau d'avant.
- Essayé puis retiré : le reflet de la structure dans l'eau (rayon réfléchi ∩
  cylindre de la cage) — sur la houle il se déchire en taches détachées.
  Non fait : passer le ciel reflété de 128 à 256 px (ciel en dégradé, sans
  nuages : rien à y gagner, raisonnement non mesuré).
- Panneau debug « Surface » : Cages détaillées, Rides fines, Feux et ombre
  des cages.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe émergée, quatre passages) :
  3,7 → 4,3 à 5,0 ms, presque tout pour les cages (une quarantaine d'objets
  de plus) ; les rides et les feux sont dans le bruit. Fourmillement (pixels
  d'eau changeant de plus de 12 niveaux en 1/60 s) : 2,9 → 4,8 % le soir,
  5,7 → 8,7 % à midi avec les rides — elles bougent, mais c'est aussi un
  risque de scintillement à juger en mouvement.
- Vérifié : 35/35 tests, build OK, A/B au même instant (boucle figée) le
  soir, à midi et au crépuscule, aucune erreur console. Limites : la caméra
  est à 11 m et l'eau n'occupe qu'un tiers de l'écran, les rides restent
  discrètes ; de nuit et quand l'heure change, les cages sortent du cadre
  (défaut antérieur : placées une fois, la caméra suit le soleil) ; accord
  du groupe à obtenir (ajout au décor validé).

## 30/11/2026 — anti-éblouissement, moments de la journée, cadrage fixe (Claude, demande de Romain)

Retour de Romain : « la luminosité est ultra forte et fait mal aux yeux », et
demande d'un petit panneau en haut à droite pour choisir l'heure.

- **Anti-éblouissement** (`render/WaterlineSplit.js`, `softenGlare`, uniform
  `uGlare`) : autour du soleil, le monde émergé monte à 2–5 fois le blanc sur
  un quart de sa bande (mesuré : 22 % des pixels au-dessus de 1, 8,7 %
  au-dessus de 2) ; ACES en faisait une nappe blanche que le halo étalait. La
  luminance est repliée au-dessus d'un genou (0,5, plage 0,7), teinte gardée,
  avant le halo et le tone mapping. Plein jusqu'à 24° de soleil, relâché à
  60 % à partir de 34° (à midi, plein, l'horizon virait au pêche et l'eau ne
  scintillait plus). `split.glare = 0` = l'image d'avant ; panneau debug
  « Rendu » → « Anti-éblouissement ».
- **Cadrage fixe** (`main.js`, `FRAMING_AZIMUTH`) : le soleil garde l'azimut
  de l'arrivée, seule sa hauteur suit l'heure. Avant, la caméra tournait
  pour le suivre et les objets placés par rapport au regard (cages, kelp,
  faune garantie) sortaient du champ. À l'écran le soleil était déjà toujours
  au même endroit : rien ne change à l'heure d'arrivée.
- **Corrigé au passage** (`camera/StaticShot.js`, `setSunHeading`) : le cap
  était comparé à la cible déjà déplacée par l'asservissement ; chaque
  émission du store (curseur du panneau debug) le réarmait, il oscillait et
  se verrouillait de travers (soleil à 0,79 au lieu de 0,45, troisième cage
  hors champ).
- **Moments de la journée** (`state/dayCycle.js`, `ui/dayPicker.js` + `.css`) :
  sélecteur Matin · Journée · Soir · Nuit en haut à droite (sous la barre à
  l'écran résultat, en bas sur mobile, masqué sous le voile de conclusion).
  « Soir » = le décor d'arrivée. Le passage glisse en 1,8 s par le plus court
  chemin du cadran (immédiat si l'utilisateur demande moins de mouvement).
  Groupe radio au clavier (flèches). API : `NEMO.day.go('nuit')`.
- Mesuré (Chrome headless, 1920×1080, part du tiers haut au-dessus de 240) :
  soir 24,8 → 8,4 % ; matin (soleil à 19,5°) 27,4 → 6,6 % ; midi 16,5 →
  8,8 % ; cages et soleil au même endroit de l'écran aux quatre moments.
- Relecture indépendante : rien de bloquant ; corrigés : luminance négative
  dans `softenGlare`, premier appel de `setSunHeading` qui ne passait que par
  un NaN, heure réglée au panneau debug écrasée pendant un trajet,
  `prefers-reduced-motion` lu une seule fois. Non mesuré : le coût des 1,8 s
  de trajet (le store réémet à chaque image).
- Vérifié : 42/42 tests (7 nouveaux, `tests/dayCycle.test.js`), build OK,
  clic et clavier dans le navigateur, aucun chevauchement avec les panneaux
  (écrans F et G, avec `?debug`, mobile 390 px), aucune erreur console.
- **Retours de Romain le même jour** : rais de lumière sous l'eau « trop
  présents » → `LightShafts.gain` 0,35 (1 = avant ; calés sur le soir, ils
  doublaient dès que le soleil monte : matin, journée) ; curseur debug
  « Caustiques » → « Rais de lumière ». Rides fines 1 → 2 (`uRipple`), plus
  proche de sa vidéo de référence. Mesuré au même instant (boucle figée) :
  pixels d'eau changeant de plus de 12 niveaux en 1/60 s, 6,7 → 9,3 % à midi
  (4,9 % sans rides) ; détail fin +13 %. Le scintillement reste à juger en
  mouvement. Non relu par le relecteur (deux constantes et un curseur).
- Limites : valeurs du genou et heures des moments réglées à l'œil sur
  captures ; matin et soir sont symétriques dans le modèle, le matin est donc
  pris plus tard (soleil sorti du cadre) pour se distinguer ; de nuit les
  cages se lisent surtout par leurs feux ; le choix ne tient pas au
  rechargement ; sur mobile le sélecteur n'est accessible qu'à l'écran
  résultat (le configurateur couvre l'écran) ; accord du groupe à obtenir
  (l'arrivée est moins brûlée qu'avant, ajout d'interface).

## 30/11/2026 — volume d'eau sous la surface, étape 1 du réalisme du fond (Claude, demande de Romain)

Demande : remonter les graphismes du dessous au niveau du dessus. Cible
fournie par Romain : quinze images (jeux en eaux peu profondes et forêts de
kelp, photos d'herbiers et de coupes mi-air mi-eau). Elles servent de
référence d'ambiance (lumière, profondeur), pas de modèle à recopier. Plan en
quatre étapes : 1 lumière et volume d'eau (ce lot), 2 flore basse, 3 animaux,
4 roches.

- Constat sur les références : l'eau n'est jamais un aplat. Elle est profonde
  et saturée vers le large, claire vers la surface, avec une lueur là où est
  le soleil et des rayons fins qui en descendent.
- **`scene/WaterVolume.js`** (nouveau) : un quad plein écran dessiné en
  premier dans la passe immergée. Dégradé vers la surface (`lift`), lueur
  autour de la direction apparente du soleil, réfractée (`glow`), rayons par
  bruit selon l'angle autour de cette direction (`rays`). Le brouillard des
  objets ne change pas : au loin ils fondent vers la teinte du large et se
  détachent en silhouettes sur l'eau plus claire.
- **`scene/Underwater.js`** : teinte de l'eau claire réglable entre le
  turquoise pâle d'origine et une teinte du large plus profonde et plus bleue
  (`deepWater`, 0,9). Premier essai sans elle : éclaircir le haut ne faisait
  que délaver une eau déjà pâle.
- Effet de bord assumé de `deepWater` : la lumière ambiante du fond est la
  teinte de l'eau ramenée à sa luminance, donc flore, faune et sable virent
  un peu plus bleu et plus froid, pas seulement le fond de l'image.
- Relecture indépendante : rien de bloquant. Corrigés : le dégradé restait à
  35 % en eau trouble et de nuit (il s'éteint maintenant avec la clarté, la
  nuit n'en garde que 20 %) ; bruit des rayons lu sur un cercle (plus de
  couture d'angle) ; garde contre un vecteur nul ; fond non assombri sous
  l'horizon (il ne se raccordait plus au brouillard du sol) ; absorption de
  l'eau importée d'`Underwater` au lieu d'être recopiée.
- Panneau debug, dossier « Eau » : Teinte du large, Clarté vers la surface,
  Lueur du soleil, Rayons. Tout à 0 = l'aplat d'avant.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée, deux passages) :
  5,4 → 5,8 à 5,9 ms.
- Vérifié : 42/42 tests, build OK, captures avant/après aux quatre moments,
  ferme la plus propre (4/100, eau bleue) contre la pire (100/100, eau verte
  opaque) : l'écart se lit plus qu'avant. Aucune erreur console.
- Limites : **changement transverse du décor validé** (le dessous passe du
  turquoise au bleu), accord du groupe à obtenir ; réglé à l'œil sur
  captures, pas jugé en mouvement ; de nuit le fond est plus sombre qu'avant ;
  les rayons du fond s'ajoutent aux rais existants (`LightShafts`, à 0,35).

## 30/11/2026 — trait à l'horizon du fond, herbier de zostère, étape 2 du réalisme du fond (Claude, demande de Romain)

- **Trait dans le fond de l'eau** (retour de Romain) : la lueur du soleil
  s'ajoutait aussi sous l'horizon ; le bord lointain du sol, fondu dans la
  teinte du brouillard, s'y découpait en une ligne ondulée. Lueur et rayons
  s'éteignent maintenant avant l'horizon (`WaterVolume`, `aboveHorizon`).
  Vérifié sur capture en contraste étiré, avant / après.
- **`scene/Seagrass.js`** (nouveau), d'après deux photos d'herbier fournies
  par Romain et la référence « zostère marine » : une nappe dense (3 variantes
  × 1 200 touffes d'une quinzaine de brins), brins couchés par le courant,
  chacun orienté et vrillé à sa façon, onde de houle qui traverse l'herbier
  (phase tirée de la position de la touffe), pointes allumées à contre-jour.
  Planté par rapport au regard, par rejet : nappes aux contours de bruit,
  plus denses près de l'œil, jamais sur la roche. Même récit que la zostère
  d'origine : l'herbier recule avec la clarté et la biodiversité.
- Il remplace les touffes de zostère de `Flora`, masquées tant qu'il est
  affiché. Panneau debug « Flore basse » : décocher « Herbier détaillé »
  redonne le décor d'avant ; mouvement et lueurs réglables.
- **`scene/leafLight.js`** (nouveau) + `Flora` : contre-jour des lames
  (laminaires, fucus) à 0,2, pour qu'elles ne virent pas au sarcelle sombre
  sous l'ambiante devenue bleue. À 0,4 les laminaires dorées sortaient beiges.
- Premier jet raté, à retenir : à l'échelle réelle (touffes de 1 à 2 m vues de
  40 m), l'herbier se lisait comme des points sombres. Agrandi de 2 fois,
  comme le reste de la flore du décor, et éclairci.
- Relecture indépendante : rien de bloquant. Corrigés : l'herbier n'évitait
  que les arêtes rocheuses, pas les blocs isolés (`Rocks.footprints` donne
  maintenant l'emprise de chaque bloc) ; touffe sans place non plantée ;
  tirage repris de zéro à chaque placement ; couleurs réécrites seulement
  quand l'état change. Laissé : `seededRandom` recopié dans trois modules.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée, deux passages) :
  5,9 → 6,6 à 6,7 ms (environ 430 000 triangles de plus).
- Vérifié : 42/42 tests, build OK, captures aux quatre moments, ferme propre
  (herbier présent) contre pire ferme (herbier disparu), aucune erreur console.
- Limites : **changement du décor validé** (zostère remplacée), accord du
  groupe à obtenir ; la plus grande nappe tombe en bas à gauche, en partie
  sous le panneau du configurateur à l'écran F ; une partie de la faune fixe
  garantie (étoiles, oursins) peut se retrouver dans l'herbe ; mouvement non
  jugé à l'œil (captures fixes) ; laminaires et fucus gardent leur géométrie
  d'origine (éventails plats), à refaire avec des photos.

## 30/11/2026 — animaux, étape 3 du réalisme du fond (Claude, demande de Romain)

Références collectées une recherche à la fois avec Romain, rangées dans
`assets/references/` : maquereau (5), requin mako (5, espèce choisie par
Romain : il chasse maquereaux et sardines), méduses (7 : boussole,
rhizostome, aurélies), vidéos de banc de sardines, de bar et de daurade,
saumons en cage (4), truite (2), esturgeon (4), étoiles, oursins, crabes (11).

- **Cause commune trouvée d'abord** (`scene/Underwater.js`, `ambientNeutral`
  0,5) : l'ambiante du fond n'était QUE la teinte de l'eau, donc très bleue
  depuis la teinte du large ; un flanc argenté, une étoile orange ou un crabe
  brun sortaient bleu marine. Elle est mêlée pour moitié à un blanc à peine
  bleuté (la lumière qui tombe de la surface). 0 = comme avant.
- **Bancs** (`scene/Sardines.js`, d'après la vidéo) : le banc tourne sur
  lui-même, s'étire puis se ramasse, se creuse en deux lobes, et une onde de
  roulis fait briller ses flancs par zones. `liveliness` à 0 = banc d'avant.
  Sardines 320 → 520, maquereaux 150 → 220, avec leurs rayures sombres
  ondulées sur le dos (shader, uniform `uStripes`).
- **Requin** (`scene/Shark.js`) : silhouette de mako — museau conique,
  pédoncule aplati, queue en croissant presque symétrique, pectorales en
  faucille, limite nette entre dos bleu profond et ventre blanc.
- **Méduses** (`scene/Jellyfish.js`, réécrit) : deux espèces. Cinq méduses
  boussoles toujours présentes (ombrelle crème à rayons bruns, bras frangés,
  longs filaments) ; les aurélies (petites, plates, translucides) pullulent
  en essaims quand la santé chute, de 0 à 110. Le rhizostome reste en
  référence, non modélisé.
- **Poissons de fond** (`scene/DemersalFish.js`) : palettes d'espèce (bar
  argenté, daurade à reflet doré) ; la daurade fouille le fond — à-coups,
  arrêt tête en bas, repart — d'après la vidéo. La vidéo de bar ressemble à
  une image de synthèse : gardée pour la forme, pas pour la nage.
- **Élevage et faune fixe** : saumon plus argenté, esturgeon gris-brun à
  nageoires rousses ; oursins violet-pourpre ; crabe aux couleurs du tourteau.
- Relecture indépendante : rien de bloquant. Corrigés : cap du banc amorti
  (au demi-tour, la forme se retournait d'un bloc) ; horloge de forme
  cumulée (elle sautait quand l'allure changeait) ; descente de la daurade
  bornée (le museau entrait dans le sable) ; la lumière neutre du fond
  s'éteint en eau chargée (une eau verte éclairait en blanc) ; commentaire
  faux sur `liveliness` à 0. Réglages debug ajoutés dans « Faune ajoutée » :
  « Vie des bancs », « Lumière neutre du fond ». Laissé : `Sardines.js`
  dépasse 300 lignes (forme du banc à sortir dans un module), tri des
  méduses transparentes entre elles.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée) : 6,4 à 7,2 ms
  selon le passage, contre 5,7 à 6,6 avant ce lot ; non isolé élément par
  élément.
- Vérifié : 42/42 tests, build OK, gros plans de chaque espèce, bancs suivis
  sur 15 s, quatre moments, ferme propre contre pire ferme (essaim d'aurélies
  présent), aucune erreur console.
- Limites : **effet transverse** de la nouvelle ambiante — le kelp et les
  laminaires virent de vert à olive doré (plus proche du vrai kelp, mais
  c'est un changement du décor validé) ; formes des poissons de fond et
  d'élevage inchangées (fuseaux à section en losange), seules couleurs et
  comportements changent ; rayons de la méduse boussole peu lisibles à
  distance ; mouvements jugés sur images fixes ; accord du groupe à obtenir.

## 30/11/2026 — correctifs après retour de Romain sur les animaux (Claude)

Retour : « les références sur le côté droit sont déformées », « les poissons
n'ont pas changé, dans la cage comme au fond », « les sardines tournent à
l'horizontale sur elles-mêmes alors que ça doit tourner comme une tornade ».

- **Bord du cadre** (`KelpForest`, `Seagrass`) : la caméra immergée est très
  grand-angle (champ horizontal ~120°) ; à 1 rad du centre, la perspective
  étire tout de 1,85 fois en largeur et les lames du kelp s'étalaient à plat.
  Les plantes y sont amincies de `cos(angle)`. Non traité : laminaires et
  fucus de `Flora` (placés en coordonnées du monde), roches.
- **Poissons** (`scene/fishBody.js`, nouveau, partagé par `DemersalFish` et
  `CagedFish`) : l'étape précédente n'avait changé que les couleurs. Corps
  rond à 12 côtés au lieu d'un losange, contre-ombrage en cinq bandes, queue
  à deux lobes, dorsale propre à l'espèce (épineuse du bar, longue et basse
  de la daurade, reculée de l'esturgeon), anale, pectorales, pelviennes,
  adipeuse des salmonidés, neuf plaques sur le dos de l'esturgeon, bande
  rose de la truite. La fabrique était recopiée dans les deux modules : elle
  ne l'est plus.
- **Bancs** (`scene/Sardines.js`) : rotation autour d'un axe VERTICAL. Chaque
  poisson nage en cercle, cap tangent, penché vers l'intérieur ; le cœur
  tourne plus vite que le bord ; la colonne monte en se resserrant et
  s'évase vers le haut. Retirés : la rotation autour de l'axe de nage et le
  roulis par poisson, qui donnaient l'effet « tourne sur elle-même ».
- Relecture indépendante : rien de bloquant. Corrigés : en eau pauvre en
  oxygène, le banc dispersé faisait sortir des sardines de l'eau (étalement
  vertical réduit, plafond à −1,5 m) ; angle de la ronde cumulé (il sautait
  si le réglage changeait) ; pectorales de l'esturgeon reculées derrière la
  tête ; ses plaques arrêtées avant la dorsale (même plan). Laissé :
  `buildFishGeometry` (~105 lignes) et `Sardines.update` à découper.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée) : 6,1 à 6,4 ms
  avec ce lot, 6,9 à 7,5 sans, au même moment. Une série est sortie à
  ~49 ms : machine occupée, écartée par un A/B avec `git stash`.
- Vérifié : 42/42 tests, build OK, gros plans des trois cages et du fond,
  banc suivi sur 15 s, bord droit avant / après.
- Limites : la bande rose de la truite se lit mal à distance ; mouvement
  jugé sur images fixes ; `Sardines.js` dépasse 300 lignes.

## 30/11/2026 — récif rocheux, étape 4 du réalisme du fond (Claude, demande de Romain)

Demande : « un système de roche plus complexe, avec des oursins, des algues
dessus, des reflets », et des massifs dans le fond aussi. Références
collectées une recherche à la fois, rangées dans `assets/references/` :
massifs (8), roche colonisée (10), algues accrochées (6), oursins dans la
roche (5), lumière sur la roche (6). Deux images ressemblent à de l'image de
synthèse et sont nommées ainsi ; elles servent d'ambiance, pas de preuve.

- **`scene/RockReef.js`** (nouveau) : des massifs COMPOSÉS, plantés par
  rapport au regard. Massif principal au centre-droit (deux gros blocs
  portent une dalle : dessous, une fenêtre sur le sable ; un grand bloc
  derrière ; moyens, éboulis et cailloux au pied), un second à droite, trois
  masses au large que le voile réduit à des silhouettes. S'ajoute aux roches
  d'origine ; `group.visible = false` le retire.
- **`scene/reefRock.js`** (nouveau) : bloc = sphère bosselée puis entaillée
  par des plans (premier jet sans entailles : des « patates » lisses).
  Matière peinte selon l'orientation de la face : croûtes roses, taches vert
  pâle, gazon brun-doré sur le dessus, moules bleu-noir sur les flancs,
  éponges orange ; grain par normale bruitée ; dessus doré par la lumière,
  flancs et assise dans l'ombre.
- **`scene/reefLife.js`** (nouveau) : ce qui s'accroche, posé sur la surface
  réelle des blocs — laminaires en bouquet sur le dessus, fucus en haut des
  flancs, anémones rouges par groupes, oursins serrés dans les creux. Un bloc
  brouté par les oursins ne porte pas de laminaires (vu sur les photos).
- **`scene/algae.js`** (nouveau) : laminaire refaite en tige + bouquet de
  lanières qui retombent, fucus en buisson, anémone. `Flora` utilise ces
  géométries : toutes les laminaires et tous les fucus du décor changent
  (ils étaient des éventails plats).
- **`scene/swayMaterial.js`** : le matériau ondulant de l'herbier, partagé
  avec les plantes du récif. `core/math.js` : `seededRandom`.
- Récit : quand le milieu se dégrade, la roche perd ses couleurs et s'envase,
  les laminaires reculent, les anémones disparaissent.
- Panneau debug « Récif » : Visible, Contraste dessus / flancs, Lueur des
  algues.
- Relecture indépendante : rien de bloquant. Corrigés : la faune du sable
  garantie évite maintenant les blocs ; normale réelle de la surface pour
  poser ce qui s'accroche (celle d'un ellipsoïde faisait pencher à côté des
  cassures) ; emprise des blocs élargie pour l'herbier ; oursins du récif
  avec le même émissif que ceux du sable ; un second placement replante au
  lieu d'empiler ; `seededRandom` importé dans `Flora` et `FixedLife`.
  Ajouté : `tests/reef.test.js` (4 tests). Laissé : quatre fonctions de
  plus de 40 lignes, pas de géométrie allégée pour cailloux et lointains,
  kelp et roches d'origine qui peuvent traverser un massif.
- Mesuré (GPU intégré AMD, 1920×1080, 4×, passe immergée, deux passages) :
  6,6 à 7,2 ms avec le récif ; la mesure d'avant ce lot allait de 6,1 à 7,5
  selon le moment : pas d'écart mesurable.
- Vérifié : 46/46 tests, build OK, captures aux quatre moments, ferme propre
  contre pire ferme, orientation des faces des blocs contrôlée par script.
- Limites : **ajout au décor validé**, accord du groupe à obtenir ; pas
  d'ombre portée des blocs sur le sable (prochaine étape : les ombres) ; la
  faune fixe garantie (étoiles, oursins du sable) peut tomber sous un bloc ;
  le tapis d'oursins « milieu déséquilibré » n'est pas mis en récit (à
  décider avec le groupe) ; mouvement des algues jugé sur images fixes.

## 30/11/2026 — massif central retiré (Claude, demande de Romain)

Retour de Romain sur le récif : le grand massif du centre (deux blocs portant
une dalle) « fait un peu trop ». Retiré de `scene/RockReef.js`, avec ce qui ne
servait qu'à lui (dalle, assise commune). Restent le massif de droite et les
trois silhouettes au large ; les laminaires et fucus refaits ne changent pas.
Vérifié : 46/46 tests, build OK, capture avant / après.

## 01/12/2026 — mouvement du kelp et des algues : une houle partagée (Claude, demande de Romain)

Demande : revoir le mouvement du kelp. Quatre extraits vidéo fournis par
Romain, rangés dans `assets/references/` : deux vues d'un jeu (forêt de kelp,
vue large et contre-plongée), un plan réel de lames de kelp géant, un plan
réel de laminaires dans la houle.

- Mesuré sur les vidéos (décalage horizontal image par image, 10 images/s) :
  kelp géant réel 0,4 à 0,7 % de la largeur de l'image, aller-retour en 6 à
  12 s ; jeu 0,3 % ; laminaires réelles 3,4 à 3,7 %, environ 7 s. Dans tous
  les cas, tout penche du même côté et bouge ensemble.
- Mesuré sur NEMO avant, même méthode : kelp 2,1 à 4 % de la largeur, sans
  rythme net (20 s et plus) — chaque colonne avait sa phase et sa direction,
  avec jusqu'à 4 m de débattement.
- **`scene/swayMaterial.js`** : une seule houle (`SURGE_GLSL` : onde lente qui
  avance dans le sens du courant, lue par chaque plante à sa position) et un
  seul courant (`uCurrent`, fixé une fois le cap verrouillé). Les
  déplacements sont calculés dans le monde puis ramenés dans le repère de
  l'instance : avant, une plante tournée partait dans son propre sens.
- **`scene/KelpForest.js`** : colonnes penchées par le courant (3,2 m au
  sommet), balancées ensemble (1,1 m), l'onde remonte le stipe avec retard ;
  les lames traînent sous le courant et frémissent à peine.
- **`Flora`, `Seagrass`, `RockReef`** : même matériau, même houle. La greffe
  propre à `Flora` disparaît.
- Mesuré après : kelp 0,5 % (bas) à 1,3 % (haut) de la largeur, période
  6,7 s. Coût : 7,4 à 8,1 ms avec ou sans le changement, au même moment.
- Relecture indépendante : rien de bloquant. Corrigés : division 0 / 0 pour
  une instance d'échelle nulle (touffe d'herbier non plantée) ; amplitude
  de l'herbier calée sur sa largeur comme avant (elle doublait au bord du
  cadre) ; `viewAngleOf` dans `core/math.js` au lieu de la formule recopiée
  (plantes seulement : poissons et méduses gardent la leur).
- Panneau debug « Forêt de kelp » : « Inclinaison (courant) » (0 = plus de
  pente permanente), « Mouvement » (0 = figé).
- Vérifié : 46/46 tests, build OK, séquences de 20 s avant / après, capture
  d'ensemble. Limites : la mesure automatique ne capte pas le mouvement des
  petites algues du sable (zone trop clairsemée) — vu à l'œil sur deux
  images, pas chiffré ; amplitudes du kelp choisies au-dessus du réel (qui
  serait presque immobile à cette distance) ; à juger en mouvement par Romain.

## 01/12/2026 — côté droit du cadre : moins étiré, moins vide (Claude, demande de Romain)

Retour de Romain : le côté droit est « négligé, vide, avec des items étirés ».

- **Étirement.** La caméra immergée couvre ~120° en largeur : au bord, la
  perspective élargit tout de presque 2 fois. `swayMaterial.js` amincit
  maintenant chaque plante basse dans le shader, selon l'angle entre le
  regard et sa position — donc aussi les laminaires et fucus de `Flora`,
  placés en coordonnées du monde, que rien ne compensait. `Seagrass` ne le
  fait plus en JS. `RockReef` resserre chaque massif le long de la largeur
  de l'écran ; ses blocs tournent par quarts de tour pour qu'un de leurs
  axes reste le long de cette largeur, et c'est lui qui est aminci.
- **Vide.** Un massif de plus tout à droite (`RIGHT`), deux colonnes de kelp
  au second plan à droite, des nappes d'herbier garanties à droite (le bruit
  y laissait le sable nu).
- Piège rencontré : le premier placement du massif (66 m, à 0,88 rad du
  centre) tombait sous le bas du cadre. La hauteur à l'écran dépend de la
  profondeur le long du regard, r·cos(angle), pas de la distance r.
- Retour de Romain ensuite : « pas assez », en bougeant la souris on découvre
  un bord encore vide, avec une étoile de mer étirée en trait. La parallaxe
  à la souris fait pivoter la caméra de ±2° : ~0,08 rad de décor en plus de
  chaque côté, que rien ne garnissait. Ajouté : colonnes de kelp au-delà des
  deux bords, herbier planté jusqu'à ±1,2 rad, et `FixedLife._squeezeAcross`
  (étoiles, oursins et crabes resserrés en travers du regard, par
  déformation de leur matrice).
- Relecture indépendante : rien de bloquant. Corrigés : le balancement de
  l'herbier redevenait ~1,85 fois plus fort au bord (amplitude maintenant
  réduite avec l'amincissement) ; les nappes « garanties » à droite avaient
  des lisières en ligne droite et des trous (supplément fondu, plus fort).
  À savoir : tout le récif et plusieurs colonnes de kelp sont re-tirés
  (l'ordre des tirages a changé) ; la largeur des plantes du bord varie de
  ~3 % avec la souris.
- Compté ensuite, touffes d'herbier par secteur : 296 visibles à droite
  contre 758 à gauche, et 1 618 sur 3 600 plantées SOUS le bas du cadre. Le
  tirage se faisait sur la distance ; il se fait maintenant sur la
  profondeur le long du regard, un tirage sur trois vise la droite, et
  l'herbier passe à 4 500 touffes. Après : 1 871 visibles à droite, 976 à
  gauche, 936 au centre, 579 sous le cadre. Coût : 7,0 ms sans l'herbier,
  7,3 avec.
- Seconde relecture (ajouts des bords) : rien de bloquant. Corrigés : les
  touffes trop loin sur le côté étaient ramenées sur un même arc (amas) —
  elles sont retirées et re-tirées ; le resserrement de la faune fixe ne se
  cumule plus si le placement est rejoué ; emplacements du kelp sortis dans
  `scene/kelpSlots.js` (fichier repassé sous 300 lignes). Laissé :
  `FixedLife.js` à 370 lignes.
- Vérifié : 46/46 tests, build OK, capture avant / après du côté droit en
  journée, bords gauche et droit avec la souris en butée, comptage par
  secteur.
- Limites : les roches d'origine (`Rocks.js`) et les poissons qui passent au
  bord restent étirés ; le bas à droite est en partie sous le panneau
  d'impact ; accord du groupe à obtenir (ajouts au décor validé).

## 01/12/2026 — parcours d'expérience, lot 1 : introduction A → E (Claude, branche `parcours-experience`)

- Cadrage validé par Romain : `cadrage/2026-12-01-cadrage-parcours.md` du
  dossier projet EGX (grand public aux commandes de la ferme ; message
  « Ce n'est pas la ferme qui abîme la mer, ce sont les choix qu'on y
  fait » ; parcours guidé, sans raccourci ; téléphone hors expérience).
- `src/state/journey.js` : ordre des écrans A → H, sans DOM, testé par
  `tests/journey.test.js`.
- `src/ui/journey.js` + `journey.css` : accueil, surface, plongée (voile,
  sans mouvement de caméra), rôle (panneau sous le voile), explication du
  score (panneau impact au-dessus du voile). Configurateur inerte pendant
  l'introduction ; focus clavier sur le bouton de chaque écran ;
  `prefers-reduced-motion` ; écran « À découvrir sur ordinateur ou
  tablette » sous 700 px de large ou 480 px de haut.
- Accroche dans `src/main.js` : un import et `mountJourney()`.
- Textes : brouillons de l'agent, à valider par Romain.

## 01/12/2026 — parcours d'expérience, lot 2 : configurateur guidé (Claude, branche `parcours-experience`)

- `src/ui/guide.js` + `guide.css` : une rubrique à la fois (décision
  Romain), niveau « Décision 2/5 » et barre de 5 crans ; étape 0
  facultative « Partir d'une ferme réelle ? » (bouton « Choisir moi-même » ou
  « Continuer avec cette ferme ») ; Précédent / Suivant, Suivant bloqué
  tant que la rubrique n'a pas de réponse (consigne sous les boutons) ;
  « Voir le résultat » mène à G. Le panneau épouse sa rubrique.
- Panneau impact : « 2 choix sur 5 » sous son titre, car le score ne compte
  que les choix faits.
- `src/state/journey.js` : `DECISIONS`, `canAdvance`, `countDecisions`,
  `progressLabel`, testés (les décisions = les clés de `COMPONENTS`).
- `configurator.js` : rubrique des fermes réelles repérée
  (`data-guide="depart"`), question « Partir d'une ferme réelle ? » et aide.
  Boutons « Réinitialiser » et « Consulter le score final » masqués en mode
  guidé (re-clic sur une ferme réelle = remise à zéro, inchangé).
- Le parcours suit les boutons ← et « Conclure » de la barre de G.

## 01/12/2026 — parcours d'expérience, lot 3 : résultat et conclusion (Claude, branche `parcours-experience`)

- `src/state/recap.js` : `decisionPoints` (points de chaque décision,
  interactions comprises, entiers qui somment au score) et `scoreRange`
  (meilleure et pire ferme complètes, calculées sur les 243 fermes : 4 et
  100), testés par `tests/recap.test.js`.
- `src/ui/recap.js` + `recap.css` : en G, carte repliable « Ce qui fait
  votre score » en bas à gauche : la ferme placée entre la meilleure (4) et
  la pire (100), puis ses choix du plus lourd au plus léger.
- H : message retenu « Ce n'est pas la ferme qui abîme la mer, ce sont les
  choix qu'on y fait » en titre, phrase Seastemik en second, bouton
  « ← Revenir au résultat » (`configurator.js`, `configurator.css`).
  `SECTIONS` exporté pour les libellés du récap.
- `journey.js` mène désormais F → G → H (`NEMO.setScreen`) et suit les
  boutons de configurator.js et Échap ; focus sur l'action suivante
  (« Conclure », « Signer la pétition »), réessayé tant que l'élément sort
  de son fondu.

## 01/12/2026 — parcours d'expérience, retours de revue (Claude, branche `parcours-experience`)

- `prefers-reduced-motion` couvre aussi l'écran d'introduction actif : fondu court, aucun glissement.
- Récap G : le repère se place entre la meilleure (4) et la pire ferme (100), plus sur 0–100.
- Guide F : le bouton suivant bloqué passe en `aria-disabled` (reste atteignable au clavier) ; l'indice est un `role="status"`.
- `screenOf()` (étape → écran F/G/H) rejoint `state/journey.js`, testé ; `previousStep` inutilisé retiré.
- `mountJourney`, `mountGuide`, `mountRecap` découpés sous 40 lignes par fonction.

## 03/12/2026 — interface, lot 2 : matière verre (Claude, branche `ui-configurateur`)

Cadrage : `cadrage/2026-12-02-cadrage-interface.md` (projet EGX), direction « La vitre d'aquarium » validée par Romain.

- `src/ui/theme.css` (nouveau) : tokens partagés par tous les écrans (tons prélevés dans la scène, teinte de verre « Moyen », polices Fraunces + Instrument Sans), vitre, boutons, bulles de choix.
- `src/ui/liquidGlass.js` (nouveau) : chaque vitre devient une lentille (filtre SVG en `backdrop-filter`, carte calculée à sa taille) : centre net, bords qui courbent le décor. Chrome et Edge seulement ; ailleurs, verre flou. Biseau réduit sur les petites pièces.
- `src/ui/glassSwim.js` (nouveau) : sous la souris, une goutte bombée grossit le décor et suit le pointeur avec retard. Coupée au toucher et en `prefers-reduced-motion`. Mesure : 66,7 → 62,3 images/s en bougeant dans un panneau.
- Boutons : verre blanc avec lentille, survol en fondu, plus d'anneau de focus (le parcours donne le focus à chaque étape : il faisait un double bord à la souris).
- Bord nacré 1 px sur toutes les vitres, boutons, étiquettes et cartes de choix.
- Paliers du score (écran E) en petites vitres ; sélecteur du moment avec ombre légère.
- Limites connues : petits textes sous AA sur ciel clair, focus clavier peu marqué, fil nacré qui défile si le panneau défile (lot 5) ; Firefox et Safari non vérifiés.

## 03/12/2026 — interface, lot 3 : écran G (Claude, branche `ui-configurateur`)

- Colonne de gauche : retour, impact déplié, récap replié juste dessous (`src/ui/resultLayout.js` publie le bas de l'impact dans `--g-stack-top`). Centre libre ; « Conclure » au centre de l'écran (dans l'espace libre entre 901 et 1200 px, dans la barre sur mobile) ; moment de la journée en haut à droite.
- `src/ui/gauge.js` (nouveau) : jauge à trois paliers coupée à 30 et 60 (seuils d'`impactTier`), couleurs de l'eau éclaircies (`--tier-*-lit`), palier atteint allumé, repère au score exact. Partagée par l'impact et les cartes des fermes réelles.
- Barres du détail : dégradé d'eau du bleu au vert sur toute la piste.
- Récap : replié à l'arrivée, s'ouvre vers le bas ; point du curseur recentré sur la barre.

## 03/12/2026 — interface, lot 4 : écrans A → E et H (Claude, branche `ui-configurateur`)

- Voiles du parcours (A → E) et de H teintés abysse au lieu de noir ou violet-nuit.
- E : le panneau d'impact mis en avant par son fil nacré et un halo d'eau claire, plus par un contour blanc pur.
- H : « Signer la pétition » en bouton principal (verre plus dense).
- Tablette : le texte de D et E devient une vitre nacrée. Petit écran hors expérience : fond abysse.
- Panneaux qui défilent (configurateur, impact, récap) : plus de barre de défilement ; fil nacré dessiné en fond (`--nacre-ring`) pour qu'il reste en place pendant le défilement.

## 03/12/2026 — interface, lot 5 : finitions et accessibilité (Claude, branche `ui-configurateur`)

- Contraste : verre un cran plus teinté, textes secondaires éclaircis, halo serré derrière les petits textes (variante B validée sur planche). Mesuré sur le rendu : tous les petits textes ≥ 4:1, la plupart ≥ 4,5:1. Sélecteur du moment plus teinté (posé sur le ciel).
- Focus : anneau d'écume au clavier seulement (`src/ui/inputModality.js` publie `html[data-input]`) ; à la souris, aucun anneau même quand le parcours donne le focus.
- Écran G de 700 à 900 px : le sélecteur du moment se range à droite de la colonne (il passait sous le récap).
- Mouvement réduit : odomètre, jauge, barres, glissements de G et H-1 posés d'un coup.
- Découpe sans changement visuel : `configurator.js` → `icons.js`, `odometer.js`, `impactPanel.js`, `resultScreens.js` ; `configurator.css` → `impact.css`, `result.css` (importés juste après, ordre de cascade gardé). Plus aucun fichier > 300 lignes ni fonction > 40 lignes dans `src/ui`.
- Relecture : verre recalculé une fois par image au plus (seuil 2 px), scans ignorés pour nos propres filtres, goutte arrêtée si la vitre se masque, `aria-modal` sur le voile H-1.
- Mesure : lentilles des boutons −3 à −5 % d'images/s (sous le seuil de 10 %), gardées.
- Parcours B et C : le texte ne sort plus de l'écran sur une fenêtre basse (écran à 150 %) ; B reste posé sur la ligne d'eau quand il tient, C est centré dans l'eau.

## 03/12/2026 — ombres sur le sable (Claude, à valider par le groupe)

- `src/scene/FloorShadows.js` (nouveau) : ombre des blocs du récif, des roches d'origine et des cages sur le sable. Chaque obstacle est un disque posé à une hauteur ; son ombre glisse à l'opposé du soleil réfracté, s'élargit et pâlit avec la hauteur. Halo sombre sans direction au pied des blocs posés.
- Cuites dans une texture 512² (400 m autour de l'œil), refaite seulement quand un obstacle change ou que le soleil a assez bougé ; le sable fait une lecture de texture (`src/shaders/floorShadows.glsl.js`).
- Les ombres portées s'éteignent la nuit et se dissolvent en eau chargée ; l'ombre d'une cage disparaît avec la cage.
- Additif et débrayable : panneau debug « Fond », curseurs « Ombres portées » et « Ombre au pied des blocs » (0 = le sable d'avant).
- Mesuré (1080p, passe immergée, même session) : 7,6 à 8,3 ms sans, 7,9 à 8,2 ms avec ; cuisson 5 ms. La première version (48 disques additionnés par pixel) coûtait 1,5 ms par image : abandonnée.
- Limites : seul le sable reçoit l'ombre (pas l'herbier, la faune ni les roches entre elles) ; les ombres sont des disques, pas la silhouette exacte ; le kelp ne projette rien.

## 03/12/2026 — plongée du parcours (Claude, demande de Romain)

- Écrans A et B : on regarde depuis la surface. La ligne d'eau descend d'un demi-écran (il reste ~17 % d'eau en bas), le ciel et la mer occupent le reste. En arrivant sur C, l'image glisse en 3,2 s jusqu'au cadrage du décor (1/3 émergé, 2/3 immergés).
- Les caméras ne bougent pas : c'est l'image composée qui glisse (`WaterlineSplit.setDive`, uniforms `uDive` et `uAboveSpan`). La caméra émergée s'ouvre vers le haut pour le ciel en plus (`StaticShot.openAboveMargin(margin, lift)`), seulement tant qu'on est en surface. Cages, kelp et faune restent placés comme avant ; à `dive = 0` le recollage est identique à l'ancien (testé).
- `src/camera/SurfaceDive.js` (nouveau) : la transition, sans DOM. `NEMO.dive.go(true | false, { instant })`. `isSurface(step)` dans `state/journey.js` dit quelles étapes se regardent d'en haut.
- Parcours : `--jr-waterline` et `--jr-dive` écrites par `applyDive` (main.js) ; le texte de B remonte dans le ciel pour ne pas couvrir les cages, celui de C n'apparaît qu'au dernier tiers de la descente.
- `prefers-reduced-motion` : pas de descente, la vue change d'un coup.
- Limites : en surface la passe émergée rend 2,3 fois plus de pixels (surtout du ciel), coût non mesuré ; mouvement jugé sur une suite de captures, pas en vidéo.

## 03/12/2026 — qualité adaptative plus réactive (Claude, retour de Romain « ultra lent »)

- Changement transverse : sous 30 images/s, `AdaptiveResolution` descend un cran toutes les 30 images au lieu de 90. Mesuré en 1920×1080 densité 2 : fluide en ~15 s après le chargement au lieu de ~25 s (dont 5 s d'échauffement ignorées). Au-dessus de 30 images/s, rien ne change.
- Reste : la vue de surface (écrans A et B) coûte ~3 ms de plus par image que le décor en 2560×1440 (18,4 ms contre 15,5 ms, anticrénelage déjà coupé) : le ciel rendu en plus. Non traité.

## 03/12/2026 — vue de surface allégée (Claude, retour de Romain « ça rame sur les deux premiers écrans »)

- En surface, on ne voit que le haut de l'image immergée (le reste glisse sous l'écran) : `WaterlineSplit._clipBelow` ne rend plus que cette partie (ciseau sur `rtBelow`, ~70 % de la passe immergée en moins aux écrans A et B). Le ciseau se rouvre au fil de la descente ; au cadrage du décor il est coupé (testé).
- Mesuré en 2560×1440 : écran d'accueil à ~16 ms par image, contre 18,4 ms avant et 15,5 ms avec le code d'avant la plongée.

## 03/12/2026 — le niveau de qualité est retenu d'un chargement à l'autre (Claude, retour de Romain « j'ai des saccades »)

- Changement transverse. Mesuré dans un vrai Chrome chez Romain (2560×1440 à 150 %, AMD Radeon intégrée) : chaque chargement rejouait ~10 s à ~42 images/s en pleine qualité (1.5/4) avant de se poser à 1.25/2, avec l'ancien code comme avec le nouveau. `AdaptiveResolution` écrit maintenant le cran trouvé dans `localStorage` (`nemo-quality`) et en repart au chargement suivant : 14,5 ms par image dès la 2e seconde. Autre taille d'écran (plus de 10 %), valeur abîmée ou stockage refusé : départ en pleine qualité, comme avant.
- Après un rechargement, la remontée de qualité n'est retentée qu'après ~1 min d'aisance (à-coup de ~150 ms à chaque essai raté).
- Reste : la PREMIÈRE visite sur une machine garde ~10 s de saccades ; les changements de cran font un à-coup de 100 à 400 ms (réallocation des cibles).

## 03/12/2026 — rendu calé à ~60 images/s (Claude, demande de Romain)

- Changement transverse. Cause des à-coups trouvée par diagnostic délégué : Chrome rendait sur la Radeon intégrée (~13 ms l'image) sur un écran à 240 Hz ; en roue libre une image durait tantôt 3, tantôt 4 rafraîchissements (46 % de changements de durée). Réglé sur le PC de Romain en passant Chrome sur la RTX (Paramètres Windows → Graphiques) ; dans le code, `src/render/FramePacer.js` rend une image tous les N rafraîchissements, N fixe, le plus grand qui ne passe pas sous 60 images/s (60, 75, 90, 100 Hz : chaque rafraîchissement ; 120, 144, 165 : un sur deux ; 240 : un sur quatre).
- La période de l'écran est apprise en continu (quantile bas des 60 derniers écarts) : suit un changement d'écran, ignore les écarts parasites et l'onglet masqué.
- Mesuré dans un vrai Chrome à 240 Hz : 599 images sur 599 à 16,7 ms, 0 % de changement de durée (11 % avec l'ancien code sur la RTX).
- `AdaptiveResolution` : le cran de qualité n'est mémorisé que s'il tient depuis 10 s (plus à chaque changement), une mémoire sans champ `pixels` est refusée.
- Limites : `NEMO.three.pacer` exposé pour le diagnostic ; pas mesuré sur la Radeon depuis ce changement (simulé en test seulement), ni sur Firefox / Safari, ni sur un écran autre que 240 Hz.

## 03/12/2026 — arrivée en journée (Claude, demande de Romain)

- Changement transverse : `DEFAULT_TIMELINE.timeOfDay` passe de 0,715 (soir) à 0,5 (journée). Le moment « Soir » garde son heure (0,715) et reste dans le sélecteur.
- À regarder : en vue de surface, le soleil de midi apparaît en haut du ciel comme une tache blanche aux bords un peu carrés (visible depuis que la plongée montre plus de ciel).

## 03/12/2026 — soleil de midi rond (Claude, demande de Romain)

- Le soleil de la journée apparaissait comme une tache blanche carrée : son disque sortait à des centaines de fois le blanc (l'adoucissement de l'éblouissement est relâché en plein jour) et le halo, au noyau tronqué, l'étalait en carré. `WaterlineSplit` plafonne maintenant la luminance du monde émergé à 20 (`uGlareCap`, 0 = coupé) : halo rond.
- Soir, matin et nuit : ciel identique avec et sans plafond (écart maximal 1/255, mesuré sur l'écran d'accueil).
- Limite : sous un plafond de ~14 le disque se lit ovale (il est en haut d'un champ très ouvert) ; 20 laisse le halo l'arrondir. Reflets de la mer en plein jour non comparés (la mer bouge entre deux captures).

## 03/12/2026 — lot « eau » abandonné (décision de Romain)

- Essai de brume de distance, de rayons renforcés et de particules en suspension (commits `b51e50e` et `61b8bdc`), annulé par deux `git revert` : Romain garde l'eau d'avant. Première version invisible à taille d'écran, seconde jugée moins bonne que l'existant.
- Si on y revient : repartir de ces deux commits ; les leçons sont dans `../references/pieges.md`.

## 03/12/2026 — lot « kelp » : matière des lames (Claude, demande de Romain « go kelp »)

- D'après la vidéo de référence « kelp-mouvement-reel-lames » : les lames ne sont plus des aplats lisses. Bord ondulé et un peu déchiqueté (attribut `aSide`, coupe dans le shader, lissée par l'anticrénelage via `alphaToCoverage`), nervure sombre, plis en travers, teinte olive dorée, moins de lumière en bas de la colonne, et contre-jour directionnel : une lame s'allume quand le soleil est derrière elle (`uKelpSun`).
- Plant plus riche : lames 1,6 fois plus larges, 1,2 fois plus longues, 70 par stipe au lieu de 52.
- Débrayable : `uKelpDetail` (0 = ancienne matière, curseur « Matière des lames » dans `?debug`) ; `?kelp=0` rend le kelp d'avant, plant compris.
- Coût mesuré sur RTX 4060, 2560×1440, anticrénelage 4× : passe immergée 3,5–3,7 ms avant, 3,7–4,1 ms après.
- Limites : non mesuré sur carte intégrée ; sans anticrénelage (cran de qualité le plus bas) le bord des lames est dur ; les colonnes, plus fournies, couvrent davantage la moitié gauche ; état dégradé (kelp bruni, raréfié) non revu à l'œil ; mouvement jugé sur captures.

## 03/12/2026 — requin agrandi (Claude, demande de Romain)

- `LENGTH` du requin : 7,5 → 15 (`src/scene/Shark.js`). Il paraissait petit à côté du kelp étoffé. Essai à 11 : Romain ne voyait aucune différence, doublé donc.
- Retour arrière : remettre 7,5. Trajet, profondeur et vitesse inchangés.
- Non vérifié : requin vu seulement sur captures figées (deux points de sa boucle), pas en mouvement ni en plongée.

## 22/12/2026 — filets des cages maillés et redressés (Claude, demande de Romain « go cages »)

- Nouveau `src/scene/CageNet.js` (jupe extraite de `FarmCages.js`). La maille est dessinée dans le shader du voile, sans texture ; la paroi du fond s'efface derrière celle de devant ; quatre cerclages au lieu de deux.
- Filets droits : la caméra immergée couvre ~127° en largeur et couchait les cercles des cages excentrées. Chaque filet est cisaillé selon son angle, puis mis à la largeur de sa collerette. Poissons et granulés suivent la même déformation ; ombres et dépôt au sol gardent le rayon réel.
- Débrayable : `?cages=0` rend le filet d'avant. Réglages dans `?debug` › Surface.
- Mesures (RTX 4060, 2560×1440, 4×) : 5,19 ms par image avant, 5,06 après, écart dans le bruit. Scintillement au balayage de caméra : 0,321 avant, 0,325 après.
- Limites : non mesuré sur carte intégrée, Firefox ni Safari ; mailles d'environ 1 m, agrandies pour rester lisibles de loin.

## 22/12/2026 — lumière : ciel, soir et ligne d'eau (Claude, demande de Romain « go lot 1 »)

- Ciel : le dôme pâle à bord net sous le soleil a disparu. Le seuil du halo était une marche (0,01), il est progressif (1,2, `main.js`).
- Soir : le dessous reçoit environ moitié moins de lumière, avec une légère teinte chaude (`src/render/dayLight.js`). Matin, journée et nuit gardent la même lumière immergée.
- Ligne d'eau : son éclat suit le soleil, presque éteinte la nuit.
- Débrayable : `?lumiere=0` rend les trois comme avant.
- Mesuré sur image figée : sous l'eau, de jour, le halo adouci change au plus 14 niveaux sur 255 (1,4 en moyenne près de la surface) ; rien la nuit, feux compris.
- Limites : en plein hiver (`NEMO.seek`), le soleil du matin est plus bas et le dessous s'assombrit un peu ; coût non mesuré (aucune passe ajoutée).

## 22/12/2026 — l'eau dégradée devient sombre (Claude, demande de Romain « go dégradé »)

- Avant, plus une ferme polluait, plus l'eau tirait vers un vert menthe clair, sans profondeur, fond invisible. Elle vire maintenant au vert-gris sombre des photos « saumon-cage-interieur » et « filet 1 » : clarté accrochée à la surface, cages en silhouette, fond envasé visible (`src/render/murk.js`).
- L'eau d'arrivée et la meilleure ferme ne changent pas. L'effet suit la turbidité, barème et scores intacts.
- Le soir, l'assombrissement est réduit ; la nuit il est nul, le fond y est déjà sombre.
- Progression testée sur les 243 fermes possibles : aggraver un choix ne réduit jamais le brouillard et n'éclaircit pas une eau chargée. En eau presque claire, il reste un écart de 4 % au plus, plus faible qu'avant.
- Débrayable : `?degrade=0` rend l'eau d'avant.
- Limites : la surface de la mer reste bleue au pire ; hors semaine d'arrivée (`NEMO.seek`), une eau chargée par la saison s'assombrit aussi ; mouvement de transition non jugé à l'œil.

## 22/12/2026 — lot « mer » abandonné (décision de Romain)

- Essai de reflet par facettes pour casser les deux tons de la mer (commit `25af034`), annulé par `git revert` : Romain trouve la surface d'avant plus immersive. Elle était devenue plus sombre, plus bleue et moins contrastée.
- Si on y revient : repartir de ce commit, et garder le contraste et les reflets clairs.

## 22/12/2026 — netteté sur un écran à 100 % (Claude, retour de Romain « le localhost est flou »)

- Sur un écran à l'échelle 100 %, la scène était calculée à un point par pixel : les rides fines de la mer s'effaçaient et l'image paraissait floue. La page vise maintenant 1,5 (`src/render/AdaptiveResolution.js`).
- Elle démarre à la définition de l'écran et monte par paliers si elle tient 60 images/s ; au premier ralentissement, elle revient à la pleine qualité de l'écran, et après deux échecs elle n'essaie plus. Étage séparé : les crans d'avant ne changent pas.
- Vérifié en 1920×911 : RTX 4060, ×1,5 atteint en une dizaine de secondes, 60 images/s ; Radeon intégrée, le supplément ne se déclenche pas (54 à 60 images/s à ×1). Rien ne change sur un écran à 150 % ou plus.
- Limite : lenteur signalée par Romain non reproduite ; diagnostic fait sans voir son onglet.
- Une machine trop juste pour la vue d'accueil (plus de ciel) n'aura pas non plus le supplément dans le décor.

## 22/12/2026 — sable gris-beige (Claude, demande de Romain « go sable »)

- Le sable passe du turquoise au gris-beige des photos « etoile-orange-sable » et « crabe-vert-sable ». Il ne recevait que la teinte de l'eau, alors que roches, algues et faune avaient une lumière presque neutre depuis le 30/11 : il reçoit maintenant la même, à luminosité égale (`src/scene/sandLight.js`), avec sa propre couleur (`src/shaders/sand.glsl.js`).
- Réseau de lumière renforcé (× 1,3) pour garder le contraste sur un sol plus clair.
- Le beige s'efface quand la vase s'installe : pire ferme identique à avant, ferme moyenne entre les deux. Barème et scores intacts.
- Débrayable : `?sable=0`, ou `?debug` › Fond › « Sable beige ».
- Essayé puis retiré : un grain fin, invisible à plus de 50 m et coûteux (~2 ms sur Radeon intégrée). Sans lui, écart de coût du même ordre que le bruit sur les deux cartes.
- Limites : l'étoile de mer ressort un peu moins sur un sol clair ; la nuit, le sable tire légèrement vers le brun ; la variation d'une image à l'autre pendant un mouvement de caméra passe de 0,7 à 1,2 niveau sur 255.

## 22/12/2026 — laminaires et rochers plus réalistes (Claude, demande de Romain)

- Laminaires : fini l'étoile régulière qui dessinait un palmier. Une tige, une palme qui se déchire en lanières, toutes couchées du côté du courant (`src/scene/laminaria.js`, d'après « laminaria digitata 1 & 2 »). Elles se serrent au pied des blocs au lieu de pousser isolées sur le sable.
- Rochers : les dalles pâles et planes deviennent des blocs cassés, aux arêtes usées et fendus (`src/scene/fracturedBlock.js`, d'après « granite marin »), à la même place et au même encombrement.
- Une seule matière pour les blocs et les massifs (`src/scene/reefRock.js`) : gazon brun-doré sur le dessus, pierre et croûtes roses, fissures, flancs sombres. Le motif ne coule plus en traînées. Silhouette des massifs ébréchée.
- Fucus, herbier, galets et positions des blocs inchangés. La zostère d'origine passe dans `src/scene/zostera.js` (déplacement seul).
- Débrayable : `?flore=0` et `?roches=0` ; géométries d'avant vérifiées identiques, sommet par sommet. Les blocs détaillés sont coupés sous `?pbr`.
- Mesuré en alternance dans la même page (1920×911) : RTX 4060, 9,8 ms avant et 10,2 après à ×1,5, identique à ×1 ; Radeon intégrée, pas plus lent (35,2 → 34,2 et 18,5 → 16,4). Scintillement inchangé (3,28 → 3,25). Mesures faites avant les dernières retouches de placement.
- Limites : mouvement non jugé à l'œil ; l'herbier reste d'un vert très vif à côté du reste.

## 22/12/2026 — kelp géant plus réaliste (Claude, demande de Romain « go améliorer les grosses algues »)

- Refait d'après la vidéo réelle « kelp-mouvement-reel-lames » (`src/scene/kelpPlant.js`) : tige en brins bruns torsadés, un flotteur en poire à la base de chaque lame, lames longues qui s'arquent et filent surtout du côté du courant, sommet couché sous la surface. Avant : des triangles pendants autour de tiges maigres, une allure de sapin.
- Matière (`src/scene/kelpMaterial.js`) : bords presque droits au lieu des festons, plis fins au lieu d'une nervure noire (le Macrocystis n'en a pas), teinte olive-ocre au lieu du vert citron, tiges brunes au lieu de bleutées.
- Emplacements, nombre de colonnes, mouvement et recul de la forêt dans une eau dégradée : inchangés.
- `KelpForest.js` (343 lignes) découpé : plant, matière, ancien plant (`kelpClassic.js`, géométrie vérifiée identique).
- Débrayable : `?kelp=1` rend le kelp d'avant ; `?kelp=0` celui d'avant le 03/12.
- Mesuré en alternance (1920×911, ×1,5) : RTX 4060, 8,8 ms avant et 8,8 après ; Radeon intégrée, 28,0 et 27,3. Scintillement 1,94 → 1,66, malgré 1,7 fois plus de triangles par pied.
- Limites : mouvement contrôlé sur une suite d'images, pas en continu ; Firefox et Safari non testés.

## 22/12/2026 — herbier plus réaliste (Claude, demande de Romain « go herbier »)

- Refait d'après « zostère marine » et « herbier-posidonie-nappe » (`src/scene/seagrassTuft.js`) : brins plus longs, dressés au pied et couchés ensemble par le courant, pied sombre, pointes jaunies, près d'un brin sur trois brun. Avant : une pelouse vert menthe, courte et emmêlée.
- La nappe varie : des plages vertes, d'autres plus ocre, et des touffes plus basses en lisière.
- Emplacements, nombre de touffes et recul dans une eau trouble : inchangés (vérifié).
- Débrayable : `?herbier=0` rend l'herbier d'avant, à l'identique.
- Mesuré en alternance (1920×911) : Radeon intégrée, 30,6 ms avant et 30,8 après à ×1,5, 16,9 et 17,2 à ×1. RTX 4060 mesurée PC sur batterie, donc bridée : 13,6 et 14,0 à ×1,5. Scintillement 3,35 → 2,66, malgré 37 % de triangles en plus.
- Limites : mouvement non jugé en continu ; RTX à remesurer sur secteur.
