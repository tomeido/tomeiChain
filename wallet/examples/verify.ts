import { openAsBlob } from 'node:fs'
import { fileHash } from '../src/record.ts'
import { checkReceipt, CheckError, type Issue } from '../verify/check.ts'

const help = 'npm run verify -- RECEIPT_OR_PROOF.json TX_ID CHAIN_ID [FILE]'
const messages: Record<Issue, string> = {
  size: 'Expected a nonempty receipt or proof up to 64 KiB.',
  json: 'Cannot read UTF-8 JSON.',
  tx: 'Expected an independent 64-digit transaction ID in hex.',
  chain: 'Expected an independent 64-digit chain ID in hex.',
  wrongTx: 'Transaction ID mismatch.',
  wrongChain: 'Chain ID mismatch.',
  invalid: 'Invalid receipt or proof.',
}

async function run() {
  const [path, id, chain, file, extra] = process.argv.slice(2)
  if (path === '--help') return console.log(help)
  if (!path || !id || !chain || extra !== undefined) throw Error(help)
  const { body, result } = await checkReceipt(await openAsBlob(path), id, chain)
  if (file !== undefined && body?.kind !== 'sha256') {
    throw Error('File comparison requires a signed SHA-256 receipt.')
  }
  const digest = file === undefined ? undefined : await fileHash(await openAsBlob(file))
  const fileMatch = digest === undefined ? undefined : digest === body?.content
  console.log(JSON.stringify({
    scope: body ? 'signed-record-and-inclusion' : 'transaction-id-inclusion',
    ...result, sender: body?.from, kind: body?.kind, fileMatch,
  }, null, 2))
  if (fileMatch === false) process.exitCode = 1
}

run().catch(error => {
  console.error(error instanceof CheckError ? messages[error.code] : error.message)
  process.exitCode = 1
})
