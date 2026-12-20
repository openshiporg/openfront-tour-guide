const assert = require('node:assert/strict')
const test = require('node:test')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

const fileName = 'features/storefront/components/TourIndex.tsx'
const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
})
assert.equal(diagnostics.length, 0)

// Preserve the selection across prop changes, as on a same-route refresh.
function directory() {
  let selection
  const out = {}
  Function('exports', 'require', outputText)(out, name => {
    if (name === 'react/jsx-runtime') return require(name)
    assert.equal(name, 'react')
    return { useState(initial) {
      selection ??= initial
      return [selection, next => { selection = next }]
    } }
  })
  return (...items) => {
    const buttons = [], cards = []
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit)
      if (!node?.props) return
      if (node.type === 'button') buttons.push(node.props)
      if (node.type === 'li') cards.push(node.props.children)
      visit(node.props.children)
    }
    visit(out.TourIndex({ items }))
    return {
      cards,
      labels: buttons.map(button => button.children),
      pressed: buttons.filter(button => button['aria-pressed']).map(button => button.children),
      pick(label) { buttons.find(button => button.children === label).onClick() },
    }
  }
}

const walk = { id: 'a', kind: 'Walking tour', card: 'a' }
const food = { id: 'b', kind: 'Food tour', card: 'b' }
const bike = { id: 'c', kind: 'Bike tour', card: 'c' }

test('a removed kind cannot hide the only remaining tour when the controls disappear', () => {
  const render = directory()
  render(walk, food).pick(food.kind)
  assert.deepEqual(render(walk, food).cards, ['b'])
  const single = render(walk)
  assert.deepEqual(single.labels, [])
  assert.deepEqual(single.cards, ['a'])
  assert.deepEqual(render(walk, food).pressed, ['All tours'])
})

test('fall back to All tours when the chosen kind disappears from a multi-kind list', () => {
  const render = directory()
  render(walk, food).pick(walk.kind)
  const changed = render(bike, food)
  assert.deepEqual(changed.pressed, ['All tours'])
  assert.deepEqual(changed.cards, ['c', 'b'])
  changed.pick(bike.kind)
  assert.deepEqual(render(walk, food, bike).cards, ['c'])
})

test('preserve a still available kind across reorder and card replacement', () => {
  const render = directory()
  render(walk, food).pick(food.kind)
  const another = { ...food, id: 'd', card: 'd' }
  const changed = render(another, bike, food)
  assert.deepEqual(changed.pressed, [food.kind])
  assert.deepEqual(changed.cards, ['d', 'b'])
  assert.deepEqual(changed.labels, ['All tours', food.kind, bike.kind])
  changed.pick('All tours')
  assert.deepEqual(render(another, bike, food).cards, ['d', 'c', 'b'])
})
