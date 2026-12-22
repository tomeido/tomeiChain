// A disposable GitHub-hosted runner can drive the actual WebView2 executable.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'

if (process.platform !== 'win32' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  throw Error('Run on a fresh hosted Windows CI worker only')
}
const exe = resolve(process.env.WALLET_BIN)
const standalone = await readFile('src-tauri/target/release/tomei-wallet.exe')
const installed = await readFile(exe)
// The bundler embeds its package type in the installer copy and then resets
// the local binary. Compare every byte after accounting for that marker.
if (!installed.equals(standalone)) {
  const marker = '__TAURI_BUNDLE_TYPE_VAR_UNK'
  const offset = standalone.indexOf(marker)
  assert.ok(offset >= 0 && offset === standalone.lastIndexOf(marker))
  standalone.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset)
  assert.ok(installed.equals(standalone), 'Windows binaries differ outside the NSIS package marker')
}
console.log('PASS: installed and standalone executable contents')
const port = createServer().listen(0, '127.0.0.1')
await once(port, 'listening')
const number = port.address().port
port.close()
await once(port, 'close')
const child = spawn(exe, [], {
  stdio: 'inherit',
  env: { ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: resolve(process.env.RUNNER_TEMP, 'wallet-webview-' + randomUUID()),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-address=127.0.0.1 --remote-debugging-port=' + number,
  },
})
let browser
let lastError
try {
  for (let i = 0; i < 60 && !browser; i++) {
    if (child.exitCode !== null) throw Error('Wallet exited with code ' + child.exitCode)
    await pause(500)
    try {
      const endpoint = await fetch('http://127.0.0.1:' + number + '/json/version', { signal: AbortSignal.timeout(2000) })
      const { webSocketDebuggerUrl } = await endpoint.json()
      browser = await chromium.connectOverCDP(webSocketDebuggerUrl, { timeout: 5000 })
    } catch (error) {
      lastError = error
    }
  }
  if (!browser) throw Error('WebView2 was not reachable', { cause: lastError })
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? await context.waitForEvent('page')
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => console.error(error.message))
  const password = randomUUID()
  await page.fill('#password', password)
  await page.fill('#confirm', password)
  await page.click('button.primary')
  await page.waitForSelector('.backup')
  const owner = await page.locator('.identity code').innerText()
  assert.match(owner, /^tomei1[a-z0-9]{58}$/)
  await page.click('.toolbar button')
  await page.fill('#password', password)
  await page.click('.primary')
  await page.waitForSelector('.overview')
  assert.equal(await page.locator('.identity code').innerText(), owner)
  console.log('PASS: packaged Windows executable, WebView2, encrypted wallet creation and unlock')
} finally {
  await browser?.close().catch(() => {})
  if (child.exitCode === null) child.kill()
}
