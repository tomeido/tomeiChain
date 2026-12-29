// A loopback-only example. The disposable signing key and node have no
// relationship to the public network. Only the SHA-256 goes into the record.
import { openAsBlob } from 'node:fs'
import { access, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { random } from '../src/data.ts'
import { fileGuide } from '../src/guide.ts'
import { Peer } from '../src/peer.ts'
import { address, fileHash, signRecord } from '../src/record.ts'
import { nodeBinary, startNode, waitFor } from '../tests/node.ts'
import { original } from '../verify/example.ts'

async function run() {
  const [file, extra] = process.argv.slice(2)
  if (extra || file === '--help') {
    console.log('npm run demo -- [FILE]  (no file uses the sample CSV)')
    process.exitCode = extra ? 2 : 0
    return
  }
  await access(nodeBinary()).catch(() => {
    throw Error('Build the node first with cargo build --locked --manifest-path ../Cargo.toml or set TOMEI_BIN.')
  })
  const digest = await fileHash(file ? await openAsBlob(file) : new Blob([original]))
  const node = await startNode()
  const peer = new Peer(node.net)
  const seed = random(32)
  try {
    const to = address(seed)
    const request = signRecord(seed, node.net.chain, to, 'sha256', digest)
    const id = await peer.submit(request, node.token)
    // An accepted POST is not a receipt. Wait for verified inclusion and
    // compare the signed payload with the request made by this client.
    const record = await waitFor(() => peer.record(id))
    if (record.submit.payload !== request.payload) throw Error('Unexpected signed record')
    await mkdir('receipts', { recursive: true })
    const dir = await mkdtemp('receipts/demo-')
    const save = (name: string, data: string) => writeFile(join(dir, name), data, { flag: 'wx' })
    if (!file) await save('posters.csv', original)
    await save('file.receipt.json', JSON.stringify(record.receipt, null, 2) + '\n')
    await save('file.proof.json', JSON.stringify(record.receipt.proof, null, 2) + '\n')
    await save('verify.txt', fileGuide(id, node.net.chain) + '\n')
    const pins = { chain_id: node.net.chain, tx_id: id }
    await save('ids.json', JSON.stringify(pins, null, 2) + '\n')
    console.log(JSON.stringify({ network: 'local demo', ...pins, sha256: digest,
      height: record.result.height, directory: dir }, null, 2))
  } finally {
    seed.fill(0)
    peer.close()
    await node.close()
  }
}

run().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
