const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

const fileName = 'features/storefront/screens/HomeScreen.tsx'
const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
})
assert.equal(diagnostics.length, 0)

// Inspect the actual meeting-point list, not tour cards or departure controls.
async function directory(points) {
  const tours = points.map((meetingPoint, i) => ({ id: String(i), name: `Tour ${i}`, slug: `tour-${i}`, meetingPoint }))
  const imports = {
    'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'a' },
    'lucide-react': {}, '../components/TourPhoto': {}, '../components/TourIndex': {}, '../components/BookingBar': {},
    '../lib/cached': { toursCached: async () => tours, nextDeparture: async () => null },
    '../lib/format': { startingFare: () => null, hoursText: () => '', kindText: {} },
  }
  const out = {}
  Function('exports', 'require', outputText)(out, id => imports[id])
  function find(node, type) {
    if (Array.isArray(node)) return node.flatMap(child => find(child, type))
    if (!node?.props) return []
    return node.type === type ? [node] : find(node.props.children, type)
  }
  const section = find(await out.HomeScreen(), 'section').find(s => s.props.id === 'meet')
  const rows = find(section, 'li')
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length)
  return rows.map(row => find(row, 'a').map(link => link.props.href))
}

const point = { name: 'Main entrance', address: 'North', instructions: 'Gate A', mapLink: 'https://example.org/north' }

test('same name at different locations: each map leads to its own tours in first-seen order', async () => {
  const south = { ...point, address: 'South', mapLink: 'https://example.org/south' }
  assert.deepEqual(await directory([point, south, { ...point }]), [
    [point.mapLink, '/tours/tour-0', '/tours/tour-2'], [south.mapLink, '/tours/tour-1'],
  ])
})

test('each distinct public direction separates links, even without a map', async () => {
  for (const change of [{ address: 'West' }, { instructions: 'Gate B' }, { mapLink: '' }]) {
    const other = { ...point, ...change }
    assert.deepEqual(await directory([point, other]), [
      [point.mapLink, '/tours/tour-0'], [other.mapLink, '/tours/tour-1'].filter(Boolean),
    ])
  }
})

test('identical points stay grouped, missing or unnamed points stay omitted', async () => {
  assert.deepEqual(await directory([null, { name: 'Dock' }, { name: '' }, { name: 'Dock', address: '' }]),
    [['/tours/tour-1', '/tours/tour-3']])
})
