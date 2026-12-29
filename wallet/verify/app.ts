import { PUBLIC } from '../src/chain.ts'
import { fileGuide, parseGuide } from '../src/guide.ts'
import { fileHash } from '../src/record.ts'
import { CheckError, checkReceipt, type Finding, type Issue } from './check.ts'
import { changed, original, sampleChain, sampleTx } from './example.ts'
import sample from './sample.json' with { type: 'json' }

const english = document.documentElement.lang === 'en'
const t = (ko: string, en: string) => english ? en : ko
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const errors: Record<Issue, string> = {
  size: t('비어 있지 않은 64 KiB 이하의 증명 파일을 선택하세요.', 'Choose a nonempty receipt or proof of up to 64 KiB.'),
  json: t('파일을 읽지 못했습니다. UTF-8 JSON 파일인지 확인하세요.', 'Cannot read this file. Choose a UTF-8 JSON file.'),
  tx: t('거래 ID에 64자리 16진수를 입력하세요.', 'Enter a 64-digit hexadecimal transaction ID.'),
  chain: t('체인 ID에 64자리 16진수를 입력하세요.', 'Enter a 64-digit hexadecimal chain ID.'),
  wrongTx: t('거래 ID가 다릅니다. 보낸 사람에게 다시 확인하세요.', 'Transaction ID mismatch. Confirm the ID with the sender.'),
  wrongChain: t('다른 체인의 기록입니다. 운영자에게 체인 ID를 확인하세요.', 'Different network. Confirm the chain ID with its operator.'),
  invalid: t('서명, 내용 또는 증명을 검증하지 못했습니다. 발신자에게 원본 영수증을 다시 요청하세요.',
    'Invalid signature, record or proof. Ask the sender for the original receipt.'),
}

const form = $<HTMLFormElement>('#personal')
const receipt = $<HTMLInputElement>('#receipt')
const tx = $<HTMLTextAreaElement>('#tx')
const chain = $<HTMLTextAreaElement>('#chain')
const compare = $<HTMLInputElement>('#original')
const verify = $<HTMLButtonElement>('#verify')
const change = $<HTMLButtonElement>('#change')
const copyGuide = $<HTMLButtonElement>('#copy-guide')
const offline = location.protocol === 'file:'
const link = $<HTMLLinkElement>('link[rel=canonical]').href
const sampleData = new Blob([JSON.stringify(sample, null, 2) + '\n'], { type: 'application/json' })
const csv = [original, changed].map(s => new Blob([s], { type: 'text/csv;charset=utf-8' }))
const csvLinks = csv.map(file => URL.createObjectURL(file))
let edited = false
let active: AbortController | undefined
let expected = ''

// Every new operation or edit invalidates the previous result immediately,
// including work waiting on asynchronous file reads.
function start() {
  active?.abort()
  active = new AbortController()
  $('#busy').hidden = true
  return active.signal
}

function status(state: 'good' | 'bad' | 'doc', title: string, text: string) {
  $('#report').dataset.state = state
  $('#verdict use').setAttribute('href', '#' + state)
  $('#verdict span').textContent = title
  $('#explanation').textContent = text
}

function resetReport() {
  start()
  expected = ''
  verify.disabled = false
  $('#error').textContent = ''
  $('#pasted').hidden = true
  $('#compare').hidden = $('#message').hidden = $('#facts').hidden = $('#digests').hidden = true
  $('#local-hash').hidden = true
  $('#facts dl').replaceChildren()
  copyGuide.hidden = true
  copyGuide.onclick = null
  $('#guide-note').textContent = ''
  $<HTMLDetailsElement>('#facts').open = false
  $('#message p').textContent = ''
  for (const el of document.querySelectorAll('.hash code')) el.textContent = ''
  for (const el of document.querySelectorAll('.hash svg')) el.remove()
  compare.value = ''
  const isPublic = chain.value.trim().toLowerCase() === PUBLIC.chain
  $('#network').textContent = isPublic ? t('공개 실험망', 'Public testnet')
    : t('사용자 지정', 'Custom')
  status('doc', t('검증 대기 중', 'Ready to verify'),
    t('영수증과 두 ID를 확인한 뒤 검증하세요. 파일 해시가 있으면 원본도 선택할 수 있습니다.',
      'Check the receipt and both IDs, then verify. For a signed file hash, you can compare the original next.'))
}

// Every square corresponds to one of the 256 bits. Compare full digests,
// never the pattern, filename, size, or a shortened string.
function showHash(selector: string, hex: string) {
  const row = $(selector)
  row.hidden = false
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 64 64')
  const bits = [...hex].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join('')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', [...bits].map((bit, i) =>
    bit === '1' ? 'M' + (i % 16 * 4) + ' ' + (Math.floor(i / 16) * 4) + 'h3v3h-3z' : '').join(''))
  svg.append(path)
  row.querySelector('svg')?.remove()
  row.prepend(svg)
  row.querySelector('code')!.textContent = hex
}

function showRecord({ id, chain, result, body }: Finding) {
  const facts = $('#facts dl')
  facts.replaceChildren()
  $('#facts p').hidden = !body
  function add(label: string, value: string, copy = false) {
    const dt = document.createElement('dt')
    dt.textContent = label
    if (copy) {
      const btn = document.createElement('button')
      btn.className = 'plain'
      btn.textContent = t('복사', 'Copy')
      btn.setAttribute('aria-label', t(label + ' 복사', 'Copy ' + label))
      btn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(value)
          btn.textContent = t('복사 완료', 'Copied')
        } catch {
          const range = document.createRange()
          range.selectNodeContents(code)
          window.getSelection()?.removeAllRanges()
          window.getSelection()?.addRange(range)
          btn.textContent = t('직접 복사하세요', 'Copy manually')
        }
        setTimeout(() => { btn.textContent = t('복사', 'Copy') }, 2400)
      }
      dt.append(btn)
    }
    const dd = document.createElement('dd')
    const code = document.createElement('code')
    code.textContent = value
    dd.append(code)
    facts.append(dt, dd)
  }
  if (body) {
    add(t('보낸 주소', 'Sender'), body.from)
    add(t('받는 주소', 'Recipient'), body.to)
  }
  add(t('거래 ID', 'Transaction ID'), id, true)
  add(t('체인 ID', 'Chain ID'), chain, true)
  add(t('블록 높이', 'Block height'), '#' + result.height)
  add(t('블록 서명 수', 'Block signatures'), String(result.signatures))
  add(t('블록 해시', 'Block hash'), result.block)
  $('#facts').hidden = false
  if (!body) {
    status('good', t('블록 포함 확인', 'Inclusion verified'),
      t('서명된 블록에 거래 ID가 있습니다. 포함 증명만으로 발신자와 파일은 확인할 수 없습니다.',
        'This transaction ID is in a signed block. A proof alone cannot confirm a sender or file.'))
  } else if (body.kind === 'text') {
    status('good', t('서명한 메시지 확인', 'Signed message verified'),
      t('발신자 서명과 블록 포함을 확인했습니다.', 'Sender signature and block inclusion verified.'))
    $('#message').hidden = false
    $('#message p').textContent = body.content
  } else {
    const note = fileGuide(id, chain, english)
    copyGuide.hidden = false
    copyGuide.onclick = async () => {
      const current = active
      try {
        await navigator.clipboard.writeText(note)
        if (current === active) $('#guide-note').textContent = t('거래 ID 칸에 붙여넣으세요.', 'Paste the note into the transaction ID field.')
      } catch {
        if (current === active) $('#guide-note').textContent = note
      }
    }
    expected = body.content
    $('#digests').hidden = false
    showHash('#signed-hash', expected)
    $('#compare').hidden = form.hidden
    waitingForFile()
  }
}

function clearFileHash() {
  $('#local-hash').hidden = true
  $('#local-hash code').textContent = ''
  $('#local-hash svg')?.remove()
}

function waitingForFile() {
  clearFileHash()
  status('doc', t('영수증 확인 완료', 'Receipt verified'),
    t('발신자 서명과 블록 포함을 확인했습니다. 파일은 아직 대조하지 않았습니다.',
      'Sender signature and block inclusion verified. No file compared yet.'))
}

async function compareFile(file: Blob, signal: AbortSignal) {
  clearFileHash()
  if (!form.hidden) {
    status('doc', t('파일 대조 중', 'Comparing file'), t('이 기기에서 SHA-256을 계산합니다.', 'Calculating SHA-256 on this device.'))
    $('#busy').hidden = false
    $('#progress').textContent = '0%'
  }
  try {
    const actual = await fileHash(file, signal, percent => { $('#progress').textContent = percent + '%' })
    if (signal.aborted) return
    showHash('#local-hash', actual)
    if (actual === expected) {
      status('good', t('파일이 일치합니다', 'File matches'),
        t('파일 해시가 같고, 발신자 서명과 블록 포함도 확인했습니다.',
          'The hashes match. Sender signature and block inclusion verified.'))
    } else {
      status('bad', t('파일이 다릅니다', 'File differs'),
        t('영수증은 유효하지만 파일 해시가 다릅니다. 원본을 다시 확인하세요.',
          'The receipt is valid, but the file hash differs. Check the original again.'))
    }
  } catch {
    if (!signal.aborted) status('bad', t('파일 읽기 실패', 'Cannot read file'),
      t('파일을 대조하지 못했습니다. 다시 선택하세요.', 'No comparison made. Select the file again.'))
  } finally {
    if (!signal.aborted) $('#busy').hidden = true
  }
}

async function demo() {
  const signal = start()
  const index = edited ? 1 : 0
  const file = csv[index]!
  $('#digit').textContent = edited ? '7' : '2'
  $('#example').classList.toggle('edited', edited)
  change.textContent = edited ? t('120부로 되돌리기', 'Restore 120 copies') : t('170부로 바꾸기', 'Change to 170 copies')
  $('#size').textContent = file.size + ' B'
  $<HTMLAnchorElement>('#csv').href = csvLinks[index]!
  try {
    const finding = await checkReceipt(sampleData, sampleTx, sampleChain)
    if (signal.aborted) return
    showRecord(finding)
    await compareFile(file, signal)
  } catch {
    if (!signal.aborted) status('bad', t('예시 검증 실패', 'Example verification failed'),
      t('최신 페이지를 다시 열어 주세요.', 'Reopen the latest page.'))
  }
}

form.onsubmit = async event => {
  event.preventDefault()
  resetReport()
  const file = receipt.files?.[0]
  if (!file) {
    $('#error').textContent = t('영수증 또는 포함 증명 파일을 선택하세요.', 'Choose a receipt or proof file.')
    receipt.focus()
    return
  }
  const signal = start()
  verify.disabled = true
  try {
    const finding = await checkReceipt(file, tx.value, chain.value)
    if (signal.aborted) return
    showRecord(finding)
    $('#report').focus()
  } catch (error) {
    if (signal.aborted) return
    const issue = error instanceof CheckError ? error.code : 'invalid'
    $('#error').textContent = errors[issue]
    const input = issue === 'tx' || issue === 'wrongTx' ? tx :
      issue === 'chain' || issue === 'wrongChain' ? chain : receipt
    if (input === chain) $<HTMLDetailsElement>('.network').open = true
    status('bad', t('검증할 수 없습니다', 'Verification failed'), errors[issue])
    input.focus()
  } finally {
    if (!signal.aborted) verify.disabled = false
  }
}

compare.onchange = () => {
  const file = compare.files?.[0]
  if (!expected) return
  const signal = start()
  if (!file) return waitingForFile()
  void compareFile(file, signal)
}
$('#stop').onclick = () => {
  start()
  compare.value = ''
  waitingForFile()
  compare.focus()
}
// Only an explicit paste into the ID field can fill a pair of trust inputs.
// Keep the selected network visible and let the recipient confirm both.
tx.onpaste = event => {
  const guide = parseGuide(event.clipboardData?.getData('text/plain') ?? '')
  if (!guide) return
  event.preventDefault()
  tx.value = guide.id
  chain.value = guide.chain
  resetReport()
  $<HTMLDetailsElement>('.network').open = true
  $('#pasted').hidden = false
}
form.oninput = resetReport
receipt.onchange = resetReport
form.onreset = () => queueMicrotask(resetReport)
$('#default-chain').onclick = () => {
  chain.value = PUBLIC.chain
  resetReport()
}
change.onclick = () => {
  edited = !edited
  void demo().then(() => {
    if (form.hidden) $('#verdict').scrollIntoView({ block: 'nearest' })
  })
}

function mode() {
  const personal = location.hash === '#check'
  $(personal ? '#demo-link' : '#check-link').removeAttribute('aria-current')
  $(personal ? '#check-link' : '#demo-link').setAttribute('aria-current', 'page')
  $<HTMLAnchorElement>('#language').hash = personal ? 'check' : 'demo'
  form.hidden = !personal
  $('#example').hidden = personal
  resetReport()
  if (!personal) {
    edited = false
    void demo()
  }
}
window.addEventListener('hashchange', mode)
window.addEventListener('pageshow', e => { if (e.persisted) mode() })
window.addEventListener('pagehide', () => {
  start()
  form.reset()
})
$('#share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(link)
    $('#share-note').textContent = t('체험 링크를 복사했습니다.', 'Demo link copied.')
  } catch {
    $('#share-note').textContent = link
  }
}
$<HTMLAnchorElement>('#sample').href = URL.createObjectURL(sampleData)
$('#offline').hidden = offline
$('#share').hidden = $('#tool').hidden = false
mode()
