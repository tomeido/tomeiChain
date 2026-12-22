// A disposable GitHub-hosted runner can drive the actual WebView2 executable.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

if (process.platform !== 'win32' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  throw Error('Run on a fresh hosted Windows CI worker only')
}
const exe = resolve(process.env.WALLET_BIN)
const standalone = await readFile('src-tauri/target/release/tomei-wallet.exe')
const installed = await readFile(exe)
// The bundler embeds its package type in the installer copy and then resets
// the local binary. Compare every byte after accounting for that marker.
if (!installed.equals(standalone)) {
  const marker = '__TAURI_BUNDLE_TYPE_VAR_UNK'
  const offset = standalone.indexOf(marker)
  assert.ok(offset >= 0 && offset === standalone.lastIndexOf(marker))
  standalone.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset)
  assert.ok(installed.equals(standalone), 'Windows binaries differ outside the NSIS package marker')
}
console.log('PASS: installed and standalone executable contents')
