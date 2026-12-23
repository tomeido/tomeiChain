import type { Network } from './chain.ts'
import { check, UserError } from './data.ts'
import { Peer } from './peer.ts'
import { readRecord, type RecordBody, type Verified } from './record.ts'
import { HISTORY, Vault, type Sent, type State } from './vault.ts'

export type Draft = Pick<RecordBody, 'to' | 'kind' | 'content'>
export type Row = { body: RecordBody, sent?: Sent, verified?: Verified, error?: string }
type Save = (previous: string | null, text: string) => Promise<void>
type Load = () => Promise<string | null>
const PARALLEL_READS = 2 // Matches the node's limit on concurrent large responses.

// Keep a signed request before the POST. On a timeout the only retry path
// reuses its exact payload and idempotency tag, never a second signature.
export class Session {
  #vault: Vault
  #state: State
  #sealed: string
  #save: Save
  #load: Load
  #writing = false
  #closed = false
  #peer: Peer
  #outgoing: Row[]
  #incoming = new Map<string, Row>()
  #posting = new Set<Row>()
  next: string | null = null
  skipped = 0

  constructor(vault: Vault, data: State, sealed: string, save: Save, load: Load) {
    this.#vault = vault
    this.#state = data
    this.#sealed = sealed
    this.#save = save
    this.#load = load
    this.#peer = new Peer(data.net)
    this.#outgoing = data.sent.map(sent => ({ sent, body: readRecord(sent.submit, sent.chain).body }))
  }

  get owner() { return this.#vault.owner }
  get peer() { return this.#peer }
  get backup() { return this.#sealed }
  get rows() {
    const sent = this.#outgoing.filter(row => row.body.chain === this.#state.net.chain)
    const ownIds = new Set(sent.map(row => row.sent!.id))
    const other = [...this.#incoming.values()].filter(row => !ownIds.has(row.verified!.id))
    return [...sent, ...other].sort((a, b) => (b.verified?.result.timestamp ?? b.body.created)
      - (a.verified?.result.timestamp ?? a.body.created))
  }

  #active() { check(!this.#closed, '지갑을 다시 열어 주세요.') }

  // A different window can rotate the password or update the outbox. Do not
  // authorize a retry, or export an old backup, with a stale in-memory copy.
  async assertCurrent() {
    this.#active()
    const expected = this.#sealed
    const stored = await this.#load()
    this.#active()
    check(!this.#writing && expected === this.#sealed && stored === expected,
      '다른 창에서 지갑이 변경되었습니다. 잠근 뒤 다시 열어 주세요.')
  }

  async checkBackup(text: string, password: string) {
    this.#active()
    const { vault, data } = await Vault.open(text, password)
    try {
      this.#active()
      check(vault.owner === this.owner, '다른 지갑의 백업입니다. 현재 지갑 주소와 일치하지 않습니다.')
      await this.assertCurrent()
      return { exact: text === this.#sealed, count: data.sent.length }
    } finally {
      vault.lock()
    }
  }

  async #persist(state: State, vault = this.#vault) {
    this.#active()
    check(!this.#writing, '지갑을 저장하고 있습니다. 잠시 후 다시 시도하세요.')
    this.#writing = true
    const previous = this.#sealed
    try {
      const text = await vault.seal(state)
      this.#active()
      await this.#save(previous, text)
      this.#active()
      this.#sealed = text
      this.#state = state
    } finally {
      this.#writing = false
    }
  }

  async authorize(password: string) {
    this.#active()
    const approved = this.#sealed
    const { vault } = await Vault.open(approved, password)
    vault.lock()
    check(approved === this.#sealed, '지갑이 변경되었습니다. 내용을 다시 확인하세요.')
    await this.assertCurrent()
  }

  async changePassword(password: string, next: string) {
    await this.authorize(password)
    const vault = await this.#vault.rekey(next)
    try {
      await this.#persist(this.#state, vault)
    } catch (error) {
      vault.lock()
      throw error
    }
    this.#vault.lock()
    this.#vault = vault
  }

  async switchNetwork(net: Network, signal?: AbortSignal) {
    this.#active()
    const peer = new Peer(net)
    const stop = () => peer.close()
    signal?.throwIfAborted()
    signal?.addEventListener('abort', stop, { once: true })
    try {
      const tip = await peer.tip()
      signal?.throwIfAborted()
      await this.#persist({ ...this.#state, net: peer.net })
      this.#peer.close()
      this.#peer = peer
      this.#incoming.clear()
      this.next = null
      this.skipped = 0
      return tip
    } catch (error) {
      peer.close()
      throw error
    } finally {
      signal?.removeEventListener('abort', stop)
    }
  }

  async prepare(draft: Draft, password: string, signal?: AbortSignal) {
    const target = this.#peer
    await this.authorize(password)
    signal?.throwIfAborted()
    check(target === this.#peer, '네트워크가 바뀌었습니다. 내용을 다시 확인하세요.')
    const chain = this.#state.net.chain
    const submit = this.#vault.sign(chain, draft.to, draft.kind, draft.content)
    const sent: Sent = { chain, submit, id: null }
    const row: Row = { sent, body: readRecord(submit, chain).body }
    const entries = [row, ...this.#outgoing]
    if (entries.length > HISTORY) {
      const index = entries.findLastIndex(entry => entry.sent!.id !== null)
      check(index > 0, '접수 미확인 요청이 100건입니다. 거래 내역에서 다시 제출하거나 요청을 정리하세요.')
      entries.splice(index, 1)
    }
    await this.#persist({ ...this.#state, sent: entries.map(entry => entry.sent!) })
    this.#outgoing = entries
    return row
  }

  async broadcast(row: Row, token: string) {
    this.#active()
    const item = row.sent
    check(item && item.chain === this.#state.net.chain && this.#outgoing.includes(row) && !row.verified)
    check(!this.#posting.has(row), '이미 제출 중인 요청입니다.')
    this.#posting.add(row)
    try {
      const peer = this.#peer
      await this.assertCurrent()
      check(peer === this.#peer && !row.verified, '기록 상태가 바뀌었습니다. 다시 확인하세요.')
      const id = await peer.submit(item.submit, token, async () => {
        await this.assertCurrent()
        check(peer === this.#peer && !row.verified, '기록 상태가 바뀌었습니다. 다시 확인하세요.')
      })
      const updated = { ...item, id }
      const sent = this.#state.sent.map(value => value === item ? updated : value)
      await this.#persist({ ...this.#state, sent })
      row.sent = updated
      row.error = undefined
    } finally {
      this.#posting.delete(row)
    }
  }

  async discard(row: Row) {
    this.#active()
    check(row.sent?.id === null && !row.verified && this.#outgoing.includes(row),
      '거래 ID가 없는 미확인 요청만 지울 수 있습니다.')
    check(!this.#posting.has(row), '제출이 끝난 후 다시 시도하세요.')
    this.#posting.add(row)
    try {
      const entries = this.#outgoing.filter(entry => entry !== row)
      await this.#persist({ ...this.#state, sent: entries.map(entry => entry.sent!) })
      this.#outgoing = entries
    } finally {
      this.#posting.delete(row)
    }
  }

  async confirm(row: Row) {
    const item = row.sent
    check(item?.id && item.chain === this.#state.net.chain)
    try {
      const result = await this.#peer.record(item.id)
      if (!result) return false
      check(result.submit.payload === item.submit.payload, '노드에서 다른 기록의 거래 ID를 반환했습니다.')
      row.verified = result
      row.error = undefined
      return true
    } catch (error) {
      row.error = error instanceof UserError ? error.message : '검증에 실패했습니다.'
      throw error
    }
  }

  async sync(more = false) {
    const peer = this.#peer
    const tip = await peer.tip()
    const page = await peer.inbox(this.owner, more ? this.next ?? undefined : undefined)
    const sent = more ? [] : this.rows.filter(row => row.sent?.id && !row.verified).slice(0, 10)
    const jobs = [
      ...sent.map(row => () => this.confirm(row)),
      ...page.ids.filter(id => !this.#incoming.has(id)).map(id => async () => {
        const verified = await peer.record(id)
        check(verified && verified.body.to === this.owner)
        if (peer === this.#peer && !this.#closed) this.#incoming.set(id, { body: verified.body, verified })
      }),
    ]
    let failed = 0
    for (let i = 0; i < jobs.length; i += PARALLEL_READS) {
      if (peer !== this.#peer || this.#closed) return
      const results = await Promise.allSettled(jobs.slice(i, i + PARALLEL_READS).map(job => job()))
      failed += results.filter(r => r.status === 'rejected').length
    }
    if (peer !== this.#peer || this.#closed) return
    this.next = page.next
    this.skipped = failed
    return tip
  }

  lock() {
    this.#closed = true
    this.#peer.close()
    this.#vault.lock()
    this.#sealed = ''
    this.#outgoing = []
    this.#state = { ...this.#state, sent: [] }
    this.#incoming.clear()
  }
}
