import { blockToProof, verifyProof, verifyTip, type Network, type Submit } from './chain.ts'
import { check, hash, object, parse, uint, UserError } from './data.ts'
import { namespace, verifiedRecord } from './record.ts'

export function network(url: unknown, chain: unknown): Network {
  const message = 'HTTPS 노드 주소를 입력하세요. HTTP는 127.0.0.1과 localhost에서만 쓸 수 있습니다.'
  check(typeof url === 'string' && url.length <= 512 && /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/[a-zA-Z0-9._~-]+)*\/?$/.test(url),
    message)
  let parsed
  try { parsed = new URL(url) } catch { throw new UserError(message) }
  check(parsed.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(parsed.hostname), message)
  check(!/\/\.{1,2}(\/|$)/.test(url), message)
  check(typeof chain === 'string' && /^[a-f0-9]{64}$/.test(chain), '별도로 확인한 64자리 체인 ID를 입력하세요.')
  return { url: parsed.href.replace(/\/$/, ''), chain }
}

export class HttpError extends UserError {
  status: number
  constructor(status: number) {
    const messages: Record<number, string> = {
      400: '노드에서 요청을 거절했습니다. 입력 내용을 확인하세요.',
      401: '쓰기 토큰을 확인하세요.',
      403: '쓰기 권한이 없습니다. 노드 역할과 쓰기 토큰을 확인하세요.',
      404: '노드에서 이 거래 또는 증명을 찾을 수 없습니다.',
      429: '요청이 많습니다. 잠시 후 다시 시도하세요.',
      503: '노드가 준비 중입니다. 잠시 후 다시 시도하세요.',
    }
    super(messages[status] ?? `노드에서 오류가 발생했습니다 (HTTP ${status}).`)
    this.status = status
  }
}

async function boundedJson(response: Response, limit: number) {
  const error = '노드 응답이 지갑의 크기 제한을 초과했습니다.'
  const reader = response.body?.getReader()
  check(reader, '노드의 응답이 비어 있습니다.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  try {
    check(Number(response.headers.get('content-length')) <= limit, error)
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      limit -= value.length
      check(limit >= 0, error)
      text += decoder.decode(value, { stream: true })
    }
    return object(parse(text + decoder.decode()))
  } finally {
    void reader.cancel().catch(() => {})
  }
}

export class Peer {
  readonly net: Network
  #stop = new AbortController()

  constructor(net: Network) {
    this.net = network(net.url, net.chain)
  }

  close() { this.#stop.abort() }

  async #request(path: string, limit: number, tx?: Submit, token?: string) {
    const signal = this.#stop.signal
    const request = new AbortController()
    const abort = () => request.abort()
    const timer = setTimeout(abort, 12000)
    signal.addEventListener('abort', abort, { once: true })
    try {
      signal.throwIfAborted()
      const headers = new Headers({ Accept: 'application/json' })
      if (tx) {
        headers.set('Content-Type', 'application/json')
        if (token) {
          check(/^[!-~]{1,512}$/.test(token), '쓰기 토큰을 확인하세요.')
          headers.set('Authorization', 'Bearer ' + token)
        }
      }
      const send = () => fetch(this.net.url + path, {
        headers, method: tx ? 'POST' : 'GET', body: tx ? JSON.stringify(tx) : undefined,
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
        cache: 'no-store', signal: request.signal,
      })
      let response = await send()
      // A busy node rejects large reads with 503. Keep the same deadline
      // for all attempts. Retrying a signed POST requires user approval.
      for (const delay of [180, 540]) {
        if (tx || response.status !== 503) break
        await response.body?.cancel().catch(() => {})
        await new Promise(resolve => setTimeout(resolve, delay))
        request.signal.throwIfAborted()
        response = await send()
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {})
        throw new HttpError(response.status)
      }
      return await boundedJson(response, limit)
    } catch (error) {
      if (error instanceof UserError) throw error
      throw new UserError(request.signal.aborted ? '노드 요청이 중단되거나 지연되었습니다.' :
        '노드에 연결하지 못했습니다. 네트워크와 노드 주소를 확인하세요.')
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }

  async tip() {
    return verifyTip(await this.#request('/network/info', 16384), this.net.chain)
  }

  async submit(tx: Submit, token: string, beforePost?: () => Promise<void>) {
    const tip = await this.tip()
    check(tip.role !== 'follower', '읽기 전용 노드입니다. 설정에서 쓰기 가능한 노드를 선택하세요.')
    if (beforePost) await beforePost()
    const reply = await this.#request('/tx', 4096, tx, token)
    check(typeof reply.status === 'string' && ['pending', 'queued', 'confirmed'].includes(reply.status),
      '노드 접수 상태를 확인하지 못했습니다.')
    return hash(reply.id)
  }

  async inbox(to: string, cursor?: string) {
    check(!cursor || /^\d{1,20}:\d{1,10}$/.test(cursor))
    const params = new URLSearchParams({ namespace: namespace(to), limit: '10' })
    if (cursor) params.set('cursor', cursor)
    const { items, next_cursor: next } = await this.#request('/explorer/api/transactions?' + params, 16384)
    check(Array.isArray(items) && items.length <= 10 && (next === null ||
      (typeof next === 'string' && /^\d{1,20}:\d{1,10}$/.test(next) && next !== cursor)))
    return { ids: items.map(item => hash(object(item).id)), next }
  }

  async #proof(id: string, height?: number) {
    try {
      return await this.#request('/network/proof/' + hash(id), 16384)
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 404) throw error
      const h = height ?? uint((await this.#request('/tx/' + id, 32768)).height)
      return blockToProof(await this.#request('/network/block/' + h, 2 * 1024 * 1024), id)
    }
  }

  async inclusion(id: string) {
    const proof = await this.#proof(id)
    return { proof, result: verifyProof(proof, id, this.net.chain) }
  }

  async record(id: string) {
    const value = await this.#request('/tx/' + hash(id), 16384)
    if (value.status === 'pending') return null
    check(value.status === 'confirmed')
    const proof = await this.#proof(id, uint(value.height))
    const verified = verifiedRecord(value.tx, proof, id, this.net.chain)
    check(value.height === verified.result.height && value.block_hash === verified.result.block)
    return verified
  }
}
