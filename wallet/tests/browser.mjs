// Run the unpacked MV3 package (no content scripts, background worker or host
// permissions) against an actual loopback Rust node. No public writes.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { startNode } from './node.ts'
import { PUBLIC } from '../src/chain.ts'
import { fileGuide } from '../src/guide.ts'

const node = await startNode()
const extension = resolve(process.env.WALLET_EXTENSION || 'dist/chrome')
const images = process.env.WALLET_SHOTS
const password = randomUUID()
const contexts = []
const errors = []
const requests = []
let publicReads = 0
const button = (where, name) => where.getByRole('button', { name, exact: true })
const click = (where, name) => button(where, name).click()
const visible = (page, text) => page.getByText(text, { exact: true }).first().waitFor()
const nav = (page, name) => click(page.locator('nav'), name)

async function shot(page, name) {
  const dims = await page.evaluate(() => {
    const width = document.documentElement.scrollWidth
    const height = document.documentElement.scrollHeight
    return { width, height, innerWidth, innerHeight }
  })
  assert.ok(dims.width <= dims.innerWidth, `${name} overflow ${JSON.stringify(dims)}`)
  if (!images) return
  await mkdir(images, { recursive: true })
  await page.evaluate(() => document.querySelector('#toast').replaceChildren())
  await page.screenshot({ path: resolve(images, name + '.png'), animations: 'disabled' })
  console.log(name, dims.width, dims.height)
}

async function open(popup) {
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, locale: 'ko-KR', reducedMotion: 'reduce',
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
    viewport: popup ? { width: 392, height: 580 } : { width: 1020, height: 740 },
  })
  contexts.push(ctx)
  await ctx.route('**/*', route => {
    const request = route.request()
    const url = request.url()
    if (url.startsWith('chrome-extension:')) return route.continue()
    if (url === PUBLIC.url + '/network/info' && request.method() === 'GET') {
      publicReads++
      return route.abort()
    }
    if (!url.startsWith(node.net.url + '/')) {
      errors.push('Unexpected request ' + url)
      return route.abort()
    }
    const headers = request.headers()
    requests.push({ url, method: request.method(), token: headers.authorization, data: request.postData() })
    return route.continue()
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', e => errors.push(e.message))
  // Chromium derives unpacked extension IDs from the canonical path on Linux.
  const id = [...createHash('sha256').update(extension).digest('hex').slice(0, 32)]
    .map(c => String.fromCharCode(97 + parseInt(c, 16))).join('')
  await page.goto('chrome-extension://' + id + '/index.html' + (popup ? '?popup' : ''))
  await visible(page, '새 지갑 만들기')
  const manifest = await page.evaluate(() => chrome.runtime.getManifest())
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.host_permissions, undefined)
  return page
}

async function create(page) {
  await page.fill('#password', password)
  await page.fill('#confirm', password)
  await click(page, '지갑 만들기')
  await visible(page, '지갑을 백업하세요')
  const address = await page.locator('.identity code').innerText()
  assert.match(address, /^tomei1[a-z0-9]{58}$/)
  return address
}

async function download(page, label) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(page, label)])
  const data = await readFile(await file.path())
  return { name: file.suggestedFilename(), mimeType: 'application/json', buffer: data }
}

async function configure(page) {
  await nav(page, '설정')
  await page.fill('#node-url', node.net.url)
  await page.fill('#chain-id', node.net.chain)
  await click(page, '연결 확인 후 저장')
  await visible(page, '사용자 노드')
  await nav(page, '개요')
}

async function send(page, to, file) {
  await nav(page, '보내기')
  await page.fill('#recipient', to)
  if (file) {
    await click(page, '파일 해시')
    await page.setInputFiles('#hash-file', file)
  } else {
    await page.fill('#content', '프로젝트 인수 기록 <검토 완료>')
    await shot(page, 'send')
  }
  await click(page, '전송 내용 검토')
  await visible(page, '전송 확인')
  assert.equal(await page.locator('.facts code').first().textContent(), to)
  if (!file) {
    await shot(page, 'review')
    await page.locator('.main').evaluate(el => el.scrollTop = el.scrollHeight)
    await shot(page, 'review-bottom')
  }
  await page.locator('.token summary').click()
  await page.fill('#write-token', node.token)
  await page.fill('#sign-password', password)
  await click(page, '서명하고 보내기')
  await visible(page, '발신자 서명과 블록 포함 검증 완료')
  const id = await page.locator('.evidence code').first().textContent()
  assert.match(id, /^[a-f0-9]{64}$/)
  return id
}

try {
  const alice = await open(true)
  await shot(alice, 'mobile')
  await alice.fill('#password', password)
  await alice.fill('#confirm', 'incorrect-password')
  await click(alice, '지갑 만들기')
  await visible(alice, '두 비밀번호가 일치하지 않습니다.')
  await shot(alice, 'error')
  const aliceAddress = await create(alice)
  await shot(alice, 'backup')
  const backup = await download(alice, '암호화 백업 저장')
  assert.ok(!backup.buffer.includes(password) && !backup.buffer.includes(aliceAddress))
  const beforeCheck = requests.length + publicReads
  await alice.locator('.backup-check summary').click()
  await alice.setInputFiles('#backup-file', backup)
  await alice.fill('#backup-password', randomUUID())
  await click(alice, '백업 확인하기')
  await visible(alice, '비밀번호가 다르거나 백업 파일이 손상되었습니다.')
  assert.equal(await alice.inputValue('#backup-password'), '')
  await alice.fill('#backup-password', password)
  await click(alice, '백업 확인하기')
  await visible(alice, '현재 저장된 지갑과 같은 백업입니다.')
  assert.equal(requests.length + publicReads, beforeCheck)
  await shot(alice, 'backup-checked')
  await alice.locator('.backup-check summary').click()
  await click(alice, '지갑으로 이동')
  await shot(alice, 'mobile-home')
  await nav(alice, '받기')
  await shot(alice, 'mobile-receive')
  await nav(alice, '검증')
  assert.equal(await button(alice, '선택 해제').isVisible(), false)
  assert.ok(await alice.locator('.main').evaluate(el => el.scrollHeight <= el.clientHeight))
  await shot(alice, 'mobile-verify')
  await configure(alice)
  const bob = await open(false)
  await shot(bob, 'desktop')
  const bobAddress = await create(bob)
  assert.notEqual(bobAddress, aliceAddress)
  await click(bob, '지갑으로 이동')
  await configure(bob)
  const version = await bob.evaluate(() => chrome.runtime.getManifest().version)
  assert.equal(await bob.getByRole('contentinfo').innerText(), 'tomeiChain · v' + version)
  await shot(bob, 'desktop-home')
  await nav(bob, '보내기')
  await shot(bob, 'desktop-send')
  await nav(bob, '받기')
  await shot(bob, 'receive')
  assert.equal(await bob.locator('.receive-panel code').innerText(), bobAddress)
  const tx = await send(alice, bobAddress)
  await shot(alice, 'confirmed')
  const receipt = await download(alice, '기록과 증명 저장')
  const proof = await download(alice, '포함 증명 저장')
  const document = { name: 'private-name.txt', mimeType: 'text/plain', buffer: Buffer.from(randomUUID()) }
  assert.equal(await alice.locator('.file-guide').count(), 0)
  const fileId = await send(alice, bobAddress, document)
  await alice.locator('.file-guide summary').click()
  await alice.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async value => {
        window.copiedGuide = value
        delete navigator.clipboard
      },
    } })
  })
  await click(alice, '검증 주소와 두 ID 복사')
  assert.equal(await alice.evaluate(() => window.copiedGuide), fileGuide(fileId, node.net.chain))
  await shot(alice, 'mobile-file-guide')
  await nav(alice, '개요')
  await shot(alice, 'mobile-ledger')
  await nav(bob, '개요')
  await click(bob, '동기화')
  await bob.locator('.row').nth(1).waitFor()
  await shot(bob, 'desktop-ledger')
  assert.equal(await bob.locator('.row .verified').count(), 2)
  await click(bob, '받은 기록')
  await bob.locator('.row').first().click()
  await bob.locator('.compare summary').click()
  await bob.setInputFiles('#compare-file', document)
  await visible(bob, '파일 해시가 일치합니다.')
  await bob.setInputFiles('#compare-file', backup)
  await visible(bob, '다른 파일입니다. 해시가 일치하지 않습니다.')
  await nav(bob, '검증')
  await bob.fill('#tx-id', tx)
  const before = requests.length
  await bob.setInputFiles('#proof-file', receipt)
  await click(bob, '검증하기')
  await visible(bob, '발신자 서명과 블록 포함 검증 완료')
  assert.equal(requests.length, before)
  await click(bob, '선택 해제')
  await click(bob, '검증하기')
  await visible(bob, '블록 포함 검증 완료')
  await shot(bob, 'desktop-verify')
  await nav(bob, '설정')
  await shot(bob, 'settings')
  await bob.locator('.backup-check summary').click()
  await bob.setInputFiles('#backup-file', backup)
  await bob.fill('#backup-password', password)
  await click(bob, '백업 확인하기')
  await visible(bob, '다른 지갑의 백업입니다. 현재 지갑 주소와 일치하지 않습니다.')
  await shot(bob, 'foreign-backup')
  await nav(bob, '개요')
  assert.equal(await bob.locator('.identity code').textContent(), bobAddress)
  await click(alice, '지갑 잠금')
  await visible(alice, '지갑 잠금 해제')
  await shot(alice, 'locked')
  await alice.fill('#password', randomUUID())
  await click(alice, '잠금 해제')
  await visible(alice, '비밀번호가 다르거나 백업 파일이 손상되었습니다.')
  await alice.reload()
  await alice.fill('#password', password)
  await click(alice, '잠금 해제')
  await visible(alice, '내 지갑')
  assert.equal(await alice.locator('.row').count(), 2)
  await alice.context().setOffline(true)
  await nav(alice, '보내기')
  await click(alice, '내 주소 사용')
  await alice.fill('#content', '오프라인 요청')
  await click(alice, '전송 내용 검토')
  await alice.fill('#sign-password', password)
  await click(alice, '서명하고 보내기')
  await visible(alice, '미확인 요청 정리')
  await alice.locator('.discard summary').click()
  await click(alice, '이 기기에서 요청 지우기')
  await visible(alice, '내 지갑')
  assert.equal(await alice.locator('.row').count(), 2)
  await alice.context().setOffline(false)
  await alice.evaluate(() => { const now = Date.now(); Date.now = () => now + 301000 })
  await visible(alice, '지갑 잠금 해제')
  const offlineStart = publicReads + requests.length
  await click(alice, '오프라인 검증')
  assert.ok(await alice.locator('.main').evaluate(el => el.scrollHeight <= el.clientHeight))
  await shot(alice, 'offline')
  await alice.fill('#tx-id', tx)
  await alice.setInputFiles('#proof-file', receipt)
  await click(alice, '검증하기')
  await alice.locator('.error:not(:empty)').waitFor()
  await alice.fill('#proof-chain', node.net.chain)
  await click(alice, '검증하기')
  await visible(alice, '발신자 서명과 블록 포함 검증 완료')
  await shot(alice, 'offline-receipt')
  await alice.setInputFiles('#proof-file', proof)
  assert.equal(await alice.locator('.evidence').count(), 0)
  await click(alice, '검증하기')
  await visible(alice, '블록 포함 검증 완료')
  await click(alice, '지갑으로 돌아가기')
  await visible(alice, '지갑 잠금 해제')
  assert.equal(publicReads + requests.length, offlineStart)
  const restored = await open(false)
  await click(restored, '오프라인 검증')
  await shot(restored, 'desktop-offline')
  await restored.fill('#tx-id', tx)
  await restored.fill('#proof-chain', node.net.chain)
  await restored.setInputFiles('#proof-file', receipt)
  await click(restored, '검증하기')
  await visible(restored, '발신자 서명과 블록 포함 검증 완료')
  assert.equal(publicReads + requests.length, offlineStart)
  await click(restored, '지갑으로 돌아가기')
  await click(restored, '백업 파일로 복원')
  await shot(restored, 'restore')
  await restored.setInputFiles('#wallet-file', backup)
  await restored.fill('#password', password)
  await click(restored, '복원하기')
  await visible(restored, '내 지갑')
  assert.equal(await restored.locator('.identity code').innerText(), aliceAddress)
  const tab = await restored.context().newPage()
  await tab.goto(restored.url())
  await tab.fill('#password', password)
  await click(tab, '잠금 해제')
  await visible(tab, '내 지갑')
  await click(restored, '지갑 잠금')
  await visible(tab, '지갑 잠금 해제')
  await visible(restored, '지갑 잠금 해제')
  for (const page of [tab, restored]) {
    await page.fill('#password', password)
    await click(page, '잠금 해제')
    await visible(page, '내 지갑')
  }
  const next = randomUUID()
  await nav(tab, '설정')
  await tab.locator('.password-change summary').click()
  await tab.fill('#current-password', password)
  await tab.fill('#new-password', next)
  await tab.fill('#repeat-password', next)
  await click(tab, '비밀번호 변경')
  await visible(tab, '지갑을 백업하세요')
  await visible(restored, '지갑 잠금 해제')
  await restored.fill('#password', password)
  await click(restored, '잠금 해제')
  await visible(restored, '비밀번호가 다르거나 백업 파일이 손상되었습니다.')
  await restored.fill('#password', next)
  await click(restored, '잠금 해제')
  await visible(restored, '내 지갑')
  assert.equal(await restored.locator('.identity code').innerText(), aliceAddress)
  const posts = requests.filter(r => r.method === 'POST')
  assert.equal(posts.length, 2)
  for (const request of requests) {
    const isWrite = request.method === 'POST'
    assert.equal(request.token, isWrite ? 'Bearer ' + node.token : undefined)
    if (isWrite) {
      for (const secret of [password, node.token, document.name, document.buffer.toString()]) {
        assert.ok(!request.data.includes(secret))
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS: MV3 create, backup checks, restore, receive, send, offline verification, multi-tab lock, password change and timeout')
} catch (e) {
  for (const ctx of contexts) {
    const page = ctx.pages().at(-1)
    if (page && !page.isClosed()) {
      console.error('Screen:', await page.locator('h1').first().textContent({ timeout: 500 }).catch(() => 'missing'),
        await page.locator('.error,.sync-status,.pending-record .hint').allTextContents())
    }
  }
  console.error(errors)
  throw e
} finally {
  await Promise.all(contexts.map(ctx => ctx.close()))
  await node.close()
}
