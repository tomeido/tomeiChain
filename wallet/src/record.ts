import { ed25519 } from '@noble/curves/ed25519.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bech32m } from '@scure/base'
import { transactionId, verifyProof, type Submit } from './chain.ts'
import { check, digest, hash, hex, object, parse, random, uint, utf8, validKey, verify } from './data.ts'

const PROTOCOL = 'tomei-wallet-v1'
export type RecordBody = {
  chain: string
  nonce: string
  created: number
  from: string
  to: string
  kind: 'text' | 'sha256'
  content: string
}

export function address(seed: Uint8Array) {
  return bech32m.encode('tomei', bech32m.toWords(ed25519.getPublicKey(seed)))
}

export function addressKey(value: unknown) {
  const error = 'tomei1로 시작하는 지갑 주소를 다시 확인하세요.'
  check(typeof value === 'string' && value.length === 64 && value.startsWith('tomei1') &&
    value === value.toLowerCase(), error)
  const decoded = bech32m.decodeUnsafe(value)
  check(decoded?.prefix === 'tomei', error)
  const key = bech32m.fromWordsUnsafe(decoded.words)
  check(key && key.length === 32 && validKey(key), error)
  return key
}

export function namespace(recipient: string) {
  return PROTOCOL + '.' + recipient
}

function message(body: RecordBody) {
  const { chain, nonce, created, from, to, kind, content } = body
  hash(chain)
  hash(nonce, 16)
  check(uint(created) > 0 && created <= 8.64e15)
  addressKey(from)
  addressKey(to)
  check(kind === 'text' || kind === 'sha256')
  check(typeof content === 'string' && content.trim() && utf8(content).length <= 1024 &&
    !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(content),
    '본문은 제어 문자를 제외하고 1~1,024바이트로 입력하세요.')
  if (kind === 'sha256') hash(content)
  return [PROTOCOL, chain, nonce, created, from, to, kind, content]
}

function submission(fields: unknown[], signature: string, to: string): Submit {
  // The core transaction ID excludes tx.signature. Commit the user's
  // signature inside payload as well, so a receipt proves its inclusion.
  const payload = JSON.stringify([...fields, signature])
  return { namespace: namespace(to), payload, signature, tags: [[PROTOCOL, digest(utf8(payload))]] }
}

export function signRecord(seed: Uint8Array, chain: string, to: string,
  kind: RecordBody['kind'], content: string) {
  const body: RecordBody = {
    chain, nonce: hex(random(16)), created: Date.now(), from: address(seed), to, kind, content,
  }
  const fields = message(body)
  const signature = hex(ed25519.sign(utf8(JSON.stringify(fields)), seed))
  return submission(fields, signature, to)
}

export function readRecord(raw: unknown, pin: string) {
  const tx = object(raw)
  check(typeof tx.payload === 'string' && tx.payload.length <= 4096)
  const fields = parse(tx.payload)
  check(Array.isArray(fields) && fields.length === 9 && fields[0] === PROTOCOL && fields[1] === pin,
    '이 네트워크의 지갑 기록이 아닙니다.')
  const [, chain, nonce, created, from, to, kind, content, signature] = fields
  const body: RecordBody = { chain, nonce, created, from, to, kind, content }
  const signed = message(body)
  verify(addressKey(from), hash(signature, 64), utf8(JSON.stringify(signed)))
  const submit = submission(signed, signature, to)
  check(tx.namespace === submit.namespace && tx.payload === submit.payload &&
    tx.signature === signature && JSON.stringify(tx.tags) === JSON.stringify(submit.tags),
    '기록과 주소 또는 서명 정보가 일치하지 않습니다.')
  return { body, submit }
}

export function verifiedRecord(raw: unknown, proof: unknown, id: string, pin: string) {
  const result = verifyProof(proof, id, pin)
  const tx = object(raw)
  const { body, submit } = readRecord(tx, pin)
  const timestamp = uint(tx.timestamp)
  check(tx.id === id && transactionId(submit, timestamp) === id,
    '서명된 기록과 거래 ID가 일치하지 않습니다.')
  return { id, body, submit, result, receipt: { tx: { ...submit, id, timestamp }, proof } }
}

export type Verified = ReturnType<typeof verifiedRecord>

export async function fileHash(file: Blob, signal?: AbortSignal, progress?: (percent: number) => void) {
  const state = sha256.create()
  const step = 1024 * 1024
  let last = 0
  signal?.throwIfAborted()
  for (let offset = 0; offset < file.size; offset += step) {
    const bytes = await file.slice(offset, offset + step).arrayBuffer()
    signal?.throwIfAborted()
    state.update(new Uint8Array(bytes))
    const percent = Math.floor((offset + bytes.byteLength) / file.size * 100)
    if (percent > last) progress?.(percent)
    last = percent
    signal?.throwIfAborted()
  }
  if (!file.size) progress?.(100)
  signal?.throwIfAborted()
  return hex(state.digest())
}
