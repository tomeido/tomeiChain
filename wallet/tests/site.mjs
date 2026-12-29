// Exercise the published paths, then repeat verification with networking disabled.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { PUBLIC } from '../src/chain.ts'
import { fileGuide } from '../src/guide.ts'
import { changed, original, sampleChain, sampleTx } from '../verify/example.ts'
import { checkReceipt } from '../verify/check.ts'

const site = resolve('dist/site')
const root = '/tomeiChain/'
const pages = new Map()
for (const path of ['verify/', 'verify/en/']) {
  const bytes = await readFile(site + '/' + path + 'index.html')
  pages.set(root + path, bytes)
  pages.set(root + path + 'index.html', bytes)
}
const requests = []
const server = createServer((req, res) => {
  requests.push([req.method, req.url])
  const content = pages.get(req.url)
  res.writeHead(content ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(content)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const engines = { chromium, firefox, webkit }

async function download(page, selector) {
  const [result] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
  return { name: result.suggestedFilename(), buffer: await readFile(await result.path()) }
}

async function checkPage(browser, en) {
  const path = root + 'verify/' + (en ? 'en/' : '')
  const errors = []
  const page = await browser.newPage({
    viewport: en ? { width: 1024, height: 820 } : { width: 390, height: 844 },
    locale: en ? 'en-US' : 'ko-KR', reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const { origin } = new URL(route.request().url())
    if (origin === host) return route.continue()
    errors.push('Unexpected network request')
    return route.abort()
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })
    document.addEventListener('securitypolicyviolation', e => { window.violation = e.violatedDirective })
  })
  const state = value => page.waitForSelector('#report[data-state="' + value + '"]')
  const width = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const verdict = () => page.locator('#verdict').innerText()
  const file = data => ({ name: 'same-name.csv', mimeType: 'text/csv', buffer: Buffer.from(data) })
  const input = data => page.setInputFiles('#receipt', { name: 'file.json', mimeType: 'application/json', buffer: Buffer.from(data) })
  const click = s => page.locator(s).click()
  const initial = requests.length
  await page.goto(host + path)
  await state('good')
  await width()
  assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'ko')
  assert.equal(await verdict(), en ? 'File matches' : '파일이 일치합니다')
  const clean = 'https://tomeido.github.io' + path
  await click('#share')
  assert.equal(await page.evaluate(() => window.copied), clean)
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), clean)
  const doc = await download(page, '#csv')
  assert.equal(doc.buffer.toString(), original)
  const receipt = await download(page, '#sample')
  assert.equal(receipt.name, 'posters.receipt.json')
  await checkReceipt(new Blob([receipt.buffer]), sampleTx, sampleChain)
  await click('#change')
  await state('bad')
  assert.equal(await verdict(), en ? 'File differs' : '파일이 다릅니다')
  assert.equal((await download(page, '#csv')).buffer.toString(), changed)
  await click('#facts summary')
  await click('#facts button:first-of-type >> nth=0')
  assert.equal(await page.evaluate(() => window.copied), sampleTx)
  await click('#copy-guide')
  const note = await page.evaluate(() => window.copied)
  assert.equal(note, fileGuide(sampleTx, sampleChain, en))
  assert.equal(note.split('\n')[0], clean + '#check')
  await width()
  await click('#change')
  await state('good')
  await click('#check-link')
  await state('doc')
  assert.equal(await page.inputValue('#tx'), '')
  assert.equal(await page.inputValue('#chain'), PUBLIC.chain)
  const submit = () => click('#verify')
  await submit()
  await page.waitForSelector('#error:not(:empty)')
  await input(receipt.buffer)
  await page.fill('#tx', sampleTx)
  await submit()
  await state('bad')
  assert.equal(await page.locator('.network').getAttribute('open'), '')
  await page.fill('#chain', sampleChain)
  await submit()
  await page.waitForSelector('#original')
  assert.equal(await page.locator('#local-hash').isVisible(), false)
  await page.setInputFiles('#original', file(original))
  await state('good')
  await page.setInputFiles('#original', [])
  await state('doc')
  assert.equal(await page.locator('#local-hash').isVisible(), false)
  assert.equal(await page.locator('#local-hash code').textContent(), '')
  await page.setInputFiles('#original', file(changed))
  await state('bad')
  await page.fill('#tx', '0'.repeat(64))
  await state('doc')
  assert.equal(await page.locator('#digests').isVisible(), false)
  await submit()
  await state('bad')
  await page.fill('#tx', sampleTx)
  await input(JSON.stringify(JSON.parse(receipt.buffer).proof))
  await submit()
  await state('good')
  assert.equal(await verdict(), en ? 'Inclusion verified' : '블록 포함 확인')
  assert.equal(await page.locator('#original').isVisible(), false)
  assert.equal(await page.locator('#copy-guide').isHidden(), true)
  await input('not JSON')
  await submit()
  await state('bad')
  await input(' '.repeat(65537))
  await submit()
  await page.waitForSelector('#error:not(:empty)')
  assert.match(await page.locator('#error').innerText(), /64 KiB/)
  await click('button[type=reset]')
  assert.equal(await page.inputValue('#tx'), '')
  assert.equal(await page.inputValue('#chain'), PUBLIC.chain)
  await input(receipt.buffer)
  await page.evaluate(text => {
    const paste = new Event('paste', { cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => text } })
    document.querySelector('#tx').dispatchEvent(paste)
  }, note)
  assert.equal(await page.inputValue('#chain'), sampleChain)
  assert.equal(await page.inputValue('#tx'), sampleTx)
  assert.equal(await page.locator('#facts').isVisible(), false)
  await submit()
  await page.waitForSelector('#original')

  // Hold a read, cancel it, then finish another comparison first. The
  // obsolete result must never replace the latest result or its label.
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = function () {
      if (this.size !== 4096) return read.call(this)
      return new Promise(resolve => { window.finish = () => resolve(new ArrayBuffer(4096)) })
    }
  })
  await page.setInputFiles('#original', file(Buffer.alloc(4096)))
  await page.waitForFunction(() => !!window.finish)
  await click('#stop')
  await page.setInputFiles('#original', file(original))
  await state('good')
  await page.evaluate(() => window.finish())
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await verdict(), en ? 'File matches' : '파일이 일치합니다')
  await click('#share')
  assert.equal(await page.evaluate(() => window.copied), clean)
  for (const w of [320, 375, 390, 768, 992, 1000, 1440]) {
    await page.setViewportSize({ width: w, height: 850 })
    await width()
  }
  assert.equal(await page.evaluate(() => window.violation), undefined)
  assert.deepEqual(requests.slice(initial), [['GET', path]])
  assert.deepEqual(errors, [])
  const offline = await download(page, '#offline')
  assert.deepEqual(offline.buffer, pages.get(path))
  await page.close()

  const local = await browser.newPage({ offline: true })
  local.setDefaultTimeout(8000)
  await local.goto(pathToFileURL(site + path.slice(root.length - 1) + 'index.html').href)
  await local.waitForSelector('#report[data-state="good"]')
  await local.click('#change')
  await local.waitForSelector('#report[data-state="bad"]')
  assert.equal(await local.locator('#offline').isVisible(), false)
  await local.close()
}

try {
  for (const name of (process.env.SITE_BROWSERS || 'chromium').split(',')) {
    const browser = await engines[name].launch(name === 'chromium' ? { channel: 'chromium' } : {})
    try {
      for (const en of [false, true]) {
        await checkPage(browser, en)
        console.log('PASS:', name, browser.version(), en ? 'en' : 'ko', 'demo, checks, cancellation, responsive layout, private and offline use')
      }
    } finally { await browser.close() }
  }
} finally { server.close() }
