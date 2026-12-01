/**
 * Emplacements des colonnes de kelp, relatifs au regard (voir KelpForest.js).
 */

// { da: angle relatif au regard (rad, négatif = gauche), r: distance (m) }
// Champ horizontal ≈ ±1,05 rad ; cages à 0,10 / 0,55 / 0,84 rad, 58 à 92 m.
export const KELP_SLOTS = [
  // plan moyen, moitié gauche
  { da: -0.98, r: 44 }, { da: -0.86, r: 62 }, { da: -0.78, r: 38 }, { da: -0.66, r: 74 },
  { da: -0.58, r: 52 }, { da: -0.47, r: 84 }, { da: -0.40, r: 60 }, { da: -0.29, r: 92 },
  { da: -0.20, r: 70 }, { da: -0.90, r: 82 }, { da: -0.70, r: 96 }, { da: -0.52, r: 34 },
  // bord droit du cadre, au-delà de la dernière cage
  { da: 1.00, r: 48 }, { da: 1.04, r: 66 }, { da: 0.97, r: 80 },
  // au-delà des bords : la parallaxe à la souris découvre ~0,08 rad de décor de chaque côté
  { da: 1.09, r: 56 }, { da: 1.13, r: 90 }, { da: -1.09, r: 58 }, { da: -1.13, r: 88 },
  // second plan à droite, derrière la dernière cage : la zone restait vide
  { da: 0.97, r: 122 }, { da: 0.78, r: 114 },
  // lointain, sur toute la largeur : silhouettes dans le voile
  { da: -1.02, r: 118, far: true }, { da: -0.84, r: 132, far: true }, { da: -0.62, r: 112, far: true },
  { da: -0.44, r: 140, far: true }, { da: -0.26, r: 120, far: true }, { da: -0.08, r: 134, far: true },
  { da: 0.12, r: 126, far: true }, { da: 0.30, r: 144, far: true }, { da: 0.48, r: 122, far: true },
  { da: 0.68, r: 138, far: true }, { da: 0.88, r: 116, far: true }, { da: 1.03, r: 128, far: true },
  { da: 1.11, r: 134, far: true }, { da: -1.11, r: 126, far: true },
]
