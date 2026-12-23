// The film on the start page. It is not a video file: it types real Plain code,
// runs it in a frame, and clicks the real button. So it can never show a lie.
(function () {
  const film = document.querySelector('.film')
  if (!film) return
  const { colorScript, resultPage, isStill } = window.PlainSite

  const code = film.querySelector('.film-code')
  const sentences = film.querySelector('.film-sentences')
  const frame = film.querySelector('iframe')
  const cursor = film.querySelector('.film-cursor')
  const caption = film.querySelector('.film-caption')
  const toggle = film.querySelector('.film-toggle')
  const steps = [...film.querySelectorAll('.film-progress span')]

  const html = '<button>Add one</button>\n<p id="total"></p>'
  const lines = [
    "remember('count').startsAs(0)",
    "when('Add one').isClicked(increase('count'))",
    "show('Clicks: ', the('count')).in('total')",
  ]

  let isPaused = isStill
  let isOnScreen = true
  let text = ''

  // Waits, and stands still while the film is paused or off the screen.
  function wait(time) {
    return new Promise((resolve) => {
      const tick = () => {
        if (!isPaused && isOnScreen) time -= 40
        if (time <= 0) resolve()
        else setTimeout(tick, 40)
      }
      tick()
    })
  }

  const showCode = () => {
    code.innerHTML = colorScript(text) + '<span class="caret"></span>'
  }

  async function type(more) {
    for (const letter of more) {
      text += letter
      showCode()
      await wait(letter === ' ' ? 60 : 34)
    }
  }

  async function erase(count) {
    for (let done = 0; done < count; done++) {
      text = text.slice(0, -1)
      showCode()
      await wait(55)
    }
  }

  // Runs the code so far in the frame, and shows what Plain understood.
  function run() {
    return new Promise((resolve) => {
      frame.onload = () => {
        const understood = frame.contentWindow.Plain ? frame.contentWindow.Plain.explain() : []
        while (sentences.children.length > understood.length) sentences.lastChild.remove()
        understood.forEach((sentence, index) => {
          if (sentences.children[index]) {
            sentences.children[index].textContent = sentence
            return
          }
          const line = document.createElement('li')
          line.textContent = sentence
          sentences.append(line)
        })
        resolve()
      }
      // A line that is not finished yet would only show a problem. Run the whole lines.
      frame.srcdoc = resultPage(html, text)
    })
  }

  const button = () => frame.contentDocument.querySelector('button')

  async function moveTo(element) {
    const place = element.getBoundingClientRect()
    const x = frame.offsetLeft + place.left + place.width / 2
    const y = frame.offsetTop + place.top + place.height / 2
    cursor.style.transform = `translate(${x}px, ${y}px)`
    await wait(800)
  }

  async function click() {
    cursor.classList.add('is-down')
    await wait(110)
    button().click()
    cursor.classList.remove('is-down')
    await wait(420)
  }

  function scene(index, words) {
    caption.textContent = words
    steps.forEach((step, position) => {
      step.classList.toggle('is-done', position < index)
      step.classList.toggle('is-on', position === index)
    })
  }

  async function play() {
    for (;;) {
      text = ''
      sentences.replaceChildren()
      cursor.style.transform = ''
      showCode()
      await run()

      scene(0, 'Write three sentences.')
      await wait(500)
      for (const [index, line] of lines.entries()) {
        await type(line)
        await wait(250)
        await run()
        await wait(700)
        if (index < lines.length - 1) text += '\n'
      }

      scene(1, 'Click. It works.')
      await moveTo(button())
      await click()
      await click()
      await click()
      await wait(700)

      scene(2, 'Make a typo. Plain stays kind.')
      await erase("total')".length)
      await type("totl')")
      await wait(250)
      await run()
      await wait(3200)

      scene(3, 'Fix it. Done.')
      await erase("totl')".length)
      await type("total')")
      await wait(250)
      await run()
      await moveTo(button())
      await click()
      await click()
      await wait(2400)
    }
  }

  function setPaused(paused) {
    isPaused = paused
    film.classList.toggle('is-paused', paused)
    toggle.textContent = paused ? 'Play' : 'Pause'
  }
  toggle.addEventListener('click', () => setPaused(!isPaused))
  setPaused(isPaused)

  new IntersectionObserver(([entry]) => {
    isOnScreen = entry.isIntersecting
  }).observe(film)

  // For someone who wants no motion, the film shows its end, and plays only on request.
  if (isStill) {
    text = lines.join('\n')
    showCode()
    run().then(() => {
      scene(0, 'Press play to watch.')
      const start = () => {
        toggle.removeEventListener('click', start)
        play()
      }
      toggle.addEventListener('click', start)
    })
    return
  }
  play()
})()
