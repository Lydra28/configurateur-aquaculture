import { ICONS } from './icons.js'

/**
 * Écrans G et H-1 (maquettes « screen G » / « screen H-1 ») :
 * « Consulter le score final » replie le configurateur (F→G) : barre
 * haute avec icône de retour et « Conclure l'expérience » au centre,
 * impact déplié en colonne de gauche (impactPanel.js).
 * « Conclure » pose le voile d'appel à l'action (H-1) ; boutons factices
 * en attendant les vraies URLs, Échap pour revenir.
 */
const GBAR_HTML = `
    <button type="button" class="gbar-btn gbar-icon cfg-surface" data-action="back-config"
            aria-label="Rouvrir le configurateur" title="Rouvrir le configurateur">${ICONS.panel}</button>
    <button type="button" class="gbar-btn gbar-conclude cfg-surface" data-action="conclude">Conclure l'expérience →</button>`

/* Boutons factices pour l'instant (décision Romain), les vraies URLs
   seront branchées plus tard */
const VEIL_HTML = `
    <button type="button" class="cta-back" data-action="back-result" aria-label="Revenir au résultat">← Revenir au résultat</button>
    <p class="cta-message">Ce n'est pas la ferme qui abîme la mer, ce sont les choix qu'on y fait.</p>
    <p class="cta-title">Votre voix compte afin d'aider Seastemik à imposer un cadre plus strict.</p>
    <div class="cta-actions">
      <button type="button" class="cta-btn cfg-surface" data-action="petition">Signer la pétition</button>
      <button type="button" class="cta-btn cfg-surface" data-action="inform">Continuer à m'informer</button>
    </div>`

export function mountResultScreens(setCollapsed) {
  /* ---- écran G : barre haute (maquette « screen G ») ---------------- */
  const gbar = document.createElement('div')
  gbar.id = 'gbar'
  gbar.innerHTML = GBAR_HTML
  document.body.appendChild(gbar)

  /* ---- écran H-1 : voile d'appel à l'action (maquette « screen H-1 ») */
  const veil = document.createElement('div')
  veil.id = 'cta-veil'
  veil.setAttribute('role', 'dialog')
  veil.setAttribute('aria-modal', 'true')
  veil.setAttribute('aria-label', 'Conclusion de l’expérience')
  veil.innerHTML = VEIL_HTML
  document.body.appendChild(veil)

  /** Machine d'écrans : F (config) → G (résultat) → H-1 (cta). */
  const setScreen = (name) => {
    document.body.classList.toggle('screen-result', name !== 'config')
    document.body.classList.toggle('screen-cta', name === 'cta')
    // en G le module Impact arrive DÉPLIÉ (retour Romain) ; au retour en F
    // il redevient le pill discret en bas à droite
    if (name === 'result') setCollapsed(false)
    if (name === 'config') setCollapsed(true)
  }
  gbar.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action
    if (action === 'back-config') setScreen('config')
    if (action === 'conclude') setScreen('cta')
  })
  veil.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="back-result"]')) setScreen('result')
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('screen-cta')) setScreen('result')
  })
  return setScreen
}
