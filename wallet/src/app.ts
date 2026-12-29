import { copy, copyValue, download, explain, form, toast } from './actions.ts'
import { PUBLIC, verifyProof, type verifyTip } from './chain.ts'
import { check, hash, object, parse, utf8 } from './data.ts'
import { fileGuide } from './guide.ts'
import { network } from './peer.ts'
import { addressKey, fileHash, verifiedRecord, type Verified } from './record.ts'
import { Session, type Draft, type Row } from './session.ts'
import { load, readFile, store } from './storage.ts'
import { brand, button, code, div, el, fact, field, heading, hint, icon, input, qr, seal, short, stamp, warn } from './ui.ts'
import { HISTORY, Vault } from './vault.ts'

declare const APP_VERSION: string
const root = document.querySelector<HTMLDivElement>('#app')!
const popup = location.search === '?popup'
if (popup) document.body.classList.add('popup')
type Tip = ReturnType<typeof verifyTip>
type Page = 'home' | 'send' | 'receive' | 'shield' | 'settings'
const pages: [Page, string][] = [
  ['home', '개요'], ['send', '보내기'], ['receive', '받기'], ['shield', '검증'], ['settings', '설정'],
]
let active: Session | undefined
let revision = 0
let lastUse = Date.now()
let tip: Tip | null = null
let connecting = false
let synced = false
let filter: 'all' | 'sent' | 'received' = 'all'
let cancel = new AbortController()
const IDLE = 5 * 60 * 1000
// Only a lock notification crosses windows. A closed popup must never end
// an active session in another tab. Never put wallet data on this channel.
const locks = typeof BroadcastChannel === 'function' ? new BroadcastChannel('tomei.wallet.v1.lock') : null
if (locks) locks.onmessage = event => {
  if (event.data === 'lock' && !root.querySelector('.offline-check')) closeWallet()
}

function expand() {
  if (!popup) return null
  const link = el('a', 'muted icon-only', icon('expand'))
  link.href = 'index.html'
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.title = '새 탭에서 열기'
  link.setAttribute('aria-label', link.title)
  return link
}

function mount(...parts: Node[]) {
  cancel.abort()
  cancel = new AbortController()
  revision++
  root.replaceChildren(...parts)
  const main = root.querySelector('main')
  if (main) {
    main.tabIndex = -1
    main.focus({ preventScroll: true })
  }
  scrollTo(0, 0)
}

function closeWallet() {
  active?.lock()
  active = undefined
  tip = null
  connecting = false
  synced = false
  filter = 'all'
  toast('')
  void start()
}

function checkIdle() {
  const elapsed = Date.now() - lastUse
  if (active && (elapsed < 0 || elapsed >= IDLE)) {
    closeWallet()
    return true
  }
  return false
}

for (const name of ['pointerdown', 'keydown', 'input', 'wheel']) {
  window.addEventListener(name, event => {
    if (event.isTrusted && !checkIdle()) lastUse = Date.now()
  }, { capture: true, passive: true })
}
window.addEventListener('focus', checkIdle)
document.addEventListener('visibilitychange', checkIdle)
setInterval(checkIdle, 3000)
window.addEventListener('pagehide', () => {
  active?.lock()
  active = undefined
  mount()
})
window.addEventListener('pageshow', e => { if (e.persisted) void start() })

function backupButton(session: Session, primary = false) {
  return download('tomei-' + session.owner.slice(-10) + '.wallet.json', async () => {
    await session.assertCurrent()
    return session.backup
  }, '암호화 백업 저장', primary)
}

function backupCheck(session: Session) {
  const file = input('backup-file', 'file')
  file.accept = '.json,application/json'
  const pass = input('backup-password', 'password', '저장 당시의 비밀번호')
  const status = div('backup-result')
  status.setAttribute('role', 'status')
  const verify = form('백업 확인하기', 'shield', async () => {
    status.replaceChildren()
    const selected = file.files?.[0]
    const password = pass.value
    pass.value = ''
    const result = await session.checkBackup(await readFile(selected), password)
    if (!status.isConnected || file.files?.[0] !== selected || session !== active) return
    status.replaceChildren(div('success', icon('shield'), el('strong', '', '지갑 주소가 일치합니다.')),
      hint(`보낸 기록 ${result.count}건이 들어 있습니다.`),
      result.exact ? hint('현재 저장된 지갑과 같은 백업입니다.') :
        warn('현재 저장된 파일과 다릅니다. 최신 기록과 비밀번호를 보관하려면 새 백업을 저장하세요.'))
    status.scrollIntoView({ block: 'nearest' })
  }, hint('파일을 이 기기에서 열어 내 주소와 대조합니다. 현재 지갑과 네트워크 설정은 바뀌지 않습니다.'),
  field('확인할 백업 파일', file), field('백업 비밀번호', pass))
  const clear = () => {
    status.replaceChildren()
    verify.querySelector('.error')!.textContent = ''
  }
  file.onchange = () => { pass.value = ''; clear() }
  pass.oninput = clear
  const panel = el('details', 'backup-check', el('summary', '', '저장한 백업 확인'), verify, status)
  panel.ontoggle = () => {
    if (panel.open) panel.scrollIntoView({ block: 'nearest' })
    else { verify.reset(); clear() }
  }
  return panel
}

function access(old: string | null, restore = false) {
  const create = old === null && !restore
  const title = create ? '새 지갑 만들기' : restore ? '백업에서 복원' : '지갑 잠금 해제'
  const pass = input('password', 'password', create ? '12자 이상' : '지갑 비밀번호')
  const again = input('confirm', 'password', '같은 비밀번호 입력')
  const file = input('wallet-file', 'file')
  file.accept = '.json,application/json'
  const fields = [
    ...(restore ? [field('암호화 백업 파일', file)] : []),
    field(restore ? '백업 비밀번호' : '지갑 비밀번호', pass),
    ...(create ? [field('비밀번호 확인', again)] : []),
  ]
  const login = form(create ? '지갑 만들기' : restore ? '복원하기' : '잠금 해제',
    create ? 'right' : restore ? 'upload' : 'lock', async () => {
      const current = revision
      const password = pass.value
      if (create) check(password === again.value, '두 비밀번호가 일치하지 않습니다.')
      const imported = restore ? await readFile(file.files?.[0]) : old
      const { vault, data } = imported === null ? await Vault.create(password) : await Vault.open(imported, password)
      if (revision !== current) return vault.lock()
      pass.value = again.value = ''
      // Imported network URLs need separate approval in Settings. Do not
      // automatically contact a host supplied by a file from another device.
      if (restore) data.net = PUBLIC
      const text = old ?? await vault.seal(data)
      if (revision !== current) return vault.lock()
      try {
        if (old === null) await store(null, text)
        else check(await load() === old, '다른 창에서 지갑이 변경되었습니다. 창을 다시 열어 주세요.')
      } catch (error) {
        vault.lock()
        throw error
      }
      if (revision !== current) return vault.lock()
      lastUse = Date.now()
      const session = new Session(vault, data, text, store, load)
      active = session
      if (create) backupPage(session)
      else show(session, 'home')
      if (restore) toast('복원했습니다. 개인 노드는 설정에서 다시 연결하세요.')
      void connect(session)
    }, ...fields)
  const art = el('img', 'access-art')
  art.src = 'access.svg'
  art.alt = ''
  const intro = div('intro', div('brand-row', brand(), expand()), div('intro-body', art,
    el('h2', '', '내 주소로 서명하고', el('br', ''), '내 기기에서 검증하세요.'),
    el('p', '', '기록과 파일의 해시를 보내고 블록에 포함됐는지 확인할 수 있습니다.')),
    div('version', 'tomeiChain', ' · v' + APP_VERSION))
  const subhead = create ? '비밀번호로 이 기기에 개인키를 암호화합니다. 비밀번호를 잊으면 복구할 수 없습니다.'
    : restore ? '다른 기기에서 저장한 .wallet.json 파일을 선택하세요. 공개 실험망에 연결됩니다.'
    : '이 기기에 저장한 지갑을 엽니다. 5분 동안 사용하지 않으면 자동으로 잠깁니다.'
  const panel = div('access-panel', div('access-content', heading(title), hint(subhead), login,
    div('access-links',
      old === null && button(restore ? '새 지갑 만들기' : '백업 파일로 복원', 'subtle',
        () => access(null, !restore), restore ? 'back' : 'upload'),
      !restore && button('오프라인 검증', 'subtle', offlineCheck, 'shield')),
    div('scope', icon('info'), 'tomeiChain 공증 전용 · BTC 송수신 불가')))
  mount(el('main', 'access', intro, panel))
}

async function start() {
  mount(el('main', 'loading', '지갑을 여는 중입니다.'))
  const current = revision
  try {
    const old = await load()
    if (current === revision) access(old)
  } catch {
    if (current === revision) mount(el('main', 'loading', heading('지갑을 읽지 못했습니다'),
      hint('저장소를 확인하고 다시 시도하세요. 기존 지갑은 덮어쓰지 않습니다.'),
      button('다시 시도', 'secondary', start, 'refresh')))
  }
}

function refreshStatus(session: Session) {
  const node = root.querySelector('#network')
  if (!node || active !== session) return
  const name = session.peer.net.chain === PUBLIC.chain ? '공개 실험망' : '사용자 노드'
  node.className = 'network ' + (connecting ? 'pending' : tip ? 'online' : 'offline')
  node.replaceChildren(el('i', ''), el('span', '', name), el('span', 'block-number',
    connecting ? '확인 중' : tip ? '#' + tip.height.toLocaleString('ko-KR') : '연결 안 됨'))
  node.setAttribute('title', session.peer.net.url)
}

async function connect(session: Session) {
  const peer = session.peer
  connecting = true
  refreshStatus(session)
  try {
    const result = await peer.tip()
    if (active === session && session.peer === peer) tip = result
  } catch {
    if (active === session && session.peer === peer) tip = null
  } finally {
    if (active === session && session.peer === peer) {
      connecting = false
      refreshStatus(session)
    }
  }
}

function shell(session: Session, page: Page, content: HTMLElement) {
  if (session !== active) return
  const nav = el('nav', 'nav')
  nav.setAttribute('aria-label', '지갑 메뉴')
  for (const [name, label] of pages) {
    const item = button(label, 'nav-item', () => show(session, name), name)
    if (page === name) item.setAttribute('aria-current', 'page')
    nav.append(item)
  }
  const net = button('', 'network', () => show(session, 'settings'))
  net.id = 'network'
  const header = el('header', 'top', brand(), net, div('toolbar', expand(),
    button('지갑 잠금', 'muted', () => { closeWallet(); locks?.postMessage('lock') }, 'lock', true)))
  mount(div('shell', header, nav, el('footer', 'rail-end', 'tomeiChain', ' · v' + APP_VERSION),
    el('main', 'main', content)))
  refreshStatus(session)
}

function show(session: Session, page: Page) {
  const render = { home, send, receive, shield: verification, settings }
  shell(session, page, render[page](session))
}

function backupPage(session: Session) {
  shell(session, 'settings', div('narrow backup', icon('key'), heading('지갑을 백업하세요'),
    hint('기기 분실이나 확장 프로그램 삭제에 대비해 암호화 파일을 다른 안전한 장소에 보관하세요.'),
    div('identity', seal(session.owner), div('', el('b', '', '내 지갑 주소'), code(session.owner))),
    warn('복원하려면 백업 파일과 저장 당시의 비밀번호가 모두 필요합니다. 두 가지를 따로 보관하세요.'),
    backupButton(session, true), backupCheck(session),
    button('지갑으로 이동', 'subtle', () => show(session, 'home'), 'right')))
}

function rowStatus(row: Row) {
  if (row.verified) return '검증 완료'
  if (row.error) return '확인 필요'
  return row.sent?.id ? '확정 확인 전' : '접수 미확인'
}

function entry(session: Session, row: Row) {
  const sent = row.body.from === session.owner
  const self = sent && row.body.to === session.owner
  const label = self ? '내게 보냄' : sent ? '보냄' : '받음'
  const title = row.body.kind === 'sha256' ? '파일 해시' : row.body.content
  const date = stamp(row.verified?.result.timestamp ?? row.body.created)
  const status = div('row-status ' + (row.verified ? 'verified' : 'waiting'),
    icon(row.verified ? 'shield' : 'clock'), rowStatus(row))
  const btn = el('button', 'row', div('direction ' + (sent ? '' : 'incoming'),
    icon(self ? 'pen' : sent ? 'send' : 'receive')),
    div('row-text', el('strong', 'truncate', title),
      div('subline', label, el('span', 'dot-sep', ''), code(short(sent ? row.body.to : row.body.from)))),
    div('row-meta', status, el('time', '', date)), icon('next'))
  btn.type = 'button'
  btn.onclick = () => detail(session, row)
  return btn
}

function home(session: Session) {
  const address = session.owner
  const identity = div('address-block', div('identity', seal(address), div('address-name',
    heading('내 지갑'), div('address-line', code(address), copy(address)))),
    div('actions', button('보내기', 'primary', () => show(session, 'send'), 'send'),
      button('받기', 'secondary', () => show(session, 'receive'), 'receive')))
  const list = div('ledger')
  const tabs = div('tabs')
  const message = div('sync-status')
  message.setAttribute('role', 'status')
  const update = () => {
    const rows = session.rows.filter(row => filter === 'all' ||
      (filter === 'sent' ? row.body.from === address : row.body.to === address))
    list.replaceChildren(...rows.map(row => entry(session, row)))
    if (!rows.length) {
      const title = !synced && filter !== 'sent' ? '받은 기록을 확인해 보세요' : '표시할 기록이 없습니다'
      const note = !synced && filter !== 'sent'
        ? '동기화하면 선택한 노드에 내 주소와 보낸 거래 ID를 보내 기록을 조회합니다.'
        : '받기에서 내 주소를 공유하거나 새 기록을 보내세요.'
      list.append(div('empty', icon('inbox'), el('strong', '', title), hint(note)))
    }
    message.textContent = session.skipped ? `${session.skipped}건을 검증하지 못했습니다. 다시 동기화하세요.` : ''
    more.hidden = !session.next || filter === 'sent'
    for (const btn of tabs.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(btn.dataset.key === filter))
  }
  async function sync(older: boolean) {
    refresh.disabled = more.disabled = true
    const current = revision
    message.textContent = '기록과 블록 서명을 확인하고 있습니다.'
    try {
      const result = await session.sync(older)
      if (active !== session || !result) return
      tip = result
      synced = true
      refreshStatus(session)
      if (current !== revision) return
      update()
      if (!session.skipped) toast('내역을 동기화했습니다.')
    } catch (err) {
      message.textContent = explain(err)
      if (active === session) void connect(session)
    } finally {
      refresh.disabled = more.disabled = false
    }
  }
  const refresh = button('동기화', 'subtle small', () => sync(false), 'refresh')
  refresh.title = '선택한 노드에 내 주소와 보낸 거래 ID를 보내 내역 확인'
  const more = button('이전 기록 더 보기', 'subtle small wide', () => sync(true), 'down')
  for (const [key, label] of [['all', '전체'], ['sent', '보낸 기록'], ['received', '받은 기록']] as const) {
    const tab = button(label, 'tab', () => { filter = key; update() })
    tab.dataset.key = key
    tabs.append(tab)
  }
  update()
  return div('overview', identity, div('activity',
    div('section-heading', el('h2', '', '거래 내역'), refresh), tabs, message, list, more))
}

function receive(session: Session) {
  return div('narrow receive', heading('받기'), hint('보내는 사람에게 아래 주소를 공유하세요.'),
    div('receive-panel', qr(session.owner), code(session.owner), copy(session.owner, '주소 복사', true)),
    fact('체인 ID', copyValue(session.peer.net.chain, '체인 ID')),
    hint('같은 체인에서 보낸 기록만 조회할 수 있습니다. 이 주소로 비트코인을 보내지 마세요.'),
    button('내역으로 이동', 'subtle', () => show(session, 'home'), 'back'))
}

function send(session: Session, initial?: Draft) {
  const to = input('recipient', 'text', 'tomei1…')
  to.maxLength = 128
  to.value = initial?.to ?? ''
  const area = el('textarea', '')
  area.name = 'content'
  area.rows = matchMedia('(max-width: 720px)').matches ? 2 : 4
  area.required = true
  area.spellcheck = false
  area.placeholder = '모두에게 공개할 내용만 입력하세요.'
  area.maxLength = 1024
  const file = input('hash-file', 'file')
  const counter = div('counter')
  const fileNote = hint('파일 내용과 이름을 제외한 SHA-256 해시만 전송합니다.')
  let kind: Draft['kind'] = initial?.kind ?? 'text'
  let fingerprint = initial?.kind === 'sha256' ? initial.content : ''
  if (initial?.kind === 'text') area.value = initial.content
  const textField = field('공개할 내용', area)
  const fileField = field('파일 선택', file)
  const hashed = code(fingerprint)
  const choose = () => {
    const isText = kind === 'text'
    textField.hidden = counter.hidden = !isText
    fileField.hidden = fileNote.hidden = hashed.hidden = isText
    area.required = isText
    area.setCustomValidity(isText && utf8(area.value).length > 1024 ? '공개할 내용은 최대 1,024바이트입니다.' : '')
    file.required = !isText && !fingerprint
    textBtn.setAttribute('aria-pressed', String(isText))
    fileBtn.setAttribute('aria-pressed', String(!isText))
  }
  const textBtn = button('메시지', 'tab', () => { kind = 'text'; choose() }, 'pen')
  const fileBtn = button('파일 해시', 'tab', () => { kind = 'sha256'; choose() }, 'file')
  const count = () => {
    const length = utf8(area.value).length
    counter.textContent = length.toLocaleString('ko-KR') + ' / 1,024 바이트'
    area.setCustomValidity(length > 1024 ? '공개할 내용은 최대 1,024바이트입니다.' : '')
  }
  area.oninput = count
  file.onchange = () => {
    fingerprint = ''
    hashed.textContent = ''
    choose()
  }
  choose()
  count()
  const recipient = field('받는 주소', to)
  recipient.prepend(button('내 주소 사용', 'text-button', () => { to.value = session.owner }))
  const edit = form('전송 내용 검토', 'right', async () => {
    const current = revision
    const recipient = to.value.trim()
    addressKey(recipient)
    if (kind === 'sha256' && file.files?.[0]) fingerprint = await fileHash(file.files[0], cancel.signal)
    if (current !== revision) return
    const content = kind === 'sha256' ? hash(fingerprint) : area.value
    check(content.trim(), '공개할 내용을 입력하세요.')
    review(session, { to: recipient, kind, content })
  }, recipient, div('tabs', textBtn, fileBtn), textField, counter, fileField, hashed, fileNote,
  warn('주소와 전송 내용은 체인에 공개됩니다. 개인정보나 비밀번호를 입력하지 마세요.'))
  return div('narrow sending', heading('보내기'), edit)
}

function review(session: Session, draft: Draft, row?: Row) {
  const password = input('sign-password', 'password', '지갑 비밀번호')
  const token = input('write-token', 'password')
  token.required = false
  token.maxLength = 512
  const tokenBox = el('details', 'token', el('summary', '', '노드 쓰기 토큰 사용'),
    field('쓰기 토큰', token, '노드에서 요구할 때만 입력하세요. 저장되지 않습니다.'))
  const net = session.peer.net
  const facts = div('facts', fact('받는 주소', code(draft.to)),
    fact(draft.kind === 'sha256' ? '파일 SHA-256' : '공개할 내용',
      draft.kind === 'sha256' ? code(draft.content) : el('p', 'content', draft.content)),
    fact('노드', net.url), fact('체인 ID', code(net.chain)))
  const confirm = form(row ? '같은 기록 다시 제출' : '서명하고 보내기', 'send', async () => {
    const current = revision
    check(session.peer.net === net, '네트워크가 바뀌었습니다. 내용을 다시 확인하세요.')
    if (row) await session.authorize(password.value)
    if (current !== revision) return
    const item = row ?? await session.prepare(draft, password.value, cancel.signal)
    password.value = ''
    const secret = token.value
    token.value = ''
    if (current !== revision) return
    try {
      await session.broadcast(item, secret)
    } catch (error) {
      item.error = explain(error)
    }
    if (current === revision) detail(session, item, !item.error)
  }, facts, warn('전송 후에는 공개 기록을 삭제할 수 없습니다. 받는 주소와 내용을 확인하세요.'),
  field('서명 승인', password), tokenBox)
  const back = button(row ? '돌아가기' : '수정', 'subtle small',
    () => row ? detail(session, row) : shell(session, 'send', send(session, draft)), 'back')
  shell(session, 'send', div('narrow', back, heading(row ? '다시 제출' : '전송 확인'), confirm))
}

function fileMatch(expected: string) {
  const file = input('compare-file', 'file')
  const output = div('match')
  output.setAttribute('role', 'status')
  const box = el('details', 'compare', el('summary', '', '원본 파일과 대조'),
    field('비교할 파일', file, '파일은 기기에서만 읽습니다.'), output)
  file.onchange = async () => {
    const value = file.files?.[0]
    output.textContent = ''
    if (!value) return
    output.className = 'match'
    output.textContent = '해시를 계산하고 있습니다.'
    try {
      const same = (await fileHash(value, cancel.signal)) === expected
      if (file.files?.[0] !== value) return
      output.textContent = same ? '파일 해시가 일치합니다.' : '다른 파일입니다. 해시가 일치하지 않습니다.'
      output.classList.add(same ? 'verified' : 'error')
    } catch {
      output.textContent = '파일을 읽지 못했습니다.'
    }
  }
  return box
}

function evidence(data: Verified['result'], id: string, proof: unknown, record?: Verified) {
  return div('evidence', div('success', icon('shield'), el('strong', '',
    record ? '발신자 서명과 블록 포함 검증 완료' : '블록 포함 검증 완료')),
  div('facts', fact('거래 ID', copyValue(id, '거래 ID')),
    fact('블록', '#' + data.height + ' · ' + stamp(data.timestamp)),
    fact('블록 서명', data.version === 1 ? '단일 서명자 1명' : `검증자 ${data.signatures}명`),
    fact('블록 해시', copyValue(data.block, '블록 해시'))),
  !record && hint('거래 ID가 서명된 블록에 포함됐음을 확인했습니다. 원문과 발신자 서명은 별도로 확인하세요.'),
  div('actions exports',
    record && download('tomei-' + id.slice(0, 12) + '.receipt.json', JSON.stringify(record.receipt), '기록과 증명 저장'),
    download('tomei-' + id.slice(0, 12) + '.proof.json', JSON.stringify(proof), '포함 증명 저장')),
  record?.body.kind === 'sha256' && el('details', 'file-guide',
    el('summary', '', '받는 사람에게 검증 방법 알려 주기'),
    hint('원본 파일과 ‘기록과 증명 저장’으로 받은 영수증을 보내세요. 검증 페이지 주소와 두 ID는 따로 전달하세요.'),
    copy(fileGuide(id, record.body.chain), '검증 주소와 두 ID 복사', true)))
}

function description(row: Row) {
  const body = row.body
  const file = body.kind === 'sha256'
  return div('facts', fact(file ? '파일 SHA-256' : '공개 내용', file ? code(body.content) : el('p', 'content', body.content)),
    file && fileMatch(body.content),
    fact('보낸 주소', copyValue(body.from, '보낸 주소')), fact('받는 주소', copyValue(body.to, '받는 주소')),
    fact('서명 시각', stamp(body.created)), fact('체인 ID', copyValue(body.chain, '체인 ID')))
}

function detail(session: Session, row: Row, poll = false) {
  const id = row.verified?.id ?? row.sent?.id
  const back = button('거래 내역', 'subtle small', () => show(session, 'home'), 'back')
  const title = row.body.from === session.owner ? '보낸 기록' : '받은 기록'
  const pending = div('pending-record')
  const status = el('p', 'hint', row.error ?? (id ? '블록에 포함됐는지 확인하세요.' :
    '노드 접수를 확인하지 못했습니다. 다시 제출해도 같은 서명과 태그를 사용합니다.'))
  status.setAttribute('role', 'status')
  const retry = button('다시 제출', 'secondary', () => review(session, row.body, row), 'refresh')
  const refresh = button('확정 확인', 'primary', () => test(false), 'shield')
  if (!row.verified) {
    pending.append(div('waiting', icon('clock'), rowStatus(row)), status)
    if (id) pending.append(fact('거래 ID', copyValue(id, '거래 ID')))
    pending.append(div('actions', id && refresh, retry))
    if (!id) {
      const remove = button('이 기기에서 요청 지우기', 'secondary', async () => {
        remove.disabled = true
        try {
          await session.discard(row)
          if (remove.isConnected) show(session, 'home')
          if (active === session) toast('기기에 저장된 요청을 지웠습니다.')
        } catch (error) {
          status.textContent = explain(error)
          remove.disabled = false
        }
      })
      pending.append(el('details', 'discard', el('summary', '', '미확인 요청 정리'),
        hint('노드가 이미 접수했을 수 있습니다. 공개 기록은 그대로 남고 이 기기에서 같은 요청을 재시도할 수 없게 됩니다.'), remove))
    }
  }
  shell(session, 'home', div('narrow detail', back, heading(title),
    row.verified ? evidence(row.verified.result, row.verified.id, row.verified.receipt.proof, row.verified) : pending,
    description(row)))
  const current = revision
  let attempts = 0
  async function test(auto: boolean) {
    if (!id || current !== revision || refresh.disabled) return
    refresh.disabled = retry.disabled = true
    status.textContent = '블록에 포함됐는지 확인하고 있습니다.'
    try {
      const confirmed = await session.confirm(row)
      if (current !== revision) return
      if (confirmed) {
        if (tip && tip.height < row.verified!.result.height) void connect(session)
        detail(session, row)
        return
      }
      status.textContent = '노드에서 접수했습니다. 블록 확정을 기다리고 있습니다.'
      if (auto && ++attempts < 8) setTimeout(() => test(true), 2000)
    } catch (error) {
      status.textContent = explain(error)
    } finally {
      refresh.disabled = retry.disabled = false
    }
  }
  if (poll) void test(true)
}

function offlineCheck() {
  mount(div('offline-check', el('header', 'top', brand(),
    div('actions', button('지갑으로 돌아가기', 'subtle small', start, 'back'), expand())),
    el('main', 'main', verification())))
}

function verification(session?: Session) {
  const id = input('tx-id', 'text', '64자리 거래 ID')
  const file = input('proof-file', 'file')
  file.accept = '.json,application/json'
  file.required = !session
  const chain = input('proof-chain', 'text', '64자리 체인 ID')
  chain.value = PUBLIC.chain
  const outcome = div('outcome')
  outcome.setAttribute('aria-live', 'polite')
  const clear = () => outcome.replaceChildren()
  const fileField = field(session ? '증명 또는 기록 파일 (선택)' : '영수증 또는 포함 증명', file,
    session ? '파일을 선택하면 노드에 요청하지 않고 기기에서 검증합니다.' : '.receipt.json 또는 .proof.json 파일을 선택하세요.')
  const remove = button('선택 해제', 'text-button', () => {
    file.value = ''
    remove.hidden = true
    clear()
  })
  remove.hidden = true
  if (session) fileField.prepend(remove)
  id.oninput = clear
  chain.oninput = clear
  file.onchange = () => {
    remove.hidden = !file.files?.length
    clear()
  }
  const verify = form('검증하기', 'shield', async () => {
    clear()
    const txId = hash(id.value.trim().toLowerCase())
    const pin = session?.peer.net.chain ?? hash(chain.value.trim().toLowerCase())
    const selected = file.files?.[0]
    if (selected) {
      const raw = object(parse(await readFile(selected, 65536)))
      if ('proof' in raw) {
        const record = verifiedRecord(raw.tx, raw.proof, txId, pin)
        outcome.append(evidence(record.result, txId, raw.proof, record), description(record))
      } else {
        outcome.append(evidence(verifyProof(raw, txId, pin), txId, raw))
      }
    } else {
      check(session, '검증할 파일을 선택하세요.')
      const { proof, result } = await session.peer.inclusion(txId)
      outcome.append(evidence(result, txId, proof))
    }
    outcome.scrollIntoView({ block: 'nearest' })
  }, field('거래 ID', id, '신뢰하는 경로로 전달받은 거래 ID를 입력하세요.'),
  fileField, session ? fact('체인 ID', code(session.peer.net.chain)) :
    field('체인 ID', chain, '공개 실험망 외에는 따로 확인한 ID를 입력하세요.'))
  return div('narrow verification', heading(session ? '거래 검증' : '오프라인 검증'),
    !session && hint('지갑을 열거나 노드에 접속하지 않고 검증합니다.'),
    verify, outcome)
}

function settings(session: Session) {
  const net = session.peer.net
  const url = input('node-url', 'url')
  const chain = input('chain-id')
  url.value = net.url
  chain.value = net.chain
  const server = form('연결 확인 후 저장', 'check', async () => {
    const result = await session.switchNetwork(network(url.value.trim(), chain.value.trim().toLowerCase()), cancel.signal)
    if (active !== session) return
    tip = result
    connecting = false
    synced = false
    show(session, 'settings')
    toast('체인 ID와 블록 서명을 확인했습니다.')
  }, field('노드 주소', url), field('체인 ID', chain, '노드 운영자에게 별도로 확인한 64자리 ID를 사용하세요.'),
  button('공개 실험망 주소 사용', 'text-button', () => { url.value = PUBLIC.url; chain.value = PUBLIC.chain }))
  const current = input('current-password', 'password')
  const next = input('new-password', 'password', '12자 이상')
  const again = input('repeat-password', 'password')
  const changePassword = form('비밀번호 변경', 'key', async () => {
    check(next.value === again.value, '새 비밀번호가 일치하지 않습니다.')
    check(next.value !== current.value, '기존과 다른 비밀번호를 입력하세요.')
    await session.changePassword(current.value, next.value)
    locks?.postMessage('lock')
    current.value = next.value = again.value = ''
    backupPage(session)
  }, field('현재 비밀번호', current), field('새 비밀번호', next), field('새 비밀번호 확인', again),
  hint('기존 백업은 이전 비밀번호로 계속 열립니다. 변경 후 새 파일을 저장하세요.'))
  return div('narrow settings', heading('지갑 설정'),
    div('group', el('h2', '', '백업과 잠금'),
      hint('백업 파일에는 개인키와 보낸 기록이 암호화되어 있습니다. 사용하지 않는 창은 5분 후 잠깁니다.'),
      backupButton(session), backupCheck(session),
      el('details', 'password-change', el('summary', '', '비밀번호 변경'), changePassword)),
    div('group', el('h2', '', '네트워크'),
      hint('HTTPS 노드 또는 이 기기의 로컬 노드에 연결할 수 있습니다. 읽기 전용 노드에서는 보낼 수 없습니다.'),
      server),
    div('group', el('h2', '', '이 지갑에 대하여'),
      hint('tomei Wallet ' + APP_VERSION + ' · tomeiChain의 공증 기록 전용입니다. 코인이나 BTC를 보내고 받을 수 없습니다.'),
      hint(`보낸 기록은 모든 네트워크를 합쳐 최근 ${HISTORY}건까지 이 기기에 저장합니다. 동기화할 때 내 주소와 조회할 거래 ID를 선택한 노드에 보냅니다.`),
      hint('공개 실험망은 운영자 한 명이 블록에 서명합니다. 지갑은 개별 기록의 포함 여부를 검증합니다. 전체 이력이나 최신 상태는 보장하지 않습니다.')))
}

void start()
