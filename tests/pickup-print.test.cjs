// Printed pickup sheets: every line is black on white in both themes, with no dashboard controls on the paper.
// The real pages and their print rules, with synthetic bookings. The sheet read and the page frame are stand-ins; nothing is printed.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const ROOT = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8')
const h = React.createElement
const departure = { id: 'd1', startAt: '2026-06-10T14:00:00Z', tourName: 'Old Town Walk', meetingPoint: { name: 'Clock Tower', address: '1 Synthetic Square', instructions: '' }, guides: ['Gia'], totalGuests: 2 }
const stops = [{ name: 'Harbour Gate', guests: 2, bookings: [{ bookingRef: 'TG-100', leadName: 'Ada', phone: '(555) 010-0200', partySize: 2, names: ['Ada', 'Ben'], notes: 'Allergy' }] }]

async function open(screen, params, empty) {
  const kept = empty ? [] : stops
  const ports = {
    'next/link': { __esModule: true, default: ({ children, ...props }) => h('a', props, children) },
    '@/features/dashboard/components/PageContainer': { PageContainer: ({ children }) => h('main', null, children) },
    '@/features/platform/lib/operator-zone': { loadOperatorZone: async () => 'America/New_York' },
    '../components/PrintButton': { PrintButton: () => h('button', null, 'Print sheet') },
    '../actions/guideDay': {
      getPickupSheet: async () => ({ departure, totalGuests: 2, stops: kept }),
      getDayPickupSheet: async day => ({ day, totalGuests: 2, departures: [{ ...departure, stops: kept }] }),
    },
  }
  function load(file) {
    const exported = {}
    const { outputText } = ts.transpileModule(read(file), { fileName: file, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } })
    Function('exports', 'require', outputText)(exported, id => ports[id] ?? (id === '../../lib/format' ? load('features/platform/lib/format.ts') : require(id)))
    return exported
  }
  const html = renderToStaticMarkup(await load(`features/platform/guide-day/screens/${screen}.tsx`)[screen]({ searchParams: Promise.resolve(params) }))
  const css = html.match(/<style>@media print \{([\s\S]*)\}<\/style>/)[1]
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(',').map(s => s.trim()), body: body.trim() }))
  /** Whether a print rule for exactly this selector says this. */
  const says = (selector, pattern) => rules.some(rule => rule.selectors.includes(selector) && pattern.test(rule.body))
  return { sheet: html.slice(html.indexOf('</style>')), says }
}

for (const [name, screen, params] of [['one departure', 'PickupSheetPage', { departure: 'd1' }], ['the whole day', 'DayPickupPage', { day: '2026-06-10' }]]) {
  test(`${name}: lines with their own colour, such as the ref, phone and meeting point, print black`, async () => {
    const { sheet, says } = await open(screen, params)
    for (const line of ['TG-100 · (555) 010-0200', 'Meeting point: Clock Tower, 1 Synthetic Square']) {
      assert.match(sheet.match(new RegExp(`<p class="([^"]*)">${line.replace(/[()]/g, '\\$&')}`))[1], /\btext-/, `${line} has its own colour on screen`)
    }
    assert.ok(says('.print-sheet *', /(^|[;\s])color: #000 !important/))
  })

  test(`${name}: the paper is white even in the dark theme`, async () => {
    const { says } = await open(screen, params)
    // Each of these paints the theme's background behind the sheet.
    assert.match(read('app/dashboard/globals.css'), /body \{\s*@apply bg-background/)
    assert.match(read('components/ui/sidebar.tsx'), /data-slot="sidebar-inset"\s+className=\{cn\(\s*"[^"]*\bbg-background\b/)
    for (const layer of ['body', '[data-slot="sidebar-inset"]', '[data-slot="sidebar-wrapper"]']) assert.ok(says(layer, /background: #fff !important/), layer)
    // The theme switcher also sets color-scheme on <html>, which darkens the page margins.
    assert.ok(says('html', /color-scheme: light !important/))
  })

  test(`${name}: the floating assistant button stays off the paper, like the other controls`, async () => {
    const { sheet, says } = await open(screen, params)
    assert.match(read('features/dashboard/components/DashboardLayout.tsx'), /data-assistant-floating=""/)
    for (const control of ['[data-assistant-floating]', '[data-slot="sidebar"]', 'header', '.no-print']) assert.ok(says(control, /display: none !important/), control)
    assert.match(sheet, /class="no-print[^"]*">(?:<a[^>]*>[^<]*<\/a>)*<button>Print sheet/)
  })

  test(`${name}, normal: the sheet lists the same details, and a departure without bookings says so`, async () => {
    const { sheet, says } = await open(screen, params)
    for (const text of ['Old Town Walk', 'Guides: Gia', 'Harbour Gate · 2 guests', 'Ada · party of 2', 'Ada, Ben', 'Notes: Allergy']) assert.ok(sheet.includes(text), text)
    assert.ok(says('.print-sheet li', /break-inside: avoid/), 'a booking is not split across pages')
    assert.match((await open(screen, params, true)).sheet, /No confirmed bookings on this departure/)
  })
}
