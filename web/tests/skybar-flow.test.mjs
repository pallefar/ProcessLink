// Optional integration test. Build both ProcessLink entry points and use
// jsdom 29 from the Flightdeck test environment via NODE_PATH. No live API.
// From web, run npm run build followed by
// NODE_PATH=/path/to/flightdeck/node_modules node --test tests/skybar-flow.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const { JSDOM } = createRequire(import.meta.url)('jsdom')

async function wait(probe, message = 'UI update') {
  for (let i = 0; i < 120; i++) {
    const value = probe()
    if (value) return value
    await delay(12)
  }
  assert.fail('Timed out waiting for ' + message)
}

async function setup(embedded) {
  const { window } = new JSDOM('<div id="root"></div>', {
    url: 'https://test.invalid/processlink/?p=mining#/mining',
    pretendToBeVisual: true,
  })
  window.scrollTo = () => {}
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
  window.HTMLDialogElement.prototype.close = function () { this.open = false }
  const requests = []
  const comparisons = []
  const fetch = async (url, options = {}) => {
    requests.push({ url, options })
    if (url === 'http://127.0.0.1:4183/api/map') {
      return new Promise(resolve => comparisons.push({ payload: JSON.parse(options.body), signal: options.signal, resolve }))
    }
    const map = { id: 'm-test', label: 'Synthetic map', steps: 1, state: 'draft' }
    if (url === '/api/apps/maps/maps') return Response.json([map])
    if (url === '/api/apps/maps/maps/m-test') return Response.json({ ...map, schema: 'test', edges: [], nodes: [
      { id: 'n-test', type: 'step', label: 'SYNTHETIC-PRIVATE-ACTIVITY' },
    ] })
    return new Response(null, { status: 404 })
  }
  window.fetch = fetch
  const { document, HTMLElement, HTMLInputElement, Node, Event, localStorage, location, history } = window
  Object.assign(globalThis, { window, document, fetch, MutationObserver: window.MutationObserver, HTMLElement, HTMLInputElement, Node, Event,
    localStorage, location, history, requestAnimationFrame: window.requestAnimationFrame.bind(window) })
  const container = document.getElementById('root')
  let unmount
  if (embedded) {
    const bundle = await import('../dist/embed.js')
    unmount = bundle.mount(container)
  } else {
    const entry = readdirSync(new URL('../dist/assets/', import.meta.url)).find(name => /^index-.*\.js$/.test(name))
    await import('../dist/assets/' + entry)
  }
  const root = embedded ? container.shadowRoot : document
  const find = name => [...root.querySelectorAll('button')].find(button => button.textContent.trim() === name)
  const click = async name => (await wait(() => find(name), name)).click()
  const trigger = () => root.querySelector('[aria-label^="Skybar agents, ProcessLink"]')
  const state = status => wait(() => trigger()?.dataset.state === status, String(status))
  const dialog = () => root.querySelector('dialog')
  await wait(trigger, 'Skybar')
  return { window, root, find, click, state, trigger, dialog, requests, comparisons, unmount }
}

test('standalone Ask displays a content-free review and clears it with the original answer', async () => {
  const ui = await setup(false)
  try {
    await ui.click('Ask')
    const question = await wait(() => ui.root.querySelector('[aria-label="Ask about a process"]'))
    const set = Object.getOwnPropertyDescriptor(ui.window.HTMLInputElement.prototype, 'value').set
    set.call(question, 'SYNTHETIC-PRIVATE-QUESTION test@example.invalid')
    question.dispatchEvent(new Event('input', { bubbles: true }))
    await wait(() => !ui.root.querySelector('.composer button').disabled)
    ui.root.querySelector('.composer button').click()
    await ui.state('review')
    ui.trigger().click()
    await wait(() => ui.dialog().open)
    assert.match(ui.dialog().textContent, /Ask ProcessLink/)
    assert.doesNotMatch(ui.dialog().outerHTML, /SYNTHETIC|example\.invalid/)
    assert.equal(ui.dialog().querySelector('a').getAttribute('href'), 'skybar://agents/processlink')
    await ui.click('Follow work')
    const summary = await wait(() => ui.root.querySelector('[aria-label="Following activity"]'))
    assert.equal(ui.dialog().open, false)
    assert.match(summary.textContent, /Ask ProcessLink · Needs review/)
    assert.doesNotMatch(summary.outerHTML, /SYNTHETIC|example\.invalid/)
    summary.querySelector('[aria-haspopup="dialog"]').click()
    await wait(() => ui.dialog().open)
    await ui.click('Go to review')
    await ui.click('Clear')
    await wait(() => !summary.isConnected, 'follow overlay removed on clear')
    await ui.state(undefined)
    assert.equal(ui.comparisons.length, 0)
  } finally { ui.window.close() }
})

test('embedded comparison stays in the shadow root, ignores stale replies and cannot send an imported log', async () => {
  const ui = await setup(true)
  try {
    assert.equal(document.querySelector('dialog'), null)
    const style = ui.root.querySelector('style').textContent
    assert.ok(style.includes('.' + ui.trigger().className))
    assert.ok(style.includes('.' + ui.dialog().className))
    await ui.click('Insights')
    await ui.click('Suggest with AI')
    await ui.state('running')
    const first = ui.comparisons[0]
    ui.trigger().click()
    await wait(() => ui.dialog().open)
    await ui.click('Follow work')
    const monitor = () => ui.root.querySelector('[aria-label="Following activity"]')
    await wait(monitor, 'follow overlay')
    assert.equal(ui.dialog().open, false)
    assert.equal(document.querySelector('[aria-label="Following activity"]'), null)
    assert.ok(style.includes('.' + monitor().className))
    assert.match(monitor().textContent, /Sample log alignment · Working/)
    await ui.click('Cancel comparison')
    await ui.state('cancelled')
    assert.ok(first.signal.aborted)
    assert.match(monitor().textContent, /Cancelled/)
    await ui.click('Suggest with AI')
    await ui.state('running')
    first.resolve(Response.json({ mapping: {} }))
    const second = ui.comparisons[1]
    second.resolve(new Response(null, { status: 503 }))
    await ui.state('failed')
    assert.match(monitor().textContent, /Failed/)
    await ui.click('Suggest with AI')
    await ui.state('running')
    const pending = ui.comparisons[2]
    const file = ui.root.querySelector('input[type="file"]')
    Object.defineProperty(file, 'files', { value: [{
      name: 'SYNTHETIC-PRIVATE-FILE.csv',
      text: async () => 'case_id,activity,timestamp\nfixture,SYNTHETIC-PRIVATE-VALUE,2026-01-01T10:00:00Z\n',
    }] })
    file.dispatchEvent(new Event('change', { bubbles: true }))
    await wait(() => ui.find('Suggest with AI')?.disabled, 'imported-data guard')
    assert.ok(pending.signal.aborted)
    pending.resolve(Response.json({ mapping: {} }))
    await ui.state(undefined)
    ui.find('Suggest with AI').click()
    assert.equal(ui.comparisons.length, 3)
    assert.ok(ui.requests.every(({ options }) => !String(options.body).includes('SYNTHETIC-PRIVATE-')))
    await ui.click('Sample log')
    await wait(() => !ui.find('Suggest with AI')?.disabled)
    await ui.click('Suggest with AI')
    await ui.state('running')
    const noMatches = ui.comparisons[3]
    noMatches.resolve(Response.json({ mapping: {} }))
    await ui.state('done')
    await ui.click('Suggest with AI')
    await ui.state('running')
    const current = ui.comparisons[4]
    current.resolve(Response.json({ mapping: { [current.payload.activities[0]]: current.payload.steps[0].id } }))
    await ui.state('review')
    ui.trigger().click()
    await wait(() => ui.dialog().open)
    await ui.click('Go to review')
    await wait(() => ui.root.activeElement?.getAttribute('aria-label') === 'Process vocabulary')
    await ui.click('OS maps')
    await ui.click('AI compare')
    await ui.state('running')
    const maps = ui.comparisons[5]
    maps.resolve(Response.json({ mapping: { [maps.payload.activities[0]]: maps.payload.steps[0].id } }))
    await ui.state('review')
    assert.match(ui.dialog().textContent, /Map comparison/)
    assert.match(monitor().textContent, /Map comparison · Needs review/)
    assert.doesNotMatch(monitor().outerHTML, /SYNTHETIC|m-test|n-test/)
    monitor().querySelector('[aria-label="Stop following activity"]').click()
    await wait(() => !monitor(), 'dismiss follow overlay')
    assert.doesNotMatch(ui.dialog().outerHTML, /SYNTHETIC|m-test|n-test/)
    await ui.click('AI compare')
    await ui.state('running')
    const last = ui.comparisons[6]
    ui.unmount()
    assert.ok(last.signal.aborted)
    assert.equal(ui.root.childElementCount, 0)
  } finally { ui.window.close() }
})
