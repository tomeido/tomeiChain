import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'
import { PUBLIC } from '../src/chain.ts'
import { random } from '../src/data.ts'
import { fileGuide, parseGuide } from '../src/guide.ts'
import { Peer } from '../src/peer.ts'
import { address, fileHash, signRecord } from '../src/record.ts'
import { CheckError, checkReceipt, maxBytes, type Issue } from '../verify/check.ts'
import { changed, original, sampleChain, sampleTx } from '../verify/example.ts'
import { nodeBinary, startNode, waitFor } from './node.ts'

const json = (value: unknown) => new Blob([JSON.stringify(value)])
const sample = JSON.parse(await readFile(new URL('../verify/sample.json', import.meta.url), 'utf8'))
const file = json(sample)
const verify = (data: Blob) => checkReceipt(data, sampleTx, sampleChain)
const issue = (code: Issue) => (e: unknown) => e instanceof CheckError && e.code === code

test('a signed, disposable node example detects a one-byte edit and separates proof-only scope', async () => {
  const { body, result } = await checkReceipt(file, ' ' + sampleTx.toUpperCase(), sampleChain + '\n')
  assert.equal(body?.kind, 'sha256')
  assert.equal(result.signatures, 1)
  assert.equal(body.content, createHash('sha256').update(original).digest('hex'))
  assert.equal(await readFile(new URL('../examples/posters.csv', import.meta.url), 'utf8'), original)
  assert.equal(original.length, changed.length)
  assert.equal([...original].filter((c, i) => c !== changed[i]).length, 1)
  assert.notEqual(body.content, await fileHash(new Blob([changed])))
  const proof = await verify(json(sample.proof))
  assert.deepEqual(proof.result, result)
  assert.equal(proof.body, undefined)
})

test('neither the receipt nor a malformed envelope can silently supply trusted IDs or skip the sender', async () => {
  await assert.rejects(checkReceipt(file, '', sampleChain), issue('tx'))
  await assert.rejects(checkReceipt(file, sampleTx, 'x'.repeat(64)), issue('chain'))
  await assert.rejects(checkReceipt(file, '0'.repeat(64), sampleChain), issue('wrongTx'))
  await assert.rejects(checkReceipt(file, sampleTx, PUBLIC.chain), issue('wrongChain'))
  for (const bad of [
    { ...sample.proof, tx: sample.tx }, { proof: sample.proof }, { ...sample, tx: null },
    { ...sample, tx: { ...sample.tx, payload: sample.tx.payload.replace('sha256', 'text') } },
    { ...sample, tx: { ...sample.tx, signature: '0'.repeat(128) } },
    { ...sample, tx: { ...sample.tx, timestamp: sample.tx.timestamp + 1 } },
    { ...sample.proof, branch: [{ side: 'right', hash: sampleTx }] },
    { ...sample.proof, checkpoint: { ...sample.proof.checkpoint, signature: '0'.repeat(128) } },
    { ...sample.proof, header: { ...sample.proof.header, timestamp: 0 } },
    { format: 'tomei.wallet.v1' },
  ]) await assert.rejects(verify(json(bad)), issue('invalid'))
})

test('reads bounded UTF-8 JSON and rejects large inputs before reading', async () => {
  const large = new Blob([new Uint8Array(maxBytes + 1)])
  large.arrayBuffer = () => { throw Error('unexpected read') }
  for (const bad of [large, new Blob()]) await assert.rejects(verify(bad), issue('size'))
  for (const bad of [new Blob(['{']), new Blob([Uint8Array.of(0xff)]), json([])]) {
    await assert.rejects(verify(bad), issue('json'))
  }
  const exact = new Blob([file, ' '.repeat(maxBytes - file.size)])
  assert.equal((await verify(exact)).id, sampleTx)
})

test('clipboard guide only contains public IDs and a fixed URL, manual paste accepts CRLF', () => {
  const text = fileGuide(sampleTx, sampleChain)
  assert.deepEqual(parseGuide(text.replaceAll('\n', '\r\n')), { id: sampleTx, chain: sampleChain })
  assert.equal(text.split('\n')[0], 'https://tomeido.github.io/tomeiChain/verify/#check')
  for (const bad of [text.replace('tomeido', 'other'), text + '\nextra', text.slice(1),
    text.replace('ID ', 'ID #'), JSON.stringify(sample)]) assert.equal(parseGuide(bad), undefined)
})

test('file comparison progresses in chunks and a cancelled read cannot return a result', async () => {
  const blob = new Blob([new Uint8Array(2 * 1024 * 1024)])
  const seen: number[] = []
  await fileHash(blob, undefined, p => seen.push(p))
  assert.deepEqual(seen, [50, 100])
  const ctrl = new AbortController()
  await assert.rejects(fileHash(blob, ctrl.signal, () => ctrl.abort()), { name: 'AbortError' })
  await assert.rejects(fileHash(new Blob(), ctrl.signal), { name: 'AbortError' })
})

test('local demo exports a receipt that the CLI checks without the node', {
  skip: !process.env.TOMEI_BIN,
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'tomei-example-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const run = (name: string, ...args: string[]) => promisify(execFile)(process.execPath,
    [resolve('examples', name + '.ts'), ...args], { cwd, env: { ...process.env, TOMEI_BIN: nodeBinary() } })
  const { directory, tx_id, chain_id } = JSON.parse((await run('file')).stdout)
  const pins = JSON.parse(await readFile(join(cwd, directory, 'ids.json'), 'utf8'))
  assert.deepEqual(pins, { tx_id, chain_id })
  const guide = await readFile(join(cwd, directory, 'verify.txt'), 'utf8')
  assert.deepEqual(parseGuide(guide), { id: tx_id, chain: chain_id })
  const csv = join(directory, 'posters.csv')
  const args = [join(directory, 'file.receipt.json'), tx_id, chain_id, csv] as const
  assert.equal(JSON.parse((await run('verify', ...args)).stdout).fileMatch, true)
  await writeFile(join(cwd, csv), changed)
  await assert.rejects(run('verify', ...args), { code: 1, stdout: /"fileMatch": false/ })
  await assert.rejects(run('verify', join(directory, 'file.proof.json'), tx_id, chain_id, csv),
    { code: 1, stderr: /requires a signed SHA-256 receipt/ })
})

for (const quorum of [false, true]) {
  test('fresh signatures, receipts and proofs from a real v' + (quorum ? 2 : 1) + ' node', {
    skip: !process.env.TOMEI_BIN || (quorum && !process.env.TOMEI_QUORUM),
  }, async t => {
    const node = await startNode(quorum)
    t.after(() => node.close())
    const peer = new Peer(node.net)
    t.after(() => peer.close())
    const seed = random(32)
    const recipient = address(random(32))
    const message = '검증 문서\n<file> & text'
    const digest = await fileHash(new Blob([message]))
    for (const [kind, content] of [['text', message], ['sha256', digest]] as const) {
      const tx = signRecord(seed, node.net.chain, recipient, kind, content)
      const id = await peer.submit(tx, node.token)
      const record = await waitFor(() => peer.record(id))
      const found = await checkReceipt(json(record.receipt), id, node.net.chain)
      assert.equal(found.result.signatures, quorum ? 3 : 1)
      assert.equal(found.body?.content, content)
      assert.equal(found.body?.from, address(seed))
      assert.equal((await checkReceipt(json(record.receipt.proof), id, node.net.chain)).body, undefined)
    }
  })
}
