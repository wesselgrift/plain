# Plain

Plain makes a web page react to clicks and typing. You describe what must happen, in lines that read like sentences.

```js
remember('count').startsAs(0)

when('Add one').isClicked(increase('count'))

show('Total: ', the('count')).in('total')
```

Read it aloud: *Remember a count that starts as 0. When "Add one" is clicked, increase the count. Show "Total: " and the count in the total.*

## Start

You need one file: `plain.js`. Put it next to your HTML file. There is nothing to install.

Add two script tags at the **end** of the `<body>`. The first loads Plain. The second holds your own lines.

```html
<body>
  ... your page ...

  <script src="plain.js"></script>
  <script>
    // your lines go here
  </script>
</body>
```

Open the HTML file in your browser. That is all.

## Two things to know first

**1. You name parts of the page the way you see them.**
For a button, use the text on it: `'Add one'`.
For other parts, give them an `id` in the HTML and use that: `'total'` is `<p id="total">`.
A `class` also works. Then the name stands for every element with that class.

**2. You name the things Plain must remember.**
`remember('count').startsAs(0)` makes a value with the name `count`.
After that, `'count'` is its name in every other line.
Write `the('count')` in a place where you could also write text. So `show('Total: ', the('count'))` shows the text "Total: " and then the count.

## Example: a counter

```html
<p id="total"></p>
<button>Add one</button>
<button>Reset</button>

<script src="plain.js"></script>
<script>
  remember('count').startsAs(0)

  when('Add one').isClicked(increase('count'))
  when('Reset').isClicked(set('count').to(0))

  show('Total: ', the('count')).in('total')
  show('Reset').onlyIf('count').isMoreThan(0)
</script>
```

Line by line:

1. Remember a count. It starts as 0.
2. When "Add one" is clicked, increase the count.
3. When "Reset" is clicked, set the count to 0.
4. Show "Total: " and the count in the total. Plain keeps it up to date.
5. Show "Reset" only if the count is more than 0.

Open [examples/counter.html](examples/counter.html) to try it. You can change the code on that page and see the result.

## Example: a todo list

```html
<form id="todo-form">
  <input name="task">
  <button>Add</button>
</form>

<ul id="todo-list">
  <template>
    <li><span class="task"></span> <button>Remove</button></li>
  </template>
</ul>

<p>Nothing to do.</p>

<script src="plain.js"></script>
<script>
  remember('todos').asList().forever()

  when('todo-form').isSubmitted(add(theForm).to('todos'))
  when('Remove').isClicked(remove(theItem).from('todos'))

  showEach('todos').in('todo-list')
  show('Nothing to do.').onlyIf('todos').isEmpty()
</script>
```

Line by line:

1. Remember the todos as a list. The list starts empty. Keep it forever, so it is still there after a reload.
2. When the todo form is sent, add the form to the todos. Plain empties the form after that.
3. When "Remove" is clicked, remove the item of that row from the todos.
4. Show each todo in the todo list.
5. Show "Nothing to do." only if the todos are empty.

How does Plain know where the text goes? By name. The field has `name="task"`. The `<template>` holds the HTML of one row. In that row, the element with `class="task"` gets the task.

Open [demo/todo.html](examples/todo.html) to try it.

## More examples

[examples/index.html](examples/index.html) lists all the examples.

Each page shows the code next to the result. You can change the code on the page.

[examples/playground.html](examples/playground.html) is a page to write your own Plain. It can start from each example, and "Copy link" gives a link that holds your code.

| Example | What it shows |
| --- | --- |
| [Greeting](examples/greeting.html) | The page follows what you type. |
| [Tabs](examples/tabs.html) | Choose one out of three buttons. |
| [Dialog](examples/dialog.html) | A box that asks "Are you sure?". |
| [Light switch](examples/light-switch.html) | One value changes the text, the buttons and the colors. |
| [Search](examples/search.html) | A list that shows only the items with the text you type. |
| [Letter counter](examples/letter-counter.html) | Counts letters and warns when there are too many. |
| [Sign-up form](examples/sign-up.html) | A form that reacts while you type and after you send it. |
| [Shopping cart](examples/cart.html) | Two lists and a total price. |
| [Guestbook](examples/guestbook.html) | A form with two fields that fills a list. |
| [Steps](examples/steps.html) | Three steps with Next and Back. |
| [Stopwatch](examples/stopwatch.html) | Something that happens every second. |
| [Tickets](examples/tickets.html) | Plain does the math. |
| [Order](examples/order.html) | A menu and a checkbox. |
| [Hint](examples/hint.html) | Something that shows while the mouse is over a button. |
| [Books](examples/books.html) | A list that comes from a file on a server. |
| [Scoreboard](examples/scoreboard.html) | Two lists share one template, and each row has its own number. |
| [Cards](examples/cards.html) | One card, used as a tag in the HTML and as a row in a list. |
| [Profile](examples/profile.html) | One card that fills itself with one item from a server. |
| [Weather](examples/weather.html) | A list of cities in the code, with live weather for each one. |
| [Sheet](examples/sheet.html) | A list that comes from a Google Sheet. |
| [Pages](examples/pages.html) | Three pages in one file, with links and the back button. |

## All the words

The same list is in [docs.html](docs.html), as a page with a table of contents.

### Remember

| Line | What it does |
| --- | --- |
| `remember('count').startsAs(0)` | Remembers a number or a text with a name. |
| `remember('todos').asList()` | Remembers a list that starts empty. |
| `remember('fruits').asList('Apple', 'Banana')` | Remembers a list that starts with these items. |
| `remember('products').asListOf('name', 'price')` | Remembers a list of items with named parts. Add each item with `.with(...)`. |
| `remember('todos').asList().forever()` | Add `.forever()` to keep the value after the page reloads. |
| `remember('books').from('books.json')` | Remembers a list that Plain loads from a web address. |
| `remember('prices').fromSheet('https://docs.google.com/spreadsheets/d/.../edit')` | Remembers a list that Plain loads from a Google Sheet. The first row holds the names of the parts. Share the sheet with "Anyone with the link". |
| `remember('weather').from(address).take('current')` | Takes one named part out of the answer of the server. |
| `remember('todos').from('/api/todos').andSaveChanges()` | Loads the list, and sends it back to that address after each change. |
| `remember('left').as(countOf('todos'))` | Gives a name to a value that follows other values. |
| `the('count')` | Stands for the value, in a place where you could also write text. |
| `countOf('todos')` | Stands for the number of items in a list, or the number of letters in a text. |
| `countOf('todos').where('done').is(true)` | Stands for the number of items that pass a test on one named part. |
| `total('price').of('cart')` | Stands for the sum of one named part of each item in a list. |

A list from a web address starts empty. Plain fills it when the data arrives. The data must be JSON, and a page that you open from your disk cannot load it. Put the page on a web server.

### Math

After `the('tickets')` you can write `.plus(...)`, `.minus(...)`, `.times(...)` and `.dividedBy(...)`.

```js
show('Total: €', the('tickets').times(12)).in('total')
show('Each pays €', the('bill').dividedBy(the('people'))).in('share')
```

The result stays up to date when a value changes.

A result has 2 decimals at most: 10 divided by 3 is 3.33. The next step of a sum uses the exact number, so 10 divided by 3, times 3, is 10. A division by 0 gives 0.

For a number that a visitor types, use `<input type="number">`. That field gives a number. A normal field gives text.

### Things that happen

| Line | Happens when |
| --- | --- |
| `when('Add one').isClicked(...)` | someone clicks it. |
| `when('todo-form').isSubmitted(...)` | someone sends the form. The page does not reload, and Plain empties the form. |
| `when('name-field').isTyped(...)` | someone types in the field. |
| `when('size').isChanged(...)` | someone picks from a menu or ticks a checkbox. |
| `when('card').isHovered(...)` | the mouse moves over it. |
| `when('card').isNoLongerHovered(...)` | the mouse leaves it. |
| `whenKey('Escape').isPressed(...)` | someone presses that key. |

Put what must happen between the brackets. For more than one thing, put a comma between them:

```js
when('Reset').isClicked(set('count').to(0), set('message').to('Start again'))
```

`when` also works for elements that appear later, such as rows in a list.

For `whenKey`, use the name on the key: `'Enter'`, `'Escape'`, `'Space'`, `'Left'`, or a letter such as `'a'`. While someone types in a field, only Escape works, so typing a text does not set things off.

| Line | Happens |
| --- | --- |
| `every(1).second(increase('seconds'))` | each second. |
| `every(5).seconds(...).onlyIf('clock').is('running')` | every 5 seconds, but only while the test is true. |
| `after(3).seconds(set('note').to(''))` | once, 3 seconds after the page opens. |
| `choose('tab').from('Home', 'Prices', 'Contact')` | when someone clicks one of these buttons. It sets `tab` to the text of that button. |

`choose` also gives the chosen button the class `chosen`, so your CSS can make it stand out.

`after` also works as an action. This shows a note for 2 seconds after a click:

```js
when('Save').isClicked(set('note').to('Saved'), after(2).seconds(set('note').to('')))
```

A line that says when can end with a test. The actions then run only while the test is true:

```js
when('More').isClicked(increase('tickets')).onlyIf('tickets').isLessThan(10)
```

Plain has no "if" and no "else". For the other case, write a second line with the opposite test.

### What must happen

| Line | What it does |
| --- | --- |
| `increase('count')` | Adds 1. For numbers only. |
| `decrease('count')` | Subtracts 1. For numbers only. |
| `set('count').to(0)` | Replaces the value. |
| `add('Milk').to('todos')` | Adds an item to a list. |
| `remove(theItem).from('todos')` | Removes an item from a list. |
| `change('done').of(theItem).to(true)` | Changes one named part of an item in a list. |
| `change('goals').of(theItem).by(1)` | Adds a number to one named part of an item. |
| `change('done').ofEach('todos').to(true)` | Changes that part of each item in the list. |
| `remove(each).from('todos').where('done').is(true)` | Removes each item that passes the test. |
| `empty('todos')` | Makes a list or a text empty. |

These words stand for details of what happened:

| Word | What it stands for |
| --- | --- |
| `theForm` | All the fields of the form that was sent. A checkbox gives `true` or `false`. |
| `theField('task')` | The text of one field of that form. |
| `theText` | The text that was typed. A field with `type="number"` gives a number. |
| `theChoice` | What was picked. For a checkbox this is `true` or `false`. |
| `theItem` | The item of the row that was clicked or typed in. |

```js
when('name-field').isTyped(set('name').to(theText))
show('Hello ', the('name')).in('greeting')
```

### Show

| Line | What it does |
| --- | --- |
| `show('Hello').in('greeting')` | Puts text in an element. |
| `show('Total: ', the('count')).in('total')` | Puts text and values in an element, and keeps it up to date. |
| `show('Reset').onlyIf('count').isMoreThan(0)` | Shows the element only when the test is true. |
| `showEach('todos').in('todo-list')` | Shows one row per item. |
| `showEach('fruits').thatContain(the('search')).in('fruit-list')` | Shows only the items with that text in them. |
| `showEach('todos').where('done').is(false).in('todo-list')` | Shows only the items that pass a test on one named part. |
| `showEach('products').sortedBy('price').in('product-list')` | Shows the items in order of one named part. |
| `showEach('fruits').sorted().in('fruit-list')` | Shows a list of texts or numbers in order. |
| `showEach('todos').reversed().in('todo-list')` | Shows the last item first. Add it after `sortedBy` to sort from high to low. |
| `showEach('home').as('player').in('home-list')` | Uses the `<template>` with the id `player`. So more lists can share one template. |
| `use('product-card')` | Fills each `<product-card name="Coffee">` tag on the page from the `<template>` with that id. A tag such as `<product-card from="product">` follows the remembered item with that name. |
| `fillEach('cities').from('weather.json?city={city}')` | Loads data for each item of a list, and adds it to the item. `{city}` stands for that part of the item. `.take('current')` works after it. |
| `mark('room').as('dark').onlyIf('light').is('off')` | Gives the element the class `dark` only when the test is true. |
| `markEach('todos').as('finished').where('done').is(true)` | Gives each row the class `finished` while its item passes the test. |
| `pages('home', 'menu', 'contact')` | Shows one of these parts at a time. Links such as `<a href="#menu">` and the back button work. `set('page').to('menu')` opens a part. |

After `onlyIf('count')` you can write:

| Test | True when |
| --- | --- |
| `.is(5)` | the value is 5. |
| `.isNot(5)` | the value is not 5. |
| `.isMoreThan(5)` | the value is more than 5. |
| `.isLessThan(5)` | the value is less than 5. |
| `.isEmpty()` | the list or text is empty. |
| `.isNotEmpty()` | the list or text is not empty. |
| `.isLoading()` | the list from a web address is not there yet. |
| `.isSaving()` | a change is on its way to the web address. |
| `.hasFailed()` | the list from a web address did not load, or a change was not saved. |

A test can have more parts. Join them with `.and(...)` or `.or(...)`:

```js
show('Sign up').onlyIf('name').isNotEmpty().and('agree').is(true)
```

Plain reads the parts from left to right. Use only `and` or only `or` in one line, so the line reads in one way.

After `where('done')` you can write `.is`, `.isNot`, `.isMoreThan` and `.isLessThan`.

`mark` changes how something looks. You write the look in the CSS of your page, for example `.dark { background: black; }`.

Plain always puts content on the page as text, never as HTML. So text that a visitor types cannot break your page.

### Lists

A simple list holds texts. Each row becomes an `<li>` with that text.

```html
<form id="name-form"><input name="name"> <button>Add</button></form>
<ul id="name-list"></ul>
```

```js
remember('names').asList()

when('name-form').isSubmitted(add(theField('name')).to('names'))
showEach('names').in('name-list')
```

A list can also hold items with named parts:

```js
remember('products').asListOf('name', 'price')
  .with('Coffee', 3)
  .with('Cake', 4)
```

Read it aloud: *Remember the products as a list of name and price, with Coffee for 3 and Cake for 4.*

To change an item, name the part that changes. This ticks a todo as done:

```js
when('done').isChanged(change('done').of(theItem).to(theChoice))
```

A checkbox or a field in the row with the class `done` then shows that part.

For richer rows, put a `<template>` inside the list, with one element around the whole row. Each named part then goes in the element with the same class. A form works the same way: add the whole form to the list with `add(theForm)`, as in the todo list above.

## Plain reads your code back

Plain can say in English what it understood. Each line of code becomes one sentence:

```js
Plain.explain()
```

> Remember count. It starts as 0.
> When "Add one" is clicked, increase count.
> Show "Reset" only if count is more than 0.

Use this to check that the code says what you mean. Each example page shows these sentences below the code.

## When something goes wrong

Plain reports problems in plain words. It shows them in a box at the bottom of your page, so you do not need the console. The box also shows the line of code that has the problem.

> I can't find "Add on" on this page. Did you mean "Add one"?

> I don't remember "cuont". Did you mean "count"?

> I can't use "increase" here, because this value is a list. "increase" only works on numbers.

> This line is not finished: show("Reset").onlyIf("count") It needs a test such as .is(...), .isMoreThan(...) or .isEmpty() after it.

When your site is finished, add this line. Then your visitors do not see the box:

```js
Plain.hideProblems()
```

## For people who write JavaScript

Every place that takes an action or a test also takes a function. `the('count')` gives an object with `.value`, `.set()`, `.increase()`, `.decrease()`, `.add()`, `.remove()` and `.change(item, changes)`.

```js
when('Double').isClicked(() => the('count').set(the('count').value * 2))
show(() => `${the('todos').value.length} left`).in('summary')
show('warning').onlyIf(() => the('count').value > 10 && the('name').value === '')
```

- A function for `isClicked` gets the item of the row. For `isSubmitted` it gets the fields and the item. For `isTyped` it gets the text and the item.
- `showEach` takes a function that returns a list, for example a filtered list.
- `showEach('todos').as((todo) => ({ '.task': todo.title })).in('todo-list')` says yourself which text goes where. If `as` returns text, that text fills the row.
- A CSS selector such as `'#menu li'` works as a name.
- Plain adds 29 global names, such as `set`, `add` and `show`. If another script needs one of them, call `const plain = Plain.withoutGlobalNames()`. Plain then gives the names back, and you write `plain.set(...)`.
- Change a value with Plain's words. If you change `.value` yourself, for example with `the('todos').value.push(...)`, the page does not update.

## Write Plain with an AI

An AI model does not know Plain yet. Give it [llms.txt](llms.txt) first. That file holds every word of Plain, the rules, and the words that do not exist.

## Work on Plain itself

The whole library is one file: [plain.js](plain.js). The tests need Node.js.

```bash
npm install
```

```bash
npm test
```
