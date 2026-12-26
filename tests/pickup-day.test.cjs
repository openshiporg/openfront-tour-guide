// The real pickup-day page, sheet read and date formatting. Only the GraphQL transport, the settings row and UI shells are stand-ins.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const ROOT = path.resolve(__dirname, '..')

function page({ zone = 'America/New_York', fail = false } = {}) {
  const loaded = new Map(), asked = []
  const ports = {
    'next/link': { __esModule: true, default: ({ href, children }) => React.createElement('a', { href }, children) },
    '@/features/dashboard/components/PageContainer': { PageContainer: ({ children }) => React.createElement('main', null, children) },
    '../components/PrintButton': { PrintButton: () => null },
    '@/features/keystone/context': { keystoneContext: { sudo: () => ({ prisma: { storeSettings: { findFirst: async () => ({ timezone: zone }) } } }) } },
    '../../lib/gql': {
      platformQuery: async (_query, { d }) => {
        asked.push(d)
        return fail ? null : { dayPickupSheet: { day: d, timezone: zone, totalGuests: 0, departures: [] } }
      },
    },
  }
  function load(name) {
    const file = ['.ts', '.tsx'].map(ext => path.join(ROOT, name + ext)).find(fs.existsSync)
    assert.ok(file, `no source for ${name}`)
    if (loaded.has(file)) return loaded.get(file)
    const exported = {}
    loaded.set(file, exported)
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    })
    Function('exports', 'require', outputText)(exported, id => {
      if (Object.hasOwn(ports, id)) return ports[id]
      if (id === 'react' || id === 'react/jsx-runtime') return require(id)
      if (id.startsWith('@/')) return load(id.slice(2))
      assert.ok(id.startsWith('.'), `no port for ${id}`)
      return load(path.relative(ROOT, path.resolve(path.dirname(file), id)))
    })
    return exported
  }
  return async day => {
    const { DayPickupPage } = load('features/platform/guide-day/screens/DayPickupPage')
    const html = renderToStaticMarkup(await DayPickupPage({ searchParams: Promise.resolve(day === undefined ? {} : { day }) }))
    return {
      asked: asked.at(-1),
      heading: html.match(/<h2[^>]*>([^<]*)/)?.[1],
      links: [...html.matchAll(/pickup-day\?day=([^"]*)"/g)].map(match => match[1]),
      error: /role="alert"/.test(html),
    }
  }
}
const at = (t, now) => t.mock.timers.enable({ apis: ['Date'], now: new Date(now) })

test('a date that does not exist opens today, like any other unusable date', async t => {
  at(t, '2026-06-10T15:00:00Z')
  const today = { asked: '2026-06-10', heading: 'Wed, Jun 10', links: ['2026-06-09', '2026-06-11'], error: false }
  for (const day of ['2026-13-45', '2026-00-10', '2026-06-00', '2026-02-31', '2026-02-29', '2026-06-31', 'tomorrow', '', undefined, ['2026-06-01', '2026-06-02']]) {
    assert.deepEqual(await page()(day), today, String(day))
  }
})

for (const zone of ['Pacific/Auckland', 'Pacific/Kiritimati', 'America/New_York', 'Pacific/Pago_Pago', 'UTC']) {
  test(`the heading names the day whose pickups are listed: ${zone}`, async () => {
    for (const [day, heading, previous, next] of [
      ['2026-01-15', 'Thu, Jan 15', '2026-01-14', '2026-01-16'],
      ['2026-07-15', 'Wed, Jul 15', '2026-07-14', '2026-07-16'],
      ['2026-12-31', 'Thu, Dec 31', '2026-12-30', '2027-01-01'],
      ['2028-02-29', 'Tue, Feb 29', '2028-02-28', '2028-03-01'],
    ]) assert.deepEqual(await page({ zone })(day), { asked: day, heading, links: [previous, next], error: false })
  })
}

test('today is the operator\'s day, not the server\'s', async t => {
  at(t, '2026-06-10T13:00:00Z')
  assert.equal((await page({ zone: 'Pacific/Auckland' })()).heading, 'Thu, Jun 11')
  assert.equal((await page({ zone: 'America/New_York' })()).heading, 'Wed, Jun 10')
})

test('a sheet that fails to load says so and keeps the day links', async () => {
  const shown = await page({ fail: true })('2026-06-10')
  assert.deepEqual(shown, { asked: '2026-06-10', heading: undefined, links: ['2026-06-09', '2026-06-11'], error: true })
})
