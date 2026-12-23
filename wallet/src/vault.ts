import { base64 } from '@scure/base'
import { PUBLIC, type Network, type Submit } from './chain.ts'
import { check, concat, hash, hex, object, parse, random, unhex, UserError, utf8 } from './data.ts'
import { network } from './peer.ts'
import { address, readRecord, signRecord, type RecordBody } from './record.ts'

export const MAX_VAULT = 4 * 1024 * 1024
export const HISTORY = 100
const FORMAT = 'tomei.wallet.v1'
const ITERATIONS = 600000
const AAD = utf8(FORMAT)
export type Sent = { chain: string, submit: Submit, id: string | null }
export type State = { net: Network, sent: Sent[] }

function validateState(raw: unknown, owner: string): State {
  const data = object(raw)
  const net = object(data.net)
  check(Array.isArray(data.sent) && data.sent.length <= HISTORY)
  const sent = data.sent.map(value => {
    const item = object(value)
    const chain = hash(item.chain)
    const { body, submit } = readRecord(item.submit, chain)
    check(body.from === owner)
    return { chain, submit, id: item.id === null ? null : hash(item.id) }
  })
  return { net: network(net.url, net.chain), sent }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  check(crypto.subtle, '이 환경은 Web Crypto를 지원하지 않습니다. 브라우저나 웹뷰를 업데이트하세요.')
  check(password.length <= 256 && [...password.trim()].length >= 12 && !/[\ud800-\udfff]/u.test(password),
    '비밀번호는 앞뒤 공백을 제외하고 12자 이상 입력하세요.')
  const bytes = utf8(password)
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey'])
    return await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  } finally {
    bytes.fill(0)
  }
}

export class Vault {
  readonly owner: string
  #salt: Uint8Array
  #seed: Uint8Array
  #key: CryptoKey | null

  private constructor(seed: Uint8Array, salt: Uint8Array, key: CryptoKey) {
    this.owner = address(seed)
    this.#seed = seed
    this.#salt = salt
    this.#key = key
  }

  static async create(password: string) {
    const salt = random(16)
    const key = await derive(password, salt)
    const vault = new Vault(random(32), salt, key)
    return { vault, data: { net: PUBLIC, sent: [] } as State }
  }

  static async open(text: string, password: string) {
    check(text.length <= MAX_VAULT, '백업 파일은 최대 4 MiB입니다.')
    const fields = object(parse(text))
    check(fields.format === FORMAT && fields.iterations === ITERATIONS &&
      typeof fields.ciphertext === 'string' && fields.ciphertext.length > 64 && Object.keys(fields).length === 5,
      '지원하는 tomei Wallet 백업 파일을 선택하세요.')
    const salt = unhex(hash(fields.salt, 16))
    const iv = unhex(hash(fields.iv, 12))
    const key = await derive(password, salt)
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: AAD }, key, base64.decode(fields.ciphertext)))
    } catch {
      throw new UserError('비밀번호가 다르거나 백업 파일이 손상되었습니다.')
    }
    try {
      check(bytes.length > 32)
      const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(32))
      const data = validateState(parse(json), address(bytes.subarray(0, 32)))
      return { vault: new Vault(bytes.slice(0, 32), salt, key), data }
    } finally {
      bytes.fill(0)
    }
  }

  async seal(data: State) {
    check(this.#key, '지갑이 잠겼습니다.')
    const iv = random(12)
    const bytes = concat(this.#seed, utf8(JSON.stringify(data)))
    try {
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, this.#key, bytes)
      const text = JSON.stringify({
        format: FORMAT, iterations: ITERATIONS, salt: hex(this.#salt), iv: hex(iv),
        ciphertext: base64.encode(new Uint8Array(encrypted)),
      })
      check(text.length <= MAX_VAULT, '보낸 기록이 너무 많습니다. 백업 후 기록을 정리하세요.')
      return text
    } finally {
      bytes.fill(0)
    }
  }

  async rekey(password: string) {
    const salt = random(16)
    const key = await derive(password, salt)
    check(this.#key, '지갑이 잠겼습니다.')
    return new Vault(this.#seed.slice(), salt, key)
  }

  sign(chain: string, to: string, kind: RecordBody['kind'], content: string) {
    check(this.#key, '지갑이 잠겼습니다.')
    return signRecord(this.#seed, chain, to, kind, content)
  }

  lock() {
    this.#seed.fill(0)
    this.#key = null
  }
}
