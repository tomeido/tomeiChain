// No peer, storage, credentials, or tab state. Keep the trust inputs separate
// from the untrusted file. Both browser and CLI use the wallet's verifier.
import { verifyProof } from '../src/chain.ts'
import { hash, object } from '../src/data.ts'
import { verifiedRecord, type RecordBody } from '../src/record.ts'

export const maxBytes = 64 * 1024
export type Finding = {
  id: string
  chain: string
  result: ReturnType<typeof verifyProof>
  body?: RecordBody
}

export type Issue = 'size' | 'json' | 'tx' | 'chain' | 'wrongTx' | 'wrongChain' | 'invalid'

export class CheckError extends Error {
  readonly code: Issue
  constructor(code: Issue) {
    super(code)
    this.code = code
  }
}

function pin(value: string, field: 'tx' | 'chain') {
  try { return hash(value.trim().toLowerCase()) }
  catch { throw new CheckError(field) }
}

export async function checkReceipt(file: Blob, txId: string, chainId: string): Promise<Finding> {
  const id = pin(txId, 'tx')
  const chain = pin(chainId, 'chain')
  if (!file.size || file.size > maxBytes) throw new CheckError('size')
  let data
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    data = object(JSON.parse(text))
  } catch { throw new CheckError('json') }

  try {
    // A partial wallet envelope must never be reinterpreted as a bare proof.
    const receipt = 'tx' in data || 'proof' in data
    const proof = receipt ? object(data.proof) : data
    if (receipt && (!('tx' in data) || Object.keys(data).length !== 2)) throw new CheckError('invalid')
    if (proof.proof_version !== 1) throw new CheckError('invalid')
    if (proof.tx_id !== id) throw new CheckError('wrongTx')
    if (object(proof.checkpoint).chain_id !== chain) throw new CheckError('wrongChain')
    if (!receipt) return { id, chain, result: verifyProof(proof, id, chain) }
    const { result, body } = verifiedRecord(data.tx, proof, id, chain)
    return { id, chain, result, body }
  } catch (error) {
    if (error instanceof CheckError) throw error
    throw new CheckError('invalid')
  }
}
