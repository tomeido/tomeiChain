import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

async function localPort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Could not allocate port')
  server.close()
  await once(server, 'close')
  return '127.0.0.1:' + addr.port
}

export async function waitFor<T>(test: () => Promise<T>) {
  for (let i = 0; i < 120; i++) {
    const result = await test()
    if (result) return result
    await pause(150)
  }
  throw Error('Timed out waiting for a disposable node')
}

export function nodeBinary() {
  const exe = process.platform === 'win32' ? 'tomei-chain.exe' : 'tomei-chain'
  return resolve(process.env.TOMEI_BIN || '../target/debug/' + exe)
}

export async function startNode(quorum = false) {
  const bin = nodeBinary()
  const dir = await mkdtemp(join(tmpdir(), 'wallet-test-'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('TOMEI_')))
  const token = randomBytes(24).toString('hex')
  const children: ChildProcess[] = []
  const close = async () => {
    await Promise.all(children.map(async child => {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }))
    await rm(dir, { recursive: true, force: true })
  }
  try {
    const nodes = await Promise.all(Array.from({ length: quorum ? 4 : 1 }, async (_, index) => {
      const addr = await localPort()
      const data = join(dir, String(index))
      const key = quorum ? execFileSync(bin, ['--init-validator'], {
        env: { ...env, TOMEI_DATA_DIR: data }, encoding: 'utf8',
      }).trim() : ''
      return { addr, data, key, url: 'http://' + addr }
    }))
    for (const node of nodes) {
      const settings = {
        ...env, TOMEI_DATA_DIR: node.data, TOMEI_ADDR: node.addr, TOMEI_MANTIS_ADDR: 'off',
        TOMEI_BLOCK_INTERVAL_MS: '350', TOMEI_WRITE_TOKEN: token,
        TOMEI_NODE_ROLE: quorum ? 'validator' : 'authority',
        ...(quorum ? {
          TOMEI_PEERS: nodes.filter(n => n !== node).map(n => n.url).join(','),
          TOMEI_VALIDATORS: nodes.map(n => n.key).join(','),
        } : {}),
      }
      const child = spawn(bin, [], { env: settings, stdio: 'ignore' })
      child.on('error', err => console.error(err.message))
      children.push(child)
    }
    const url = nodes[0]!.url
    const info = await waitFor(async () => {
      if (children.some(child => !child.pid || child.exitCode !== null)) throw Error('The test daemon stopped')
      try {
        if (!(await fetch(url + '/ready')).ok) return
        return await (await fetch(url + '/network/info')).json() as { chain_id: string }
      } catch { return }
    })
    return { net: { url, chain: info.chain_id }, token, close, dir, bin }
  } catch (error) {
    await close()
    throw error
  }
}
