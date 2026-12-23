// Plain: make web pages interactive with code that reads like English.
(function () {
  'use strict'

  // ---- Problems ----

  // Plain shows its problems on the page, because a beginner does not know the console.
  let problemsAreHidden = false

  // The line of Plain code that runs right now, rebuilt as text. A problem names it.
  let currentLine = null

  // Runs a part of a line. A problem that comes out of it gets the line.
  function inLine(code, run) {
    const previous = currentLine
    currentLine = code
    try {
      return run()
    } catch (error) {
      // The first line to catch the problem is the closest to its cause.
      if (error && error.fromPlain && !error.line) error.line = code
      throw error
    } finally {
      currentLine = previous
    }
  }
  let problemBox = null
  const shownProblems = new Set()

  // Two messages with the same `subject` are about the same problem. Only the first shows.
  function showOnPage(message, subject = message, line = null) {
    if (problemsAreHidden || !document.body || shownProblems.has(subject)) return
    shownProblems.add(subject)
    if (!problemBox) {
      // A shadow root keeps the box apart from the page: the page's CSS does not
      // change it, and Plain does not find the box when it looks for elements.
      const host = document.createElement('div')
      problemBox = host.attachShadow({ mode: 'open' })
      problemBox.innerHTML = `
        <style>
          .box {
            position: fixed; left: 12px; right: 12px; bottom: 12px; z-index: 2147483647;
            max-height: 45vh; overflow: auto; padding: 12px 14px; border-radius: 10px;
            background: #fdf1ec; color: #7a2606; border: 1px solid #f0c4b3;
            font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 6px 24px rgb(0 0 0 / 0.15);
          }
          .top { display: flex; justify-content: space-between; font-weight: 650; }
          button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-decoration: underline; }
          p { margin: 8px 0 0; }
          code {
            display: block; margin-top: 4px; padding: 6px 8px; border-radius: 6px; overflow-x: auto;
            background: rgb(122 38 6 / 0.08); font: 13px/1.4 ui-monospace, Menlo, monospace; white-space: pre;
          }
        </style>
        <div class="box" role="alert">
          <div class="top">Plain found a problem <button>Close</button></div>
        </div>
      `
      problemBox.querySelector('button').addEventListener('click', hideProblemBox)
      document.body.append(host)
    }
    const text = document.createElement('p')
    text.textContent = message
    problemBox.querySelector('.box').append(text)
    if (line) {
      const code = document.createElement('code')
      code.textContent = line
      text.append(' Look at this line:', code)
    }
  }

  function hideProblemBox() {
    if (problemBox) problemBox.host.remove()
    problemBox = null
    shownProblems.clear()
  }

  // An error to throw. Plain shows it on the page when nothing catches it.
  function problem(message, subject) {
    const error = new Error(message)
    error.fromPlain = true
    error.subject = subject
    return error
  }

  function warn(message, subject) {
    console.warn(message)
    showOnPage(message, subject, currentLine)
  }

  window.addEventListener('error', (event) => {
    if (event.error && event.error.fromPlain) showOnPage(event.error.message, event.error.subject, event.error.line)
  })

  // ---- Tracking changes ----

  // The function that runs right now and must run again when a value it reads changes.
  let activeWatcher = null

  function keepUpToDate(run) {
    const line = currentLine
    const watcher = {
      reads: new Set(),
      run() {
        // Drop the old records, so only the values read in this run count.
        for (const watchers of watcher.reads) watchers.delete(watcher)
        watcher.reads.clear()
        const previous = activeWatcher
        activeWatcher = watcher
        try {
          inLine(line, run)
        } finally {
          activeWatcher = previous
        }
      },
    }
    watcher.run()
  }

  // ---- Words for messages ----

  function describeType(value) {
    if (Array.isArray(value)) return 'a list'
    if (value === null || value === undefined) return 'nothing'
    if (typeof value === 'number') return 'a number'
    if (typeof value === 'string') return 'text'
    if (typeof value === 'boolean') return 'true or false'
    if (typeof value === 'function') return 'a function'
    return 'an object'
  }

  // The number of single-letter edits that turn one text into the other.
  function distance(from, to) {
    let row = Array.from({ length: to.length + 1 }, (_, index) => index)
    for (let i = 1; i <= from.length; i++) {
      const next = [i]
      for (let j = 1; j <= to.length; j++) {
        const swap = row[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1)
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, swap)
      }
      row = next
    }
    return row[to.length]
  }

  // Suggests the name that looks most like the text, if one is close.
  function didYouMean(text, names) {
    let best = null
    // Allow more wrong letters in a longer text.
    const most = text.length <= 3 ? 1 : Math.max(2, Math.floor(text.length / 3))
    let bestDistance = most + 1
    for (const name of names) {
      const nameDistance = distance(text, name)
      if (nameDistance < bestDistance) {
        best = name
        bestDistance = nameDistance
      }
    }
    return best ? ` Did you mean "${best}"?` : ''
  }

  const quote = (text) => `"${text}"`

  // "a", "a and b", "a, b and c"
  function listOf(texts) {
    if (texts.length <= 1) return texts.join('')
    return `${texts.slice(0, -1).join(', ')} and ${texts[texts.length - 1]}`
  }

  // ---- Sentences ----

  // Each line of Plain code is a sentence. Plain keeps the sentences, so it can
  // read the code back in English and can tell when a line is not finished.
  const sentences = []
  const unfinishedLines = new Set()
  const unusedActions = new Map()
  let checkIsPlanned = false

  function addSentence(text) {
    const sentence = { text }
    sentences.push(sentence)
    return sentence
  }

  // Gives a function that adds "only if ..." to the sentence. It can run again
  // when the test of the line grows with "and" or "or".
  function onlyIfSayer(sentence) {
    const start = sentence.text.slice(0, -1)
    return (condition) => {
      sentence.text = `${start} only if ${condition}.`
    }
  }

  // Gives a line the word onlyIf. `isOn` says if the test of the line is true now.
  function withOnlyIf(code, say) {
    let isOn = true
    return {
      isOn: () => isOn,
      words: {
        onlyIf: (test) =>
          onlyIf(
            test,
            (isTrue) => {
              isOn = isTrue
            },
            code,
            say
          ),
      },
    }
  }

  // Right after the script ran, warn about lines that do nothing.
  function planCheck() {
    if (checkIsPlanned) return
    checkIsPlanned = true
    setTimeout(() => {
      checkIsPlanned = false
      for (const { code, missing } of unfinishedLines) {
        warn(`This line is not finished: ${code} It needs ${missing} after it.`)
      }
      unfinishedLines.clear()
      for (const [run, code] of unusedActions) {
        if (startsAlone.delete(run)) {
          run({})
          continue
        }
        warn(
          `${code} does nothing on its own. Put it in a line that says when, ` +
            `such as when("Add one").isClicked(${code})`
        )
      }
      unusedActions.clear()
    }, 0)
  }

  // Notes that a line started. Call the result when the line is finished.
  function begin(code, missing) {
    const line = { code, missing }
    unfinishedLines.add(line)
    planCheck()
    return () => unfinishedLines.delete(line)
  }

  // How a value looks in code, for messages.
  function codeOf(value) {
    if (typeof value === 'string') return quote(value)
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
    if (codes.has(value)) return codes.get(value)
    return typeof value === 'function' ? '() => ...' : '...'
  }

  // How a value reads in a sentence.
  function sayValue(value) {
    if (typeof value === 'string') return quote(value)
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
    if (typeof value === 'function') return 'a value from a function'
    return descriptions.get(value) || 'a value'
  }

  // ---- Remembered values ----

  const valuesByName = new Map()
  const rememberedValues = new WeakSet()
  // For an item that `change` made: the item it replaced. Its row stays on the page.
  const previousVersions = new WeakMap()
  // For a value that comes from a web address: "loading", "ready" or "failed".
  const statuses = new WeakMap()
  const statusOf = (remembered) =>
    statuses.has(remembered) ? statuses.get(remembered).value : 'ready'
  // What each value or event word is called in a sentence.
  const descriptions = new WeakMap()
  // How each value, action or event word looks in code.
  const codes = new WeakMap()

  // Cuts long tails such as 0.30000000000000004 and 3.3333333333333335.
  // A number of 1 or more keeps 2 decimals. A smaller one keeps 2 digits, so 0.004 stays 0.004.
  const tidy = (number) => {
    if (!Number.isFinite(number)) return number
    // First the noise of the computer: 0.1 + 0.2 - 0.3 is 0, not 5.6e-17.
    const clean = Number(number.toFixed(10))
    return Math.abs(clean) >= 1 ? Math.round(clean * 100) / 100 : Number(clean.toPrecision(2))
  }

  // The result of a sum before it was tidied. The next step of a sum uses this,
  // so 10 divided by 3, times 3, is 10 and not 9.99.
  const exactReaders = new WeakMap()
  const exactOf = (value) => (exactReaders.has(value) ? exactReaders.get(value)() : readPart(value))

  function toNumber(value, word, what) {
    if (typeof value === 'number') return value
    if (typeof value === 'string' && !Number.isNaN(Number(value))) return Number(value)
    throw problem(
      `I can't use "${word}" here, because ${what} is ${describeType(value)}, not a number.`
    )
  }

  // Adds the math words to a value. Each gives a new value that stays up to date.
  function addMath(value) {
    const math = (word, calculate) => (other) => {
      const exact = () =>
        calculate(
          toNumber(exactOf(value), word, sayValue(value)),
          toNumber(exactOf(other), word, sayValue(other))
        )
      const result = workedOut(
        () => tidy(exact()),
        `${sayValue(value)} ${word === 'dividedBy' ? 'divided by' : word} ${sayValue(other)}`,
        `${codeOf(value)}.${word}(${codeOf(other)})`
      )
      exactReaders.set(result, exact)
      return result
    }
    value.plus = math('plus', (a, b) => a + b)
    value.minus = math('minus', (a, b) => a - b)
    value.times = math('times', (a, b) => a * b)
    // A division by 0 has no answer. It gives 0, so a page never shows "Infinity"
    // when a visitor types 0 or empties a field.
    value.dividedBy = math('dividedBy', (a, b) => (b === 0 ? 0 : a / b))
  }

  function makeValue(initialValue, description) {
    let value = initialValue
    const watchers = new Set()

    function needs(word, isRightType, rightType) {
      if (isRightType(value)) return
      throw problem(
        `I can't use "${word}" here, because this value is ${describeType(value)}. ` +
          `"${word}" only works on ${rightType}.`
      )
    }
    const isNumber = (it) => typeof it === 'number'

    const remembered = {
      get value() {
        if (activeWatcher) {
          watchers.add(activeWatcher)
          activeWatcher.reads.add(watchers)
        }
        return value
      },
      set value(newValue) {
        throw problem('I can\'t change ".value" directly. Use ".set(newValue)" to change it.')
      },
      set(newValue) {
        if (Object.is(newValue, value)) return
        value = newValue
        for (const watcher of [...watchers]) watcher.run()
      },
      // An empty text counts as 0 here, as it does in math. A visitor who empties
      // a number field leaves an empty text.
      increase() {
        if (value !== '') needs('increase', isNumber, 'numbers')
        remembered.set(Number(value) + 1)
      },
      decrease() {
        if (value !== '') needs('decrease', isNumber, 'numbers')
        remembered.set(Number(value) - 1)
      },
      add(item) {
        needs('add', Array.isArray, 'lists')
        remembered.set([...value, item])
      },
      remove(item) {
        needs('remove', Array.isArray, 'lists')
        const position = value.indexOf(item)
        if (position === -1) return
        remembered.set([...value.slice(0, position), ...value.slice(position + 1)])
      },
      change(item, changes) {
        needs('change', Array.isArray, 'lists')
        const position = value.indexOf(item)
        if (position === -1) {
          throw problem('I can\'t use "change" on this item, because it is not in the list.')
        }
        if (item === null || typeof item !== 'object') {
          throw problem(
            `I can't use "change" on this item, because it is ${describeType(item)}. ` +
              '"change" only works on lists of objects.'
          )
        }
        const copy = [...value]
        copy[position] = { ...item, ...changes }
        previousVersions.set(copy[position], item)
        remembered.set(copy)
      },
    }
    rememberedValues.add(remembered)
    descriptions.set(remembered, description)
    addMath(remembered)
    return remembered
  }

  // A value that Plain works out from remembered values, such as the size of a list.
  function workedOut(read, description, code) {
    const result = {
      get value() {
        return read()
      },
    }
    rememberedValues.add(result)
    descriptions.set(result, description)
    codes.set(result, code)
    addMath(result)
    return result
  }

  // Loads JSON from a web address. Gives null when that fails.
  function loadJson(address) {
    return new Promise((resolve) => resolve(fetch(address)))
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(
        (data) => ({ data }),
        () => null
      )
  }

  function needsPartName(part) {
    if (typeof part === 'string' && part !== '') return part
    throw problem(
      `"take" needs the name of a part of the answer, like .take("results"), but I got ${describeType(part)}.`
    )
  }

  // The part of an answer that `take` names. For a list: that part of each item.
  function takeFrom(data, part, address) {
    if (part === null) return data
    const take = (item) => {
      if (!isText(item) && part in item) return item[part]
      const names = isText(item) ? [] : Object.keys(item)
      throw problem(`The answer from "${address}" has no part "${part}".` + didYouMean(part, names))
    }
    return Array.isArray(data) ? data.map(take) : take(data)
  }

  // Loads data for each item of a list, and adds it to the item as named parts.
  // {latitude} in the address stands for that part of the item.
  function fillEach(name) {
    const list = the(name)
    const code = `fillEach(${codeOf(name)})`
    const done = begin(code, '.from(...)')
    return {
      from(address) {
        done()
        if (typeof address !== 'string' || address === '') {
          throw problem(
            `"from" needs a web address, like fillEach("cities").from("weather.json?city={city}"), but I got ${describeType(address)}.`
          )
        }
        const sentence = addSentence(`Fill each item of ${sayValue(list)} from ${quote(address)}.`)
        const line = currentLine
        let partToTake = null
        // The items that have their data, or wait for it. An item that `change`
        // made counts as the item that it replaced.
        const started = new WeakSet()
        const comesFrom = (item, original) => {
          for (let current = item; current; current = previousVersions.get(current)) {
            if (current === original) return true
          }
          return false
        }
        const showProblem = (error) => {
          if (!error.fromPlain) throw error
          console.error(error)
          showOnPage(error.message, error.subject, error.line || line)
        }

        const fill = (item) => {
          const itemAddress = address.replace(/\{([^{}]+)\}/g, (whole, part) => {
            if (item[part] === undefined) {
              throw problem(
                `The address has {${part}}, but an item of "${name}" has no part "${part}".` +
                  didYouMean(part, Object.keys(item))
              )
            }
            return encodeURIComponent(item[part])
          })
          loadJson(itemAddress).then((loaded) => {
            try {
              if (!loaded) {
                return inLine(line, () =>
                  warn(`I can't load data for "${name}" from "${itemAddress}".`, `fill ${name}`)
                )
              }
              const data = inLine(line, () => takeFrom(loaded.data, partToTake, itemAddress))
              if (isText(data) || Array.isArray(data)) {
                throw problem(
                  `The answer from "${itemAddress}" must be one item with named parts, but it is ${describeType(data)}.`
                )
              }
              // The item may have changed in the meantime, or it may be gone.
              const now = list.value.find((current) => comesFrom(current, item))
              if (now) list.change(now, data)
            } catch (error) {
              showProblem(error)
            }
          })
        }

        keepUpToDate(() => {
          const items = list.value
          if (!Array.isArray(items)) {
            throw problem(`"fillEach" needs a list, but "${name}" is ${describeType(items)}.`)
          }
          for (const item of items) {
            if (isText(item)) {
              throw problem(`"fillEach" needs items with named parts, but "${name}" holds ${describeType(item)}.`)
            }
            if (started.has(item)) continue
            const isNew = !started.has(previousVersions.get(item))
            started.add(item)
            if (isNew) fill(item)
          }
        })
        return {
          take(part) {
            partToTake = needsPartName(part)
            sentence.text += ` Take the part ${quote(part)}.`
          },
        }
      },
    }
  }

  function remember(name) {
    if (typeof name !== 'string') {
      throw problem(
        `"remember" needs a name, like remember("count").startsAs(0), but I got ${describeType(name)}.`
      )
    }
    const done = begin(`remember(${quote(name)})`, '.startsAs(...), .asList() or .from(...)')

    const start = (value) => {
      done()
      if (valuesByName.has(name)) {
        throw problem(
          `I already remember "${name}". Use another name, or change it with set("${name}").to(...).`
        )
      }
      const remembered = makeValue(value, name)
      codes.set(remembered, `the(${quote(name)})`)
      valuesByName.set(name, remembered)
      return remembered
    }

    // Saves the value in the browser, so it is still there after a reload.
    const forever = (remembered, sentence) => () => {
      const key = `plain:${name}`
      try {
        const saved = localStorage.getItem(key)
        if (saved !== null) remembered.set(JSON.parse(saved))
      } catch {
        warn(
          `I can't keep "${name}" after a reload, because this browser does not let this page save data.`
        )
        return
      }
      keepUpToDate(() => {
        const text = JSON.stringify(remembered.value)
        try {
          localStorage.setItem(key, text)
        } catch {
          // The storage is full or switched off. The page still works.
        }
      })
      sentence.text += ' Keep it after the page reloads.'
    }

    return {
      startsAs(value) {
        const remembered = start(value)
        const sentence = addSentence(`Remember ${name}. It starts as ${sayValue(value)}.`)
        return { forever: forever(remembered, sentence) }
      },
      // A value that follows other values: remember("left").as(countOf("todos"))
      as(value) {
        done()
        if (valuesByName.has(name)) {
          throw problem(`I already remember "${name}". Use another name.`)
        }
        if (!rememberedValues.has(value) && typeof value !== 'function') {
          throw problem(
            `"as" needs a value to follow, like remember("left").as(countOf("todos")), but I got ${describeType(value)}. ` +
              'For a value that you set yourself, use .startsAs(...).'
          )
        }
        const result = workedOut(() => readPart(value), name, `the(${quote(name)})`)
        exactReaders.set(result, () => exactOf(value))
        for (const word of ['set', 'increase', 'decrease', 'add', 'remove', 'change']) {
          result[word] = () => {
            throw problem(`I can't change "${name}", because it follows other values.`)
          }
        }
        valuesByName.set(name, result)
        addSentence(`Remember ${name} as ${sayValue(value)}.`)
      },
      // A list or one item that Plain loads from a web address. It is an empty list until the data is there.
      from(address) {
        if (typeof address !== 'string' || address === '') {
          throw problem(
            `"from" needs a web address, like remember("books").from("books.json"), but I got ${describeType(address)}.`
          )
        }
        const remembered = start([])
        const status = makeValue('loading')
        statuses.set(remembered, status)
        const sentence = addSentence(`Remember ${name}. Load it from ${quote(address)}.`)
        let savesChanges = false
        let partToTake = null
        const takePart = (data) => takeFrom(data, partToTake, address)

        // Sends the whole value to the address after each change.
        const startSaving = () => {
          let isFirst = true
          let lastSave = 0
          keepUpToDate(() => {
            const body = JSON.stringify(remembered.value)
            // The first run only notes the value that came from the address.
            if (isFirst) {
              isFirst = false
              return
            }
            const save = ++lastSave
            status.set('saving')
            const options = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }
            new Promise((resolve) => resolve(fetch(address, options))).then(
              (response) => response.ok,
              () => false
            ).then((isSaved) => {
              // An older save that answers late says nothing about the newest one.
              if (save !== lastSave) return
              status.set(isSaved ? 'ready' : 'failed')
              if (!isSaved) {
                inLine(line, () =>
                  warn(`I can't save "${name}" to "${address}". The change is on this page only.`)
                )
              }
            })
          })
        }

        const line = currentLine
        const fail = () => {
          status.set('failed')
          const reason =
            location.protocol === 'file:'
              ? 'A page that you open from your disk cannot load data. Put the page on a web server.'
              : 'Check the address and your internet connection.'
          inLine(line, () => warn(`I can't load "${name}" from "${address}". ${reason}`))
        }
        loadJson(address).then((loaded) => {
            if (!loaded) return fail()
            try {
              const data = inLine(line, () => takePart(loaded.data))
              status.set('ready')
              remembered.set(data)
              if (savesChanges) startSaving()
            } catch (error) {
              // Nothing catches a problem in this step, so show it here.
              if (!error.fromPlain) throw error
              status.set('failed')
              console.error(error)
              showOnPage(error.message, error.subject, error.line)
            }
          })
        return {
          andSaveChanges() {
            savesChanges = true
            sentence.text += ' Save each change there.'
          },
          // Many servers wrap the data: { "current": { ... } }. This takes it out.
          take(part) {
            partToTake = needsPartName(part)
            sentence.text += ` Take the part ${quote(part)}.`
          },
        }
      },
      // A list that Plain loads from a Google Sheet that anyone with the link can view.
      // The first row of the sheet holds the names of the parts.
      fromSheet(link) {
        const id = typeof link === 'string' ? link.match(/\/spreadsheets\/d\/([\w-]+)/) : null
        if (!id) {
          throw problem(
            `"fromSheet" needs the link of a Google Sheet, like "https://docs.google.com/spreadsheets/d/.../edit", but I got ${describeType(link)}. ` +
              'Copy the link from the address bar while the sheet is open.'
          )
        }
        if (id[1] === 'e') {
          throw problem(
            'This is a "Publish to the web" link, and I can\'t read that kind. ' +
              'Copy the link from the address bar while the sheet is open.'
          )
        }
        // The link of a tab ends with its number: #gid=123.
        const tab = link.match(/[#&?]gid=(\d+)/)
        const address =
          `https://docs.google.com/spreadsheets/d/${id[1]}/gviz/tq?tqx=out:json&headers=1` +
          (tab ? `&gid=${tab[1]}` : '')
        const remembered = start([])
        const status = makeValue('loading')
        statuses.set(remembered, status)
        addSentence(`Remember ${name}. Load it from a Google Sheet.`)
        const line = currentLine
        new Promise((resolve) => resolve(fetch(address)))
          .then((response) => (response.ok ? response.text() : Promise.reject()))
          .then(
            // The answer is JSON with a line of code around it.
            (text) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).table,
            () => null
          )
          .catch(() => null)
          .then((table) => {
            if (!table) {
              status.set('failed')
              return inLine(line, () =>
                warn(
                  `I can't load "${name}" from the Google Sheet. In the sheet, click Share and choose "Anyone with the link". ` +
                    'Also check the link and your internet connection.'
                )
              )
            }
            // "Student Name" in the first row becomes the part "student-name".
            const parts = table.cols.map((column) =>
              column.label.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
            )
            if (parts.every((part) => part === '')) {
              status.set('failed')
              return showOnPage(
                `The Google Sheet for "${name}" has no names in its first row. Put a name above each column, such as "name" and "price".`,
                undefined,
                line
              )
            }
            const items = []
            for (const row of table.rows) {
              const item = {}
              row.c.forEach((cell, index) => {
                if (parts[index] === '') return
                // A date comes as code. Its written form is what the sheet shows.
                const isDate = /^(date|datetime|timeofday)$/.test(table.cols[index].type)
                item[parts[index]] = !cell || cell.v === null ? '' : isDate ? cell.f : cell.v
              })
              if (Object.values(item).some((value) => value !== '')) items.push(item)
            }
            status.set('ready')
            remembered.set(items)
          })
      },
      // A list of texts or numbers. Without items, the list starts empty.
      asList(...items) {
        const remembered = start(items)
        const sentence = addSentence(
          items.length === 0
            ? `Remember ${name} as a list. It starts empty.`
            : `Remember ${name} as a list with ${listOf(items.map(sayValue))}.`
        )
        return { forever: forever(remembered, sentence) }
      },
      // A list of items with named parts. Each `with` adds one item.
      asListOf(...parts) {
        if (parts.length === 0 || parts.some((part) => typeof part !== 'string')) {
          throw problem('"asListOf" needs the names of the parts, like asListOf("name", "price").')
        }
        const list = start([])
        const firstPart = `Remember ${name} as a list of items with ${listOf(parts)}.`
        const sentence = addSentence(firstPart)
        const words = {
          with(...values) {
            if (values.length !== parts.length) {
              throw problem(
                `Each item in "${name}" needs ${parts.length} values (${parts.join(', ')}), ` +
                  `but I got ${values.length}.`
              )
            }
            list.add(Object.fromEntries(parts.map((part, index) => [part, values[index]])))
            const count = list.value.length
            sentence.text = `${firstPart} It starts with ${count} ${count === 1 ? 'item' : 'items'}.`
            return words
          },
          forever: forever(list, sentence),
        }
        return words
      },
    }
  }

  function the(name) {
    if (rememberedValues.has(name)) return name
    if (typeof name !== 'string') {
      throw problem(
        `I need the name of a remembered value here, like "count", but I got ${describeType(name)}.`
      )
    }
    if (!valuesByName.has(name)) {
      const hint =
        didYouMean(name, valuesByName.keys()) ||
        ` Add this line first: remember("${name}").startsAs(...)`
      throw problem(`I don't remember "${name}".` + hint)
    }
    return valuesByName.get(name)
  }

  function sizeOf(value, word) {
    if (Array.isArray(value) || typeof value === 'string') return value.length
    throw problem(
      `I can't use "${word}" here, because this value is ${describeType(value)}. ` +
        `"${word}" only works on lists and text.`
    )
  }

  const isText = (value) => value === null || typeof value !== 'object'

  // The tests after `where`. They look at one named part of each item of a list.
  // `next` gets a function that tests an item, and the test in words.
  function partTests(part, code, next) {
    if (typeof part !== 'string') {
      throw problem(
        `"where" needs the name of a part, like where("done").is(true), but I got ${describeType(part)}.`
      )
    }
    const start = `${code}.where(${quote(part)})`
    const done = begin(start, 'a test such as .is(...) or .isMoreThan(...)')
    // A part that an item does not have counts as false. So a new todo is "not done".
    const read = (item) => (isText(item) ? undefined : item[part]) ?? false
    const test = (word, words, compare) => (value) => {
      done()
      return next(
        (item) => compare(read(item), readPart(value)),
        `${part} ${words} ${sayValue(value)}`,
        `${start}.${word}(${codeOf(value)})`
      )
    }
    return {
      is: test('is', 'is', (a, b) => a === b),
      isNot: test('isNot', 'is not', (a, b) => a !== b),
      isMoreThan: test('isMoreThan', 'is more than', (a, b) => isMore(a, b)),
      isLessThan: test('isLessThan', 'is less than', (a, b) => isLess(a, b)),
    }
  }

  function countOf(name) {
    const remembered = the(name)
    const code = `countOf(${codeOf(name)})`
    const count = workedOut(
      () => sizeOf(remembered.value, 'countOf'),
      `the number of ${sayValue(remembered)}`,
      code
    )
    // countOf("todos").where("done").is(true)
    count.where = (part) =>
      partTests(part, code, (matches, text, codeOfTest) =>
        workedOut(
          () => {
            const items = remembered.value
            if (!Array.isArray(items)) {
              throw problem(
                `I can't use "where" here, because "${name}" is ${describeType(items)}. "where" only works on lists.`
              )
            }
            return items.filter(matches).length
          },
          `the number of ${sayValue(remembered)} where ${text}`,
          codeOfTest
        )
      )
    return count
  }

  function total(part) {
    const done = begin(`total(${codeOf(part)})`, '.of(...)')
    return {
      of(name) {
        done()
        const remembered = the(name)
        const exact = () => {
          const items = remembered.value
          if (!Array.isArray(items)) {
            throw problem(
              `I can't use "total" here, because "${name}" is ${describeType(items)}. "total" only works on lists.`
            )
          }
          let sum = 0
          for (const item of items) {
            const number = item === null || typeof item !== 'object' ? NaN : Number(item[part])
            if (Number.isNaN(number)) {
              throw problem(
                `I can't add up "${part}", because an item in "${name}" has no number with that name.`
              )
            }
            sum += number
          }
          return sum
        }
        const result = workedOut(
          () => tidy(exact()),
          `the total ${part} of ${sayValue(remembered)}`,
          `total(${codeOf(part)}).of(${codeOf(name)})`
        )
        exactReaders.set(result, exact)
        return result
      },
    }
  }

  // ---- Actions ----

  // An action is a function that runs later, for example on a click.
  // Plain's own actions are in this map, with how they read in a sentence.
  const plainActions = new WeakMap()

  function action(run, text, code) {
    plainActions.set(run, text)
    codes.set(run, code)
    unusedActions.set(run, code)
    planCheck()
    return run
  }

  // The actions that `after` made. One that stands on its own line starts by itself.
  // The value is the sentence of that line.
  const startsAlone = new Map()

  // Runs actions a number of seconds later.
  function after(amount) {
    if (typeof amount !== 'number' || !(amount >= 0)) {
      throw problem(
        `"after" needs a number of seconds, like after(3).seconds(...), but I got ${describeType(amount)}.`
      )
    }
    const code = `after(${amount})`
    const done = begin(code, '.seconds(...)')
    const start = (...actions) => {
      done()
      const what = useActions('seconds', actions)
      const time = amount === 1 ? '1 second' : `${amount} seconds`
      const line = currentLine
      const run = action(
        (details) => {
          setTimeout(() => inLine(line, () => runActions(actions, details, [details.item])), amount * 1000)
        },
        `after ${time} ${what}`,
        `${code}.seconds(...)`
      )
      startsAlone.set(run, addSentence(`After ${time}, ${what}.`))
      return run
    }
    return { second: start, seconds: start }
  }

  // Words that stand for a detail of the event.
  const theItem = {}
  const theText = {}
  const theChoice = {}
  const theForm = {}
  descriptions.set(theItem, 'the item of that row')
  descriptions.set(theText, 'the typed text')
  descriptions.set(theChoice, 'the choice')
  descriptions.set(theForm, 'the form')
  // Stands for all items of a list: remove(each).from("todos")
  const eachItem = {}
  descriptions.set(eachItem, 'each item')
  codes.set(eachItem, 'each')
  codes.set(theItem, 'theItem')
  codes.set(theText, 'theText')
  codes.set(theChoice, 'theChoice')
  codes.set(theForm, 'theForm')
  const formFields = new WeakSet()

  function theField(name) {
    const field = { name }
    formFields.add(field)
    descriptions.set(field, `the field ${quote(name)}`)
    codes.set(field, `theField(${quote(name)})`)
    return field
  }

  function needsForm(word, details) {
    if (!details.form) throw problem(`"${word}" only works inside isSubmitted.`)
  }

  // Turns a word such as theItem into the real value at the moment of the event.
  function resolve(value, details) {
    if (value === theItem) {
      if (!details.hasItem) {
        throw problem('"theItem" only works for something inside a row of a list.')
      }
      return details.item
    }
    if (value === theText) {
      if (details.text === undefined) throw problem('"theText" only works inside isTyped.')
      return details.text
    }
    if (value === eachItem) {
      throw problem('"each" only works in remove(each).from(...). To change each item, use change(...).ofEach(...).')
    }
    if (value === theChoice) {
      if (details.choice === undefined) throw problem('"theChoice" only works inside isChanged.')
      return details.choice
    }
    if (value === theForm) {
      needsForm('theForm', details)
      return details.form
    }
    if (formFields.has(value)) {
      needsForm('theField', details)
      if (!(value.name in details.form)) {
        throw problem(
          `This form has no field with the name "${value.name}".` +
            didYouMean(value.name, Object.keys(details.form))
        )
      }
      return details.form[value.name]
    }
    if (rememberedValues.has(value)) return value.value
    return value
  }

  function increase(name) {
    const remembered = the(name)
    return action(() => remembered.increase(), `increase ${name}`, `increase(${codeOf(name)})`)
  }

  function decrease(name) {
    const remembered = the(name)
    return action(() => remembered.decrease(), `decrease ${name}`, `decrease(${codeOf(name)})`)
  }

  function set(name) {
    const remembered = the(name)
    const code = `set(${codeOf(name)})`
    const done = begin(code, '.to(...)')
    return {
      to(value) {
        done()
        return action(
          (details) => remembered.set(resolve(value, details)),
          `set ${sayValue(remembered)} to ${sayValue(value)}`,
          `${code}.to(${codeOf(value)})`
        )
      },
    }
  }

  function add(value) {
    const code = `add(${codeOf(value)})`
    const done = begin(code, '.to(...)')
    return {
      to(name) {
        done()
        const remembered = the(name)
        return action(
          (details) => remembered.add(resolve(value, details)),
          `add ${sayValue(value)} to ${sayValue(remembered)}`,
          `${code}.to(${codeOf(name)})`
        )
      },
    }
  }

  function remove(value) {
    const code = `remove(${codeOf(value)})`
    const done = begin(code, '.from(...)')
    return {
      from(name) {
        done()
        const remembered = the(name)
        const text = `remove ${sayValue(value)} from ${sayValue(remembered)}`
        const codeWithList = `${code}.from(${codeOf(name)})`
        if (value !== eachItem) {
          return action((details) => remembered.remove(resolve(value, details)), text, codeWithList)
        }
        // remove(each) takes out all items, or with `where` the items that pass a test.
        const removeWhere = (matches) => () => {
          if (!Array.isArray(remembered.value)) {
            throw problem(
              `I can't remove each item from "${name}", because it is ${describeType(remembered.value)}, not a list.`
            )
          }
          remembered.set(remembered.value.filter((item) => !matches(item)))
        }
        const removeAll = action(removeWhere(() => true), text, codeWithList)
        removeAll.where = (part) => {
          unusedActions.delete(removeAll)
          return partTests(part, codeWithList, (matches, test, codeOfTest) =>
            action(removeWhere(matches), `${text} where ${test}`, codeOfTest)
          )
        }
        return removeAll
      },
    }
  }

  // Makes a list or a text empty.
  function empty(name) {
    const remembered = the(name)
    return action(
      () => {
        const value = remembered.value
        if (Array.isArray(value)) remembered.set([])
        else if (typeof value === 'string') remembered.set('')
        else {
          throw problem(
            `I can't empty "${name}", because it is ${describeType(value)}. "empty" only works on lists and texts.`
          )
        }
      },
      `empty ${sayValue(remembered)}`,
      `empty(${codeOf(name)})`
    )
  }

  // Changes one named part of an item in a list.
  function change(part) {
    if (typeof part !== 'string') {
      throw problem(
        `"change" needs the name of a part, like change("done").of(theItem).to(true), but I got ${describeType(part)}.`
      )
    }
    const code = `change(${quote(part)})`
    const done = begin(code, '.of(...) or .ofEach(...)')
    return {
      // Changes the part of all items of a list: change("done").ofEach("todos").to(true)
      ofEach(name) {
        done()
        const list = the(name)
        const codeWithList = `${code}.ofEach(${codeOf(name)})`
        const doneOf = begin(codeWithList, '.to(...)')
        return {
          to(value) {
            doneOf()
            return action(
              (details) => {
                const now = resolve(value, details)
                for (const item of [...list.value]) list.change(item, { [part]: now })
              },
              `change ${part} of each item of ${sayValue(list)} to ${sayValue(value)}`,
              `${codeWithList}.to(${codeOf(value)})`
            )
          },
        }
      },
      of(item) {
        done()
        const codeWithItem = `${code}.of(${codeOf(item)})`
        const doneOf = begin(codeWithItem, '.to(...) or .by(...)')
        // Finds the list that holds the item, and replaces the part of the item.
        const changeIn = (details, newValue) => {
          const target = resolve(item, details)
          const list = [...valuesByName.values()].find(
            (remembered) => Array.isArray(remembered.value) && remembered.value.includes(target)
          )
          if (!list) {
            throw problem("I can't change this item, because it is not in a list that I remember.")
          }
          list.change(target, { [part]: newValue(target) })
        }
        return {
          to(value) {
            doneOf()
            return action(
              (details) => changeIn(details, () => resolve(value, details)),
              `change ${part} of ${sayValue(item)} to ${sayValue(value)}`,
              `${codeWithItem}.to(${codeOf(value)})`
            )
          },
          // Adds a number to the part: change("count").of(theItem).by(1)
          by(amount) {
            doneOf()
            return action(
              (details) =>
                changeIn(details, (target) => {
                  // An item without the part starts at 0.
                  const now = target[part] ?? 0
                  const step = resolve(amount, details)
                  if (typeof now !== 'number' || typeof step !== 'number') {
                    const wrong = typeof now !== 'number' ? now : step
                    throw problem(
                      `I can't change "${part}" by an amount, because I got ${describeType(wrong)}, not a number.`
                    )
                  }
                  return now + step
                }),
              `change ${part} of ${sayValue(item)} by ${sayValue(amount)}`,
              `${codeWithItem}.by(${codeOf(amount)})`
            )
          },
        }
      },
    }
  }

  // Checks the actions of a line and returns how they read in a sentence.
  function useActions(word, actions) {
    for (const each of actions.length > 0 ? actions : [undefined]) {
      if (typeof each === 'function') continue
      throw problem(
        `"${word}" needs an action, like ${word}(increase("count")), but I got ${describeType(each)}. ` +
          'If you used set, add or remove, finish it with .to(...) or .from(...).'
      )
    }
    for (const each of actions) {
      unusedActions.delete(each)
      // An `after` inside another line is part of that line, not a line of its own.
      if (startsAlone.has(each)) {
        sentences.splice(sentences.indexOf(startsAlone.get(each)), 1)
        startsAlone.delete(each)
      }
    }
    return listOf(actions.map((each) => plainActions.get(each) || 'run a function'))
  }

  function runActions(actions, details, ownArguments) {
    for (const each of actions) {
      if (plainActions.has(each)) each(details)
      else each(...ownArguments)
    }
  }

  // ---- Finding elements ----

  // You name an element by its id, by its class, or by the text on it.
  // A CSS selector also works.

  const isButton = (element) =>
    element.matches('button, a, input[type=submit], input[type=button]')

  // A number field and a slider give a number. Other fields give text,
  // so a postal code such as "007" stays as it was typed.
  const isNumberField = (field) => field.type === 'number' || field.type === 'range'
  const valueOfField = (field) =>
    isNumberField(field) && field.value !== '' ? Number(field.value) : field.value

  // The text that stands in the button itself, without the text of an icon or a badge in it.
  function ownText(element) {
    return [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  // The elements of a list row or a card whose text Plain wrote from an item.
  // That text can come from a visitor, so it is never part of a name.
  const writtenByPlain = new WeakSet()

  // True when this text is the name of the element.
  function hasName(element, name) {
    if (writtenByPlain.has(element)) return false
    return textOf(element) === name || (isButton(element) && ownText(element) === name)
  }

  // The text of an element, without the text that Plain wrote from an item.
  function textOf(element) {
    if (element.matches('input[type=submit], input[type=button]')) return element.value
    let text = ''
    const read = (parent) => {
      for (const node of parent.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) text += node.textContent
        else if (node.nodeType === Node.ELEMENT_NODE && !writtenByPlain.has(node)) read(node)
      }
    }
    read(element)
    return text.trim()
  }

  function needsName(name) {
    if (typeof name === 'string') return
    throw problem(
      `I need the name of an element here, like "total" or "Add one", but I got ${describeType(name)}.`
    )
  }

  function search(root, name) {
    needsName(name)
    const all = [...root.querySelectorAll('*')]
    const hasText = (element) =>
      !element.matches('script, style, template') &&
      hasName(element, name) &&
      ![...element.children].some((child) => textOf(child) === name)
    const ways = [
      (element) => element.id === name,
      (element) => element.classList.contains(name),
      hasText,
    ]
    for (const way of ways) {
      const found = all.filter(way)
      if (found.length > 0) return found
    }
    try {
      return [...root.querySelectorAll(name)]
    } catch {
      return [] // the name is not a CSS selector
    }
  }

  // The element with this name that the event happened in, if there is one.
  function findNamed(target, name) {
    for (let element = target; element && element.matches; element = element.parentElement) {
      if (element.id === name || element.classList.contains(name)) return element
      if (isButton(element) && hasName(element, name)) return element
      try {
        if (element.matches(name)) return element
      } catch {
        // the name is not a CSS selector
      }
    }
    return null
  }

  function templateContents() {
    return [...document.querySelectorAll('template')].map((template) => template.content)
  }

  function missingMessage(name, roots, place) {
    const names = []
    for (const root of roots) {
      for (const element of root.querySelectorAll('*')) {
        if (element.id) names.push(element.id, `#${element.id}`)
        for (const className of element.classList) names.push(className, `.${className}`)
        if (isButton(element) && textOf(element)) names.push(textOf(element), ownText(element))
      }
    }
    return `I can't find "${name}" ${place}.` + didYouMean(name, names)
  }

  function missingOnPage(name) {
    const message = missingMessage(name, [document, ...templateContents()], 'on this page')
    if (document.readyState !== 'loading' || message.includes('Did you mean')) return message
    return message + ' If it comes after your script in the HTML, move the script to the end of the <body>.'
  }

  function findAll(name) {
    const elements = search(document, name)
    if (elements.length === 0) throw problem(missingOnPage(name), `missing ${name}`)
    return elements
  }

  const isInTemplate = (name) => templateContents().some((root) => search(root, name).length > 0)

  // Throws if no element has this name. An element in a <template> counts,
  // because it appears on the page later.
  function needsOnPage(name) {
    if (search(document, name).length === 0 && !isInTemplate(name)) {
      throw problem(missingOnPage(name), `missing ${name}`)
    }
  }

  // Counts the times that elements were added to the page. A function that reads
  // this runs again after each addition, so it also reaches the new elements.
  const pageAdditions = makeValue(0)

  new MutationObserver((mutations) => {
    const hasNewElement = mutations.some((mutation) =>
      [...mutation.addedNodes].some((node) => node.nodeType === Node.ELEMENT_NODE)
    )
    if (hasNewElement) pageAdditions.set(pageAdditions.value + 1)
  }).observe(document, { childList: true, subtree: true })

  // The elements with this name now. Use it inside keepUpToDate.
  function named(name) {
    pageAdditions.value
    return search(document, name)
  }

  function setText(element, text) {
    text = String(text)
    if (element.textContent !== text) element.textContent = text
  }

  // Puts a value in an element of a row. A checkbox gets a tick, a field gets its text.
  function setContent(element, value) {
    writtenByPlain.add(element)
    if (element.matches('input[type=checkbox]')) {
      element.checked = value === true
    } else if (element.matches('input, select, textarea')) {
      if (element.value !== String(value)) element.value = String(value)
    } else {
      setText(element, value)
    }
  }

  // ---- show ----

  function readPart(part) {
    if (typeof part === 'function') return part()
    if (rememberedValues.has(part)) return part.value
    return part
  }

  // "More than" and "less than" go by size when both sides are numbers,
  // also when someone typed them. So 10 is more than 9.
  const isNumberLike = (value) =>
    typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
  const isMore = (a, b) => (isNumberLike(a) && isNumberLike(b) ? Number(a) > Number(b) : a > b)
  const isLess = (a, b) => (isNumberLike(a) && isNumberLike(b) ? Number(a) < Number(b) : a < b)

  // Calls `apply` with true or false, now and each time the answer changes.
  // `say` gets the test in words, to finish the sentence of the line. It runs
  // again when the test grows with `and` or `or`.
  function onlyIf(firstTest, apply, code, say) {
    // Each test is { join, isTrue, text }. They count from left to right.
    const tests = makeValue([])
    let isWatching = false

    const addTest = (join, isTrue, text) => {
      tests.set([...tests.value, { join, isTrue, text }])
      say(tests.value.map((test, index) => (index ? `${test.join} ` : '') + test.text).join(' '))
      if (!isWatching) {
        isWatching = true
        keepUpToDate(() => {
          let answer
          for (const test of tests.value) {
            const now = !!test.isTrue()
            if (answer === undefined) answer = now
            else answer = test.join === 'and' ? answer && now : answer || now
          }
          apply(answer)
        })
      }
      return {
        and: (test) => testsFor('and', test),
        or: (test) => testsFor('or', test),
      }
    }

    const testsFor = (join, test) => {
      if (typeof test === 'function') return addTest(join, test, 'a function says yes')

      const remembered = the(test)
      const lineSoFar = tests.value.length ? `...${join}(${codeOf(test)})` : `${code}.onlyIf(${codeOf(test)})`
      const done = begin(lineSoFar, 'a test such as .is(...), .isMoreThan(...) or .isEmpty()')
      const word = (isTrue, text) => {
        done()
        return addTest(join, isTrue, `${sayValue(remembered)} ${text}`)
      }
      return {
        is: (value) => word(() => remembered.value === readPart(value), `is ${sayValue(value)}`),
        isNot: (value) => word(() => remembered.value !== readPart(value), `is not ${sayValue(value)}`),
        isMoreThan: (value) =>
          word(() => isMore(remembered.value, readPart(value)), `is more than ${sayValue(value)}`),
        isLessThan: (value) =>
          word(() => isLess(remembered.value, readPart(value)), `is less than ${sayValue(value)}`),
        isEmpty: () => word(() => sizeOf(remembered.value, 'isEmpty') === 0, 'is empty'),
        isNotEmpty: () => word(() => sizeOf(remembered.value, 'isNotEmpty') > 0, 'is not empty'),
        // For a value that comes from a web address.
        isLoading: () => word(() => statusOf(remembered) === 'loading', 'is loading'),
        isSaving: () => word(() => statusOf(remembered) === 'saving', 'is being saved'),
        hasFailed: () => word(() => statusOf(remembered) === 'failed', 'did not load or save'),
      }
    }
    return testsFor('and', firstTest)
  }

  function show(...parts) {
    const code = `show(${parts.map(codeOf).join(', ')})`
    const done = begin(code, '.in(...) or .onlyIf(...)')
    return {
      in(name) {
        done()
        needsOnPage(name)
        addSentence(`Show ${listOf(parts.map(sayValue))} in ${quote(name)}.`)
        keepUpToDate(() => {
          const text = parts.map(readPart).join('')
          for (const element of named(name)) setText(element, text)
        })
      },
      onlyIf(test) {
        done()
        const name = parts[0]
        needsOnPage(name)
        let sentence
        return onlyIf(
          test,
          (isTrue) => {
            for (const element of named(name)) element.style.display = isTrue ? '' : 'none'
          },
          code,
          (condition) => {
            sentence = sentence || addSentence('')
            sentence.text = `Show ${quote(name)} only if ${condition}.`
          }
        )
      },
    }
  }

  // ---- mark ----

  // Gives elements a class, so the CSS of the page can change how they look.
  function mark(name) {
    needsOnPage(name)
    const code = `mark(${codeOf(name)})`
    const done = begin(code, '.as(...)')
    return {
      as(className) {
        done()
        if (typeof className !== 'string' || className === '' || /\s/.test(className)) {
          throw problem('"as" needs one class name without spaces, like mark("page").as("dark").')
        }
        const isMarked = makeValue(true)
        keepUpToDate(() => {
          for (const element of named(name)) element.classList.toggle(className, isMarked.value)
        })
        const sentence = addSentence(`Mark ${quote(name)} as ${quote(className)}.`)
        return {
          onlyIf: (test) =>
            onlyIf(
              test,
              (isTrue) => isMarked.set(isTrue),
              `${code}.as(${codeOf(className)})`,
              onlyIfSayer(sentence)
            ),
        }
      },
    }
  }

  // The marks for the rows of lists: { list, className, matches }.
  const rowMarks = makeValue([])

  // Gives a class to each row whose item passes a test.
  function markEach(name) {
    const list = the(name)
    const code = `markEach(${codeOf(name)})`
    const done = begin(code, '.as(...)')
    return {
      as(className) {
        done()
        if (typeof className !== 'string' || className === '' || /\s/.test(className)) {
          throw problem('"as" needs one class name without spaces, like markEach("todos").as("finished").')
        }
        const codeWithClass = `${code}.as(${quote(className)})`
        const doneAs = begin(codeWithClass, '.where(...)')
        return {
          where(part) {
            doneAs()
            return partTests(part, codeWithClass, (matches, text) => {
              rowMarks.set([...rowMarks.value, { list, className, matches }])
              addSentence(`Mark each row of ${sayValue(list)} as ${quote(className)} where ${text}.`)
            })
          },
        }
      },
    }
  }

  // ---- pages ----

  // Shows one part of the page at a time. The address says which one, so the
  // back button and links such as <a href="#cart"> work.
  function pages(...names) {
    if (names.length === 0 || names.some((name) => typeof name !== 'string')) {
      throw problem('"pages" needs the names of the parts, like pages("home", "cart").')
    }
    if (valuesByName.has('page')) {
      throw problem('I already remember "page". "pages" needs that name, and it works once per page.')
    }
    names.forEach(needsOnPage)
    const fromAddress = () => {
      const name = decodeURIComponent(location.hash.slice(1))
      return names.includes(name) ? name : names[0]
    }
    const page = makeValue(fromAddress(), 'page')
    codes.set(page, 'the("page")')
    valuesByName.set('page', page)
    addEventListener('hashchange', () => page.set(fromAddress()))
    // A click on a link to a part opens it here. So it also works on a page with a <base>.
    document.addEventListener('click', (event) => {
      const link = event.target.closest && event.target.closest('a[href^="#"]')
      const name = link && link.getAttribute('href').slice(1)
      if (!names.includes(name)) return
      event.preventDefault()
      page.set(name)
    })
    keepUpToDate(() => {
      const now = page.value
      if (!names.includes(now)) {
        throw problem(`There is no page "${now}".` + didYouMean(String(now), names))
      }
      for (const name of names) {
        for (const element of named(name)) element.style.display = name === now ? '' : 'none'
        for (const link of document.querySelectorAll(`a[href="#${name}"]`)) {
          link.classList.toggle('chosen', name === now)
        }
      }
      if (fromAddress() !== now) location.hash = now
    })
    addSentence(
      `The page has the parts ${listOf(names.map(quote))}. Show the part that the address names. ` +
        'Remember its name as page.'
    )
  }

  // ---- when ----

  // One list of { name, handle } per event type, with one listener on document.
  // So `when` also works for elements that appear later.
  const listeners = {}

  function listen(eventType, name, handle) {
    const line = currentLine
    if (!listeners[eventType]) {
      const registered = (listeners[eventType] = [])
      document.addEventListener(eventType, (event) => {
        for (const { name, handle, line } of registered) {
          const element = findNamed(event.target, name)
          if (!element) continue
          const row = findRow(element)
          const details = { hasItem: !!row, item: row && rowItems.get(row) }
          inLine(line, () => handle(details, element, event))
        }
      })
    }
    listeners[eventType].push({ name, handle, line })
  }

  function warnIfMissing(name) {
    if (search(document, name).length > 0 || isInTemplate(name)) return
    warn(missingOnPage(name) + ' I keep listening, because it may appear later.', `missing ${name}`)
  }

  function when(name) {
    needsName(name)
    const done = begin(`when(${codeOf(name)})`, '.isClicked(...), .isTyped(...) or another word that starts with "is"')
    // While the page loads, the element may come after the script. Check when the page is ready.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => warnIfMissing(name))
    } else {
      warnIfMissing(name)
    }
    // A word for one kind of event. `prepare` reads the details of the event.
    // It returns what a function action gets, or false to skip the event.
    const on = (word, eventType, start, prepare = () => []) => (...actions) => {
      done()
      const sentence = addSentence(`${start}, ${useActions(word, actions)}.`)
      const test = withOnlyIf(`when(${codeOf(name)}).${word}(...)`, onlyIfSayer(sentence))
      listen(eventType, name, (details, element, event) => {
        const own = prepare(details, element, event)
        if (own && test.isOn()) runActions(actions, details, [...own, details.item])
      })
      return test.words
    }
    // The mouse also moves between the parts inside an element. That does not count.
    const fromOutside = (details, element, event) => !element.contains(event.relatedTarget) && []

    return {
      isClicked: on('isClicked', 'click', `When ${quote(name)} is clicked`),
      isHovered: on('isHovered', 'mouseover', `When the mouse moves over ${quote(name)}`, fromOutside),
      isNoLongerHovered: on(
        'isNoLongerHovered',
        'mouseout',
        `When the mouse leaves ${quote(name)}`,
        fromOutside
      ),
      isTyped: on('isTyped', 'input', `When someone types in ${quote(name)}`, (details, field) => {
        details.text = valueOfField(field)
        return [details.text]
      }),
      // For a checkbox the choice is true or false. For other fields it is the chosen text.
      isChanged: on('isChanged', 'change', `When ${quote(name)} is changed`, (details, field) => {
        details.choice = field.type === 'checkbox' ? field.checked : valueOfField(field)
        return [details.choice]
      }),
      isSubmitted(...actions) {
        done()
        const start = `When the form ${quote(name)} is sent, ${useActions('isSubmitted', actions)}`
        const sentence = addSentence(`${start}. Then empty the form.`)
        const test = withOnlyIf(`when(${codeOf(name)}).isSubmitted(...)`, (condition) => {
          sentence.text = `${start} and empty the form, only if ${condition}.`
        })
        listen('submit', name, (details, form, event) => {
          event.preventDefault()
          // While the test is false, the form keeps what someone typed.
          if (!test.isOn()) return
          details.form = Object.fromEntries(new FormData(form))
          for (const field of form.elements) {
            if (field.name in details.form && isNumberField(field)) {
              details.form[field.name] = valueOfField(field)
            }
          }
          runActions(actions, details, [details.form, details.item])
          form.reset()
        })
        return test.words
      },
    }
  }

  // ---- whenKey ----

  // Short names for keys. Other keys use the name on the key, such as "Enter" or "a".
  const keyNames = {
    space: ' ',
    esc: 'escape',
    left: 'arrowleft',
    right: 'arrowright',
    up: 'arrowup',
    down: 'arrowdown',
  }

  function whenKey(key) {
    if (typeof key !== 'string' || key === '') {
      throw problem(
        `"whenKey" needs the name of a key, like whenKey("Enter") or whenKey("a"), but I got ${describeType(key)}.`
      )
    }
    const done = begin(`whenKey(${quote(key)})`, '.isPressed(...)')
    return {
      isPressed(...actions) {
        done()
        const sentence = addSentence(
          `When the key ${quote(key)} is pressed, ${useActions('isPressed', actions)}.`
        )
        const test = withOnlyIf(`whenKey(${quote(key)}).isPressed(...)`, onlyIfSayer(sentence))
        const wanted = keyNames[key.toLowerCase()] || key.toLowerCase()
        const line = currentLine
        document.addEventListener('keydown', (event) => {
          if (event.key.toLowerCase() !== wanted) return
          // Someone who types in a field means the letters, not a command. Escape still works.
          const isInField =
            event.target.matches && event.target.matches('input, textarea, select, [contenteditable]')
          if (isInField && wanted !== 'escape') return
          if (test.isOn()) inLine(line, () => runActions(actions, {}, []))
        })
        return test.words
      },
    }
  }

  // ---- choose ----

  // One button out of a group sets the value. The chosen button gets the class "chosen".
  function choose(name) {
    const remembered = the(name)
    const code = `choose(${codeOf(name)})`
    const done = begin(code, '.from(...)')
    return {
      from(...options) {
        done()
        if (options.length === 0) {
          throw problem('"from" needs the names of the buttons, like choose("tab").from("Home", "Prices").')
        }
        options.forEach(needsOnPage)
        for (const option of options) {
          listen('click', option, () => remembered.set(option))
          keepUpToDate(() => {
            const isChosen = remembered.value === option
            for (const element of named(option)) element.classList.toggle('chosen', isChosen)
          })
        }
        addSentence(
          `Let someone choose ${name} with the buttons ${listOf(options.map(quote))}. ` +
            'Mark the chosen button as "chosen".'
        )
      },
    }
  }

  // ---- every ----

  function every(amount) {
    if (typeof amount !== 'number' || !(amount > 0)) {
      throw problem(
        `"every" needs a number of seconds, like every(1).second(...), but I got ${describeType(amount)}.`
      )
    }
    const code = `every(${amount})`
    const done = begin(code, '.seconds(...)')
    const start = (...actions) => {
      done()
      const time = amount === 1 ? 'second' : `${amount} seconds`
      const sentence = addSentence(`Every ${time}, ${useActions('seconds', actions)}.`)
      let isOn = true
      const line = currentLine
      setInterval(() => {
        if (isOn) inLine(line, () => runActions(actions, {}, []))
      }, amount * 1000)
      return {
        onlyIf: (test) =>
          onlyIf(
            test,
            (isTrue) => {
              isOn = isTrue
            },
            `${code}.seconds(...)`,
            onlyIfSayer(sentence)
          ),
      }
    }
    return { second: start, seconds: start }
  }

  // ---- showEach ----

  // The item that belongs to each row element.
  const rowItems = new WeakMap()

  function findRow(element) {
    for (let current = element; current; current = current.parentElement) {
      if (rowItems.has(current)) return current
    }
    return null
  }

  function showEach(source) {
    const isFunction = typeof source === 'function'
    if (!isFunction) the(source) // throws now if the name is wrong
    const readItems = () => {
      const items = isFunction ? source() : the(source).value
      if (Array.isArray(items)) return items
      throw problem(
        `"showEach" needs a list, but I got ${describeType(items)}. ` +
          'Start a list like this: remember("todos").asList()'
      )
    }
    const done = begin(`showEach(${codeOf(source)})`, '.in(...)')
    const what = isFunction ? 'a list from a function' : sayValue(the(source))

    const showIn = (read, describe, filter, shared) => (name) => {
      done()
      const container = findAll(name)[0]
      const template = shared ? shared.template : container.querySelector(':scope > template')
      if (template && template.content.children.length !== 1) {
        throw problem(
          `The <template> in "${name}" must have one element around the whole row, ` +
            `but it has ${template.content.children.length}.`
        )
      }
      addSentence(
        `Show each item of ${what}${filter}${shared ? ` as ${quote(shared.name)}` : ''} in ${quote(name)}` +
          (describe ? ', described by a function.' : '.')
      )
      const list = { name, container, template, describe, source: isFunction ? null : the(source) }
      let rows = []
      keepUpToDate(() => {
        rows = updateRows(list, rows, read())
      })
    }

    const words = (read, filter) => ({
      in: showIn(read, null, filter),
      // as("product-card") uses the <template> with that id. So lists can share one.
      as(describe) {
        if (typeof describe === 'string') {
          const template = document.getElementById(describe)
          if (!template || template.tagName !== 'TEMPLATE') {
            throw problem(
              `"as" needs the id of a <template>, but I can't find <template id="${describe}"> on this page.`
            )
          }
          return { in: showIn(read, null, filter, { name: describe, template }) }
        }
        if (typeof describe !== 'function') {
          throw problem(
            `"as" needs the id of a <template> or a function, but I got ${describeType(describe)}.`
          )
        }
        return { in: showIn(read, describe, filter) }
      },
      // Keeps the items with this text in them. Capital letters do not matter.
      thatContain(wanted) {
        const readFiltered = () => {
          const text = String(readPart(wanted)).toLowerCase()
          return read().filter((item) => textOfItem(item).toLowerCase().includes(text))
        }
        return words(readFiltered, `${filter} that contains ${sayValue(wanted)}`)
      },
      // Keeps the items that pass a test on one named part: where("done").is(true)
      where(part) {
        return partTests(part, `showEach(${codeOf(source)})`, (matches, text) =>
          words(() => read().filter(matches), `${filter} where ${text}`)
        )
      },
      // Orders the items by one named part, from low to high or from A to Z.
      sortedBy(part) {
        const readSorted = () =>
          [...read()].sort((a, b) => compare(isText(a) ? a : a[part], isText(b) ? b : b[part]))
        return words(readSorted, `${filter}, sorted by ${part},`)
      },
      // Orders a list of texts or numbers.
      sorted() {
        return words(() => [...read()].sort(compare), `${filter}, sorted,`)
      },
      reversed() {
        return words(() => [...read()].reverse(), `${filter}, in reverse order,`)
      },
    })
    return words(readItems, '')
  }

  // Orders two values: numbers by size, texts by the alphabet.
  function compare(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a - b
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  }

  function textOfItem(item) {
    return isText(item) ? String(item) : Object.values(item).join(' ')
  }

  function updateRows(list, oldRows, items) {
    const { container, template } = list
    // Keep the row of each item that is still in the list. The same item can
    // be in the list twice, so keep a line of old rows per item.
    const oldRowsByItem = new Map()
    for (const row of oldRows) {
      if (!oldRowsByItem.has(row.item)) oldRowsByItem.set(row.item, [])
      oldRowsByItem.get(row.item).push(row)
    }

    const rows = items.map((item) => {
      // An item that `change` made takes over the row of the item it replaced.
      const kept = oldRowsByItem.get(item) || oldRowsByItem.get(previousVersions.get(item))
      const row = (kept && kept.shift()) || createRow(template, item)
      if (row.item !== item) {
        row.item = item
        rowItems.set(row.element, item)
      }
      fillRow(list, row.element, item)
      for (const mark of rowMarks.value) {
        if (mark.list === list.source) row.element.classList.toggle(mark.className, mark.matches(item))
      }
      return row
    })

    for (const unused of oldRowsByItem.values()) {
      for (const row of unused) row.element.remove()
    }

    // Put the rows in order. A row that is already in the right place does not move.
    // A template that the lists share lies outside the container.
    let previous = template && template.parentNode === container ? template : null
    for (const row of rows) {
      const expected = previous ? previous.nextSibling : container.firstChild
      if (row.element !== expected) container.insertBefore(row.element, expected)
      previous = row.element
    }
    return rows
  }

  function createRow(template, item) {
    const element = template
      ? template.content.firstElementChild.cloneNode(true)
      : document.createElement('li')
    rowItems.set(element, item)
    return { item, element }
  }

  function needsTemplate(list) {
    if (list.template) return
    throw problem(
      `The items in "${list.name}" have named parts, so "${list.name}" needs a <template> with the HTML of one row.`
    )
  }

  function fillRow(list, element, item) {
    if (list.describe) return fillAsDescribed(list, element, list.describe(item))

    // A text item fills the whole row.
    if (isText(item)) {
      if (list.template) {
        throw problem(
          `"${list.name}" has a <template>, so each item needs named parts. ` +
            'Add the whole form to the list: add(theForm).to(...)'
        )
      }
      writtenByPlain.add(element)
      return setText(element, item)
    }

    // An item with named parts: each part goes in the element with that class.
    needsTemplate(list)
    let filled = 0
    for (const [part, text] of Object.entries(item)) {
      for (const target of [element, ...element.querySelectorAll('*')]) {
        if (!target.classList.contains(part)) continue
        setContent(target, text)
        filled++
      }
    }
    if (filled === 0) {
      const parts = Object.keys(item).map(quote).join(', ')
      throw problem(
        `The <template> in "${list.name}" has no place for the item. ` +
          `Give an element one of these classes: ${parts}.`
      )
    }
  }

  // `description` is text for the whole row, or an object that says which text goes where.
  function fillAsDescribed(list, element, description) {
    if (isText(description)) {
      if (list.template) {
        throw problem(
          `"${list.name}" has a <template>, so "as" must say which text goes where, ` +
            "like this: { '.task': todo.task }."
        )
      }
      writtenByPlain.add(element)
      return setText(element, description)
    }
    needsTemplate(list)
    for (const [name, text] of Object.entries(description)) {
      const target = element.matches(name) ? element : element.querySelector(name)
      if (!target) {
        throw problem(
          missingMessage(name, [list.template.content], `in the <template> of "${list.name}"`)
        )
      }
      setContent(target, text)
    }
  }

  // ---- use ----

  // A value on a tag is always text. "3" becomes a number, "true" becomes true.
  function fromText(text) {
    if (text === 'true' || text === 'false') return text === 'true'
    return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : text
  }

  // Fills each tag with this name from the <template> with the same id:
  // <product-card name="Coffee" price="3"></product-card>
  function use(name) {
    const template = typeof name === 'string' && name !== '' ? document.getElementById(name) : null
    if (!template || template.tagName !== 'TEMPLATE') {
      throw problem(
        typeof name === 'string'
          ? `"use" needs the id of a <template>, but I can't find <template id="${name}"> on this page.`
          : `"use" needs the id of a <template>, like use("product-card"), but I got ${describeType(name)}.`
      )
    }
    if (!name.includes('-')) {
      throw problem(
        `A tag of your own needs a "-" in its name, so the browser knows that it is yours. ` +
          `Use a name such as "${name}-card" in place of "${name}".`
      )
    }
    if (template.content.children.length !== 1) {
      throw problem(
        `The <template> "${name}" must have one element around the whole part, ` +
          `but it has ${template.content.children.length}.`
      )
    }
    addSentence(`Use the template ${quote(name)} for each <${name}> on the page.`)

    const list = { name, template }
    const filled = new WeakSet()
    // These say something about the tag itself, not about what is in it.
    const ownAttributes = ['id', 'class', 'style', 'hidden']
    keepUpToDate(() => {
      // Also fill the tags that appear later, such as a tag inside another template.
      pageAdditions.value
      for (const tag of document.getElementsByTagName(name)) {
        if (filled.has(tag)) continue
        filled.add(tag)
        if (tag.parentElement && tag.parentElement.closest(name)) {
          throw problem(`The <template> "${name}" holds a <${name}> itself. That would never end.`)
        }
        const element = template.content.firstElementChild.cloneNode(true)
        // The tag itself takes no room. The page lays out what is in it.
        if (!tag.style.display) tag.style.display = 'contents'
        tag.append(element)

        // Each value on the tag becomes a named part of the item.
        const typed = {}
        for (const { name: part, value } of tag.attributes) {
          if (!ownAttributes.includes(part)) typed[part] = fromText(value)
        }
        // <product-card from="product"> follows the remembered item with that name.
        // The values that are typed on the tag stay, next to the parts of that item.
        const source = tag.getAttribute('from')
        if (source !== null) {
          const remembered = the(source)
          delete typed.from
          keepUpToDate(() => {
            const loaded = remembered.value
            // Until the item is there, for example while it loads, the card stays hidden.
            const isItem = !isText(loaded) && !Array.isArray(loaded)
            element.style.display = isItem ? '' : 'none'
            if (!isItem) return
            const item = { ...typed, ...loaded }
            fillRow(list, element, item)
            rowItems.set(tag, item)
          })
          continue
        }
        if (Object.keys(typed).length > 0) fillRow(list, element, typed)
        rowItems.set(tag, typed)
      }
    })
  }

  // ---- The words ----

  const words = {
    remember,
    the,
    countOf,
    total,
    when,
    whenKey,
    choose,
    every,
    after,
    show,
    showEach,
    mark,
    markEach,
    fillEach,
    pages,
    use,
    increase,
    decrease,
    set,
    add,
    remove,
    empty,
    change,
    each: eachItem,
    theItem,
    theText,
    theChoice,
    theForm,
    theField,
  }

  // Wraps a word, so Plain knows the text of the line while the word runs.
  // The words that follow in the same line get the same wrap.
  function withLine(code, word) {
    return (...values) => {
      const line = `${code}(${values.map(codeOf).join(', ')})`
      return inLine(line, () => {
        const result = word(...values)
        const isNextWords =
          result !== null &&
          typeof result === 'object' &&
          Object.getPrototypeOf(result) === Object.prototype &&
          !rememberedValues.has(result) &&
          !formFields.has(result)
        if (!isNextWords) return result
        const next = {}
        for (const [name, value] of Object.entries(result)) {
          next[name] = typeof value === 'function' ? withLine(`${line}.${name}`, value) : value
        }
        return next
      })
    }
  }

  for (const [name, word] of Object.entries(words)) {
    if (typeof word === 'function') words[name] = withLine(name, word)
  }

  // Each word is a global name, so a line can start with it.
  const namesBefore = {}
  for (const [name, word] of Object.entries(words)) {
    namesBefore[name] = Object.getOwnPropertyDescriptor(window, name)
    window[name] = word
  }

  window.Plain = {
    ...words,
    // The code of the page, read back as English sentences.
    explain: () => sentences.map((sentence) => sentence.text),
    // For a finished site: visitors do not see Plain's problems on the page.
    hideProblems() {
      problemsAreHidden = true
      hideProblemBox()
    },
    // For a page where another script needs a name such as `set` or `add`.
    // Gives the names back. Use the words as Plain.set, Plain.add and so on.
    withoutGlobalNames() {
      for (const name of Object.keys(words)) {
        if (namesBefore[name]) Object.defineProperty(window, name, namesBefore[name])
        else delete window[name]
      }
      return window.Plain
    },
  }
})()
