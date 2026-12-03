/**
 * Mode de saisie courant, publié sur <html data-input="keyboard|pointer">.
 * Le parcours et le guide donnent le focus au bouton suivant après un clic :
 * Chrome affiche alors :focus-visible, et la souris voyait un anneau. Les
 * anneaux de focus ne s'affichent donc qu'en mode clavier (theme.css).
 */
const NAVIGATION = new Set(['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'])

const root = document.documentElement
const set = (mode) => { if (root.dataset.input !== mode) root.dataset.input = mode }

window.addEventListener('keydown', (event) => { if (NAVIGATION.has(event.key)) set('keyboard') }, true)
window.addEventListener('pointerdown', () => set('pointer'), true)
set('pointer')
