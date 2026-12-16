const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const read = file => require('node:fs').readFileSync(file, 'utf8')
function compile(fragment, bindings = {}) {
  const out = ts.transpileModule(fragment, {
    fileName: 'view.tsx', reportDiagnostics: true,
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  })
  assert.deepEqual(out.diagnostics, [])
  const api = {}
  Function('exports','require', ...Object.keys(bindings), out.outputText)(api, require, ...Object.values(bindings))
  return api.render
}

// Only the period paragraph and its date helpers. No action, query, or totals.
const page = read('features/platform/channels/components/SettlementActions.tsx')
const format = read('features/platform/lib/format.ts')
const day = format.slice(format.indexOf('export const dayIn'),format.indexOf('export const dayKey'))
const helper = page.match(/function statementPeriod\([\s\S]*?\n\}/)?.[0] || ''
const line = page.split('\n').find(l=>l.includes('<p ') && l.includes('dayIn(row.periodStart)'))
assert.ok(line)
const render = compile(day+'\n'+helper+'\nexport const render = (kind,row) => ('+line+')',{operatorZone:'America/New_York'})
function label(periodStart,periodEnd,kind='statement') {
  const content = render(kind,{periodStart,periodEnd}).props.children
  return Array.isArray(content) ? content.join('') : content
}
test('midnight UTC end is exclusive across years',()=>{
  assert.equal(label('2026-12-01T00:00:00Z','2027-01-01T00:00:00Z'),'2026-12-01 – 2026-12-31 UTC')
})
test('partial days retain both instants',()=>{
  assert.equal(label('2026-12-01T12:30:00Z','2026-12-02T01:00:00Z'),'2026-12-01T12:30:00.000Z to before 2026-12-02T01:00:00.000Z')
})
test('invalid periods are not shown as valid dates',()=>{
  assert.equal(label('2026-12-01','2026-12-01'),'Check statement dates')
  assert.equal(label('invalid','2026-12-01'),'Check statement dates')
})
test('other rows still use operator-local dates',()=>{
  assert.equal(label('2026-12-01T00:00:00Z','2026-12-02T00:00:00Z','payout'),'Mon, Nov 30 – Tue, Dec 1')
})
