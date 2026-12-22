// Keep the node's bincode (fixed-width little endian) representation separate
// from transaction IDs, which use NUL separators and a big-endian timestamp.
import { check, concat, digest, hash, object, uint, unhex, utf8, validKey, verify } from './data.ts'

export const PUBLIC = {
  url: 'https://domeido.asuscomm.com/tomei',
  chain: 'aed090c182a18553bff094afab7ba0d61ab7b1c689fdd488b52d680677521980',
} as const
export type Network = { url: string, chain: string }
const GENESIS = '9119bc39359e97f82cd26426b8994f21c8dd19bb89daf75242679b34da095050'

function u64(value: number, little = true) {
  const data = new Uint8Array(8)
  new DataView(data.buffer).setBigUint64(0, BigInt(uint(value)), little)
  return data
}

function str(value: string) {
  const bytes = utf8(value)
  return concat(u64(bytes.length), bytes)
}

export type Submit = { namespace: string, payload: string, tags: [string, string][], signature: string }

export function transactionId(tx: Pick<Submit, 'namespace' | 'payload' | 'tags'>, timestamp: number) {
  const sep = Uint8Array.of(0)
  const parts = [utf8(tx.namespace), sep, utf8(tx.payload), sep, u64(timestamp, false)]
  for (const [k, v] of tx.tags) parts.push(sep, utf8(k), sep, utf8(v))
  return digest(...parts)
}

function validatorKeys(value: unknown): string[] {
  if (value === undefined) return []
  check(Array.isArray(value) && value.length <= 10)
  const keys = value.map(key => hash(key))
  for (const [i, key] of keys.entries()) {
    check((i === 0 || keys[i - 1]! < key) && validKey(unhex(key)), '검증자 목록이 올바르지 않습니다.')
  }
  return keys
}

function checkpoint(raw: unknown, pin: string, validators: unknown) {
  const cp = object(raw)
  const height = uint(cp.height)
  const block = hash(cp.block_hash)
  const content = hash(cp.block_digest)
  const keys = validatorKeys(validators)
  const version = cp.protocol_version
  check(hash(pin) === cp.chain_id && cp.genesis_hash === GENESIS, '선택한 네트워크와 체인 ID가 다릅니다.')
  check(height > 0 || block === GENESIS, '제네시스 블록이 일치하지 않습니다.')
  let signatures = 0
  if (version === 1) {
    const authority = hash(cp.authority_public_key)
    check(keys.length === 0 && cp.certificate === undefined)
    check(digest(str('tomei-chain/network-identity/v1'), str(GENESIS), str(authority)) === pin,
      '체인 ID와 서명 키가 일치하지 않습니다.')
    verify(unhex(authority), hash(cp.signature, 64), concat(
      str('tomei-chain/signed-block/v1'), Uint8Array.of(1, 0, 0, 0), str(pin),
      str(GENESIS), str(authority), u64(height), str(block), str(content)))
    signatures = 1
  } else {
    check(version === 2 && keys.length >= 4 && !('signature' in cp) && !('authority_public_key' in cp),
      '검증자 또는 프로토콜 버전을 확인하세요.')
    check(digest(str('tomei-chain/network-identity/v2'), str(GENESIS), u64(keys.length), ...keys.map(str)) === pin,
      '체인 ID와 검증자 목록이 일치하지 않습니다.')
    if (height === 0) {
      const emptyRoot = digest(utf8('tomei-chain/empty-block'))
      const genesis = digest(u64(0), str('0'.repeat(64)), str(emptyRoot), u64(0), u64(0), str(GENESIS))
      check(cp.certificate === undefined && content === genesis)
    } else {
      const cert = object(cp.certificate)
      const votes = cert.signatures
      check(Array.isArray(votes) && votes.length <= keys.length && votes.length * 3 > keys.length * 2,
        '블록을 확정한 검증자가 부족합니다.')
      const seen = new Set<number>()
      for (const value of votes) {
        const vote = object(value)
        const index = uint(vote.validator)
        check(index < keys.length && !seen.has(index), '검증자 서명이 중복되거나 잘못되었습니다.')
        seen.add(index)
        verify(unhex(keys[index]!), hash(vote.signature, 64), concat(
          str('tomei-chain/commit/v2'), str(pin), u64(height), u64(uint(cert.round)),
          str(block), str(content), Uint8Array.of(index)))
      }
      signatures = seen.size
    }
  }
  return { height, block, signatures, version }
}

export function verifyTip(raw: unknown, pin: string) {
  const info = object(raw)
  const cp = object(info.checkpoint)
  const result = checkpoint(cp, pin, info.validators)
  const role = info.role
  check(info.chain_id === pin && info.genesis_hash === GENESIS &&
    info.height === result.height && info.tip_hash === result.block &&
    info.protocol_version === result.version && info.authority_public_key === cp.authority_public_key &&
    (role === 'follower' || (result.version === 1 ? role === 'authority' : role === 'validator')),
    '노드 정보와 서명된 블록이 일치하지 않습니다.')
  return { ...result, role }
}

export function verifyProof(raw: unknown, id: string, pin: string) {
  const proof = object(raw)
  const header = object(proof.header)
  check(proof.proof_version === 1 && proof.tx_id === hash(id), '요청한 거래의 증명이 아닙니다.')
  const result = checkpoint(proof.checkpoint, pin, proof.validators)
  check(result.height > 0 && header.index === result.height)
  const timestamp = uint(header.timestamp)
  check(digest(u64(result.height), str(hash(header.prev_block_hash)), str(hash(header.merkle_root)),
    u64(timestamp)) === result.block, '블록 헤더와 서명된 해시가 다릅니다.')
  check(Array.isArray(proof.branch) && proof.branch.length <= 64)
  let root = digest(utf8(id))
  for (const value of proof.branch) {
    const { side, hash: neighbor } = object(value)
    const other = unhex(hash(neighbor))
    check(side === 'left' || side === 'right')
    root = side === 'left' ? digest(other, unhex(root)) : digest(unhex(root), other)
  }
  check(root === header.merkle_root, '이 거래가 블록에 포함됐는지 확인할 수 없습니다.')
  return { ...result, timestamp }
}

// Older v1 nodes only serve signed blocks. Reduce one bounded block to the
// exact same receipt and run it through verifyProof before trusting anything.
export function blockToProof(raw: unknown, id: string) {
  const signed = object(raw)
  const block = object(signed.block)
  const txs = block.transactions
  check(Array.isArray(txs) && txs.length > 0 && txs.length <= 10000)
  let index = txs.findIndex(tx => object(tx).id === id)
  check(index >= 0, '요청한 거래가 블록에 없습니다.')
  let level = txs.map(tx => digest(utf8(hash(object(tx).id))))
  const branch = []
  while (level.length > 1) {
    if (level.length % 2) level.push(level.at(-1)!)
    branch.push({ side: index % 2 ? 'left' : 'right', hash: level[index ^ 1] })
    const parents = []
    for (let i = 0; i < level.length; i += 2) parents.push(digest(unhex(level[i]!), unhex(level[i + 1]!)))
    index = Math.floor(index / 2)
    level = parents
  }
  return { proof_version: 1, tx_id: id, header: block.header, branch, checkpoint: signed.checkpoint }
}
