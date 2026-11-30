import './dayPicker.css'
import { MOMENTS } from '../state/dayCycle.js'

/**
 * Sélecteur du moment de la journée, en haut à droite : quatre boutons radio.
 * Il ne fait que demander un moment au DayDirector ; il se resynchronise sur
 * le store, donc reste juste si l'heure change ailleurs (panneau debug).
 */
export function mountDayPicker(day, store) {
  const picker = document.createElement('div')
  picker.id = 'day-picker'
  picker.className = 'cfg-surface'
  picker.setAttribute('role', 'radiogroup')
  picker.setAttribute('aria-label', 'Moment de la journée')
  // le panneau debug occupe le même coin : on se range à sa gauche
  if (new URLSearchParams(location.search).has('debug')) picker.classList.add('beside-debug')
  picker.innerHTML = Object.entries(MOMENTS).map(([key, moment]) => `
    <button type="button" class="day-option" role="radio" aria-checked="false" data-moment="${key}">${moment.label}</button>`).join('')
  document.body.appendChild(picker)

  const options = [...picker.querySelectorAll('.day-option')]
  const sync = () => {
    const current = day.moment
    for (const option of options) {
      const selected = option.dataset.moment === current
      option.classList.toggle('is-selected', selected)
      option.setAttribute('aria-checked', String(selected))
      // un seul arrêt de tabulation, comme un groupe radio natif
      option.tabIndex = selected || (!current && option === options[0]) ? 0 : -1
    }
  }

  const choose = (option) => {
    // relu à chaque choix : le réglage système peut changer en cours de visite
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    day.go(option.dataset.moment, { instant: reducedMotion })
    option.focus()
  }
  picker.addEventListener('click', (event) => {
    const option = event.target.closest('.day-option')
    if (option) choose(option)
  })
  picker.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const index = options.indexOf(document.activeElement)
    choose(options[(index + step + options.length) % options.length])
  })

  day.onChange = sync
  store.subscribe(sync)
}
