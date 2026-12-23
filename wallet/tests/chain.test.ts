import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { blockToProof, verifyProof, verifyTip } from '../src/chain.ts'
import { random } from '../src/data.ts'
import { HttpError, Peer } from '../src/peer.ts'
import { address, signRecord, verifiedRecord } from '../src/record.ts'
import { Session } from '../src/session.ts'
import { Vault } from '../src/vault.ts'
import { startNode, waitFor } from './node.ts'

for (const quorum of [false, true]) {
  test(quorum ? 'v2 validation and quorum' : 'v1 validation and block fallback', {
    skip: !process.env.TOMEI_BIN || (quorum && !process.env.TOMEI_QUORUM),
  }, async t => {
    const node = await startNode(quorum)
    t.after(() => node.close())
    const { net, token } = node
    const peer = new Peer(net)
    const genesis = await peer.tip()
    assert.equal(genesis.height, 0)
    assert.equal(genesis.version, quorum ? 2 : 1)
    const recipient = address(random(32))
    const seed = random(32)
    const txs = ['첫째', '둘째', '셋째'].map(value => signRecord(seed, net.chain, recipient, 'text', value))
    await assert.rejects(peer.submit(txs[0]!, ''), HttpError)
    const ids = await Promise.all(txs.map(tx => peer.submit(tx, token)))
    assert.equal(new Set(ids).size, 3)
    for (const [i, id] of ids.entries()) {
      const row = await waitFor(() => peer.record(id))
      assert.deepEqual(row.submit, txs[i])
      assert.equal(row.result.signatures, quorum ? 3 : 1)
      assert.equal(await peer.submit(txs[i]!, token), id)
      const { proof, tx } = row.receipt
      const { result } = await peer.inclusion(id)
      assert.deepEqual(result, row.result)
      assert.throws(() => verifyProof(proof, 'a'.repeat(64), net.chain))
      assert.throws(() => verifyProof(proof, id, '9'.repeat(64)))
      assert.throws(() => verifiedRecord({ ...tx, timestamp: tx.timestamp + 1 }, proof, id, net.chain))
      const damaged = JSON.parse(JSON.stringify(proof))
      damaged.header.timestamp++
      assert.throws(() => verifyProof(damaged, id, net.chain))
      damaged.header.timestamp--
      damaged.branch.push({ side: 'left', hash: id })
      assert.throws(() => verifyProof(damaged, id, net.chain))
      if (!quorum) {
        const raw = await (await fetch(net.url + '/network/block/' + result.height)).json()
        assert.deepEqual(verifyProof(blockToProof(raw, id), id, net.chain), result)
      }
    }
    assert.deepEqual(new Set((await peer.inbox(recipient)).ids), new Set(ids))
    assert.deepEqual((await peer.inbox(address(seed))).ids, [])
    const tip = await (await fetch(net.url + '/network/info')).json()
    assert.throws(() => verifyTip({ ...tip, height: tip.height + 1 }, net.chain))
    if (quorum) {
      const votes = tip.checkpoint.certificate.signatures
      votes[1] = votes[0]
      assert.throws(() => verifyTip(tip, net.chain))
      votes.pop()
      assert.throws(() => verifyTip(tip, net.chain))
    } else {
      tip.checkpoint.signature = '0'.repeat(128)
      assert.throws(() => verifyTip(tip, net.chain))
    }
  })
}

test('busy nodes get bounded read retries, signed writes need explicit resubmission', {
  skip: !process.env.TOMEI_BIN,
}, async t => {
  const node = await startNode()
  t.after(() => node.close())
  const peer = new Peer(node.net)
  let reads = 0
  let writes = 0
  const send = globalThis.fetch
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      writes++
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    if (url.includes('/explorer/') && ++reads <= 2) return Promise.resolve(new Response(null, { status: 503 }))
    return send(url, init)
  })
  const receiver = address(random(32))
  assert.deepEqual((await peer.inbox(receiver)).ids, [])
  assert.equal(reads, 3)
  const tx = signRecord(random(32), node.net.chain, receiver, 'text', '재시도')
  await assert.rejects(peer.submit(tx, node.token, async () => { throw Error('Stale session') }), /Stale session/)
  assert.equal(writes, 0)
  await assert.rejects(peer.submit(tx, node.token), HttpError)
  assert.equal(writes, 1)
})

test('outbox survives restart, authenticates sender and retries the identical operation', {
  skip: !process.env.TOMEI_BIN,
}, async t => {
  const node = await startNode()
  t.after(() => node.close())
  const password = randomUUID()
  const { data, vault } = await Vault.create(password)
  data.net = node.net
  let current = await vault.seal(data)
  async function save(previous: string | null, text: string) {
    assert.equal(previous, current)
    current = text
  }
  const sender = new Session(vault, data, current, save, async () => current)
  const draft = { to: address(random(32)), kind: 'text', content: '재시도' } as const
  await assert.rejects(sender.prepare(draft, randomUUID()))
  assert.equal(sender.rows.length, 0)
  const item = await sender.prepare(draft, password)
  await assert.rejects(sender.broadcast(item, 'invalid'))
  const unused = await sender.prepare(draft, password)
  const rejected = sender.broadcast(unused, 'invalid')
  await assert.rejects(sender.discard(unused))
  await assert.rejects(sender.broadcast(unused, node.token))
  await assert.rejects(rejected)
  await sender.discard(unused)
  await assert.rejects(sender.broadcast(unused, node.token))
  sender.lock()
  const restored = await Vault.open(current, password)
  const session = new Session(restored.vault, restored.data, current, save, async () => current)
  assert.equal(session.rows.length, 1)
  const row = session.rows[0]!
  assert.deepEqual(row.sent, item.sent)
  await session.broadcast(row, node.token)
  const id = row.sent!.id
  assert.ok(id)
  await assert.rejects(session.discard(row))
  await session.broadcast(row, node.token)
  assert.equal(row.sent!.id, id)
  await waitFor(() => session.confirm(row))
  assert.equal(row.verified!.body.content, draft.content)
  await assert.rejects(session.broadcast(row, node.token))
  const rotated = randomUUID()
  await session.changePassword(password, rotated)
  await assert.rejects(Vault.open(current, password))
  assert.equal((await Vault.open(current, rotated)).vault.owner, sender.owner)
  session.lock()
})
