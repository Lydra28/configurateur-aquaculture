/** Odomètre façon réveil : une colonne 0-9 par chiffre, qui roule. */
export function odometer(container, value) {
  if (value === null) { container.textContent = '—'; container._odo = null; return }
  const digits = String(value).split('')
  if (!container._odo || container._odo.length !== digits.length) {
    container.innerHTML = digits.map(() =>
      `<span class="odo-digit"><span class="odo-reel">0123456789</span></span>`).join('')
    container._odo = [...container.querySelectorAll('.odo-reel')]
    // colonne par chiffre : "0123456789" empilé par le CSS (letter par ligne)
    container._odo.forEach((reel) => { reel.innerHTML = '0123456789'.split('').map((d) => `<i>${d}</i>`).join('') })
  }
  container._odo.forEach((reel, i) => {
    // crans de 1.7em, fenêtre de 1.3em (voir CSS) : les chiffres Fraunces
    // (chasses hautes du 5, jambages du 3/4/9) tiennent entiers dans la fenêtre
    reel.style.transform = `translateY(${(-Number(digits[i]) * 1.7 - 0.2).toFixed(2)}em)`
  })
}
