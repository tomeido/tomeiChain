import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const config = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'))
const cargo = await readFile('src-tauri/Cargo.toml', 'utf8')
const version = cargo.split('[package]')[1]?.split('[')[0]?.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
if (![version, config.version, manifest.version].every(value => value === pkg.version)) {
  throw Error('Release version mismatch')
}
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'wallet-v' + pkg.version) {
  throw Error('Wallet package version differs from the requested release tag')
}

const icons = (source, dir, ...sizes) => execFileSync(process.execPath,
  ['node_modules/@tauri-apps/cli/tauri.js', 'icon', source, '-o', dir, ...sizes.flatMap(s => ['-p', s])], { stdio: 'pipe' })
const all = ['@noble/curves', '@noble/hashes', '@scure/base', 'uqr', '@tauri-apps/api']
const licenses = await Promise.all(all.map(async dep => {
  const file = dep === '@tauri-apps/api' ? 'LICENSE-MIT' : 'LICENSE'
  return dep + '\n' + await readFile('node_modules/' + dep + '/' + file, 'utf8')
}))
await rm('dist', { recursive: true, force: true })
await mkdir('dist/desktop', { recursive: true })
await build({
  entryPoints: ['src/app.ts', 'src/styles.css'], outdir: 'dist/desktop', format: 'iife',
  bundle: true, minify: true, legalComments: 'none', charset: 'utf8',
  target: ['chrome120', 'safari16.4'], platform: 'browser',
  define: { APP_VERSION: JSON.stringify(pkg.version) },
})
for (const file of ['index.html', 'mark.svg', 'access.svg']) await cp('src/' + file, 'dist/desktop/' + file)
await writeFile('dist/desktop/THIRD_PARTY.txt', licenses.join('\n\n'))
await cp('dist/desktop', 'dist/chrome', { recursive: true })
await cp('src/manifest.json', 'dist/chrome/manifest.json')
icons('src/mark.svg', 'dist/chrome/icons', '16', '32', '48')
// Chrome's 128px store image uses 96px of artwork with 16px of clear space.
const mark = await readFile('src/mark.svg', 'utf8')
const padded = mark.replace(/<svg[^>]*>/, '$&<g transform="translate(16 16) scale(.75)">').replace('</svg>', '</g></svg>')
await writeFile('dist/store-icon.svg', padded)
icons('dist/store-icon.svg', 'dist/chrome/icons', '128')
icons('src/mark.svg', 'src-tauri/icons')
