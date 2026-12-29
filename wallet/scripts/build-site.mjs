// Build from the same locked libraries as Wallet. Each localized verifier is
// a self-contained HTML file, including styles, sample receipt and licenses.
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { PUBLIC } from '../src/chain.ts'

const read = path => readFile(path, 'utf8')
const base = 'https://tomeido.github.io/tomeiChain/'
const repo = 'https://github.com/tomeido/tomeiChain'
const out = 'dist/site'
const template = await read('verify/index.html')
const mark = 'data:image/svg+xml;base64,' + (await readFile('downloads/mark.svg')).toString('base64')
const licenses = [await read('../LICENSE')]
for (const name of ['@noble/curves', '@noble/hashes', '@scure/base']) {
  licenses.push(name + '\n' + await read('node_modules/' + name + '/LICENSE'))
}

async function bundle(entry) {
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, minify: true, charset: 'utf8',
    format: 'iife', platform: 'browser', target: ['chrome120', 'safari16.4', 'firefox120'],
    legalComments: 'none',
  })
  // Browsers normalize line endings before calculating CSP hashes.
  return result.outputFiles[0].text.replaceAll(/\r\n?/g, '\n')
}

const style = await bundle('verify/styles.css')
const notice = licenses.join('\n').replaceAll(/\r\n?/g, '\n')
const script = '/*!\n' + notice + '\n*/\n' + await bundle('verify/app.ts')
if (/<\/script/i.test(script) || /<\/style/i.test(style) || notice.includes('*/')) throw Error('Unsafe inline content')
const hash = text => 'sha256-' + createHash('sha256').update(text).digest('base64')
await rm(out, { recursive: true, force: true })
await cp('downloads', out, { recursive: true })
for (const lang of ['ko', 'en']) {
  const en = lang === 'en'
  const path = en ? 'verify/en/' : 'verify/'
  const fields = {
    lang, base, repo, mark, chain: PUBLIC.chain, style, script, url: base + path,
    other: base + (en ? 'verify/' : 'verify/en/'),
    styleHash: hash(style), scriptHash: hash(script),
    title: en ? 'Check a signed file offline · tomeiChain' : '설치 없이 파일과 공증 영수증 검증하기 · tomeiChain',
    description: en
      ? 'Change one digit in a signed order, then try your own file. Check the SHA-256, sender signature and block inclusion in your browser without uploading files.'
      : '주문서의 숫자 하나를 바꿔 보고 내 파일도 확인하세요. 파일을 올리지 않고 브라우저에서 SHA-256, 발신자 서명과 블록 포함 여부를 검증합니다.',
    imageAlt: en ? 'Comparing a signed poster order with a local file' : '서명한 포스터 주문서와 받은 파일의 해시 대조',
  }
  // Only static, reviewed strings enter the template. User content is
  // rendered separately via textContent in the browser.
  const page = template.replace(/{{([^{}]+)}}/g, (_, key) => {
    if (Object.hasOwn(fields, key)) return fields[key]
    const pair = key.split('|')
    if (pair.length !== 2 || !pair[0] || !pair[1]) throw Error('Missing translation for ' + key)
    return pair[Number(en)]
  })
  await mkdir(out + '/' + path, { recursive: true })
  await writeFile(out + '/' + path + 'index.html', page)
  await cp('verify/preview-' + lang + '.png', out + '/' + path + 'preview.png')
}
const urls = ['', 'verify/', 'verify/en/'].map(path => '  <url><loc>' + base + path + '</loc></url>')
await writeFile(out + '/sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls, '</urlset>', '',
].join('\n'))
