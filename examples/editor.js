// Shows the HTML and the Plain code of a demo with colors, and runs them in the result frame.
// Each change in a field runs the demo again.
(function () {
  // ---- Colors for the code ----

  const escapeHtml = (text) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const mark = (kind, text) => `<span class="code-${kind}">${escapeHtml(text)}</span>`

  // Finds each match of the pattern and lets `color` turn it into HTML.
  // The text between the matches stays as it is.
  function colorMatches(text, pattern, color) {
    let html = ''
    let end = 0
    for (const match of text.matchAll(pattern)) {
      html += escapeHtml(text.slice(end, match.index)) + color(match)
      end = match.index + match[0].length
    }
    return html + escapeHtml(text.slice(end))
  }

  const scriptPattern = new RegExp(
    [
      /(\/\/.*|\/\*[\s\S]*?\*\/)/, // 1 comment
      /(`(?:\\.|[^`\\])*`)/, // 2 text with ${values} in it
      /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")/, // 3 text
      /\b(\d+(?:\.\d+)?)\b/, // 4 number
      /\b(const|let|function|return|if|else|for|of|new|true|false|null|undefined)\b/, // 5 keyword
      /(?<!\.)\b((?:remember|when|showEach|show|markEach|fillEach|pages|use|increase|decrease|set|add|remove|empty|change|the|theField|countOf|total|mark|choose|every|after|whenKey)(?=\s*\()|theItem|theText|theChoice|theForm|each)\b/, // 6 a Plain word
      /(?<=\.)([A-Za-z_]\w*)/, // 7 a word after a dot
      /(=>)/, // 8 arrow
    ]
      .map((part) => part.source)
      .join('|'),
    'g'
  )

  function colorScript(text) {
    return colorMatches(text, scriptPattern, (match) => {
      if (match[1]) return mark('comment', match[1])
      if (match[2]) {
        return match[2]
          .split(/(\$\{[^}]*\})/)
          .map((part) => (part.startsWith('${') ? mark('value', part) : mark('text', part)))
          .join('')
      }
      if (match[3]) return mark('text', match[3])
      if (match[4]) return mark('number', match[4])
      if (match[5]) return mark('keyword', match[5])
      if (match[6]) return mark('plain', match[6])
      if (match[7]) return mark('method', match[7])
      return mark('keyword', match[8])
    })
  }

  function colorHtml(text) {
    return colorMatches(text, /(<!--[\s\S]*?-->)|<\/?[\w-]+[^<>]*>/g, (match) => {
      if (match[1]) return mark('comment', match[1])
      const [, open, name, rest] = match[0].match(/^(<\/?)([\w-]+)([\s\S]*)$/)
      const attributes = colorMatches(rest, /([\w:-]+)(?:=("[^"]*"|'[^']*'|[^\s>]+)?)?/g, (attribute) => {
        const hasEquals = attribute[0].includes('=')
        const value = attribute[2] ? mark('text', attribute[2]) : ''
        return mark('attribute', attribute[1]) + (hasEquals ? '=' : '') + value
      })
      return mark('bracket', open) + mark('tag', name) + attributes
    })
  }

  // ---- The fields ----

  // Puts a colored copy of the code behind the field. The text of the field
  // itself is transparent, so you see the colors and still type in a normal field.
  function makeEditor(field, color, onChange) {
    const colored = document.createElement('pre')
    colored.setAttribute('aria-hidden', 'true')
    field.before(colored)

    const paint = () => {
      // Without the extra line break, an empty last line has no height.
      colored.innerHTML = color(field.value) + '\n'
    }

    field.value = field.value.trim()
    let original = field.value
    paint()

    field.addEventListener('input', () => {
      paint()
      onChange()
    })

    // The Tab key adds two spaces, as in a code editor. After Escape, Tab goes to the
    // next part of the page, for someone who uses only the keyboard.
    let tabLeaves = false
    field.setAttribute('aria-description', 'Press Escape and then Tab to leave this field.')
    field.addEventListener('blur', () => (tabLeaves = false))
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') tabLeaves = true
      else if (event.key !== 'Tab') tabLeaves = false
      if (event.key !== 'Tab' || event.shiftKey || tabLeaves) return
      event.preventDefault()
      field.setRangeText('  ', field.selectionStart, field.selectionEnd, 'end')
      field.dispatchEvent(new Event('input'))
    })

    return {
      get code() {
        return field.value
      },
      get isChanged() {
        return field.value !== original
      },
      reset() {
        field.value = original
        paint()
      },
      // Puts other code in the field. "Start again" then goes back to this code.
      load(text) {
        original = field.value = text.trim()
        paint()
      },
    }
  }

  // ---- The result ----

  // Gives the plain HTML of a demo a clean look. This is not part of Plain.
  const resultStyle = `
    body { margin: 24px; font: 16px/1.5 system-ui, sans-serif; color: #24231f; }
    button {
      font: inherit; font-weight: 550; padding: 7px 14px; border-radius: 8px; cursor: pointer;
      border: 1px solid #d9d5cb; background: #fff; color: #24231f;
    }
    :where(button):hover { background: #f6f4ef; }
    :where(button):active { background: #eeebe3; }
    input[type=checkbox] { min-width: 0; margin: 0 6px 0 0; }
    label { display: block; margin: 12px 0; }
    select {
      font: inherit; padding: 7px 10px; border-radius: 8px; border: 1px solid #d9d5cb;
      background: #fff; color: #24231f;
    }
    input, textarea {
      font: inherit; padding: 7px 12px; border-radius: 8px; border: 1px solid #d9d5cb;
      color: inherit; min-width: 14em;
    }
    textarea { display: block; width: 100%; box-sizing: border-box; }
    button:focus-visible, input:focus-visible, textarea:focus-visible {
      outline: 2px solid #2563eb; outline-offset: 1px;
    }
    ul, ol { padding: 0; list-style: none; }
    li {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 8px 0; border-bottom: 1px solid #eeebe3;
    }
    .problem {
      margin-top: 20px; padding: 12px 14px; border-radius: 8px;
      background: #fdf1ec; color: #9a2f08; font-size: 14.5px;
    }
  `

  // Runs inside the result frame. Plain shows its own problems on the page.
  // This shows the errors that Plain has no words for.
  // The browser counts lines from the top of the frame. `linesBefore` corrects that,
  // so a message names the line in the field.
  const showOtherErrors = (linesBefore) => `
    addEventListener('error', (event) => {
      Object.defineProperty(event, 'lineno', { value: event.lineno - ${linesBefore} })
      const error = event.error || {}
      if (error.fromPlain || error.name === 'SyntaxError' || error.name === 'ReferenceError') return
      const box = document.createElement('p')
      box.className = 'problem'
      box.textContent = event.message
      document.body.append(box)
    })
  `

  // Runs after the code of the example. It sends Plain's read-back to this page.
  const sendReadBack = "parent.postMessage({ plainSentences: Plain.explain() }, '*')"

  // ---- The page around the fields ----

  const examples = [
    ['counter', 'Counter', 'A number that goes up, and a button that shows up when it can do something.'],
    ['todo', 'Todo list', 'Add, tick, remove. The list stays after a reload.'],
    ['greeting', 'Greeting', 'The page follows what you type.'],
    ['tabs', 'Tabs', 'Choose one out of three buttons.'],
    ['dialog', 'Dialog', 'A box that asks "Are you sure?".'],
    ['light-switch', 'Light switch', 'One value changes the text, the buttons and the colors.'],
    ['search', 'Search', 'A list that shows only the items with the text you type.'],
    ['letter-counter', 'Letter counter', 'Counts letters and warns when there are too many.'],
    ['sign-up', 'Sign-up form', 'A form that reacts while you type and after you send it.'],
    ['cart', 'Shopping cart', 'Two lists and a total price.'],
    ['guestbook', 'Guestbook', 'A form with two fields that fills a list.'],
    ['steps', 'Steps', 'Three steps with Next and Back.'],
    ['stopwatch', 'Stopwatch', 'Something that happens every second.'],
    ['tickets', 'Tickets', 'Plain does the math.'],
    ['order', 'Order', 'A menu and a checkbox.'],
    ['hint', 'Hint', 'Something that shows while the mouse is over a button.'],
    ['books', 'Books', 'A list that comes from a file on a server.'],
    ['scoreboard', 'Scoreboard', 'Two lists share one template, and each row has its own number.'],
    ['cards', 'Cards', 'One card, used as a tag in the HTML and as a row in a list.'],
    ['profile', 'Profile', 'One card that fills itself with one item from a server.'],
    ['weather', 'Weather', 'A list of cities in the code, with live weather for each one.'],
    ['sheet', 'Sheet', 'A list that comes from a Google Sheet.'],
    ['pages', 'Pages', 'Three pages in one file, with links and the back button.'],
  ]

  // The start page and the docs lie one folder above the examples.
  // The list of examples lies in the same folder as the examples.
  const pageKind = document.body.dataset.page || 'example'
  const isStartPage = pageKind === 'start'
  const isExample = pageKind === 'example'
  const isPlayground = pageKind === 'playground'
  const isInFolder = isExample || isPlayground || pageKind === 'examples'
  const examplesFolder = isInFolder ? '' : 'examples/'
  const rootFolder = isInFolder ? '../' : ''
  const plainFile = `${rootFolder}plain.js`

  // The examples show the code above the read-back and the HTML, next to the result.
  // The playground has a bar to start from an example and to share the code.
  // An example has a link that opens its code in the playground.
  const exampleLayout = `
    <div class="toolbar">
      ${
        isPlayground
          ? `<label>Start from
               <select id="example-picker">
                 <option value="">an example...</option>
                 <option value="empty">Empty page</option>
                 ${examples.map(([file, name]) => `<option value="${file}">${name}</option>`).join('')}
               </select>
             </label>
             <button id="copy-link">Copy link</button>
             <span id="toolbar-note" role="status"></span>`
          : '<a id="to-playground" href="playground.html">Open in playground <span aria-hidden="true">→</span></a>'
      }
    </div>
    <div class="columns">
      <div class="code-column">
        <section class="card">
          <div class="card-title">Plain code</div>
          <div class="editor" data-field="plain-code"></div>
        </section>
        <section class="card">
          <div class="card-title">What Plain understands</div>
          <ol id="read-back"></ol>
        </section>
        <section class="card">
          <div class="card-title">HTML</div>
          <div class="editor" data-field="html-code"></div>
        </section>
      </div>
      <section class="card result-column">
        <div class="card-title">Result <button id="start-again" hidden>Start again</button></div>
        <iframe id="result" title="Result"></iframe>
      </section>
    </div>
  `

  // The start page shows the three steps side by side: code, English, result.
  const startLayout = `
    <div class="stage">
    <div class="columns start-columns">
      <section class="card">
        <div class="card-title">Your turn. Change this</div>
        <div class="editor" data-field="plain-code"></div>
      </section>
      <section class="card">
        <div class="card-title">Plain reads it back</div>
        <ol id="read-back"></ol>
      </section>
      <section class="card">
        <div class="card-title">And it works <button id="start-again" hidden>Start again</button></div>
        <iframe id="result" title="Result"></iframe>
      </section>
    </div>
    <section class="card html-card">
      <div class="card-title">The boring part (HTML)</div>
      <div class="editor" data-field="html-code"></div>
    </section>
    </div>
  `

  // A page file holds only a title, an intro and two fields.
  // This builds the rest of the page around them.
  function buildPage() {
    const currentFile = location.pathname.split('/').pop()
    const position = examples.findIndex(([file]) => currentFile === `${file}.html`)
    const current = (isCurrent) => (isCurrent ? ' aria-current="page"' : '')
    const pagerLink = (example, label) =>
      example ? `<a href="${example[0]}.html"><small>${label}</small>${example[1]}</a>` : '<span></span>'

    const page = document.createElement('div')
    page.className = 'page'
    page.innerHTML = `
      <div class="intro">
        ${isExample ? '<p class="crumbs"><a href="index.html">Examples</a> /</p>' : ''}
      </div>
      ${isStartPage ? startLayout : isExample || isPlayground ? exampleLayout : ''}
      ${
        pageKind === 'examples'
          ? `<div class="example-grid">${examples
              .map(
                ([file, name, about]) =>
                  `<a class="card example-card" href="${file}.html"><b>${name}</b><span>${about}</span></a>`
              )
              .join('')}</div>`
          : ''
      }
      ${
        isExample
          ? `<nav class="pager" aria-label="Other examples">
               ${pagerLink(examples[position - 1], 'Previous')}
               ${pagerLink(examples[position + 1], 'Next')}
             </nav>`
          : ''
      }
    `
    const intro = page.querySelector('.intro')
    intro.append(...document.querySelectorAll('body > h1, body > p'))
    if (isStartPage) {
      // The text of the start page stands above a skyline of squares.
      const text = document.createElement('div')
      text.className = 'hero-text'
      text.append(...intro.childNodes)
      intro.append(text)
      intro.insertAdjacentHTML('beforeend', '<div class="skyline" data-skyline></div>')
    } else {
      const [color, sprite] = { docs: ['teal', 'check'], examples: ['blue', 'star'], research: ['mint', 'flask'], playground: ['indigo', 'cursor'] }[pageKind] || ['indigo', 'bubble']
      intro.insertAdjacentHTML(
        'beforeend',
        `<div class="intro-art" data-pixels="${color}" aria-hidden="true"><i data-sprite="${sprite}"></i></div>`
      )
    }
    for (const slot of page.querySelectorAll('.editor')) {
      const field = document.getElementById(slot.dataset.field)
      field.spellcheck = false
      field.setAttribute('autocapitalize', 'off')
      field.setAttribute('aria-label', slot.previousElementSibling.textContent)
      slot.append(field)
    }
    document.body.prepend(page)

    // The top bar lies outside the frame, so its line runs across the whole window.
    const top = document.createElement('header')
    top.className = 'top'
    top.innerHTML = `
      <a class="logo" href="${rootFolder}index.html"><i data-sprite="logo"></i>Plain</a>
      <nav class="links" aria-label="Pages">
        <a href="${examplesFolder}index.html"${current(isInFolder && !isPlayground)}>Examples</a>
        <a href="${examplesFolder}playground.html"${current(isPlayground)}>Playground</a>
        <a href="${rootFolder}docs.html"${current(pageKind === 'docs')}>Docs</a>
        <a href="${rootFolder}research.html"${current(pageKind === 'research')}>Research</a>
      </nav>
      <a class="top-cta" href="${plainFile}" download>Download <span aria-hidden="true">↓</span></a>
    `
    document.body.prepend(top)

    const foot = document.createElement('footer')
    foot.className = 'foot'
    foot.innerHTML = `
      <div class="foot-cols">
        <div>
          <small>Plain</small>
          <a href="${rootFolder}index.html">Start</a>
          <a href="${examplesFolder}index.html">Examples</a>
          <a href="${examplesFolder}playground.html">Playground</a>
          <a href="${rootFolder}docs.html">Docs</a>
          <a href="${rootFolder}research.html">Research</a>
        </div>
        <div>
          <small>Get it</small>
          <a href="${plainFile}" download>Download plain.js</a>
          <a href="${rootFolder}llms.txt">llms.txt, for your AI</a>
        </div>
        <div>
          <small>Good first reads</small>
          <a href="${examplesFolder}counter.html">Counter</a>
          <a href="${examplesFolder}todo.html">Todo list</a>
          <a href="${examplesFolder}weather.html">Weather</a>
          <a href="${examplesFolder}sheet.html">Sheet</a>
        </div>
      </div>
      <div class="foot-art" data-skyline="flat" data-cell="56">
        ${wordmark()}
        <p class="foot-note">One file. No build step. No semicolons were harmed.</p>
      </div>
    `
    document.body.append(foot)

    // On the start page, the film and the live stage have their own places.
    const film = document.querySelector('.film-wrap')
    if (film) intro.after(film)
    const trySlot = document.querySelector('#try-slot')
    if (trySlot) trySlot.replaceWith(page.querySelector('.stage'))
    // Code that is only shown, not run, gets the same colors.
    for (const code of document.querySelectorAll('pre[data-code]')) {
      code.innerHTML = (code.dataset.code === 'html' ? colorHtml : colorScript)(code.textContent)
    }
    document.body.classList.add('ready')
    // The browser looked for the part in the address before this page was built.
    const part = location.hash && document.getElementById(location.hash.slice(1))
    if (part) part.scrollIntoView()
  }

  // ---- Decoration ----

  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches

  // Small drawings, one letter per square. A dot is an empty square.
  const spriteColors = { y: '#c9ffe2', a: '#6cf0b6', o: '#4c93ff', f: '#4c93ff', r: '#5a54f0', w: '#f4f7fb', k: '#0b0e14', g: '#c9ffe2', b: '#9cc4ff' }
  const sprites = {
    logo: ['aaaaaa', '......', 'oooo..', '......', 'rrrrr.'],
    bubble: ['.wwwwwww.', 'wwwwwwwww', 'wwfwfwfww', 'wwwwwwwww', '.wwwwwww.', '..ww.....', '.ww......'],
    heart: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
    star: ['...y...', '...y...', 'yyyyyyy', '.yyyyy.', '.yyyyy.', '.yy.yy.', '.y...y.'],
    check: ['......g', '.....gg', 'g...gg.', 'gg.gg..', '.ggg...', '..g....'],
    book: ['.bbbbbbb', 'bwwwwwwb', 'bwkkkwwb', 'bwwwwwwb', 'bwkkkkwb', 'bwwwwwwb', 'bbbbbbbb'],
    flask: ['..kkkk..', '...kk...', '...kk...', '..kwwk..', '.kwwwwk.', '.kooook.', 'kooooook', 'kkkkkkkk'],
    robot: ['..a..a..', '.wwwwww.', '.wkwwkw.', '.wwwwww.', '.wkkkkw.', '.wwwwww.', '..w..w..'],
    cursor: ['k.......', 'kk......', 'kok.....', 'kook....', 'koook...', 'kooook..', 'koooook.', 'kookkkk.', 'kok.....', 'kk......'],
  }

  function squares(rows, color) {
    let marks = ''
    rows.forEach((row, y) => {
      ;[...row].forEach((letter, x) => {
        if (letter !== '.') marks += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${color(letter)}"/>`
      })
    })
    return `viewBox="0 0 ${rows[0].length} ${rows.length}" aria-hidden="true">${marks}</svg>`
  }

  // The name of the library in large squares.
  function wordmark() {
    const letters = {
      P: ['1111.', '1...1', '1...1', '1111.', '1....', '1....', '1....'],
      L: ['1....', '1....', '1....', '1....', '1....', '1....', '11111'],
      A: ['.111.', '1...1', '1...1', '11111', '1...1', '1...1', '1...1'],
      I: ['11111', '..1..', '..1..', '..1..', '..1..', '..1..', '11111'],
      N: ['1...1', '11..1', '1.1.1', '1..11', '1...1', '1...1', '1...1'],
    }
    const rows = letters.P.map((_, y) => [...'PLAIN'].map((letter) => letters[letter][y]).join('.'))
    return '<svg class="wordmark" ' + squares(rows, () => '#0b0e14')
  }

  function drawSprites() {
    for (const place of document.querySelectorAll('[data-sprite]')) {
      place.outerHTML = '<svg class="sprite" ' + squares(sprites[place.dataset.sprite], (letter) => spriteColors[letter])
    }
  }

  // Puts a canvas behind the content of an element, and paints it again when the size changes.
  function canvasBehind(holder, paint) {
    const canvas = document.createElement('canvas')
    canvas.className = 'pixels'
    holder.prepend(canvas)
    const fit = () => {
      canvas.width = Math.max(1, Math.round(holder.clientWidth))
      canvas.height = Math.max(1, Math.round(holder.clientHeight))
      paint(canvas.getContext('2d'), canvas.width, canvas.height, true)
    }
    new ResizeObserver(fit).observe(holder)
    return () => paint(canvas.getContext('2d'), canvas.width, canvas.height, false)
  }

  // A field of squares in shades of one color. A few squares change now and then.
  const pixelColors = { mint: [154, 62, 50], teal: [177, 62, 42], blue: [216, 88, 60], indigo: [243, 78, 62], coral: [6, 80, 58] }
  function paintPixels(holder) {
    const [hue, strength, light] = pixelColors[holder.dataset.pixels]
    const size = Number(holder.dataset.cell) || 40
    const shade = () => Math.round((Math.random() - 0.5) * 4) * 3
    let columns = 0
    let shades = []
    const draw = (context, index) => {
      context.fillStyle = `hsl(${hue} ${strength}% ${light + shades[index]}%)`
      context.fillRect((index % columns) * size, Math.floor(index / columns) * size, size, size)
    }
    const repaint = canvasBehind(holder, (context, width, height, isNewSize) => {
      if (isNewSize) {
        columns = Math.ceil(width / size)
        shades = Array.from({ length: columns * Math.ceil(height / size) }, shade)
        shades.forEach((_, index) => draw(context, index))
        return
      }
      for (let count = 0; count < 3; count++) {
        const index = Math.floor(Math.random() * shades.length)
        shades[index] = shade()
        draw(context, index)
      }
    })
    if (!isStill) setInterval(repaint, 200)
  }

  // Columns of squares in the colors of a sunset. They are high at the sides and low in the middle.
  function paintSkyline(holder) {
    const bands = ['#c9ffe2', '#6cf0b6', '#2fd0c8', '#4c93ff', '#5a54f0']
    const size = Number(holder.dataset.cell) || 44
    const isFlat = holder.dataset.skyline === 'flat'
    let time = 0
    const repaint = canvasBehind(holder, (context, width, height) => {
      const columns = Math.ceil(width / size)
      const rows = Math.floor(height / size)
      context.clearRect(0, 0, width, height)
      for (let column = 0; column < columns; column++) {
        const fromMiddle = Math.abs((column + 0.5) / columns - 0.5) * 2
        const wave = Math.sin(column * 1.7 + time) * 1.1 + Math.sin(column * 0.6 - time * 0.7)
        const top = Math.round((isFlat ? rows * 0.42 : 2 + fromMiddle ** 1.7 * (rows - 3)) + wave)
        bands.forEach((color, band) => {
          const high = Math.max(top - band, isFlat ? bands.length - band : 0)
          if (high <= 0) return
          context.fillStyle = color
          context.fillRect(column * size, height - high * size, size, high * size)
        })
      }
    })
    if (!isStill) {
      setInterval(() => {
        time += 0.3
        repaint()
      }, 550)
    }
  }

  function decorate() {
    drawSprites()
    document.querySelectorAll('[data-pixels]').forEach(paintPixels)
    document.querySelectorAll('[data-skyline]').forEach(paintSkyline)

    // The words walk by without an end: the second copy follows the first.
    for (const marquee of document.querySelectorAll('.marquee')) {
      const copy = marquee.firstElementChild.cloneNode(true)
      copy.setAttribute('aria-hidden', 'true')
      marquee.append(copy)
    }

    // One by one, strike the things that you do not have to learn.
    const chips = [...document.querySelectorAll('.chips span')]
    if (chips.length > 0 && isStill) chips.forEach((chip) => chip.classList.add('is-gone'))
    if (chips.length > 0 && !isStill) {
      const order = chips.map((chip, index) => index).sort(() => Math.random() - 0.5)
      let step = 0
      setInterval(() => {
        if (step === order.length + 6) {
          chips.forEach((chip) => chip.classList.remove('is-gone'))
          step = 0
          return
        }
        if (step < order.length) chips[order[step]].classList.add('is-gone')
        step++
      }, 450)
    }

    // The list at the side shows which part is on the screen.
    const tabs = [...document.querySelectorAll('.side-tabs a')]
    if (tabs.length > 0) {
      const watcher = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            tabs.forEach((tab) => tab.classList.toggle('is-on', tab.hash === `#${entry.target.id}`))
          }
        },
        { rootMargin: '-45% 0px -45% 0px' }
      )
      document.querySelectorAll('.feature').forEach((feature) => watcher.observe(feature))
    }
  }

  // The HTML of a page that runs Plain code. The result frame and the film use it.
  const resultPage = (html, code, last = '') => {
    const start = (linesBefore) =>
      `<!doctype html><style>${resultStyle}</style><body>` +
      html +
      `<script>${showOtherErrors(linesBefore)}<\/script>` +
      `<script src="${plainFile}"><\/script>`
    return (
      start(start(0).split('\n').length - 1) +
      // "</script>" in the code would end the script too early.
      `<script>${code.replace(/<\/(?=script)/gi, '<\\/')}<\/script>` +
      `<script>${last}<\/script>`
    )
  }

  window.PlainSite = { colorScript, resultPage, isStill }

  buildPage()
  decorate()
  // Only the start page, the examples and the playground have code to run.
  if (!isStartPage && !isExample && !isPlayground) return

  const result = document.querySelector('#result')
  const readBack = document.querySelector('#read-back')

  // The result frame sends the sentences after each run.
  addEventListener('message', (event) => {
    if (event.source !== result.contentWindow || !event.data.plainSentences) return
    readBack.replaceChildren(
      ...event.data.plainSentences.map((sentence) => {
        const line = document.createElement('li')
        line.textContent = sentence
        return line
      })
    )
  })
  const startAgain = document.querySelector('#start-again')

  // A playground link holds the code after the "#". The browser does not send that part to a server.
  const codeLink = () => {
    const bytes = new TextEncoder().encode(JSON.stringify([plainEditor.code, htmlEditor.code]))
    const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    return '#code=' + text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }

  // Gives the two codes of a playground link, or nothing when the link is broken.
  function codeIn(hash) {
    try {
      const text = atob(hash.slice('#code='.length).replace(/-/g, '+').replace(/_/g, '/'))
      const codes = JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (letter) => letter.charCodeAt(0))))
      if (codes.length === 2 && codes.every((code) => typeof code === 'string')) return codes
    } catch {}
  }

  const toPlayground = document.querySelector('#to-playground')
  const note = document.querySelector('#toolbar-note')

  function run() {
    result.srcdoc = resultPage(htmlEditor.code, plainEditor.code, sendReadBack)
    startAgain.hidden = !plainEditor.isChanged && !htmlEditor.isChanged
    // The address follows the code, so a reload keeps the work.
    if (isPlayground) history.replaceState(null, '', codeLink())
    if (toPlayground) toPlayground.href = 'playground.html' + codeLink()
  }

  let waiting
  function runSoon() {
    clearTimeout(waiting)
    waiting = setTimeout(run, 300)
  }

  const plainEditor = makeEditor(document.querySelector('#plain-code'), colorScript, runSoon)
  const htmlEditor = makeEditor(document.querySelector('#html-code'), colorHtml, runSoon)

  startAgain.addEventListener('click', () => {
    plainEditor.reset()
    htmlEditor.reset()
    run()
  })

  function load(plain, html) {
    plainEditor.load(plain)
    htmlEditor.load(html)
    run()
  }

  function loadFromLink() {
    if (!location.hash.startsWith('#code=')) return
    const codes = codeIn(location.hash)
    if (codes) load(...codes)
    else note.textContent = 'This link is broken.'
  }

  if (isPlayground) {
    loadFromLink()
    // Someone pastes another playground link in the same tab.
    addEventListener('hashchange', loadFromLink)

    document.querySelector('#copy-link').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href)
        note.textContent = 'Link copied.'
      } catch {
        // Some browsers do not let a page copy. The address bar holds the same link.
        note.textContent = 'Copy the address of this page.'
      }
    })

    const picker = document.querySelector('#example-picker')
    picker.addEventListener('change', async () => {
      const file = picker.value
      picker.value = ''
      const isSure = startAgain.hidden || confirm('This replaces your code. Continue?')
      if (!isSure) return
      if (file === 'empty') return load('', '')
      try {
        const page = new DOMParser().parseFromString(await (await fetch(`${file}.html`)).text(), 'text/html')
        load(page.querySelector('#plain-code').textContent, page.querySelector('#html-code').textContent)
        note.textContent = ''
      } catch {
        note.textContent = 'The example did not load.'
      }
    })
  }

  run()
})()
