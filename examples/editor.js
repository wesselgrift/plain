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
    const original = field.value
    paint()

    field.addEventListener('input', () => {
      paint()
      onChange()
    })

    // The Tab key adds two spaces, as in a code editor.
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || event.shiftKey) return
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
  // This shows the other errors too, such as a typing mistake in the code.
  const showOtherErrors = `
    addEventListener('error', (event) => {
      if (event.error && event.error.fromPlain) return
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
  const isInFolder = isExample || pageKind === 'examples'
  const examplesFolder = isInFolder ? '' : 'examples/'
  const rootFolder = isInFolder ? '../' : ''
  const plainFile = `${rootFolder}plain.js`

  // The examples show the code above the read-back and the HTML, next to the result.
  const exampleLayout = `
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
        <div class="card-title">You write a story</div>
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
      <header class="top">
        <a class="logo" href="${rootFolder}index.html">Plain</a>
        <nav class="links" aria-label="Pages">
          <a href="${examplesFolder}index.html"${current(isInFolder)}>Examples</a>
          <a href="${rootFolder}docs.html"${current(pageKind === 'docs')}>Docs</a>
        </nav>
        <a class="button dark small" href="${plainFile}" download>Download</a>
      </header>
      <div class="intro">
        ${isExample ? '<p class="crumbs"><a href="index.html">Examples</a> /</p>' : ''}
      </div>
      ${isStartPage ? startLayout : isExample ? exampleLayout : ''}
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
    page.querySelector('.intro').append(...document.querySelectorAll('body > h1, body > p'))
    for (const slot of page.querySelectorAll('.editor')) {
      const field = document.getElementById(slot.dataset.field)
      field.spellcheck = false
      field.setAttribute('autocapitalize', 'off')
      field.setAttribute('aria-label', slot.previousElementSibling.textContent)
      slot.append(field)
    }
    document.body.prepend(page)
    // Code that is only shown, not run, gets the same colors.
    for (const code of document.querySelectorAll('pre[data-code]')) {
      code.innerHTML = (code.dataset.code === 'html' ? colorHtml : colorScript)(code.textContent)
    }
    document.body.classList.add('ready')
    // The browser looked for the part in the address before this page was built.
    const part = location.hash && document.getElementById(location.hash.slice(1))
    if (part) part.scrollIntoView()
  }

  buildPage()
  // Only the start page and the examples have code to run.
  if (!isStartPage && !isExample) return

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

  function run() {
    result.srcdoc =
      `<!doctype html><style>${resultStyle}</style><body>` +
      htmlEditor.code +
      `<script>${showOtherErrors}<\/script>` +
      `<script src="${plainFile}"><\/script>` +
      `<script>${plainEditor.code}<\/script>` +
      `<script>${sendReadBack}<\/script>`
    startAgain.hidden = !plainEditor.isChanged && !htmlEditor.isChanged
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

  run()
})()
