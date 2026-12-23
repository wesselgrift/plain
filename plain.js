// Plain: make web pages interactive with code that reads like English.
(function () {
  'use strict'

  // ---- Problems ----

  // Plain shows its problems on the page, because a beginner does not know the console.
  let problemsAreHidden = false
  let problemBox = null
  const shownProblems = new Set()

  // Two messages with the same `subject` are about the same problem. Only the first shows.
  function showOnPage(message, subject = message) {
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
        </style>
        <div class="box" role="alert">
          <div class="top">Plain found a problem <button>Close</button></div>
        </div>
      `
      problemBox.querySelector('button').addEventListener('click', hideProblemBox)
      document.body.append(host)
    }
    const line = document.createElement('p')
    line.textContent = message
    problemBox.querySelector('.box').append(line)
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
    showOnPage(message, subject)
  }

  window.addEventListener('error', (event) => {
    if (event.error && event.error.fromPlain) showOnPage(event.error.message, event.error.subject)
  })

  // ---- Tracking changes ----

  // The function that runs right now and must run again when a value it reads changes.
  let activeWatcher = null

  function keepUpToDate(run) {
    const watcher = {
      reads: new Set(),
      run() {
        // Drop the old records, so only the values read in this run count.
        for (const watchers of watcher.reads) watchers.delete(watcher)
        watcher.reads.clear()
        const previous = activeWatcher
        activeWatcher = watcher
        try {
          run()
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

  function addCondition(sentence, condition) {
    sentence.text = `${sentence.text.slice(0, -1)} only if ${condition}.`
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
      for (const code of unusedActions.values()) {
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
    return descriptions.has(value) && valuesByName.get(descriptions.get(value)) === value
      ? `the(${quote(descriptions.get(value))})`
      : '...'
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
  // What each value or event word is called in a sentence.
  const descriptions = new WeakMap()

  // Cuts long tails such as 0.30000000000000004.
  const tidy = (number) => Math.round(number * 100) / 100

  function toNumber(value, word, what) {
    if (typeof value === 'number') return value
    if (typeof value === 'string' && !Number.isNaN(Number(value))) return Number(value)
    throw problem(
      `I can't use "${word}" here, because ${what} is ${describeType(value)}, not a number.`
    )
  }

  // Adds the math words to a value. Each gives a new value that stays up to date.
  function addMath(value) {
    const math = (word, calculate) => (other) =>
      workedOut(
        () =>
          tidy(
            calculate(
              toNumber(value.value, word, sayValue(value)),
              toNumber(readPart(other), word, sayValue(other))
            )
          ),
        `${sayValue(value)} ${word === 'dividedBy' ? 'divided by' : word} ${sayValue(other)}`
      )
    value.plus = math('plus', (a, b) => a + b)
    value.minus = math('minus', (a, b) => a - b)
    value.times = math('times', (a, b) => a * b)
    value.dividedBy = math('dividedBy', (a, b) => a / b)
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
      increase() {
        needs('increase', isNumber, 'numbers')
        remembered.set(value + 1)
      },
      decrease() {
        needs('decrease', isNumber, 'numbers')
        remembered.set(value - 1)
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
        remembered.set(copy)
      },
    }
    rememberedValues.add(remembered)
    descriptions.set(remembered, description)
    addMath(remembered)
    return remembered
  }

  // A value that Plain works out from remembered values, such as the size of a list.
  function workedOut(read, description) {
    const result = {
      get value() {
        return read()
      },
    }
    rememberedValues.add(result)
    descriptions.set(result, description)
    addMath(result)
    return result
  }

  function remember(name) {
    if (typeof name !== 'string') {
      throw problem(
        `"remember" needs a name, like remember("count").startsAs(0), but I got ${describeType(name)}.`
      )
    }
    const done = begin(`remember(${quote(name)})`, '.startsAs(...) or .asList()')

    const start = (value) => {
      done()
      if (valuesByName.has(name)) {
        throw problem(
          `I already remember "${name}". Use another name, or change it with set("${name}").to(...).`
        )
      }
      const remembered = makeValue(value, name)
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

  function countOf(name) {
    const remembered = the(name)
    return workedOut(
      () => sizeOf(remembered.value, 'countOf'),
      `the number of ${sayValue(remembered)}`
    )
  }

  function total(part) {
    const done = begin(`total(${codeOf(part)})`, '.of(...)')
    return {
      of(name) {
        done()
        const remembered = the(name)
        return workedOut(() => {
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
          return tidy(sum)
        }, `the total ${part} of ${sayValue(remembered)}`)
      },
    }
  }

  // ---- Actions ----

  // An action is a function that runs later, for example on a click.
  // Plain's own actions are in this map, with how they read in a sentence.
  const plainActions = new WeakMap()

  function action(run, text, code) {
    plainActions.set(run, text)
    unusedActions.set(run, code)
    planCheck()
    return run
  }

  // Words that stand for a detail of the event.
  const theItem = {}
  const theText = {}
  const theForm = {}
  descriptions.set(theItem, 'the item of that row')
  descriptions.set(theText, 'the typed text')
  descriptions.set(theForm, 'the form')
  const formFields = new WeakSet()

  function theField(name) {
    const field = { name }
    formFields.add(field)
    descriptions.set(field, `the field ${quote(name)}`)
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
        return action(
          (details) => remembered.remove(resolve(value, details)),
          `remove ${sayValue(value)} from ${sayValue(remembered)}`,
          `${code}.from(${codeOf(name)})`
        )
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
    for (const each of actions) unusedActions.delete(each)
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

  function textOf(element) {
    if (element.matches('input[type=submit], input[type=button]')) return element.value
    return element.textContent.trim()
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
      textOf(element) === name &&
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
      if (isButton(element) && textOf(element) === name) return element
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
        if (isButton(element) && textOf(element)) names.push(textOf(element))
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

  // ---- show ----

  function readPart(part) {
    if (typeof part === 'function') return part()
    if (rememberedValues.has(part)) return part.value
    return part
  }

  // Calls `apply` with true or false, now and each time the answer changes.
  // `say` gets the test in words, to finish the sentence of the line.
  function onlyIf(test, apply, code, say) {
    const applyIf = (isTrue, condition) => {
      say(condition)
      keepUpToDate(() => apply(!!isTrue()))
    }
    if (typeof test === 'function') return applyIf(test, 'a function says yes')

    const remembered = the(test)
    const done = begin(
      `${code}.onlyIf(${codeOf(test)})`,
      'a test such as .is(...), .isMoreThan(...) or .isEmpty()'
    )
    const word = (isTrue, condition) => {
      done()
      applyIf(isTrue, `${sayValue(remembered)} ${condition}`)
    }
    return {
      is: (value) => word(() => remembered.value === readPart(value), `is ${sayValue(value)}`),
      isNot: (value) => word(() => remembered.value !== readPart(value), `is not ${sayValue(value)}`),
      isMoreThan: (value) =>
        word(() => remembered.value > readPart(value), `is more than ${sayValue(value)}`),
      isLessThan: (value) =>
        word(() => remembered.value < readPart(value), `is less than ${sayValue(value)}`),
      isEmpty: () => word(() => sizeOf(remembered.value, 'isEmpty') === 0, 'is empty'),
      isNotEmpty: () => word(() => sizeOf(remembered.value, 'isNotEmpty') > 0, 'is not empty'),
    }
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
        return onlyIf(
          test,
          (isTrue) => {
            for (const element of named(name)) element.style.display = isTrue ? '' : 'none'
          },
          code,
          (condition) => addSentence(`Show ${quote(name)} only if ${condition}.`)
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
              (condition) => addCondition(sentence, condition)
            ),
        }
      },
    }
  }

  // ---- when ----

  // One list of { name, handle } per event type, with one listener on document.
  // So `when` also works for elements that appear later.
  const listeners = {}

  function listen(eventType, name, handle) {
    if (!listeners[eventType]) {
      const registered = (listeners[eventType] = [])
      document.addEventListener(eventType, (event) => {
        for (const { name, handle } of registered) {
          const element = findNamed(event.target, name)
          if (!element) continue
          const row = findRow(element)
          handle({ hasItem: !!row, item: row && rowItems.get(row) }, element, event)
        }
      })
    }
    listeners[eventType].push({ name, handle })
  }

  function warnIfMissing(name) {
    if (search(document, name).length > 0 || isInTemplate(name)) return
    warn(missingOnPage(name) + ' I keep listening, because it may appear later.', `missing ${name}`)
  }

  function when(name) {
    needsName(name)
    const done = begin(`when(${codeOf(name)})`, '.isClicked(...), .isSubmitted(...) or .isTyped(...)')
    // While the page loads, the element may come after the script. Check when the page is ready.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => warnIfMissing(name))
    } else {
      warnIfMissing(name)
    }
    return {
      isClicked(...actions) {
        done()
        addSentence(`When ${quote(name)} is clicked, ${useActions('isClicked', actions)}.`)
        listen('click', name, (details) => runActions(actions, details, [details.item]))
      },
      isSubmitted(...actions) {
        done()
        addSentence(
          `When the form ${quote(name)} is sent, ${useActions('isSubmitted', actions)}. Then empty the form.`
        )
        listen('submit', name, (details, form, event) => {
          event.preventDefault()
          details.form = Object.fromEntries(new FormData(form))
          runActions(actions, details, [details.form, details.item])
          form.reset()
        })
      },
      isTyped(...actions) {
        done()
        addSentence(`When someone types in ${quote(name)}, ${useActions('isTyped', actions)}.`)
        listen('input', name, (details, field) => {
          details.text = field.value
          runActions(actions, details, [details.text, details.item])
        })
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
      setInterval(() => {
        if (isOn) runActions(actions, {}, [])
      }, amount * 1000)
      return {
        onlyIf: (test) =>
          onlyIf(
            test,
            (isTrue) => {
              isOn = isTrue
            },
            `${code}.seconds(...)`,
            (condition) => addCondition(sentence, condition)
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

    const showIn = (read, describe, filter) => (name) => {
      done()
      const container = findAll(name)[0]
      const template = container.querySelector(':scope > template')
      if (template && template.content.children.length !== 1) {
        throw problem(
          `The <template> in "${name}" must have one element around the whole row, ` +
            `but it has ${template.content.children.length}.`
        )
      }
      addSentence(
        `Show each item of ${what}${filter} in ${quote(name)}` +
          (describe ? ', described by a function.' : '.')
      )
      const list = { name, container, template, describe }
      let rows = []
      keepUpToDate(() => {
        rows = updateRows(list, rows, read())
      })
    }

    const words = (read, filter) => ({
      in: showIn(read, null, filter),
      as(describe) {
        if (typeof describe !== 'function') {
          throw problem(`"as" needs a function, but I got ${describeType(describe)}.`)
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
    })
    return words(readItems, '')
  }

  const isText = (value) => value === null || typeof value !== 'object'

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
      const kept = oldRowsByItem.get(item)
      const row = (kept && kept.shift()) || createRow(template, item)
      fillRow(list, row.element, item)
      return row
    })

    for (const unused of oldRowsByItem.values()) {
      for (const row of unused) row.element.remove()
    }

    // Put the rows in order. A row that is already in the right place does not move.
    let previous = template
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
      return setText(element, item)
    }

    // An item with named parts: each part goes in the element with that class.
    needsTemplate(list)
    let filled = 0
    for (const [part, text] of Object.entries(item)) {
      for (const target of [element, ...element.querySelectorAll('*')]) {
        if (!target.classList.contains(part)) continue
        setText(target, text)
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
      setText(target, text)
    }
  }

  // ---- The words ----

  const words = {
    remember,
    the,
    countOf,
    total,
    when,
    choose,
    every,
    show,
    showEach,
    mark,
    increase,
    decrease,
    set,
    add,
    remove,
    theItem,
    theText,
    theForm,
    theField,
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
