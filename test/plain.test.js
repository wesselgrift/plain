const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { JSDOM } = require('jsdom')

const source = fs.readFileSync(path.join(__dirname, '..', 'plain.js'), 'utf8')

// Builds a page with this HTML in the body and loads Plain into it.
function page(body = '') {
  const { window } = new JSDOM(`<!doctype html><body>${body}</body>`, {
    url: 'http://localhost/', // a real address, so the page can save data
    runScripts: 'outside-only',
  })
  window.eval(source)
  return window
}

// Runs Plain code on the page, as a script tag does.
const run = (window, code) => window.eval(code)

function click(window, selector) {
  window.document.querySelector(selector).click()
}

function type(window, selector, text) {
  const field = window.document.querySelector(selector)
  field.value = text
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}

function submit(window, selector) {
  const event = new window.Event('submit', { bubbles: true, cancelable: true })
  window.document.querySelector(selector).dispatchEvent(event)
  return event
}

// Waits a moment, so Plain can react to the page and check the lines.
const later = (window, milliseconds = 5) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds))

// The text of the box that Plain shows its problems in.
function problemBoxText(window) {
  const host = [...window.document.body.children].find((element) => element.shadowRoot)
  return host ? host.shadowRoot.querySelector('.box').textContent : ''
}

const text = (window, selector) => window.document.querySelector(selector).textContent

const texts = (window, selector) =>
  [...window.document.querySelectorAll(selector)].map((element) => element.textContent)

const isShown = (window, selector) => window.document.querySelector(selector).style.display !== 'none'

// Collects the errors from event listeners. They go to the page, not to the code that sent the event.
function pageErrors(window) {
  const errors = []
  window.addEventListener('error', (event) => {
    errors.push(event.message)
    event.preventDefault()
  })
  return errors
}

// Collects the warnings that Plain logs on this page.
function warnings(window) {
  const messages = []
  window.console.warn = (message) => messages.push(message)
  return messages
}

// ---- The two demos ----

test('the counter works', () => {
  const window = page('<p id="total"></p><button>Add one</button><button>Reset</button>')
  run(window, `
    remember('count').startsAs(0)

    when('Add one').isClicked(increase('count'))
    when('Reset').isClicked(set('count').to(0))

    show('Total: ', the('count')).in('total')
    show('Reset').onlyIf('count').isMoreThan(0)
  `)
  const [addButton, resetButton] = window.document.querySelectorAll('button')
  assert.equal(text(window, '#total'), 'Total: 0')
  assert.equal(resetButton.style.display, 'none')

  addButton.click()
  addButton.click()
  assert.equal(text(window, '#total'), 'Total: 2')
  assert.equal(resetButton.style.display, '')

  resetButton.click()
  assert.equal(text(window, '#total'), 'Total: 0')
  assert.equal(resetButton.style.display, 'none')
})

const todoPage = () => page(`
  <form id="todo-form"><input name="task"></form>
  <ul id="todo-list">
    <template>
      <li><span class="task"></span> <button>Remove</button></li>
    </template>
  </ul>
  <p>Nothing to do.</p>
`)

test('the todo list works', () => {
  const window = todoPage()
  const messages = warnings(window)
  run(window, `
    remember('todos').startsAs([])

    when('todo-form').isSubmitted(add(theForm).to('todos'))
    showEach('todos').in('todo-list')
    when('Remove').isClicked(remove(theItem).from('todos'))

    show('Nothing to do.').onlyIf('todos').isEmpty()
  `)
  assert.deepEqual(messages, [])
  assert.equal(isShown(window, 'p'), true)

  const field = window.document.querySelector('[name=task]')
  for (const task of ['Milk', 'Bread', 'Eggs']) {
    field.value = task
    const event = submit(window, '#todo-form')
    assert.equal(event.defaultPrevented, true)
    assert.equal(field.value, '', 'the form is empty after each submit')
  }
  assert.deepEqual(texts(window, '.task'), ['Milk', 'Bread', 'Eggs'])
  assert.equal(isShown(window, 'p'), false)

  window.document.querySelectorAll('li button')[1].click()
  assert.deepEqual(texts(window, '.task'), ['Milk', 'Eggs'])
})

// ---- remember and the actions ----

test('increase, decrease and set change a remembered value', () => {
  const window = page('<button>Up</button><button>Down</button><button>Ten</button>')
  run(window, `
    remember('count').startsAs(5)
    when('Up').isClicked(increase('count'))
    when('Down').isClicked(decrease('count'))
    when('Ten').isClicked(set('count').to(10))
  `)
  const [up, down, ten] = window.document.querySelectorAll('button')
  up.click()
  up.click()
  down.click()
  assert.equal(window.the('count').value, 6)
  ten.click()
  assert.equal(window.the('count').value, 10)
})

test('set can copy another remembered value', () => {
  const window = page('<button>Save</button>')
  run(window, `
    remember('count').startsAs(3)
    remember('saved').startsAs(0)
    when('Save').isClicked(set('saved').to(the('count')), increase('count'))
  `)
  click(window, 'button')
  assert.equal(window.the('saved').value, 3)
  assert.equal(window.the('count').value, 4, 'the second action also runs')
})

test('theField adds the text of one field', () => {
  const window = page('<form id="f"><input name="task" value="Milk"></form><ul id="list"></ul>')
  run(window, `
    remember('todos').startsAs([])
    when('f').isSubmitted(add(theField('task')).to('todos'))
    showEach('todos').in('list')
  `)
  submit(window, '#f')
  assert.deepEqual(texts(window, '#list > li'), ['Milk'])
})

test('theText is the text that was typed', () => {
  const window = page('<input id="name-field"><p id="greeting"></p>')
  run(window, `
    remember('name').startsAs('')
    when('name-field').isTyped(set('name').to(theText))
    show('Hello ', the('name')).in('greeting')
  `)
  type(window, '#name-field', 'Ann')
  assert.equal(text(window, '#greeting'), 'Hello Ann')
})

test('an action can also be a function', () => {
  const window = page(`
    <button id="b">Go</button><input id="field"><form id="f"><input name="task" value="Milk"></form>
  `)
  const received = []
  window.when('b').isClicked(() => received.push('clicked'))
  window.when('field').isTyped((typed) => received.push(typed))
  window.when('f').isSubmitted((form) => received.push(form.task))
  click(window, '#b')
  type(window, '#field', 'hi')
  submit(window, '#f')
  assert.deepEqual(received, ['clicked', 'hi', 'Milk'])
})

// ---- Finding elements ----

test('an element can be named by id, class, text or CSS selector', () => {
  const window = page(`
    <p id="by-id"></p><p class="by-class"></p><p class="by-class"></p>
    <div><span>By text</span></div><section><em></em></section>
  `)
  window.show('x').in('by-id')
  window.show('x').in('by-class')
  window.show('x').in('By text')
  window.show('x').in('section em')
  window.show('y').in('#by-id')
  assert.equal(text(window, '#by-id'), 'y')
  assert.deepEqual(texts(window, '.by-class'), ['x', 'x'])
  assert.equal(window.document.querySelector('div').innerHTML, '<span>x</span>')
  assert.equal(text(window, 'em'), 'x')
})

test('isClicked works for a click on something inside the element', () => {
  const window = page('<button><span id="inner">Go</span></button>')
  let clicks = 0
  window.when('Go').isClicked(() => clicks++)
  click(window, '#inner')
  assert.equal(clicks, 1)
})

test('a click on other text with the name of a button does nothing', () => {
  const window = page('<p id="p">Remove</p><button>Remove</button>')
  let clicks = 0
  window.when('Remove').isClicked(() => clicks++)
  click(window, '#p')
  assert.equal(clicks, 0)
})

test('when works for elements that appear later', () => {
  const window = page()
  warnings(window)
  let clicks = 0
  window.when('Late').isClicked(() => clicks++)
  window.document.body.innerHTML = '<button>Late</button>'
  click(window, 'button')
  assert.equal(clicks, 1)
})

// ---- show ----

test('show puts text in an element once', () => {
  const window = page('<p id="a"></p>')
  window.show('Hello').in('a')
  assert.equal(text(window, '#a'), 'Hello')
})

test('show inserts content as text, never as HTML', () => {
  const window = page('<p id="a"></p>')
  window.show('<b>bold</b>').in('a')
  assert.equal(text(window, '#a'), '<b>bold</b>')
  assert.equal(window.document.querySelector('#a b'), null)
})

test('onlyIf understands each comparison', () => {
  const window = page(`
    <p id="is"></p><p id="is-not"></p><p id="more"></p><p id="less"></p>
    <p id="empty"></p><p id="not-empty"></p><p id="function"></p>
  `)
  run(window, `
    remember('count').startsAs(1)
    remember('name').startsAs('')
    show('is').onlyIf('count').is(1)
    show('is-not').onlyIf('count').isNot(1)
    show('more').onlyIf('count').isMoreThan(1)
    show('less').onlyIf('count').isLessThan(1)
    show('empty').onlyIf('name').isEmpty()
    show('not-empty').onlyIf('name').isNotEmpty()
    show('function').onlyIf(() => the('count').value === 2 && the('name').value === 'Ann')
  `)
  const shown = () =>
    ['is', 'is-not', 'more', 'less', 'empty', 'not-empty', 'function'].filter((id) => isShown(window, `#${id}`))
  assert.deepEqual(shown(), ['is', 'empty'])
  window.the('count').set(2)
  window.the('name').set('Ann')
  assert.deepEqual(shown(), ['is-not', 'more', 'not-empty', 'function'])
  window.the('count').set(0)
  assert.deepEqual(shown(), ['is-not', 'less', 'not-empty'])
})

// ---- Tracking changes ----

test('only functions that read a changed value run again', () => {
  const window = page('<p id="a"></p><p id="b"></p>')
  window.remember('first').startsAs(1)
  window.remember('second').startsAs(10)
  const first = window.the('first')
  const second = window.the('second')
  let firstRuns = 0
  let secondRuns = 0
  window.show(() => { firstRuns++; return first.value }).in('a')
  window.show(() => { secondRuns++; return second.value }).in('b')
  assert.deepEqual([firstRuns, secondRuns], [1, 1])

  first.increase()
  assert.deepEqual([firstRuns, secondRuns], [2, 1])
  second.set(20)
  assert.deepEqual([firstRuns, secondRuns], [2, 2])
  second.set(20) // the same value again
  assert.deepEqual([firstRuns, secondRuns], [2, 2])
})

test('old records are dropped before each run', () => {
  const window = page('<p id="a"></p>')
  window.remember('useFirst').startsAs(true)
  window.remember('first').startsAs('first')
  window.remember('second').startsAs('second')
  const { the } = window
  let runs = 0
  window.show(() => { runs++; return the('useFirst').value ? the('first').value : the('second').value }).in('a')

  the('useFirst').set(false)
  assert.equal(runs, 2)
  the('first').set('changed') // not read in the last run
  assert.equal(runs, 2)
  the('second').set('changed')
  assert.equal(runs, 3)
})

test('changing .value directly does not update the page', () => {
  const window = page('<p id="a"></p>')
  window.remember('list').startsAs(['a'])
  window.show(() => window.the('list').value.length).in('a')
  window.the('list').value.push('b')
  assert.equal(text(window, '#a'), '1')
})

test('change replaces an item with an updated copy', () => {
  const window = todoPage()
  const milk = { task: 'Milk' }
  window.remember('todos').startsAs([milk, { task: 'Bread' }])
  window.showEach('todos').in('todo-list')
  window.the('todos').change(milk, { task: 'Oat milk' })
  assert.deepEqual(texts(window, '.task'), ['Oat milk', 'Bread'])
  assert.equal(milk.task, 'Milk')
})

// ---- showEach ----

test('showEach shows one <li> per text item', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('names').startsAs(['Ann', 'Bob'])
  window.showEach('names').in('list')
  assert.deepEqual(texts(window, '#list > li'), ['Ann', 'Bob'])
  window.the('names').add('Cas')
  assert.deepEqual(texts(window, '#list > li'), ['Ann', 'Bob', 'Cas'])
})

test('showEach inserts row content as text, never as HTML', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('items').startsAs(['<b>x</b>'])
  window.showEach('items').in('list')
  assert.equal(window.document.querySelector('#list b'), null)
})

test('each named part of an item goes in the element with that class', () => {
  const window = page(`
    <ul id="list"><template><li><b class="name"></b> <i class="city"></i></li></template></ul>
  `)
  window.remember('people').startsAs([{ name: 'Ann', city: 'Oslo', age: 30 }])
  window.showEach('people').in('list')
  assert.equal(text(window, '.name'), 'Ann')
  assert.equal(text(window, '.city'), 'Oslo')
})

test('rows of unchanged items stay in place', () => {
  const window = page('<ul id="list"><template><li><span class="name"></span><input></li></template></ul>')
  const a = { name: 'a' }, b = { name: 'b' }, c = { name: 'c' }
  window.remember('list').startsAs([a, b, c])
  const list = window.the('list')
  window.showEach('list').in('list')

  const rows = () => [...window.document.querySelectorAll('#list > li')]
  const [rowA, rowB, rowC] = rows()
  const field = rowC.querySelector('input')
  field.value = 'typed text'
  field.focus()

  list.remove(b)
  list.add({ name: 'd' })
  list.set([{ name: 'first' }, ...list.value])

  const after = rows()
  assert.deepEqual(after.map((row) => row.querySelector('.name').textContent), ['first', 'a', 'c', 'd'])
  assert.equal(after[1], rowA)
  assert.equal(after[2], rowC)
  assert.equal(rowB.isConnected, false)
  assert.equal(field.value, 'typed text')
  assert.equal(window.document.activeElement, field)
})

test('rows move when the order of the items changes', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('letters').startsAs(['a', 'b', 'c'])
  window.showEach('letters').in('list')
  const [rowA, rowB, rowC] = window.document.querySelectorAll('li')
  window.the('letters').set(['c', 'a', 'b'])
  assert.deepEqual([...window.document.querySelectorAll('li')], [rowC, rowA, rowB])
})

test('the same item can be in a list twice', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('items').startsAs(['Milk', 'Milk', 'Bread'])
  const items = window.the('items')
  window.showEach('items').in('list')
  const [first, second, bread] = window.document.querySelectorAll('li')

  items.add('Milk')
  assert.deepEqual(texts(window, 'li'), ['Milk', 'Milk', 'Bread', 'Milk'])
  assert.deepEqual([...window.document.querySelectorAll('li')].slice(0, 3), [first, second, bread])

  items.remove('Milk')
  items.remove('Milk')
  assert.deepEqual(texts(window, 'li'), ['Bread', 'Milk'])
  assert.equal(window.document.querySelectorAll('li')[0], bread)
})

test('removing one of two equal rows removes one row', () => {
  const window = todoPage()
  run(window, `
    remember('todos').startsAs([])
    when('todo-form').isSubmitted(add(theForm).to('todos'))
    showEach('todos').in('todo-list')
    when('Remove').isClicked(remove(theItem).from('todos'))
  `)
  for (let i = 0; i < 2; i++) {
    window.document.querySelector('[name=task]').value = 'Milk'
    submit(window, '#todo-form')
  }
  window.document.querySelectorAll('li button')[1].click()
  assert.deepEqual(texts(window, '.task'), ['Milk'])
})

test('showEach with "as" uses a function to describe each row', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('names').startsAs(['Ann'])
  window.remember('greeting').startsAs('Hello')
  window.showEach('names').as((name) => `${window.the('greeting').value} ${name}`).in('list')
  const row = window.document.querySelector('li')
  window.the('greeting').set('Bye')
  assert.equal(row.textContent, 'Bye Ann')
  assert.equal(window.document.querySelector('li'), row)

  const todos = todoPage()
  todos.remember('todos').startsAs([{ title: 'Milk' }])
  todos.showEach('todos').as((todo) => ({ '.task': todo.title })).in('todo-list')
  assert.deepEqual(texts(todos, '.task'), ['Milk'])
})

test('showEach accepts a function, for a list made from other values', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('numbers').startsAs([1, 2, 3, 4])
  window.showEach(() => window.the('numbers').value.filter((n) => n % 2 === 0)).in('list')
  assert.deepEqual(texts(window, 'li'), ['2', '4'])
  window.the('numbers').add(6)
  assert.deepEqual(texts(window, 'li'), ['2', '4', '6'])
})

test('isTyped inside a row passes the text first and the item second', () => {
  const window = page('<ul id="list"><template><li class="name"><input class="note"></li></template></ul>')
  const item = { note: 'a' }
  window.remember('items').startsAs([item])
  window.showEach('items').as(() => ({})).in('list')
  let received
  window.when('note').isTyped((typed, rowItem) => { received = [typed, rowItem] })
  type(window, '.note', 'hi')
  assert.deepEqual(received, ['hi', item])
})

// ---- Errors ----

test('show throws when the element is missing, with the closest match', () => {
  const window = page('<button id="add-button">Add one</button><p class="total"></p>')
  assert.throws(() => window.show('x').in('add-buton'), {
    message: 'I can\'t find "add-buton" on this page. Did you mean "add-button"?',
  })
  assert.throws(() => window.show('#add-buton').onlyIf(() => true), /Did you mean "#add-button"\?/)
  assert.throws(() => window.show('Add on').onlyIf(() => true), /Did you mean "Add one"\?/)
  assert.throws(() => window.show('x').in('totl'), /Did you mean "total"\?/)
})

test('show throws without a suggestion when nothing is close', () => {
  const window = page('<p id="total"></p>')
  assert.throws(() => window.show('x').in('something-else'), {
    message: 'I can\'t find "something-else" on this page.',
  })
})

test('showEach throws when the element is missing', () => {
  const window = page('<ul id="todo-list"></ul>')
  window.remember('todos').startsAs([])
  assert.throws(() => window.showEach('todos').in('todo-lst'), {
    message: 'I can\'t find "todo-lst" on this page. Did you mean "todo-list"?',
  })
})

test('when logs a warning when the element is missing', () => {
  const window = page('<button>Add one</button>')
  const messages = warnings(window)
  window.when('Add on').isClicked(() => {})
  assert.deepEqual(messages, [
    'I can\'t find "Add on" on this page. Did you mean "Add one"? ' +
      'I keep listening, because it may appear later.',
  ])
})

test('when searches inside <template> elements before it warns', () => {
  const window = todoPage()
  const messages = warnings(window)
  window.when('Remove').isClicked(() => {})
  assert.deepEqual(messages, [])
  window.when('Remov').isClicked(() => {})
  assert.match(messages[0], /Did you mean "Remove"\?/)
})

test('a name that is not remembered throws, with the closest match', () => {
  const window = page()
  window.remember('count').startsAs(0)
  assert.throws(() => window.increase('cuont'), {
    message: 'I don\'t remember "cuont". Did you mean "count"?',
  })
  assert.throws(() => window.the('todos'), {
    message: 'I don\'t remember "todos". Add this line first: remember("todos").startsAs(...)',
  })
  assert.throws(() => window.set('todos'), /I don't remember "todos"/)
  assert.throws(() => window.add(1).to('todos'), /I don't remember "todos"/)
  assert.throws(() => window.remove(1).from('todos'), /I don't remember "todos"/)
  assert.throws(() => window.showEach('todos'), /I don't remember "todos"/)
  assert.throws(() => window.remember('count').startsAs(1), /I already remember "count"/)
})

test('an action on the wrong type throws an error that names the problem', () => {
  const window = page('<button>Go</button>')
  const errors = pageErrors(window)
  run(window, `
    remember('todos').startsAs([])
    when('Go').isClicked(increase('todos'))
  `)
  click(window, 'button')
  assert.match(
    errors[0],
    /I can't use "increase" here, because this value is a list\. "increase" only works on numbers\./
  )

  const { the } = window
  window.remember('count').startsAs(0)
  window.remember('word').startsAs('5')
  assert.throws(() => the('word').decrease(), /this value is text\. "decrease" only works on numbers/)
  assert.throws(() => the('count').add(1), /this value is a number\. "add" only works on lists/)
  assert.throws(() => the('count').remove(1), /"remove" only works on lists/)
  assert.throws(() => the('count').change({}, {}), /"change" only works on lists/)
  assert.throws(() => the('todos').change({}, {}), /it is not in the list/)
  assert.throws(() => { the('count').value = 5 }, /Use "\.set\(newValue\)"/)
})

test('a word for an event detail throws in the wrong place', () => {
  const window = page(`
    <button>One</button><button>Two</button><button>Three</button>
    <form id="f"><input name="task"></form>
  `)
  const errors = pageErrors(window)
  run(window, `
    remember('todos').startsAs([])
    when('One').isClicked(add(theItem).to('todos'))
    when('Two').isClicked(add(theText).to('todos'))
    when('Three').isClicked(add(theForm).to('todos'))
    when('f').isSubmitted(add(theField('tsk')).to('todos'))
  `)
  for (const button of window.document.querySelectorAll('button')) button.click()
  submit(window, '#f')
  assert.match(errors[0], /"theItem" only works for something inside a row of a list/)
  assert.match(errors[1], /"theText" only works inside isTyped/)
  assert.match(errors[2], /"theForm" only works inside isSubmitted/)
  assert.match(errors[3], /This form has no field with the name "tsk"\. Did you mean "task"\?/)
})

test('a sentence that is not finished throws', () => {
  const window = page('<button>Go</button>')
  window.remember('count').startsAs(0)
  assert.throws(() => window.when('Go').isClicked(window.set('count')), /finish it with \.to\(\.\.\.\)/)
  assert.throws(() => window.when('Go').isClicked(), /"isClicked" needs an action/)
  assert.throws(() => window.when('Go').isSubmitted('hello'), /"isSubmitted" needs an action/)
})

test('a name that is not text throws', () => {
  const window = page()
  assert.throws(() => window.when(5), /I need the name of an element here/)
  assert.throws(() => window.show(() => 'x').onlyIf(() => true), /I need the name of an element here/)
  assert.throws(() => window.remember(5), /"remember" needs a name/)
  assert.throws(() => window.the(5), /I need the name of a remembered value here/)
})

test('isEmpty throws on a number', () => {
  const window = page('<p id="a"></p>')
  window.remember('count').startsAs(0)
  assert.throws(() => window.show('a').onlyIf('count').isEmpty(), /"isEmpty" only works on lists and text/)
})

test('showEach throws when the value is not a list', () => {
  const window = page('<ul id="list"></ul>')
  window.remember('count').startsAs(5)
  assert.throws(() => window.showEach('count').in('list'), /"showEach" needs a list, but I got a number/)
})

test('showEach throws when the items and the <template> do not fit', () => {
  const noTemplate = page('<ul id="list"></ul>')
  noTemplate.remember('todos').startsAs([{ task: 'Milk' }])
  assert.throws(() => noTemplate.showEach('todos').in('list'), /"list" needs a <template>/)
  assert.throws(
    () => noTemplate.showEach('todos').as(() => ({ '.task': 'x' })).in('list'),
    /"list" needs a <template>/
  )

  const window = todoPage()
  window.remember('texts').startsAs(['Milk'])
  window.remember('todos').startsAs([{ title: 'Milk' }])
  assert.throws(
    () => window.showEach('texts').in('todo-list'),
    /"todo-list" has a <template>, so each item needs named parts/
  )
  assert.throws(() => window.showEach('todos').in('todo-list'), {
    message:
      'The <template> in "todo-list" has no place for the item. Give an element one of these classes: "title".',
  })
  assert.throws(
    () => window.showEach('texts').as((it) => it).in('todo-list'),
    /so "as" must say which text goes where/
  )
  assert.throws(() => window.showEach('todos').as((todo) => ({ '.tsk': todo.title })).in('todo-list'), {
    message: 'I can\'t find ".tsk" in the <template> of "todo-list". Did you mean ".task"?',
  })
})

test('showEach throws when the <template> has more than one root element', () => {
  const window = page('<ul id="list"><template><li></li><li></li></template></ul>')
  window.remember('items').startsAs([])
  assert.throws(
    () => window.showEach('items').in('list'),
    /must have one element around the whole row, but it has 2/
  )
})

// ---- countOf, total, mark and thatContain ----

test('countOf gives the size of a list or text, and stays up to date', () => {
  const window = page('<p id="a"></p><p id="b"></p><p id="long"></p>')
  run(window, `
    remember('todos').startsAs(['Milk'])
    remember('message').startsAs('Hello')
    show(countOf('todos'), ' todos').in('a')
    show(countOf('message'), ' letters').in('b')
    show('long').onlyIf(countOf('message')).isMoreThan(5)
  `)
  assert.equal(text(window, '#a'), '1 todos')
  assert.equal(text(window, '#b'), '5 letters')
  assert.equal(isShown(window, '#long'), false)
  window.the('todos').add('Bread')
  window.the('message').set('Hello there')
  assert.equal(text(window, '#a'), '2 todos')
  assert.equal(text(window, '#b'), '11 letters')
  assert.equal(isShown(window, '#long'), true)
})

test('total adds up one named part of each item', () => {
  const window = page('<p id="total"></p>')
  run(window, `
    remember('cart').startsAs([{ name: 'Tea', price: 2 }, { name: 'Cake', price: '4.10' }])
    show('Total: ', total('price').of('cart')).in('total')
  `)
  assert.equal(text(window, '#total'), 'Total: 6.1')
  window.the('cart').add({ name: 'Coffee', price: 0.2 })
  assert.equal(text(window, '#total'), 'Total: 6.3')
  window.the('cart').set([])
  assert.equal(text(window, '#total'), 'Total: 0')
})

test('mark gives an element a class only if the test is true', () => {
  const window = page('<div id="page"></div><button>Home</button>')
  run(window, `
    remember('mode').startsAs('light')
    mark('page').as('dark').onlyIf('mode').is('dark')
    mark('Home').as('active')
  `)
  const pageElement = window.document.querySelector('#page')
  assert.equal(pageElement.classList.contains('dark'), false)
  window.the('mode').set('dark')
  assert.equal(pageElement.classList.contains('dark'), true)
  window.the('mode').set('light')
  assert.equal(pageElement.classList.contains('dark'), false)
  assert.equal(window.document.querySelector('button').className, 'active')
})

test('thatContain keeps the items with the text in them', () => {
  const window = page(`
    <ul id="list"></ul>
    <ul id="people"><template><li class="name"></li></template></ul>
  `)
  run(window, `
    remember('search').startsAs('')
    remember('fruits').startsAs(['Apple', 'Banana', 'Pineapple'])
    remember('people').startsAs([{ name: 'Ann', city: 'Oslo' }, { name: 'Bob', city: 'Rome' }])
    showEach('fruits').thatContain(the('search')).in('list')
    showEach('people').thatContain('rome').in('people')
  `)
  assert.deepEqual(texts(window, '#list > li'), ['Apple', 'Banana', 'Pineapple'])
  const apple = window.document.querySelector('#list > li')
  window.the('search').set('APPLE')
  assert.deepEqual(texts(window, '#list > li'), ['Apple', 'Pineapple'])
  assert.equal(window.document.querySelector('#list > li'), apple, 'the row stays in place')
  assert.deepEqual(texts(window, '#people > li'), ['Bob'])
})

test('the new words throw plain errors', () => {
  const window = page('<p id="a"></p>')
  window.remember('count').startsAs(5)
  window.remember('texts').startsAs(['a'])
  assert.throws(() => window.show(window.countOf('count')).in('a'), /"countOf" only works on lists and text/)
  assert.throws(() => window.show(window.total('price').of('count')).in('a'), /"total" only works on lists/)
  assert.throws(
    () => window.show(window.total('price').of('texts')).in('a'),
    /I can't add up "price", because an item in "texts" has no number with that name/
  )
  assert.throws(() => window.countOf('cuont'), /Did you mean "count"\?/)
  assert.throws(() => window.mark('b'), /I can't find "b" on this page/)
  assert.throws(() => window.mark('a').as('two words'), /needs one class name without spaces/)
})

// ---- The example pages ----

const demoFolder = path.join(__dirname, '..', 'examples')

for (const file of fs.readdirSync(demoFolder).filter((name) => name.endsWith('.html') && name !== 'index.html')) {
  test(`the example ${file} runs without errors or warnings`, async () => {
    // Read the two fields of the example, as the browser does.
    const example = new JSDOM(fs.readFileSync(path.join(demoFolder, file), 'utf8')).window.document
    const window = page(example.querySelector('#html-code').value)
    const messages = warnings(window)
    // An example that loads data gets it from the demo folder.
    window.fetch = async (address) => ({
      ok: true,
      text: async () => sheetAnswer([['Student Name', 'Major'], ['Ann', 'Art'], ['Ben', 'Math']]),
      json: async () =>
        address.startsWith('https://api.open-meteo.com/')
          ? { current: { temperature_2m: 10.7, wind_speed_10m: 28.1 } }
          : JSON.parse(fs.readFileSync(path.join(demoFolder, address), 'utf8')),
    })
    run(window, example.querySelector('#plain-code').value)
    await later(window, 5) // Plain warns about unfinished lines a moment later
    assert.deepEqual(messages, [])
    assert.ok(window.Plain.explain().length > 0)
    window.close() // stops the timers of the example
  })
}

// ---- Lists in words ----

test('asList and asListOf start a list without brackets', () => {
  const window = page('<ul id="list"><template><li><b class="name"></b> <i class="price"></i></li></template></ul>')
  run(window, `
    remember('todos').asList()
    remember('fruits').asList('Apple', 'Banana')
    remember('products').asListOf('name', 'price')
      .with('Coffee', 3)
      .with('Cake', 4)
    showEach('products').in('list')
  `)
  assert.deepEqual([...window.the('todos').value], [])
  assert.deepEqual([...window.the('fruits').value], ['Apple', 'Banana'])
  assert.deepEqual(texts(window, '.name'), ['Coffee', 'Cake'])
  assert.deepEqual(texts(window, '.price'), ['3', '4'])
  assert.equal(window.the('products').value[1].price, 4)
})

test('asListOf throws when an item does not fit', () => {
  const window = page()
  assert.throws(() => window.remember('a').asListOf(), /"asListOf" needs the names of the parts/)
  assert.throws(() => window.remember('products').asListOf('name', 'price').with('Coffee'), {
    message: 'Each item in "products" needs 2 values (name, price), but I got 1.',
  })
})

// ---- Reading the code back ----

test('explain reads the counter back in English', () => {
  const window = page('<p id="total"></p><button>Add one</button><button>Reset</button>')
  run(window, `
    remember('count').startsAs(0)
    when('Add one').isClicked(increase('count'))
    when('Reset').isClicked(set('count').to(0))
    show('Total: ', the('count')).in('total')
    show('Reset').onlyIf('count').isMoreThan(0)
  `)
  assert.deepEqual([...window.Plain.explain()], [
    'Remember count. It starts as 0.',
    'When "Add one" is clicked, increase count.',
    'When "Reset" is clicked, set count to 0.',
    'Show "Total: " and count in "total".',
    'Show "Reset" only if count is more than 0.',
  ])
})

test('explain reads lists, forms and the other words back', () => {
  const window = todoPage()
  run(window, `
    remember('todos').asList().forever()
    remember('fruits').asList('Apple', 'Pear')
    remember('products').asListOf('name', 'price').with('Tea', 2)
    remember('search').startsAs('')
    when('todo-form').isSubmitted(add(theForm).to('todos'))
    when('Remove').isClicked(remove(theItem).from('todos'), increase('search'))
    when('task').isTyped(set('search').to(theText))
    showEach('todos').thatContain(the('search')).in('todo-list')
    show(countOf('todos'), ' of ', total('price').of('products')).in('p')
    mark('p').as('empty').onlyIf('todos').isEmpty()
    every(2).seconds(add(the('search').times(2)).to('fruits')).onlyIf('search').isNot('')
  `)
  assert.deepEqual([...window.Plain.explain()], [
    'Remember todos as a list. It starts empty. Keep it after the page reloads.',
    'Remember fruits as a list with "Apple" and "Pear".',
    'Remember products as a list of items with name and price. It starts with 1 item.',
    'Remember search. It starts as "".',
    'When the form "todo-form" is sent, add the form to todos. Then empty the form.',
    'When "Remove" is clicked, remove the item of that row from todos and increase search.',
    'When someone types in "task", set search to the typed text.',
    'Show each item of todos that contains search in "todo-list".',
    'Show the number of todos, " of " and the total price of products in "p".',
    'Mark "p" as "empty" only if todos is empty.',
    'Every 2 seconds, add search times 2 to fruits only if search is not "".',
  ])
  window.close()
})

// ---- Lines that do nothing ----

test('a line that is not finished gives a warning', async () => {
  const window = page('<p id="a"></p><button>Go</button>')
  const messages = warnings(window)
  run(window, `
    remember('count').startsAs(0)
    remember('name')
    when('Go')
    show('Hello')
    show('a').onlyIf('count')
    set('count')
    mark('a')
    every(1)
  `)
  assert.deepEqual(messages, [], 'the check comes after the script')
  await later(window)
  assert.deepEqual(messages, [
    'This line is not finished: remember("name") It needs .startsAs(...), .asList() or .from(...) after it.',
    'This line is not finished: when("Go") It needs .isClicked(...), .isTyped(...) or another word that starts with "is" after it.',
    'This line is not finished: show("Hello") It needs .in(...) or .onlyIf(...) after it.',
    'This line is not finished: show("a").onlyIf("count") It needs a test such as .is(...), .isMoreThan(...) or .isEmpty() after it.',
    'This line is not finished: set("count") It needs .to(...) after it.',
    'This line is not finished: mark("a") It needs .as(...) after it.',
    'This line is not finished: every(1) It needs .seconds(...) after it.',
  ])
})

test('an action on its own gives a warning', async () => {
  const window = page('<button>Go</button>')
  const messages = warnings(window)
  run(window, `
    remember('count').startsAs(0)
    increase('count')
    when('Go').isClicked(set('count').to(5))
  `)
  await later(window)
  assert.deepEqual(messages, [
    'increase("count") does nothing on its own. Put it in a line that says when, ' +
      'such as when("Add one").isClicked(increase("count"))',
  ])
  assert.equal(window.the('count').value, 0)
})

// ---- Problems on the page ----

test('Plain shows its problems on the page', async () => {
  const window = page('<button>Go</button>')
  pageErrors(window)
  warnings(window)
  run(window, `
    remember('todos').asList()
    when('Go').isClicked(increase('todos'))
    when('Missing').isClicked(increase('todos'))
  `)
  assert.match(problemBoxText(window), /I can't find "Missing" on this page/)
  click(window, 'button')
  click(window, 'button')
  const shown = problemBoxText(window)
  assert.equal(shown.split('I can\'t use "increase" here').length, 2, 'the same problem shows once')
  // The box does not count as part of the page.
  assert.throws(() => window.show('x').in('Plain found a problem'), /I can't find/)

  window.Plain.hideProblems()
  assert.equal(problemBoxText(window), '')
  click(window, 'button')
  assert.equal(problemBoxText(window), '')
})

test('an error from other code does not show in the box', () => {
  const window = page('<button>Go</button>')
  pageErrors(window)
  window.when('Go').isClicked(() => { throw new Error('not from Plain') })
  click(window, 'button')
  assert.equal(problemBoxText(window), '')
})

// ---- forever ----

test('forever keeps a value after a reload', () => {
  const window = page('<ul id="list"></ul>')
  window.localStorage.setItem('plain:todos', '["Milk"]')
  run(window, `
    remember('todos').asList().forever()
    remember('count').startsAs(0).forever()
    remember('products').asListOf('name').with('Tea').forever()
    showEach('todos').in('list')
  `)
  assert.deepEqual(texts(window, 'li'), ['Milk'], 'the saved list replaces the start')
  assert.equal(window.the('count').value, 0, 'nothing was saved, so the start counts')
  window.the('todos').add('Bread')
  window.the('count').increase()
  assert.equal(window.localStorage.getItem('plain:todos'), '["Milk","Bread"]')
  assert.equal(window.localStorage.getItem('plain:count'), '1')
  assert.equal(window.localStorage.getItem('plain:products'), '[{"name":"Tea"}]')
})

// ---- every ----

test('every repeats actions, and onlyIf can stop it', async () => {
  const window = page()
  run(window, `
    remember('ticks').startsAs(0)
    remember('seconds').startsAs(0)
    remember('clock').startsAs('stopped')
    every(0.01).seconds(increase('ticks'))
    every(0.01).second(increase('seconds')).onlyIf('clock').is('running')
  `)
  await later(window, 60)
  assert.ok(window.the('ticks').value >= 2)
  assert.equal(window.the('seconds').value, 0)
  window.the('clock').set('running')
  await later(window, 60)
  assert.ok(window.the('seconds').value >= 2)
  window.close()
  assert.throws(() => window.every('a'), /"every" needs a number of seconds/)
})

// ---- Math ----

test('plus, minus, times and dividedBy work out a value that stays up to date', () => {
  const window = page('<p id="a"></p><p id="b"></p>')
  run(window, `
    remember('tickets').startsAs(2)
    remember('price').startsAs('12.50')
    remember('word').startsAs('abc')
    show(the('tickets').times(the('price')).plus(1).minus(0.5).dividedBy(2)).in('a')
    show('b').onlyIf(the('tickets').times(10)).isMoreThan(25)
  `)
  assert.equal(text(window, '#a'), '12.75')
  assert.equal(isShown(window, '#b'), false)
  window.the('tickets').increase()
  assert.equal(text(window, '#a'), '19')
  assert.equal(isShown(window, '#b'), true)
  assert.throws(() => window.show(window.the('word').times(2)).in('a'), {
    message: 'I can\'t use "times" here, because word is text, not a number.',
  })
})

// ---- choose ----

test('choose sets a value with one of the buttons and marks the chosen one', () => {
  const window = page('<button>Home</button><button>Prices</button><p id="home-text"></p>')
  run(window, `
    remember('tab').startsAs('Home')
    choose('tab').from('Home', 'Prices')
    show('home-text').onlyIf('tab').is('Home')
  `)
  const [home, prices] = window.document.querySelectorAll('button')
  assert.deepEqual([home.className, prices.className], ['chosen', ''])
  prices.click()
  assert.equal(window.the('tab').value, 'Prices')
  assert.deepEqual([home.className, prices.className], ['', 'chosen'])
  assert.equal(isShown(window, '#home-text'), false)
  assert.throws(() => window.choose('tab').from('Home', 'Contact'), /I can't find "Contact"/)
  assert.throws(() => window.choose('tab').from(), /"from" needs the names of the buttons/)
  assert.throws(() => window.choose('tabs'), /I don't remember "tabs"\. Did you mean "tab"\?/)
})

// ---- Elements that appear later ----

test('show and mark also reach elements that appear later', async () => {
  const window = page(`
    <ul id="list"><template><li><b class="name"></b> <i class="note"></i> <u class="warning">!</u></li></template></ul>
  `)
  run(window, `
    remember('people').asListOf('name')
    remember('mode').startsAs('calm')
    showEach('people').in('list')
    show('Mode: ', the('mode')).in('note')
    show('warning').onlyIf('mode').is('alarm')
    mark('name').as('loud').onlyIf('mode').is('alarm')
  `)
  window.the('people').add({ name: 'Ann' })
  await later(window)
  assert.equal(text(window, '.note'), 'Mode: calm')
  assert.equal(isShown(window, '.warning'), false)
  window.the('mode').set('alarm')
  window.the('people').add({ name: 'Bob' })
  await later(window)
  assert.deepEqual(texts(window, '.note'), ['Mode: alarm', 'Mode: alarm'])
  assert.equal(window.document.querySelectorAll('.name.loud').length, 2)
  assert.equal(window.document.querySelectorAll('.warning[style*=none]').length, 0)
})

// ---- Names ----

test('a test can compare with another remembered value', () => {
  const window = page('<p id="a"></p>')
  run(window, `
    remember('guess').startsAs(3)
    remember('answer').startsAs(7)
    show('a').onlyIf('guess').is(the('answer'))
  `)
  assert.equal(isShown(window, '#a'), false)
  window.the('guess').set(7)
  assert.equal(isShown(window, '#a'), true)
})

test('withoutGlobalNames gives the global names back', () => {
  const { window } = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' })
  window.eval('var set = "mine"')
  window.eval(source)
  assert.equal(typeof window.set, 'function')
  const plain = window.Plain.withoutGlobalNames()
  assert.equal(window.set, 'mine')
  assert.equal(window.remember, undefined)
  plain.remember('count').startsAs(1)
  assert.equal(plain.the('count').value, 1)
})

test('a missing element shows once in the box, also when two lines name it', () => {
  const window = page('<button>Feweor</button>')
  pageErrors(window)
  warnings(window)
  window.remember('tickets').startsAs(1)
  window.when('Fewer').isClicked(window.decrease('tickets'))
  // An error in a script goes to the page as an error event.
  try {
    window.show('Fewer').onlyIf('tickets').isMoreThan(1)
  } catch (error) {
    window.dispatchEvent(new window.ErrorEvent('error', { error, message: error.message }))
  }
  assert.equal(problemBoxText(window).split('I can\'t find "Fewer"').length, 2)
})

// ---- More events ----

function mouse(window, type, selector, from = null) {
  const event = new window.MouseEvent(type, { bubbles: true, relatedTarget: from })
  window.document.querySelector(selector).dispatchEvent(event)
}

test('isHovered and isNoLongerHovered follow the mouse', () => {
  const window = page('<div id="card"><b id="inside">Card</b></div>')
  run(window, `
    remember('hint').startsAs('hidden')
    remember('moves').startsAs(0)
    when('card').isHovered(set('hint').to('shown'), increase('moves'))
    when('card').isNoLongerHovered(set('hint').to('hidden'))
  `)
  const inside = window.document.querySelector('#inside')
  mouse(window, 'mouseover', '#card')
  assert.equal(window.the('hint').value, 'shown')
  // A move between the parts inside the card does not count.
  mouse(window, 'mouseout', '#card', inside)
  mouse(window, 'mouseover', '#inside', window.document.querySelector('#card'))
  assert.equal(window.the('hint').value, 'shown')
  assert.equal(window.the('moves').value, 1)
  mouse(window, 'mouseout', '#inside')
  assert.equal(window.the('hint').value, 'hidden')
})

function change(window, selector, set) {
  const field = window.document.querySelector(selector)
  set(field)
  field.dispatchEvent(new window.Event('change', { bubbles: true }))
}

test('isChanged gives the choice of a select or a checkbox', () => {
  const window = page(`
    <select id="size"><option>Small</option><option>Large</option></select>
    <input type="checkbox" id="gift">
  `)
  run(window, `
    remember('size').startsAs('Small')
    remember('gift').startsAs(false)
    when('size').isChanged(set('size').to(theChoice))
    when('gift').isChanged(set('gift').to(theChoice))
  `)
  change(window, '#size', (field) => { field.value = 'Large' })
  change(window, '#gift', (field) => { field.checked = true })
  assert.equal(window.the('size').value, 'Large')
  assert.equal(window.the('gift').value, true)
  change(window, '#gift', (field) => { field.checked = false })
  assert.equal(window.the('gift').value, false)
})

function press(window, key, selector = 'body') {
  const event = new window.KeyboardEvent('keydown', { key, bubbles: true })
  window.document.querySelector(selector).dispatchEvent(event)
}

test('whenKey runs actions on a key press, but not while someone types in a field', () => {
  const window = page('<input id="field">')
  run(window, `
    remember('enters').startsAs(0)
    remember('spaces').startsAs(0)
    remember('escapes').startsAs(0)
    whenKey('enter').isPressed(increase('enters'))
    whenKey('Space').isPressed(increase('spaces'))
    whenKey('Escape').isPressed(increase('escapes'))
  `)
  for (const key of ['Enter', ' ', 'Escape', 'a']) press(window, key)
  for (const key of ['Enter', ' ', 'Escape']) press(window, key, '#field')
  assert.equal(window.the('enters').value, 1)
  assert.equal(window.the('spaces').value, 1)
  assert.equal(window.the('escapes').value, 2, 'Escape also works in a field')
  assert.throws(() => window.whenKey(5), /"whenKey" needs the name of a key/)
  assert.deepEqual([...window.Plain.explain()].slice(3, 4), ['When the key "enter" is pressed, increase enters.'])
})

// ---- Changing one item ----

test('change sets one part of an item, and the row stays in place', () => {
  const window = page(`
    <ul id="list"><template>
      <li><input type="checkbox" class="done"> <span class="task"></span> <input class="note"></li>
    </template></ul>
  `)
  run(window, `
    remember('todos').asListOf('task', 'done').with('Milk', false).with('Bread', false)
    showEach('todos').in('list')
    when('done').isChanged(change('done').of(theItem).to(theChoice))
    when('note').isTyped(change('note').of(theItem).to(theText))
  `)
  const rows = [...window.document.querySelectorAll('li')]
  const box = rows[1].querySelector('.done')
  box.focus()
  change(window, 'li:nth-of-type(2) .done', (field) => { field.checked = true })

  assert.deepEqual([...window.the('todos').value].map((todo) => todo.done), [false, true])
  assert.deepEqual([...window.document.querySelectorAll('li')], rows, 'no row was made again')
  assert.equal(window.document.activeElement, box)
  assert.equal(box.checked, true)

  // A second change finds the item that the first change made.
  change(window, 'li:nth-of-type(2) .done', (field) => { field.checked = false })
  assert.equal(window.the('todos').value[1].done, false)
  type(window, 'li:nth-of-type(1) .note', 'two bottles')
  assert.equal(window.the('todos').value[0].note, 'two bottles')
  assert.equal(rows[0].querySelector('.note').value, 'two bottles')
  assert.match(
    window.Plain.explain()[2],
    /When "done" is changed, change done of the item of that row to the choice\./
  )
})

test('change throws plain errors', async () => {
  const window = page('<button>Go</button>')
  const errors = pageErrors(window)
  const messages = warnings(window)
  run(window, `
    remember('todos').asList()
    when('Go').isClicked(change('done').of(theItem).to(true))
    change('done').of(theItem)
  `)
  click(window, 'button')
  assert.match(errors[0], /"theItem" only works for something inside a row of a list/)
  assert.throws(() => window.change(5), /"change" needs the name of a part/)
  await later(window)
  assert.match(messages[0], /This line is not finished: change\("done"\)\.of\(theItem\) It needs \.to\(\.\.\.\) or \.by\(\.\.\.\) after it/)
})

// ---- Problems name their line ----

test('a problem names the line of code it came from', () => {
  const window = page('<p id="total"></p><button>Go</button><button>Double</button>')
  const errors = []
  window.addEventListener('error', (event) => {
    errors.push(event.error)
    event.preventDefault()
  })
  window.remember('count').startsAs(0)
  window.remember('todos').asList()

  // A problem while the line is set up.
  const lineOf = (run) => {
    try {
      run()
    } catch (error) {
      return error.line
    }
  }
  assert.equal(
    lineOf(() => window.show('Total: ', window.the('count')).in('totl')),
    'show("Total: ", the("count")).in("totl")'
  )
  assert.equal(lineOf(() => window.increase('cuont')), 'increase("cuont")')
  assert.equal(
    lineOf(() => window.remember('products').asListOf('name', 'price').with('Tea')),
    'remember("products").asListOf("name", "price").with("Tea")'
  )

  // A problem later, on a click.
  window.when('Go').isClicked(window.increase('todos'))
  window.document.querySelectorAll('button')[0].click()
  assert.equal(errors[0].line, 'when("Go").isClicked(increase("todos"))')
})

test('a click that breaks another line names that other line', () => {
  const window = page('<p id="total"></p><button>Go</button>')
  const errors = []
  window.addEventListener('error', (event) => {
    errors.push(event.error)
    event.preventDefault()
  })
  run(window, `
    remember('price').startsAs(2)
    show(the('price').times(3)).in('total')
    when('Go').isClicked(set('price').to('a lot'))
  `)
  click(window, 'button')
  assert.equal(errors[0].message, 'I can\'t use "times" here, because price is text, not a number.')
  assert.equal(errors[0].line, 'show(the("price").times(3)).in("total")')
  assert.match(problemBoxText(window), /Look at this line:show\(the\("price"\)\.times\(3\)\)\.in\("total"\)/)
})

// ---- Server data ----

// Makes `fetch` on the page answer with this data. `finish` lets the answer arrive.
function fakeFetch(window, answer) {
  let finish
  const asked = []
  window.fetch = (address) => {
    asked.push(address)
    return new Promise((resolve, reject) => {
      finish = () => (answer.fails ? reject(new Error('offline')) : resolve(answer))
    })
  }
  return { asked, finish: () => finish() }
}

const loadingPage = '<ul id="list"></ul><p id="wait">Loading...</p><p id="bad">It failed.</p>'
const loadingCode = `
  remember('books').from('books.json')
  showEach('books').in('list')
  show('wait').onlyIf('books').isLoading()
  show('bad').onlyIf('books').hasFailed()
`

test('remember().from() loads a list and says that it is loading', async () => {
  const window = page(loadingPage)
  const server = fakeFetch(window, { ok: true, json: async () => ['Dune', 'Emma'] })
  run(window, loadingCode)
  assert.deepEqual(server.asked, ['books.json'])
  assert.deepEqual([isShown(window, '#wait'), isShown(window, '#bad')], [true, false])
  assert.deepEqual(texts(window, 'li'), [])

  server.finish()
  await later(window, 5)
  assert.deepEqual(texts(window, 'li'), ['Dune', 'Emma'])
  assert.deepEqual([isShown(window, '#wait'), isShown(window, '#bad')], [false, false])
  assert.deepEqual([...window.Plain.explain()].slice(0, 3), [
    'Remember books. Load it from "books.json".',
    'Show each item of books in "list".',
    'Show "wait" only if books is loading.',
  ])
})

test('remember().from() says so when the data does not load', async () => {
  for (const answer of [{ ok: false }, { fails: true }]) {
    const window = page(loadingPage)
    const messages = warnings(window)
    const server = fakeFetch(window, answer)
    run(window, loadingCode)
    server.finish()
    await later(window, 5)
    assert.deepEqual([isShown(window, '#wait'), isShown(window, '#bad')], [false, true])
    assert.match(messages[0], /I can't load "books" from "books.json"\. Check the address/)
    assert.match(problemBoxText(window), /Look at this line:remember\("books"\)\.from\("books\.json"\)/)
  }
  const window = page('')
  assert.throws(() => window.remember('books').from(5), /"from" needs a web address/)
})

// ---- where, sorting ----

const todosCode = `
  remember('todos').asListOf('task', 'done', 'minutes')
    .with('Milk', true, 5).with('Bread', false, 20).with('Apples', false, 10)
`

test('countOf().where() counts the items that pass a test', () => {
  const window = page('<p id="left"></p><ul id="list"><template><li><b class="task"></b></li></template></ul>')
  run(window, todosCode + `
    show(countOf('todos').where('done').is(true), ' of ', countOf('todos'), ' done').in('left')
    showEach('todos').where('minutes').isMoreThan(5).in('list')
  `)
  assert.equal(text(window, '#left'), '1 of 3 done')
  assert.deepEqual(texts(window, 'li'), ['Bread', 'Apples'])

  window.the('todos').change(window.the('todos').value[1], { done: true, minutes: 1 })
  assert.equal(text(window, '#left'), '2 of 3 done')
  assert.deepEqual(texts(window, 'li'), ['Apples'])

  // An item without the part counts as false.
  window.the('todos').add({ task: 'Tea' })
  assert.equal(window.countOf('todos').where('done').is(false).value, 2)
  assert.deepEqual([...window.Plain.explain()].slice(1), [
    'Show the number of todos where done is true, " of ", the number of todos and " done" in "left".',
    'Show each item of todos where minutes is more than 5 in "list".',
  ])
  assert.throws(() => window.countOf('todos').where(5), /"where" needs the name of a part/)
})

test('showEach can sort and reverse a list', () => {
  const window = page(`
    <ul id="a"><template><li><b class="task"></b></li></template></ul>
    <ul id="b"><template><li><b class="task"></b></li></template></ul>
    <ul id="c"></ul>
  `)
  run(window, todosCode + `
    remember('words').asList('pear', 'Apple', 'fig')
    showEach('todos').sortedBy('minutes').in('a')
    showEach('todos').sortedBy('task').reversed().in('b')
    showEach('words').sorted().in('c')
  `)
  assert.deepEqual(texts(window, '#a li'), ['Milk', 'Apples', 'Bread'])
  assert.deepEqual(texts(window, '#b li'), ['Milk', 'Bread', 'Apples'])
  assert.deepEqual(texts(window, '#c li'), ['Apple', 'fig', 'pear'])
  assert.deepEqual([...window.the('words').value], ['pear', 'Apple', 'fig'], 'the list itself keeps its order')
  assert.equal(window.Plain.explain()[2], 'Show each item of todos, sorted by minutes, in "a".')
})

// ---- and, or ----

test('a test can grow with and / or', async () => {
  const window = page('<p id="a">a</p><p id="b">b</p><p id="c">c</p>')
  const messages = warnings(window)
  run(window, `
    remember('count').startsAs(0)
    remember('name').startsAs('')
    show('a').onlyIf('count').isMoreThan(0).and('name').isNotEmpty()
    show('b').onlyIf('count').isMoreThan(5).or('name').is('Ann')
    show('c').onlyIf('count').is(1).and('name')
  `)
  const shown = () => [isShown(window, '#a'), isShown(window, '#b')]
  assert.deepEqual(shown(), [false, false])
  window.the('count').set(1)
  assert.deepEqual(shown(), [false, false])
  window.the('name').set('Ann')
  assert.deepEqual(shown(), [true, true])
  window.the('count').set(0)
  assert.deepEqual(shown(), [false, true])
  assert.deepEqual([...window.Plain.explain()].slice(2, 4), [
    'Show "a" only if count is more than 0 and name is not empty.',
    'Show "b" only if count is more than 5 or name is "Ann".',
  ])
  await later(window)
  assert.match(messages[0], /This line is not finished: \.\.\.and\("name"\) It needs a test/)
})

// ---- after ----

test('after runs actions later, on its own line or inside another line', async () => {
  const window = page('<button>Save</button>')
  const messages = warnings(window)
  run(window, `
    remember('note').startsAs('')
    remember('intro').startsAs('shown')
    after(0.02).seconds(set('intro').to('hidden'))
    when('Save').isClicked(set('note').to('Saved'), after(0.02).seconds(set('note').to('')))
  `)
  click(window, 'button')
  assert.deepEqual([window.the('intro').value, window.the('note').value], ['shown', 'Saved'])
  await later(window, 60)
  assert.deepEqual([window.the('intro').value, window.the('note').value], ['hidden', ''])
  assert.deepEqual(messages, [])
  assert.deepEqual([...window.Plain.explain()].slice(2), [
    'After 0.02 seconds, set intro to "hidden".',
    'When "Save" is clicked, set note to "Saved" and after 0.02 seconds set note to "".',
  ])
  assert.throws(() => window.after('soon'), /"after" needs a number of seconds/)
})

// ---- onlyIf on lines that say when ----

test('a when line with onlyIf runs its actions only while the test is true', () => {
  const window = page('<button>More</button><form id="f"><input name="task"></form>')
  run(window, `
    remember('tickets').startsAs(8)
    remember('todos').asList()
    remember('keys').startsAs(0)
    when('More').isClicked(increase('tickets')).onlyIf('tickets').isLessThan(10)
    when('f').isSubmitted(add(theForm).to('todos')).onlyIf('tickets').is(10).and('todos').isEmpty()
    whenKey('a').isPressed(increase('keys')).onlyIf('tickets').is(10)
  `)
  const field = window.document.querySelector('input')
  field.value = 'Milk'
  submit(window, '#f')
  press(window, 'a')
  assert.equal(field.value, 'Milk', 'the form keeps its text while the test is false')
  for (let i = 0; i < 5; i++) click(window, 'button')
  assert.equal(window.the('tickets').value, 10)

  submit(window, '#f')
  press(window, 'a')
  field.value = 'Bread'
  submit(window, '#f')
  assert.deepEqual([...window.the('todos').value].map((todo) => todo.task), ['Milk'])
  assert.equal(window.the('keys').value, 1)
  assert.deepEqual([...window.Plain.explain()].slice(3), [
    'When "More" is clicked, increase tickets only if tickets is less than 10.',
    'When the form "f" is sent, add the form to todos and empty the form, only if tickets is 10 and todos is empty.',
    'When the key "a" is pressed, increase keys only if tickets is 10.',
  ])
})

// ---- each, ofEach, empty ----

test('each, ofEach and empty act on all items of a list', async () => {
  const window = page(`
    <button>All done</button><button>Clear</button><button>Wipe</button><button>Empty</button>
    <ul id="list"><template><li><input type="checkbox" class="done"><b class="task"></b></li></template></ul>
  `)
  const messages = warnings(window)
  run(window, todosCode + `
    remember('note').startsAs('hello')
    showEach('todos').in('list')
    when('Clear').isClicked(remove(each).from('todos').where('done').is(true))
    when('All done').isClicked(change('done').ofEach('todos').to(true))
    when('Wipe').isClicked(remove(each).from('todos'))
    when('Empty').isClicked(empty('todos'), empty('note'))
  `)
  const buttons = [...window.document.querySelectorAll('button')]
  const rows = [...window.document.querySelectorAll('li')]

  buttons[1].click()
  assert.deepEqual(texts(window, '.task'), ['Bread', 'Apples'])
  buttons[0].click()
  assert.deepEqual([...window.the('todos').value].map((todo) => todo.done), [true, true])
  assert.deepEqual([...window.document.querySelectorAll('li')], rows.slice(1), 'the rows stay')
  assert.equal(rows[1].querySelector('.done').checked, true)

  window.the('todos').add({ task: 'Tea' })
  buttons[2].click()
  assert.deepEqual([...window.the('todos').value], [])
  window.the('todos').add({ task: 'Tea' })
  buttons[3].click()
  assert.deepEqual([[...window.the('todos').value], window.the('note').value], [[], ''])

  assert.deepEqual([...window.Plain.explain()].slice(3), [
    'When "Clear" is clicked, remove each item from todos where done is true.',
    'When "All done" is clicked, change done of each item of todos to true.',
    'When "Wipe" is clicked, remove each item from todos.',
    'When "Empty" is clicked, empty todos and empty note.',
  ])
  await later(window)
  assert.deepEqual(messages, [])
})

test('each and empty throw plain errors', () => {
  const window = page('<button>Go</button><button>Add</button>')
  const errors = pageErrors(window)
  run(window, `
    remember('count').startsAs(0)
    remember('todos').asList()
    when('Go').isClicked(empty('count'))
    when('Add').isClicked(add(each).to('todos'))
  `)
  for (const button of window.document.querySelectorAll('button')) button.click()
  assert.match(errors[0], /I can't empty "count", because it is a number/)
  assert.match(errors[1], /"each" only works in remove\(each\)\.from/)
  assert.throws(() => window.empty('cuont'), /Did you mean "count"/)
})

// ---- The docs ----

test('the docs name each word of Plain', () => {
  const docs = fs.readFileSync(path.join(__dirname, '..', 'docs.html'), 'utf8')
  const window = page('')
  const missing = Object.keys(window.Plain).filter((word) => !new RegExp(`\\b${word}\\b`).test(docs))
  assert.deepEqual(missing, [])
})

// ---- Named values that follow other values ----

test('remember().as() gives a name to a value that follows other values', () => {
  const window = page('<p id="a"></p><p id="b">b</p><button>Go</button>')
  const errors = pageErrors(window)
  run(window, todosCode + `
    remember('done-count').as(countOf('todos').where('done').is(true))
    remember('double').as(the('done-count').times(2))
    show(the('done-count'), ' done, double is ', the('double')).in('a')
    show('b').onlyIf('done-count').isMoreThan(1)
    when('Go').isClicked(set('done-count').to(5))
  `)
  assert.equal(text(window, '#a'), '1 done, double is 2')
  assert.equal(isShown(window, '#b'), false)
  window.the('todos').change(window.the('todos').value[1], { done: true })
  assert.equal(text(window, '#a'), '2 done, double is 4')
  assert.equal(isShown(window, '#b'), true)

  click(window, 'button')
  assert.match(errors[0], /I can't change "done-count", because it follows other values/)
  assert.throws(() => window.remember('x').as(5), /"as" needs a value to follow/)
  assert.throws(() => window.remember('double').as(window.the('todos')), /I already remember "double"/)
  assert.deepEqual([...window.Plain.explain()].slice(1, 3), [
    'Remember done-count as the number of todos where done is true.',
    'Remember double as done-count times 2.',
  ])
})

// ---- Shared templates and values per item ----

test('lists share one template, and each row has its own values', () => {
  const window = page(`
    <template id="card"><li><b class="name"></b> <i class="count"></i> <button>Add</button></li></template>
    <ul id="fruit"></ul>
    <ul id="tools"></ul>
  `)
  run(window, `
    remember('fruit').asListOf('name', 'count').with('Apple', 0).with('Pear', 3)
    remember('tools').asListOf('name').with('Saw')
    showEach('fruit').as('card').in('fruit')
    showEach('tools').as('card').in('tools')
    when('Add').isClicked(change('count').of(theItem).by(1))
    markEach('fruit').as('many').where('count').isMoreThan(3)
  `)
  assert.deepEqual(texts(window, '#fruit .name'), ['Apple', 'Pear'])
  assert.deepEqual(texts(window, '#tools .name'), ['Saw'])
  const rows = [...window.document.querySelectorAll('li')]
  const classes = () => rows.map((row) => row.className)
  assert.deepEqual(classes(), ['', '', ''])

  for (const row of [rows[1], rows[2], rows[2]]) row.querySelector('button').click()
  assert.deepEqual(texts(window, '.count'), ['0', '4', '2'])
  assert.deepEqual(classes(), ['', 'many', ''], 'the mark is only for rows of fruit')
  assert.deepEqual([...window.document.querySelectorAll('li')], rows, 'the rows stay')
  assert.deepEqual([...window.Plain.explain()].slice(2), [
    'Show each item of fruit as "card" in "fruit".',
    'Show each item of tools as "card" in "tools".',
    'When "Add" is clicked, change count of the item of that row by 1.',
    'Mark each row of fruit as "many" where count is more than 3.',
  ])
})

test('shared templates and by throw plain errors', () => {
  const window = page('<ul id="list"><template><li><b class="name"></b><button>Add</button></li></template></ul><p id="p"></p>')
  const errors = pageErrors(window)
  run(window, `
    remember('fruit').asListOf('name').with('Apple')
    showEach('fruit').in('list')
    when('Add').isClicked(change('name').of(theItem).by(1))
  `)
  click(window, 'button')
  assert.match(errors[0], /I can't change "name" by an amount, because I got text, not a number/)
  assert.throws(() => window.showEach('fruit').as('p'), /I can't find <template id="p">/)
  assert.throws(() => window.showEach('fruit').as(5), /needs the id of a <template> or a function/)
  assert.throws(() => window.markEach('fruit').as('two words'), /needs one class name/)
})

// ---- pages ----

test('pages shows one part, and follows the address and the back button', async () => {
  const window = page(`
    <a href="#home">Home</a> <a href="#cart">Cart</a>
    <div id="home">h</div><div id="cart">c</div><div id="about">a</div>
    <button>Checkout</button><p id="where"></p>
  `)
  run(window, `
    pages('home', 'cart', 'about')
    when('Checkout').isClicked(set('page').to('cart'))
    show('You are at ', the('page')).in('where')
  `)
  const shown = () => ['#home', '#cart', '#about'].filter((id) => isShown(window, id)).join()
  const chosen = () => [...window.document.querySelectorAll('a.chosen')].map((a) => a.textContent).join()
  assert.deepEqual([shown(), chosen(), window.location.hash], ['#home', 'Home', ''])

  click(window, 'button')
  assert.deepEqual([shown(), chosen(), window.location.hash], ['#cart', 'Cart', '#cart'])
  assert.equal(text(window, '#where'), 'You are at cart')

  // A link, or the back button, changes the address.
  window.location.hash = 'about'
  await later(window, 5)
  assert.deepEqual([shown(), window.the('page').value], ['#about', 'about'])
  window.location.hash = 'nothing'
  await later(window, 5)
  assert.equal(shown(), '#home', 'an unknown address shows the first page')

  assert.throws(() => window.the('page').set('crat'), /There is no page "crat"\. Did you mean "cart"/)
  assert.throws(() => window.pages('home'), /I already remember "page"/)
  assert.throws(() => window.pages(), /"pages" needs the names of the parts/)
  assert.match(window.Plain.explain()[0], /The page has the parts "home", "cart" and "about"/)
})

// ---- Saving to a server ----

test('andSaveChanges sends each change to the address', async () => {
  const window = page('<p id="s">Saving...</p><p id="bad">Failed</p>')
  const messages = warnings(window)
  const calls = []
  let isUp = true
  window.fetch = async (address, options = {}) => {
    calls.push([options.method || 'GET', address, options.body])
    return { ok: isUp, json: async () => ['Milk'] }
  }
  run(window, `
    remember('todos').from('/todos').andSaveChanges()
    show('s').onlyIf('todos').isSaving()
    show('bad').onlyIf('todos').hasFailed()
  `)
  await later(window, 5)
  assert.deepEqual(calls, [['GET', '/todos', undefined]], 'loading does not save')

  window.the('todos').add('Bread')
  assert.equal(isShown(window, '#s'), true)
  await later(window, 5)
  assert.deepEqual(calls[1], ['PUT', '/todos', '["Milk","Bread"]'])
  assert.deepEqual([isShown(window, '#s'), isShown(window, '#bad')], [false, false])

  isUp = false
  window.the('todos').add('Tea')
  await later(window, 5)
  assert.deepEqual([isShown(window, '#s'), isShown(window, '#bad')], [false, true])
  assert.match(messages[0], /I can't save "todos" to "\/todos"\. The change is on this page only\./)
  assert.equal(window.Plain.explain()[0], 'Remember todos. Load it from "/todos". Save each change there.')
})

test('a list that did not load is never saved', async () => {
  const window = page('')
  warnings(window)
  const calls = []
  window.fetch = async (address, options = {}) => {
    calls.push(options.method || 'GET')
    return { ok: false }
  }
  run(window, `remember('todos').from('/todos').andSaveChanges()`)
  await later(window, 5)
  window.the('todos').add('Bread')
  await later(window, 5)
  assert.deepEqual(calls, ['GET'])
})

// ---- use ----

test('use fills each tag of your own from a template', async () => {
  const window = page(`
    <template id="product-card"><div class="card"><b class="name"></b> <i class="price"></i> <button>Buy</button></div></template>
    <template id="shop-row"><li><span class="x"></span><product-card name="Tea" price="2"></product-card></li></template>
    <product-card name="Coffee" price="3" sale="true" class="first"></product-card>
    <product-card name="Cake" price="4"></product-card>
    <product-card></product-card>
    <ul id="cart"></ul>
    <ul id="rows"></ul>
    <p id="total"></p>
  `)
  const messages = warnings(window)
  run(window, `
    use('product-card')
    remember('cart').asList()
    remember('rows').asListOf('x').with(1)
    when('Buy').isClicked(add(theItem).to('cart'))
    showEach('cart').as('product-card').in('cart')
    showEach('rows').as('shop-row').in('rows')
    show(total('price').of('cart')).in('total')
  `)
  const tags = [...window.document.querySelectorAll('body > product-card')]
  assert.deepEqual(tags.map((tag) => tag.textContent.replace(/\s+/g, ' ').trim()), [
    'Coffee 3 Buy',
    'Cake 4 Buy',
    'Buy',
  ])

  // A button in a tag knows the values of its tag. Numbers are numbers.
  tags[0].querySelector('button').click()
  tags[1].querySelector('button').click()
  assert.equal(text(window, '#total'), '7')
  assert.equal(window.the('cart').value[0].sale, true)
  assert.equal(window.the('cart').value[0].class, undefined)
  assert.deepEqual(texts(window, '#cart .name'), ['Coffee', 'Cake'], 'the same template fills a list')

  // A tag inside another template is filled when its row appears.
  await later(window, 5)
  assert.equal(text(window, '#rows .name'), 'Tea')

  // A tag that appears later is filled too.
  window.document.body.insertAdjacentHTML('beforeend', '<product-card name="Pie" price="5"></product-card>')
  await later(window, 5)
  assert.equal(window.document.querySelector('body > product-card:last-of-type .name').textContent, 'Pie')
  assert.equal(tags[0].querySelectorAll('.card').length, 1, 'a tag is filled once')
  assert.deepEqual(messages, [])
  assert.equal(window.Plain.explain()[0], 'Use the template "product-card" for each <product-card> on the page.')
})

test('use throws plain errors', () => {
  const window = page(`
    <template id="card"><b class="name"></b></template>
    <template id="two-card"><b></b><i></i></template>
    <template id="loop-card"><div><loop-card></loop-card></div></template>
    <loop-card></loop-card>
    <p id="some-text"></p>
  `)
  assert.throws(() => window.use('nothing-card'), /I can't find <template id="nothing-card">/)
  assert.throws(() => window.use('some-text'), /I can't find <template id="some-text">/)
  assert.throws(() => window.use(5), /"use" needs the id of a <template>, like use\("product-card"\)/)
  assert.throws(() => window.use('card'), /needs a "-" in its name.*"card-card"/)
  assert.throws(() => window.use('two-card'), /must have one element around the whole part, but it has 2/)
  assert.throws(() => window.use('loop-card'), /holds a <loop-card> itself/)
})

test('a tag with from follows one remembered item, such as one from a server', async () => {
  const window = page(`
    <template id="user-card"><div class="card"><b class="name"></b> <i class="role"></i> <button>Greet</button></div></template>
    <user-card from="user"></user-card>
    <p id="greeting"></p>
  `)
  const messages = warnings(window)
  const server = fakeFetch(window, { ok: true, json: async () => ({ name: 'Ann', role: 'Design' }) })
  run(window, `
    remember('user').from('user.json')
    remember('greeted').asList()
    use('user-card')
    when('Greet').isClicked(add(theItem).to('greeted'))
  `)
  const card = window.document.querySelector('.card')
  assert.equal(card.style.display, 'none', 'the card is hidden while the item loads')

  server.finish()
  await later(window, 5)
  assert.equal(card.style.display, '')
  assert.equal(card.textContent.replace(/\s+/g, ' ').trim(), 'Ann Design Greet')

  click(window, 'button')
  assert.equal(window.the('greeted').value[0].name, 'Ann')

  // The card follows each change of the item.
  window.the('user').set({ name: 'Ben', role: 'Code' })
  assert.equal(card.textContent.replace(/\s+/g, ' ').trim(), 'Ben Code Greet')
  assert.equal(window.document.querySelectorAll('.card').length, 1)
  assert.deepEqual(messages, [])
})

test('a tag with from needs a name that Plain remembers', () => {
  const window = page('<template id="user-card"><b class="name"></b></template><user-card from="usr"></user-card>')
  window.remember('user').startsAs('')
  assert.throws(() => window.use('user-card'), /I don't remember "usr"\. Did you mean "user"/)
})

test('take reads a part of the answer, and a tag keeps its typed values', async () => {
  const window = page(`
    <template id="weather-card"><div class="card"><b class="city"></b> <i class="temp"></i></div></template>
    <weather-card city="Tokyo" from="tokyo"></weather-card>
    <ul id="list"></ul>
    <p id="bad">bad</p>
  `)
  const messages = warnings(window)
  const answers = {
    '/tokyo': { current: { temp: 21 }, units: {} },
    '/all': [{ current: { temp: 1 } }, { current: { temp: 2 } }],
    '/wrong': { curent: { temp: 3 } },
  }
  window.fetch = async (address) => ({ ok: true, json: async () => answers[address] })
  run(window, `
    remember('tokyo').from('/tokyo').take('current')
    remember('all').from('/all').take('current')
    remember('wrong').from('/wrong').take('current')
    use('weather-card')
    show('bad').onlyIf('wrong').hasFailed()
  `)
  await later(window, 5)
  assert.equal(text(window, '.card'), 'Tokyo 21')
  assert.deepEqual([...window.the('all').value].map((item) => item.temp), [1, 2])
  assert.equal(isShown(window, '#bad'), true)
  assert.match(problemBoxText(window), /The answer from "\/wrong" has no part "current"\. Did you mean "curent"\?/)
  assert.equal(window.Plain.explain()[0], 'Remember tokyo. Load it from "/tokyo". Take the part "current".')
  assert.throws(() => window.remember('x').from('/tokyo').take(5), /"take" needs the name of a part/)
  assert.deepEqual(messages, [])
})

// ---- fillEach ----

test('fillEach loads data for each item of a list, also for an item that comes later', async () => {
  const window = page(`
    <template id="card"><li><b class="city"></b> <i class="temp"></i><button>Star</button></li></template>
    <ul id="list"></ul>
  `)
  const messages = warnings(window)
  const asked = []
  window.fetch = async (address) => {
    asked.push(address)
    const place = new URL(address, 'http://localhost/').searchParams.get('at')
    return { ok: place !== '9,9', json: async () => ({ current: { temp: Number(place.split(',')[0]) * 10 } }) }
  }
  run(window, `
    remember('cities').asListOf('city', 'lat', 'lon').with('A & B', 1, 2).with('Tokyo', 3, 4)
    fillEach('cities').from('/weather?at={lat},{lon}').take('current')
    showEach('cities').as('card').in('list')
    when('Star').isClicked(change('star').of(theItem).to(true))
  `)
  const rows = [...window.document.querySelectorAll('li')]
  assert.deepEqual(texts(window, '.temp'), ['', ''])
  // A change before the answer arrives does not lose the answer.
  rows[0].querySelector('button').click()
  await later(window, 5)
  assert.deepEqual(asked, ['/weather?at=1%2C2'.replace('%2C', ','), '/weather?at=3,4'])
  assert.deepEqual(texts(window, '.temp'), ['10', '30'])
  assert.equal(window.the('cities').value[0].star, true)
  assert.deepEqual([...window.document.querySelectorAll('li')], rows, 'the rows stay')

  window.the('cities').add({ city: 'Lima', lat: 5, lon: 6 })
  await later(window, 5)
  assert.deepEqual(texts(window, '.temp'), ['10', '30', '50'])
  assert.equal(asked.length, 3, 'each item loads once')

  // An item whose data does not load keeps its own parts.
  window.the('cities').add({ city: 'Nowhere', lat: 9, lon: 9 })
  await later(window, 5)
  assert.match(messages[0], /I can't load data for "cities" from "\/weather\?at=9,9"/)
  assert.equal(
    window.Plain.explain()[1],
    'Fill each item of cities from "/weather?at={lat},{lon}". Take the part "current".'
  )
})

test('fillEach throws plain errors', async () => {
  const window = page('')
  window.fetch = async () => ({ ok: true, json: async () => ({}) })
  run(window, `
    remember('cities').asListOf('city').with('Tokyo')
    remember('words').asList('a')
    remember('count').startsAs(0)
  `)
  assert.throws(() => window.fillEach('cities').from('/w?lat={lat}'), /has \{lat\}, but an item of "cities" has no part "lat"/)
  assert.throws(() => window.fillEach('words').from('/w'), /needs items with named parts/)
  assert.throws(() => window.fillEach('count').from('/w'), /"fillEach" needs a list/)
  assert.throws(() => window.fillEach('cities').from(5), /"from" needs a web address/)
})

// ---- llms.txt ----

const llms = fs.readFileSync(path.join(__dirname, '..', 'llms.txt'), 'utf8')

test('llms.txt names each word of Plain', () => {
  const window = page('')
  const missing = Object.keys(window.Plain).filter((word) => !new RegExp(`\\b${word}\\b`).test(llms))
  assert.deepEqual(missing, [])
  assert.match(llms, new RegExp(`the ${Object.keys(window.Plain).length - 3} global names`))
})

test('each full page in llms.txt runs without a problem', async () => {
  const pages = [...llms.matchAll(/```html\n([\s\S]*?)```/g)].map((match) => match[1])
  assert.equal(pages.length, 4)
  for (const html of pages) {
    const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1]
    const window = page(html.replace(/<script[\s\S]*?<\/script>/g, ''))
    const errors = pageErrors(window)
    const messages = warnings(window)
    window.fetch = async () => ({ ok: true, json: async () => [{ title: 'Emma', year: 1815 }] })
    run(window, code)
    await later(window, 5)
    assert.deepEqual([errors, messages, problemBoxText(window)], [[], [], ''], code)
  }
})

test('the single lines in llms.txt are real Plain', async () => {
  const window = page(`
    <button>Go</button><p id="out"></p><ul id="list"></ul>
    <ul id="products"><template><li><b class="name"></b><i class="price"></i></li></template></ul>
  `)
  const errors = pageErrors(window)
  run(window, `
    remember('count').startsAs(2)
    remember('products').asListOf('name', 'price').with('Coffee', 3).with('Cake', 4)
    when('Go').isClicked(set('count').to(the('count').times(2)))
    whenKey('Right').isPressed(increase('count'))
    whenKey('Up').isPressed(increase('count'))
    whenKey('Down').isPressed(decrease('count'))
    showEach('products').sortedBy('price').reversed().in('products')
    show(the('count').plus(1)).in('out')
  `)
  click(window, 'button')
  assert.equal(text(window, '#out'), '5')
  assert.deepEqual(texts(window, '#products .name'), ['Cake', 'Coffee'])
  assert.deepEqual(errors, [])
  assert.equal(problemBoxText(window), '')
})

// ---- fromSheet ----

// The answer of Google for a sheet: JSON with a line of code around it.
function sheetAnswer(rows, types = {}) {
  const [labels, ...data] = rows
  const table = {
    cols: labels.map((label, index) => ({ label, type: types[index] || 'string' })),
    rows: data.map((row) => ({ c: row.map((v) => (v === null ? null : typeof v === 'object' ? v : { v })) })),
  }
  return `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ status: 'ok', table })});`
}

test('fromSheet loads a Google Sheet as a list of items', async () => {
  const window = page(`
    <ul id="list"><template><li><b class="name"></b> <i class="unit-price"></i></li></template></ul>
    <p id="sum"></p><p id="wait">wait</p>
  `)
  const messages = warnings(window)
  const asked = []
  window.fetch = async (address) => {
    asked.push(address)
    return {
      ok: true,
      text: async () =>
        sheetAnswer(
          [
            ['Name', ' Unit price (€) ', '', 'Since'],
            ['Coffee', 3, 'note', { v: 'Date(2024,0,5)', f: '5-1-2024' }],
            [null, null, null, null],
            ['Cake', 4.5, null, null],
          ],
          { 1: 'number', 3: 'date' }
        ),
    }
  }
  run(window, `
    remember('products').fromSheet('https://docs.google.com/spreadsheets/d/abc-123_X/edit?usp=sharing#gid=42')
    showEach('products').in('list')
    show(total('unit-price').of('products')).in('sum')
    show('wait').onlyIf('products').isLoading()
  `)
  assert.equal(isShown(window, '#wait'), true)
  await later(window, 5)
  assert.deepEqual(asked, ['https://docs.google.com/spreadsheets/d/abc-123_X/gviz/tq?tqx=out:json&headers=1&gid=42'])
  assert.deepEqual(
    [...window.the('products').value].map((item) => ({ ...item })),
    [
      { name: 'Coffee', 'unit-price': 3, since: '5-1-2024' },
      { name: 'Cake', 'unit-price': 4.5, since: '' },
    ]
  )
  assert.deepEqual(texts(window, '#list .name'), ['Coffee', 'Cake'])
  assert.equal(text(window, '#sum'), '7.5')
  assert.equal(isShown(window, '#wait'), false)
  assert.deepEqual(messages, [])
  assert.equal(window.Plain.explain()[0], 'Remember products. Load it from a Google Sheet.')
})

test('fromSheet says what to do when the sheet does not load', async () => {
  const window = page('<p id="bad">bad</p><p id="bad2">bad</p>')
  const messages = warnings(window)
  const sheet = 'https://docs.google.com/spreadsheets/d/'
  window.fetch = async (address) =>
    address.includes('/private/')
      ? { ok: true, text: async () => '<html>Sign in</html>' }
      : { ok: true, text: async () => sheetAnswer([['', ''], ['a', 'b']]) }
  run(window, `
    remember('private').fromSheet('${sheet}private/edit')
    remember('unnamed').fromSheet('${sheet}unnamed/edit')
    show('bad').onlyIf('private').hasFailed()
    show('bad2').onlyIf('unnamed').hasFailed()
  `)
  await later(window, 5)
  assert.match(messages[0], /I can't load "private" from the Google Sheet\. In the sheet, click Share and choose "Anyone with the link"/)
  assert.match(problemBoxText(window), /The Google Sheet for "unnamed" has no names in its first row/)
  assert.equal(isShown(window, '#bad'), true)
  assert.equal(isShown(window, '#bad2'), true)
  assert.throws(() => window.remember('a').fromSheet('prices.json'), /"fromSheet" needs the link of a Google Sheet/)
  assert.throws(() => window.remember('b').fromSheet(5), /"fromSheet" needs the link of a Google Sheet/)
  assert.throws(() => window.remember('c').fromSheet(`${sheet}e/2PACX-1v/pubhtml`), /"Publish to the web" link/)
})

// ---- Bugs that another reader found ----

test('a number field gives a number, also in a form', () => {
  const window = page(`
    <input id="age" type="number"><input id="zip">
    <select id="size"><option>1</option><option>2</option></select>
    <input id="volume" type="range" min="0" max="10">
    <form id="f"><input name="amount" type="number"><input name="note"><input name="empty" type="number"><button>Go</button></form>
    <p id="five">five</p><p id="sum"></p>
  `)
  const errors = pageErrors(window)
  run(window, `
    remember('age').startsAs(0)
    remember('zip').startsAs('')
    remember('volume').startsAs(0)
    remember('orders').asList()
    when('age').isTyped(set('age').to(theText))
    when('zip').isTyped(set('zip').to(theText))
    when('volume').isChanged(set('volume').to(theChoice))
    when('f').isSubmitted(add(theForm).to('orders'))
    show('five').onlyIf('age').is(5)
    show(total('amount').of('orders')).in('sum')
  `)
  type(window, '#age', '5')
  assert.equal(window.the('age').value, 5)
  assert.equal(isShown(window, '#five'), true)
  window.the('age').increase()
  assert.equal(window.the('age').value, 6)

  // A normal field keeps its text. "007" must not become 7.
  type(window, '#zip', '007')
  assert.equal(window.the('zip').value, '007')

  change(window, '#volume', (field) => (field.value = '7'))
  assert.equal(window.the('volume').value, 7)

  window.document.querySelector('[name=amount]').value = '12'
  window.document.querySelector('[name=note]').value = '34'
  submit(window, '#f')
  assert.deepEqual({ ...window.the('orders').value[0] }, { amount: 12, note: '34', empty: '' })
  assert.deepEqual(errors, [])
})

test('more than and less than compare typed numbers by size', () => {
  const window = page(`
    <input id="a"><input id="b"><p id="more">more</p><p id="less">less</p>
    <ul id="list"></ul>
  `)
  run(window, `
    remember('a').startsAs('')
    remember('b').startsAs('')
    remember('items').asListOf('n').with('10').with('9').with('100')
    when('a').isTyped(set('a').to(theText))
    when('b').isTyped(set('b').to(theText))
    show('more').onlyIf('a').isMoreThan(the('b'))
    show('less').onlyIf('a').isLessThan(the('b'))
  `)
  type(window, '#a', '10')
  type(window, '#b', '9')
  assert.equal(isShown(window, '#more'), true)
  assert.equal(isShown(window, '#less'), false)
  assert.equal(window.countOf('items').where('n').isMoreThan(9).value, 2)
  // Two texts that are not numbers still go by the alphabet.
  type(window, '#a', 'pear')
  type(window, '#b', 'apple')
  assert.equal(isShown(window, '#more'), true)
})

test('math keeps the exact number between steps', () => {
  const window = page('<p id="a"></p><p id="a2"></p><p id="b"></p><p id="c"></p><p id="d"></p><p id="e"></p>')
  run(window, `
    remember('ten').startsAs(10)
    remember('small').startsAs(0.004)
    remember('prices').asListOf('price').with(0.1).with(0.2)
    remember('third').as(the('ten').dividedBy(3))
    show(the('ten').dividedBy(3).times(3)).in('a')
    show(the('small').times(1)).in('b')
    show(the('ten').dividedBy(3)).in('c')
    show(total('price').of('prices')).in('d')
    show(the('third').times(3)).in('e')
    remember('thirds').asListOf('part').with(3.333).with(3.333)
    show(total('part').of('thirds').times(3)).in('a2')
  `)
  assert.equal(text(window, '#a2'), '20', 'a total also keeps its exact number')
  assert.equal(text(window, '#a'), '10')
  assert.equal(text(window, '#b'), '0.004')
  assert.equal(text(window, '#c'), '3.33', 'a shown result still has 2 decimals')
  assert.equal(text(window, '#d'), '0.3')
  assert.equal(text(window, '#e'), '10')
})

test('text that Plain wrote on the page is not the name of an element', () => {
  const window = page(`
    <form id="f"><input name="task"><button>Add</button></form>
    <ul id="plain-list"></ul>
    <ul id="rich-list"><template><li><span class="task"></span> <button class="task"></button></li></template></ul>
    <p id="empty">Nothing to do.</p>
    <p id="clicks"></p>
  `)
  const errors = pageErrors(window)
  run(window, `
    remember('texts').asList()
    remember('todos').asList()
    remember('clicks').startsAs(0)
    when('f').isSubmitted(add(theField('task')).to('texts'), add(theForm).to('todos'))
    when('Nothing to do.').isClicked(increase('clicks'))
    showEach('texts').in('plain-list')
    showEach('todos').in('rich-list')
    show('Nothing to do.').onlyIf('todos').isEmpty()
    show(the('clicks')).in('clicks')
  `)
  window.document.querySelector('[name=task]').value = 'Nothing to do.'
  submit(window, '#f')
  assert.equal(isShown(window, '#empty'), false)
  assert.equal(isShown(window, '#plain-list li'), true, 'the simple row stays')
  assert.equal(isShown(window, '#rich-list .task'), true, 'the part of the row stays')
  assert.equal(isShown(window, '#rich-list li'), true)
  // A button that shows text of a visitor does not get the name of that text.
  click(window, '#rich-list button')
  assert.equal(text(window, '#clicks'), '0')
  assert.deepEqual(errors, [])
})

test('a button with an icon keeps the name of its text', () => {
  const window = page(`
    <button id="a"><span>+</span> Add one</button>
    <button id="b"><svg><title>bin</title></svg>Remove <b>1</b></button>
    <p id="total"></p>
  `)
  const messages = warnings(window)
  run(window, `
    remember('count').startsAs(0)
    when('Add one').isClicked(increase('count'))
    show('Add one').onlyIf('count').isLessThan(2)
    show(the('count')).in('total')
  `)
  click(window, '#a')
  assert.equal(text(window, '#total'), '1')
  // A click on the icon counts too.
  window.document.querySelector('#a span').click()
  assert.equal(text(window, '#total'), '2')
  assert.equal(isShown(window, '#a'), false)
  assert.deepEqual(messages, [])
})

// ---- Bugs from the second read ----

test('math hides the noise of the computer, and still keeps small numbers', () => {
  const window = page('<p id="a"></p><p id="b"></p><p id="zero">zero</p><p id="c"></p>')
  run(window, `
    remember('x').startsAs(0.1)
    remember('small').startsAs(0.004)
    remember('rest').as(the('x').plus(0.2).minus(0.3))
    show(the('rest')).in('a')
    show(the('small').times(1)).in('b')
    show('zero').onlyIf('rest').is(0)
    show(the('x').plus(0.2)).in('c')
  `)
  assert.equal(text(window, '#a'), '0')
  assert.equal(text(window, '#b'), '0.004')
  assert.equal(isShown(window, '#zero'), true)
  assert.equal(text(window, '#c'), '0.3')
})

test('a button that show fills keeps the name of its text', () => {
  const window = page('<button id="b"></button><p id="count"></p>')
  const messages = warnings(window)
  const errors = pageErrors(window)
  run(window, `
    remember('label').startsAs('Play')
    remember('count').startsAs(0)
    show(the('label')).in('b')
    when('Play').isClicked(increase('count'), set('label').to('Pause'))
    show(the('count')).in('count')
  `)
  click(window, '#b')
  assert.equal(text(window, '#count'), '1')
  assert.equal(text(window, '#b'), 'Pause')
  // The name follows the text. The button is no longer "Play".
  click(window, '#b')
  assert.equal(text(window, '#count'), '1')
  assert.deepEqual([messages, errors], [[], []])
})

test('text of a visitor inside a button of a row is not the name of that button', () => {
  const window = page(`
    <ul id="list"><template><li><button><span class="name"></span></button> <button>Remove <b class="name"></b></button></li></template></ul>
    <button id="reset">Reset</button><p id="count"></p>
  `)
  run(window, `
    remember('count').startsAs(5)
    remember('people').asListOf('name').with('Reset').with('Ann')
    when('Reset').isClicked(set('count').to(0))
    when('Remove').isClicked(remove(theItem).from('people'))
    showEach('people').in('list')
    show(the('count')).in('count')
  `)
  click(window, '#list li button')
  assert.equal(text(window, '#count'), '5', 'a click on the row with the name Reset does nothing')
  // The fixed text of a button in a row is still its name.
  click(window, '#list li button + button')
  assert.deepEqual([...window.the('people').value].map((person) => person.name), ['Ann'])
  click(window, '#reset')
  assert.equal(text(window, '#count'), '0')
})

test('an emptied number field counts as 0, and a division by 0 gives 0', () => {
  const window = page('<input id="n" type="number"><button>More</button><p id="each"></p>')
  const errors = pageErrors(window)
  run(window, `
    remember('people').startsAs(2)
    remember('bill').startsAs(30)
    when('n').isTyped(set('people').to(theText))
    when('More').isClicked(increase('people'))
    show(the('bill').dividedBy(the('people'))).in('each')
  `)
  type(window, '#n', '0')
  assert.equal(text(window, '#each'), '0')
  type(window, '#n', '')
  assert.equal(text(window, '#each'), '0')
  click(window, 'button')
  assert.equal(window.the('people').value, 1)
  assert.equal(text(window, '#each'), '30')
  assert.deepEqual(errors, [])
  assert.equal(problemBoxText(window), '')
})

// ---- Bugs from the big hunt ----

// Loads Plain on a page where the browser already saved these values.
function pageWithSaved(saved, body) {
  const { window } = new JSDOM(`<!doctype html><body>${body}</body>`, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
  })
  for (const [name, text] of Object.entries(saved)) window.localStorage.setItem(`plain:${name}`, text)
  window.console.error = () => {}
  window.eval(source)
  return window
}

const priceForm = `
  <form id="f"><input name="name"><input name="price"></form>
  <p id="sum"></p><p id="n"></p><button>Clear</button>
  <ul id="cart"><template><li><b class="name"></b> <i class="price"></i></li></template></ul>
`
const priceLines = `
  remember('cart').asList().forever()
  show('Total: ', total('price').of('cart')).in('sum')
  show(countOf('cart')).in('n')
  showEach('cart').in('#cart')
  when('f').isSubmitted(add(theForm).to('cart'))
  when('Clear').isClicked(empty('cart'))
`

test('a line with a problem does not stop the other lines', () => {
  const window = page(priceForm)
  const errors = pageErrors(window)
  run(window, priceLines)
  window.document.querySelector('[name=name]').value = 'Tea'
  window.document.querySelector('[name=price]').value = 'three'
  submit(window, '#f')
  assert.equal(errors.length, 1)
  assert.match(problemBoxText(window), /can't add up "price"/)
  assert.equal(text(window, '#n'), '1')
  assert.deepEqual(texts(window, '#cart .name'), ['Tea'])
  assert.equal(window.document.querySelector('[name=name]').value, '')
})

test('a bad saved value does not stop the script after a reload', () => {
  const window = pageWithSaved({ cart: '[{"name":"Tea","price":"three"}]' }, priceForm)
  run(window, priceLines)
  assert.match(problemBoxText(window), /can't add up "price"/)
  assert.deepEqual(texts(window, '#cart .name'), ['Tea'])
  click(window, 'button')
  assert.equal(text(window, '#sum'), 'Total: 0')
  assert.deepEqual(texts(window, '#cart .name'), [])
})

test('an action with a problem does not stop the next action or the next line', () => {
  const window = page('<button>Go</button>')
  pageErrors(window)
  run(window, `
    remember('word').startsAs('a')
    remember('n').startsAs(0)
    when('Go').isClicked(increase('word'), increase('n'))
    when('Go').isClicked(increase('n'))
  `)
  click(window, 'button')
  assert.equal(window.the('n').value, 2)
})

test('two actions on theItem in one line both use the item as it is now', () => {
  const window = page(`<ul id="l"><template><li><span class="task"></span>
    <button>Finish</button><button>Archive</button></li></template></ul>`)
  const errors = pageErrors(window)
  run(window, `
    remember('todos').asListOf('task', 'done', 'day').with('a', false, '').with('b', false, '')
    remember('old').asList()
    showEach('todos').in('l')
    when('Finish').isClicked(change('done').of(theItem).to(true), change('day').of(theItem).to('today'))
    when('Archive').isClicked(change('done').of(theItem).to(true), add(theItem).to('old'), remove(theItem).from('todos'))
  `)
  click(window, '#l li button')
  assert.deepEqual({ ...window.the('todos').value[0] }, { task: 'a', done: true, day: 'today' })
  window.document.querySelectorAll('#l li')[1].querySelectorAll('button')[1].click()
  assert.deepEqual(texts(window, '.task'), ['a'])
  assert.equal(window.the('old').value[0].done, true)
  assert.deepEqual(errors, [])
})

test('after and a remembered item follow an item that changed', async () => {
  const window = page(`<ul id="l"><template><li><span class="task"></span>
    <button>Remove</button><button>Pick</button></li></template></ul><button id="star">Star</button>`)
  const errors = pageErrors(window)
  run(window, `
    remember('todos').asListOf('task', 'stars').with('a', 0)
    remember('picked').startsAs('')
    showEach('todos').in('l')
    when('Remove').isClicked(after(0.02).seconds(remove(theItem).from('todos')))
    when('Pick').isClicked(set('picked').to(theItem))
    when('Star').isClicked(change('stars').of(the('picked')).by(1))
  `)
  window.document.querySelectorAll('li button')[1].click()
  click(window, '#star')
  click(window, '#star')
  assert.equal(window.the('todos').value[0].stars, 2)
  assert.equal(window.the('picked').value.stars, 2)
  click(window, 'li button')
  click(window, '#star')
  await later(window, 60)
  assert.equal(window.the('todos').value.length, 0)
  assert.deepEqual(errors, [])
})

test('change changes the row that was clicked', () => {
  const window = page(`
    <ul id="products"><template><li><b class="name"></b><button>Add</button><button>Take back</button></li></template></ul>
    <ul id="cart"><template><li><b class="amount"></b><button>More</button></li></template></ul>`)
  run(window, `
    remember('products').asListOf('name', 'amount').with('Coffee', 1)
    remember('cart').asList()
    showEach('products').in('#products')
    showEach('cart').in('#cart')
    when('Add').isClicked(add(theItem).to('cart'))
    when('Take back').isClicked(remove(theItem).from('cart'))
    when('More').isClicked(change('amount').of(theItem).by(1))
  `)
  click(window, '#products button')
  click(window, '#products button')
  window.document.querySelectorAll('#cart button')[1].click()
  assert.deepEqual(texts(window, '#cart .amount'), ['1', '2'])
  assert.equal(window.the('products').value[0].amount, 1)
  // The row of the product still knows its copies in the cart.
  window.document.querySelectorAll('#products button')[1].click()
  assert.deepEqual(texts(window, '#cart .amount'), ['2'])
})

test('a button with the name of an HTML tag does not catch other clicks', () => {
  const window = page('<button>Subject</button><button>Body</button><p><b id="bold">x</b></p><button>menu</button><menu id="m"></menu>')
  run(window, `
    remember('tab').startsAs('Subject')
    remember('n').startsAs(0)
    choose('tab').from('Subject', 'Body')
    when('menu').isClicked(increase('n'))
    mark('body').as('dark')
  `)
  const [subject, body, menu] = window.document.querySelectorAll('button')
  body.click()
  assert.equal(window.the('tab').value, 'Body')
  subject.click()
  assert.equal(window.the('tab').value, 'Subject')
  click(window, '#m')
  assert.equal(window.the('n').value, 0)
  menu.click()
  assert.equal(window.the('n').value, 1)
  assert.equal(window.document.body.className, 'dark')
})

test('a sheet with another column name than the template shows the problem', async () => {
  const window = page('<ul id="l"><template><li><b class="name"></b></li></template></ul>')
  window.console.error = () => {}
  window.fetch = async () => ({ ok: true, text: async () => sheetAnswer([['Title'], ['Dune']]) })
  run(window, `
    remember('books').fromSheet('https://docs.google.com/spreadsheets/u/1/d/abc/edit')
    showEach('books').in('l')
  `)
  await later(window, 20)
  assert.match(problemBoxText(window), /has no place for the item.*"title"/)
})

test('a sheet with two equal names or a name of symbols keeps the columns', async () => {
  const window = page()
  const messages = warnings(window)
  window.fetch = async () => ({ ok: true, text: async () => sheetAnswer([['Name', 'name ', '€'], ['a', 'b', 'c']]) })
  run(window, `remember('books').fromSheet('https://docs.google.com/spreadsheets/d/abc/edit')`)
  await later(window, 20)
  assert.deepEqual({ ...window.the('books').value[0] }, { name: 'a', 'name-2': 'b', 'column-3': 'c' })
  assert.equal(messages.length, 2)
})

test('forever repairs broken data and ignores a saved value that is not a list', () => {
  const window = pageWithSaved({ count: '{oops', todos: '5' }, '<ul id="l"></ul>')
  const messages = warnings(window)
  run(window, `
    remember('count').startsAs(0).forever()
    remember('todos').asList('a').forever()
    remember('nothing').startsAs().forever()
    showEach('todos').in('l')
  `)
  window.the('count').set(5)
  assert.equal(window.localStorage.getItem('plain:count'), '5')
  assert.equal(window.localStorage.getItem('plain:nothing'), null)
  assert.deepEqual(texts(window, 'li'), ['a'])
  assert.deepEqual(messages, [])
})

test('a problem on the page is not a failed load, and changes still save', async () => {
  const window = page('<ul id="l"><template><li><b class="title"></b></li></template></ul><p id="failed"></p>')
  window.console.error = () => {}
  const calls = []
  window.fetch = async (address, options) => {
    calls.push(options ? options.method : 'GET')
    return { ok: true, json: async () => [{ name: 'a' }] }
  }
  run(window, `
    remember('books').from('b.json').andSaveChanges()
    showEach('books').in('l')
    show('failed').onlyIf('books').hasFailed()
  `)
  await later(window, 20)
  assert.match(problemBoxText(window), /has no place/)
  assert.equal(isShown(window, '#failed'), false)
  window.the('books').set([{ title: 'b' }])
  await later(window, 20)
  assert.deepEqual(calls, ['GET', 'PUT'])
})

test('a change during the load stays and is saved, and a failed load says that it does not save', async () => {
  const window = page()
  const messages = warnings(window)
  const bodies = []
  let answer
  window.fetch = (address, options) => {
    if (options) bodies.push(options.body)
    if (options) return Promise.resolve({ ok: true })
    if (address === 'bad.json') return Promise.resolve({ ok: false })
    return new Promise((resolve) => {
      answer = () => resolve({ ok: true, json: async () => ['server'] })
    })
  }
  run(window, `
    remember('todos').from('todos.json').andSaveChanges()
    remember('bad').from('bad.json').andSaveChanges()
  `)
  window.the('todos').add('mine')
  answer()
  await later(window, 20)
  assert.deepEqual([...window.the('todos').value], ['server', 'mine'])
  assert.deepEqual(bodies, ['["server","mine"]'])
  window.the('bad').add('x')
  await later(window, 5)
  assert.match(messages[messages.length - 1], /can't save "bad".*did not load/)
})

test('pages copes with an odd address, and an anchor keeps the page open', async () => {
  const window = page('<div id="home"></div><div id="menu"><h2 id="faq">FAQ</h2></div><a id="new" href="#home">Home</a><p id="o"></p>')
  const errors = pageErrors(window)
  window.location.hash = '#50%'
  run(window, "pages('home', 'menu')\nshow('ran').in('o')")
  assert.equal(text(window, '#o'), 'ran')
  window.location.hash = '#menu'
  await later(window, 20)
  window.location.hash = '#faq'
  await later(window, 20)
  assert.equal(isShown(window, '#menu'), true)
  assert.equal(window.location.hash, '#faq')
  // A click with the Ctrl key opens a new tab. That is for the browser.
  const event = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
  window.document.querySelector('#new').dispatchEvent(event)
  assert.equal(isShown(window, '#menu'), true)
  assert.deepEqual(errors, [])
})

test('an empty name is a problem', () => {
  const window = page('<p>x</p>')
  assert.throws(() => window.show('Hi').in(''), /name of an element/)
  assert.throws(() => window.when(''), /name of an element/)
})

test('a checkbox in a form gives true or false, and several choices give a list', () => {
  const window = page(`<form id="f"><input name="task" value="x"><input type="checkbox" name="urgent">
    <input type="checkbox" name="tag" value="a" checked><input type="checkbox" name="tag" value="b" checked>
    <select name="m" multiple><option selected>1</option><option selected>2</option></select>
    <input type="radio" name="size" value="s"></form>`)
  run(window, `
    remember('todos').asList()
    when('f').isSubmitted(add(theForm).to('todos'))
  `)
  submit(window, '#f')
  assert.equal(
    JSON.stringify(window.the('todos').value[0]),
    '{"task":"x","tag":["a","b"],"m":["1","2"],"urgent":false,"size":""}'
  )
  window.document.querySelector('[name=urgent]').checked = true
  submit(window, '#f')
  assert.equal(window.the('todos').value[1].urgent, true)
})

test('a form in a row shows the new value after it is sent', () => {
  const window = page(`<ul id="l"><template><li><form class="edit"><input class="task" name="task"></form></li></template></ul>`)
  run(window, `
    remember('todos').asListOf('task').with('milk')
    showEach('todos').in('l')
    when('edit').isSubmitted(change('task').of(theItem).to(theField('task')))
  `)
  const field = window.document.querySelector('li input')
  field.value = 'bread'
  submit(window, 'li form')
  assert.equal(window.the('todos').value[0].task, 'bread')
  assert.equal(field.value, 'bread')
  // A form that changes nothing goes back to the text of the item.
  field.closest('form').reset()
  assert.equal(field.value, 'bread')
})

test('onlyIf keeps the own display of an element, and shows a hidden one', () => {
  const window = page('<div id="row" style="display: flex"></div><p id="msg" hidden></p>')
  run(window, `
    remember('open').startsAs(true)
    show('row').onlyIf('open').is(true)
    show('msg').onlyIf('open').is(true)
  `)
  const row = window.document.querySelector('#row')
  assert.equal(row.style.display, 'flex')
  assert.equal(window.document.querySelector('#msg').hidden, false)
  window.the('open').set(false)
  assert.equal(row.style.display, 'none')
  window.the('open').set(true)
  assert.equal(row.style.display, 'flex')
})

test('text on two lines in the HTML is still a name', () => {
  const window = page('<p>Nothing\n    to do.</p>')
  run(window, "remember('todos').asList('a')\nshow('Nothing to do.').onlyIf('todos').isEmpty()")
  assert.equal(isShown(window, 'p'), false)
})

test('thatContain does not look in true and false', () => {
  const window = page('<ul id="l"><template><li class="task"></li></template></ul>')
  run(window, `
    remember('todos').asListOf('task', 'done').with('Milk', false).with('Tea', true)
    showEach('todos').thatContain('s').in('l')
  `)
  assert.deepEqual(texts(window, 'li'), [])
})

test('sorted puts typed decimals and negative numbers in order', () => {
  const window = page('<ul id="l"></ul>')
  run(window, "remember('n').asList('1.5', '1.25', '-3', '-10', 10)\nshowEach('n').sorted().in('l')")
  assert.deepEqual(texts(window, 'li'), ['-10', '-3', '1.25', '1.5', '10'])
})

test('rounding does not lose a cent', () => {
  const window = page()
  run(window, "remember('p').startsAs(16.65)\nremember('q').startsAs(2.01)")
  assert.equal(window.the('p').dividedBy(2).value, 8.33)
  assert.equal(window.the('p').dividedBy(-2).value, -8.33)
  assert.equal(window.the('q').times(0.5).value, 1.01)
  assert.equal(window.the('p').times(0).plus(1234567890123456).value, 1234567890123456)
})

test('a template in a table with a header row works', () => {
  const window = page('<table id="t"><tr><th>Name</th></tr><template><tr><td class="name"></td></tr></template></table>')
  run(window, "remember('people').asListOf('name').with('Ann').with('Bob')\nshowEach('people').in('t')")
  assert.deepEqual(texts(window, 'tr'), ['Name', 'Ann', 'Bob'])
  assert.equal(window.document.querySelector('td').closest('tbody') !== null, true)
})

const productCard = '<template id="p-card"><div><b class="name"></b><i class="price"></i><button>Buy</button></div></template>'

test('a card empties the parts that the new item does not have', () => {
  const window = page(`${productCard}<p-card from="sel"></p-card>`)
  run(window, "remember('sel').startsAs('')\nuse('p-card')")
  window.the('sel').set({ name: 'A', price: 1 })
  window.the('sel').set({ name: 'B' })
  assert.equal(text(window, 'p-card b'), 'B')
  assert.equal(text(window, 'p-card i'), '')
})

test('a value on a tag is a number only when it is written as one', () => {
  const window = page(`${productCard}<p-card name="0612345678" price="2.50"></p-card><p-card name="1e3" price="-3"></p-card>`)
  run(window, "remember('cart').asList()\nuse('p-card')\nwhen('Buy').isClicked(add(theItem).to('cart'))")
  for (const button of window.document.querySelectorAll('p-card button')) button.click()
  assert.deepEqual(JSON.stringify(window.the('cart').value), '[{"name":"0612345678","price":2.5},{"name":"1e3","price":-3}]')
})

test('use twice fills a tag once, and a hidden tag stays hidden', () => {
  const window = page(`${productCard}<p-card name="A" hidden></p-card>`)
  const messages = warnings(window)
  run(window, "use('p-card')\nuse('p-card')")
  assert.equal(window.document.querySelectorAll('p-card div').length, 1)
  assert.equal(window.document.querySelector('p-card').style.display, '')
  assert.match(messages[0], /already use/)
})

test('a row does not write in the card inside it', () => {
  const window = page(`${productCard}<ul id="l"><template><li><i class="name"></i><p-card name="fixed"></p-card></li></template></ul>`)
  run(window, `
    use('p-card')
    remember('items').asListOf('name').with('row')
    showEach('items').in('l')
  `)
  return later(window).then(() => {
    run(window, "after(0).seconds(change('name').ofEach('items').to('new'))")
    return later(window, 20)
  }).then(() => {
    assert.equal(text(window, 'li > i'), 'new')
    assert.equal(text(window, 'li b'), 'fixed')
  })
})

test('a change to each item saves once, and no change does not save', () => {
  const window = page()
  run(window, "remember('todos').asListOf('task', 'done').with('a', false).with('b', false)")
  let runs = 0
  window.showEach(() => (runs++, window.the('todos').value.map(() => 'x'))).in('body')
  runs = 0
  const [all, again, none] = [
    window.change('done').ofEach('todos').to(true),
    window.change('done').ofEach('todos').to(true),
    window.remove(window.each).from('todos').where('task').is('zzz'),
  ]
  all({})
  assert.equal(runs, 1)
  again({})
  none({})
  assert.equal(runs, 1)
})

test('null shows as nothing in a row, and a list with commas', () => {
  const window = page('<ul id="l"><template><li><b class="title"></b><i class="year"></i><u class="tags"></u></li></template></ul>')
  run(window, "remember('books').startsAs([{ title: 'Dune', year: null, tags: ['a', 'b'] }])\nshowEach('books').in('l')")
  assert.equal(text(window, 'li'), 'Dunea, b')
})

test('the button is the element when its text is in a span', () => {
  const window = page('<button id="b"><i></i><span>Reset</span></button><button id="c"><span>Home</span></button>')
  run(window, `
    remember('count').startsAs(0)
    remember('tab').startsAs('Home')
    show('Reset').onlyIf('count').isMoreThan(0)
    choose('tab').from('Home')
  `)
  assert.equal(isShown(window, '#b'), false)
  assert.equal(window.document.querySelector('#c').className, 'chosen')
})

test('when works on other text, and isSubmitted on the text of the send button', () => {
  const window = page('<h2>Open menu</h2><form id="f"><input name="a"><button>Add</button></form>')
  run(window, `
    remember('n').startsAs(0)
    when('Open menu').isClicked(increase('n'))
    when('Add').isSubmitted(increase('n'))
  `)
  click(window, 'h2')
  assert.equal(window.the('n').value, 1)
  assert.equal(submit(window, '#f').defaultPrevented, true)
  assert.equal(window.the('n').value, 2)
})

test('one click on a label counts once', () => {
  const window = page('<div id="card"><label>Done <input type="checkbox" id="box"></label></div>')
  run(window, `
    remember('n').startsAs(0)
    remember('m').startsAs(0)
    when('card').isClicked(increase('n'))
    when('box').isClicked(increase('m'))
  `)
  click(window, 'label')
  assert.deepEqual([window.the('n').value, window.the('m').value], [1, 1])
  click(window, '#box')
  assert.deepEqual([window.the('n').value, window.the('m').value], [2, 2])
})

test('whenKey ignores shortcuts and works after a click on a checkbox', () => {
  const window = page('<input type="checkbox" id="box"><input id="field">')
  const errors = pageErrors(window)
  run(window, "remember('n').startsAs(0)\nwhenKey('c').isPressed(increase('n'))")
  const send = (selector, options) =>
    window.document.querySelector(selector).dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, ...options }))
  send('body', { key: 'c', ctrlKey: true })
  send('body', { key: 'c', metaKey: true })
  send('#field', { key: 'c' })
  window.document.body.dispatchEvent(new window.Event('keydown', { bubbles: true }))
  assert.equal(window.the('n').value, 0)
  send('#box', { key: 'c' })
  assert.equal(window.the('n').value, 1)
  assert.deepEqual(errors, [])
})

test('withoutGlobalNames leaves the names of a later script alone', () => {
  const window = page()
  run(window, 'function add(a, b) { return a + b }')
  run(window, 'var set = function () { return 7 }')
  run(window, 'Plain.withoutGlobalNames()')
  assert.equal(window.add(1, 2), 3)
  assert.equal(window.set(), 7)
  assert.equal(window.when, undefined)
})

test('a problem from a script in the head shows on the page', async () => {
  const html = `<!doctype html><html><head><script>${source}</script>
    <script>show('x').in('total')</script></head><body><p id="total"></p></body></html>`
  const { VirtualConsole } = require('jsdom')
  const { window } = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', virtualConsole: new VirtualConsole() })
  await later(window, 20)
  assert.match(problemBoxText(window), /can't find "total".*end of the <body>/)
})

test('a word that does not exist gets a kind message', () => {
  const window = page('<p id="a"></p>')
  const report = (code) => {
    let caught
    try { run(window, code) } catch (error) { caught = error }
    window.dispatchEvent(new window.ErrorEvent('error', { error: caught, message: String(caught), lineno: 4 }))
    return problemBoxText(window)
  }
  run(window, "remember('count').startsAs(0)")
  assert.match(report("incraese('count')"), /no word "incraese"\. Did you mean "increase"\?/)
  assert.match(report('increase(count)'), /Put quotes around the name: "count"/)
  assert.match(report('show('), /can't read your code/)
})

test('a wrong next word gets a kind message', () => {
  const window = page('<p id="a"></p><button>Go</button>')
  run(window, "remember('count').startsAs(0)")
  assert.throws(() => run(window, "show('x').inn('a')"), /"\.inn" does not work after show\("x"\)\. Did you mean "in"\?/)
  assert.throws(() => run(window, "show('x').in('a').onlyIf('count').is(0)"), /Nothing can come after/)
  assert.throws(() => run(window, "remember('q').asListOf('name').forever().with('A')"), /Nothing can come after/)
  assert.throws(() => run(window, "remember('b').from('b.json').take('x').andSaveChanges()"), /Nothing can come after/)
})

test('theChoice works for a group of radio buttons, and theText for editable text', () => {
  const window = page(`<fieldset id="size"><input type="radio" name="s" value="big"></fieldset><div id="note" contenteditable>hello</div>`)
  run(window, `
    remember('size').startsAs('')
    remember('note').startsAs('')
    when('#size').isChanged(set('size').to(theChoice))
    when('#note').isTyped(set('note').to(theText))
  `)
  window.document.querySelector('input').dispatchEvent(new window.Event('change', { bubbles: true }))
  window.document.querySelector('#note').dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(window.the('size').value, 'big')
  assert.equal(window.the('note').value, 'hello')
})

test('a hard problem takes the place of the soft warning about the same name', () => {
  const window = page()
  warnings(window)
  run(window, "remember('n').startsAs(0)\nwhen('totl').isClicked(increase('n'))")
  let caught
  try { run(window, "show('x').in('totl')") } catch (error) { caught = error }
  window.dispatchEvent(new window.ErrorEvent('error', { error: caught }))
  assert.doesNotMatch(problemBoxText(window), /keep listening/)
  assert.match(problemBoxText(window), /show\("x"\)\.in\("totl"\)/)
})

test('one bad action gives one message', async () => {
  const window = page('<button>X</button>')
  const messages = warnings(window)
  run(window, "remember('n').startsAs(0)")
  assert.throws(() => run(window, "when('X').isClicked(set('n').to(0), set('n'))"), /set\("n"\) is not finished|needs an action/)
  await later(window, 10)
  assert.deepEqual(messages, [])
})

test('sortedBy a misspelled part and more than on a list say so', () => {
  const window = page('<ul id="l"><template><li class="price"></li></template></ul><p id="x"></p>')
  const messages = warnings(window)
  run(window, "remember('p').asListOf('price').with(2)\nshowEach('p').sortedBy('prise').in('l')")
  assert.match(messages[0], /"prise".*Did you mean "price"/)
  assert.throws(() => window.show('x').onlyIf('p').isMoreThan(0), /countOf\("p"\)/)
})

test('asList takes a list with brackets too, and show fills a field', () => {
  const window = page('<ul id="l"></ul><input id="qty">')
  run(window, "remember('fruit').asList(['Apple', 'Pear'])\nshowEach('fruit').in('l')\nshow(countOf('fruit')).in('qty')")
  assert.deepEqual(texts(window, 'li'), ['Apple', 'Pear'])
  assert.equal(window.document.querySelector('#qty').value, '2')
})

test('remove each where can use a field of the form', () => {
  const window = page('<form id="f"><input name="task" value="a"></form>')
  run(window, `
    remember('todos').asListOf('task').with('a').with('b')
    when('f').isSubmitted(remove(each).from('todos').where('task').is(theField('task')))
  `)
  submit(window, '#f')
  assert.deepEqual([...window.the('todos').value].map((todo) => todo.task), ['b'])
})
