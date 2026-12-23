import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { PUBLIC } from '../src/chain.ts'
import { hex, random } from '../src/data.ts'
import { network } from '../src/peer.ts'
import { address, addressKey, fileHash, readRecord, signRecord } from '../src/record.ts'
import { Vault } from '../src/vault.ts'
import { Session } from '../src/session.ts'

test('backup checks are local, detect other owners and distinguish a previous password', async () => {
  const password = randomUUID()
  const { vault, data } = await Vault.create(password)
  const first = await vault.seal(data)
  let current = first
  let saves = 0
  const session = new Session(vault, data, first, async (previous, text) => {
    assert.equal(previous, current)
    current = text
    saves++
  }, async () => current)
  assert.deepEqual(await session.checkBackup(first, password), { exact: true, count: 0 })
  await assert.rejects(session.checkBackup(first, randomUUID()), /비밀번호/)
  await assert.rejects(session.checkBackup(first.slice(0, -5), password))
  const other = await Vault.create(password)
  await assert.rejects(session.checkBackup(await other.vault.seal(other.data), password), /다른 지갑/)
  other.vault.lock()
  assert.equal(saves, 0)
  const next = randomUUID()
  await session.changePassword(password, next)
  assert.deepEqual(await session.checkBackup(first, password), { exact: false, count: 0 })
  assert.deepEqual(await session.checkBackup(current, next), { exact: true, count: 0 })
  assert.equal(saves, 1)
  session.lock()
  await assert.rejects(session.checkBackup(current, next))
})

test('stale windows and cancelled reviews can neither sign nor replay a stored request', async t => {
  const password = randomUUID()
  const { vault, data } = await Vault.create(password)
  let current = await vault.seal(data)
  const session = new Session(vault, data, current, async (_previous, next) => { current = next }, async () => current)
  const draft = { to: vault.owner, kind: 'text', content: '테스트 기록' } as const
  const control = new AbortController()
  const cancelled = session.prepare(draft, password, control.signal)
  control.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.equal(session.rows.length, 0)
  const row = await session.prepare(draft, password)
  assert.deepEqual(await session.checkBackup(current, password), { exact: true, count: 1 })
  const submit = t.mock.method(session.peer, 'submit', () => { throw Error('Unexpected write') })
  current = 'updated-elsewhere'
  await assert.rejects(session.assertCurrent(), /다른 창/)
  await assert.rejects(session.prepare(draft, password), /다른 창/)
  await assert.rejects(session.broadcast(row, ''), /다른 창/)
  assert.equal(submit.mock.callCount(), 0)
  assert.equal(session.rows.length, 1)
  assert.equal(current, 'updated-elsewhere')
  session.lock()
})

test('checksummed addresses and signed Korean messages bind author, chain, content, tags and recipient', () => {
  const seed = random(32)
  const receiver = address(random(32))
  const tx = signRecord(seed, PUBLIC.chain, receiver, 'text', '한글 문서\n🖋 1차 초안')
  const { body } = readRecord(tx, PUBLIC.chain)
  assert.equal(body.from, address(seed))
  assert.equal(body.to, receiver)
  assert.equal(body.content, '한글 문서\n🖋 1차 초안')
  const bad = receiver.slice(0, -1) + (receiver.endsWith('e') ? 'q' : 'e')
  assert.throws(() => addressKey(bad))
  assert.throws(() => addressKey(receiver.toUpperCase()))
  assert.throws(() => readRecord(tx, hex(random(32))))
  assert.throws(() => readRecord({ ...tx, signature: '7'.repeat(128) }, PUBLIC.chain))
  assert.throws(() => readRecord({ ...tx, tags: [] }, PUBLIC.chain))
  assert.throws(() => readRecord({ ...tx, namespace: 'other' }, PUBLIC.chain))
  assert.throws(() => readRecord({ ...tx, payload: tx.payload.replace('초안', '수정') }, PUBLIC.chain))
  assert.throws(() => readRecord({ ...tx, payload: tx.payload.replace(receiver, address(seed)) }, PUBLIC.chain))
  assert.throws(() => signRecord(seed, PUBLIC.chain, receiver, 'text', '가'.repeat(342)))
  assert.throws(() => signRecord(seed, PUBLIC.chain, receiver, 'text', 'a\u202eb'))
  assert.throws(() => signRecord(seed, PUBLIC.chain, receiver, 'sha256', 'fake'))
})

test('file digest is independent of chunk boundaries including empty files', async () => {
  const data = new Uint8Array(2 ** 20 + 13).fill(89)
  for (const bytes of [data, data.slice(0, 0)]) {
    assert.equal(await fileHash(new Blob([bytes])), createHash('sha256').update(bytes).digest('hex'))
  }
})

test('only HTTPS or explicit loopback HTTP node URLs are accepted', () => {
  assert.deepEqual(network(PUBLIC.url + '/', PUBLIC.chain), PUBLIC)
  for (const url of ['http://localhost:8642', 'https://chain.test/a/b', 'http://127.0.0.1:10001']) {
    assert.equal(network(url, PUBLIC.chain).url, url)
  }
  for (const url of ['http://node.test', 'https://a?a', 'file:///tmp/node', 'https://a#x',
    'https://u:p@a/', 'http://127.0.0.1.attacker.test', 'https://a/../b', 'https://a/\\x']) {
    assert.throws(() => network(url, PUBLIC.chain))
  }
  assert.throws(() => network(PUBLIC.url, 'unknown'))
})

test('vault authenticates backup, restricts the KDF cost, rotates password, does not expose plaintext and locks', async () => {
  const password = randomUUID()
  const next = randomUUID()
  await assert.rejects(Vault.create('short'))
  const { vault, data } = await Vault.create(password)
  const id = vault.owner
  const submit = vault.sign(PUBLIC.chain, id, 'text', '백업 테스트')
  data.sent.push({ chain: PUBLIC.chain, submit, id: null })
  const text = await vault.seal(data)
  for (const secret of [password, id, '백업 테스트', PUBLIC.url, submit.signature]) assert(!text.includes(secret))
  assert.notEqual(await vault.seal(data), text)
  const opened = await Vault.open(text, password)
  assert.equal(opened.vault.owner, id)
  assert.deepEqual(opened.data, data)
  await assert.rejects(Vault.open(text, next))
  const fields = JSON.parse(text)
  fields.iterations *= 1000
  await assert.rejects(Vault.open(JSON.stringify(fields), password))
  const damaged = JSON.parse(text)
  damaged.ciphertext = (damaged.ciphertext.startsWith('A') ? 'B' : 'A') + damaged.ciphertext.slice(1)
  await assert.rejects(Vault.open(JSON.stringify(damaged), password))
  const changed = await vault.rekey(next)
  const updated = await changed.seal(data)
  assert.equal((await Vault.open(updated, next)).vault.owner, id)
  await assert.rejects(Vault.open(updated, password))
  vault.lock()
  assert.throws(() => vault.sign(PUBLIC.chain, id, 'text', '잠김'))
  await assert.rejects(vault.seal(data))
  await assert.rejects(vault.rekey(password))
})
