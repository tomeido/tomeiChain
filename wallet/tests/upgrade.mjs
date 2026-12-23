// Run only unpacked, pinned release packages in a disposable profile. Keep
// the extension path unchanged across upgrades, just like an unpacked install.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const preview = process.env.WALLET_PREVIEW
assert.ok(preview, 'Set WALLET_PREVIEW to the unpacked 0.1.0 Chrome release')
const current = resolve(process.env.WALLET_EXTENSION || 'dist/chrome')
const version = JSON.parse(await readFile('package.json', 'utf8')).version
const tmp = await mkdtemp(join(tmpdir(), 'tomei-upgrade-'))
const install = join(tmp, 'wallet')
const id = [...createHash('sha256').update(install).digest('hex').slice(0, 32)]
  .map(c => String.fromCharCode(parseInt(c, 16) + 97)).join('')
const password = randomUUID()
const content = '시험판에서 서명한 미접수 기록'
const errors = []
let owner, backup
const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
const visible = (page, text) => page.getByText(text, { exact: true }).first().waitFor()

async function using(source, expected, profile, run) {
  await rm(install, { recursive: true, force: true })
  await cp(source, install, { recursive: true })
  const ctx = await chromium.launchPersistentContext(join(tmp, profile), {
    channel: 'chromium', headless: true, locale: 'ko-KR',
    args: ['--disable-extensions-except=' + install, '--load-extension=' + install],
  })
  try {
    await ctx.route('**/*', route => {
      const r = route.request()
      if (r.url().startsWith('chrome-extension:')) return route.continue()
      if (r.method() !== 'GET' || !r.url().endsWith('/network/info')) errors.push(r.method())
      return route.abort()
    })
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(18000)
    await page.goto('chrome-extension://' + id + '/index.html')
    assert.equal(await page.evaluate(() => chrome.runtime.getManifest().version), expected)
    await run(page)
  } finally {
    await ctx.close()
  }
}

async function checkHistory(page) {
  await visible(page, '내 지갑')
  assert.equal(await page.locator('.identity code').innerText(), owner)
  assert.equal(await page.locator('.ledger .row').count(), 1)
  await visible(page, content)
  await visible(page, '접수 미확인')
}

try {
  await using(preview, '0.1.0', 'existing', async page => {
    await page.fill('#password', password)
    await page.fill('#confirm', password)
    await click(page, '지갑 만들기')
    owner = await page.locator('.identity code').innerText()
    await click(page, '보내기')
    await click(page, '내 주소 사용')
    await page.fill('#content', content)
    await click(page, '전송 내용 검토')
    await page.fill('#sign-password', password)
    await click(page, '서명하고 보내기')
    await visible(page, '미확인 요청 정리')
    await click(page, '설정')
    const [file] = await Promise.all([page.waitForEvent('download'), click(page, '암호화 백업 저장')])
    backup = { name: file.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await file.path()) }
    for (const secret of [owner, password, content]) assert.ok(!backup.buffer.includes(secret))
  })
  await using(current, version, 'existing', async page => {
    await visible(page, '지갑 잠금 해제')
    await page.fill('#password', password)
    await click(page, '잠금 해제')
    await checkHistory(page)
    await click(page, '설정')
    await page.locator('.backup-check summary').click()
    await page.setInputFiles('#backup-file', backup)
    await page.fill('#backup-password', password)
    await click(page, '백업 확인하기')
    await visible(page, '현재 저장된 지갑과 같은 백업입니다.')
    await visible(page, '보낸 기록 1건이 들어 있습니다.')
  })
  await using(current, version, 'empty', async page => {
    await click(page, '백업 파일로 복원')
    await page.setInputFiles('#wallet-file', backup)
    await page.fill('#password', password)
    await click(page, '복원하기')
    await checkHistory(page)
  })
  assert.deepEqual(errors, [])
  console.log('PASS: 0.1.0 → ' + version + ' in-place upgrade and fresh-profile restore preserve the address and signed outbox')
} finally {
  await rm(tmp, { recursive: true, force: true })
}
