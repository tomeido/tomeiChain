import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const config = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'))
if (pkg.version !== manifest.version || pkg.version !== config.version) throw Error('Release version mismatch')

const icons = (dir, ...sizes) => execFileSync(process.execPath,
  ['node_modules/@tauri-apps/cli/tauri.js', 'icon', 'src/mark.svg', '-o', dir, ...sizes.flatMap(s => ['-p', s])], { stdio: 'pipe' })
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
icons('dist/chrome/icons', '16', '32', '48', '128')
icons('src-tauri/icons')
