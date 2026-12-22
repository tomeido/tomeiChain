import { encode } from 'uqr'
import { digest, unhex, utf8 } from './data.ts'

type Part = Node | string | null | undefined | false

// All node responses, user input and filenames are inserted as text nodes.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...parts: Part[]) {
  const node = document.createElement(tag)
  if (className) node.className = className
  for (const part of parts) if (part !== false && part != null) node.append(part)
  return node
}

export const div = (className: string, ...parts: Part[]) => el('div', className, ...parts)
export const hint = (text: string) => el('p', 'hint', text)
export const heading = (text: string) => el('h1', '', text)
export const code = (text: string) => el('code', '', text)

const shapes = {
  home: 'M3 4h7v7H3z M14 4h7v4h-7z M3 15h7v5H3z M14 12h7v8h-7z',
  send: 'M5 19 19 5M6 5h13v13',
  receive: 'M19 5 5 19M5 6v13h13',
  right: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7 7-7-7 7-7',
  down: 'm6 9 6 6 6-6',
  next: 'm9 6 6 6-6 6',
  lock: 'M7 10V7a5 5 0 1 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M12 14v3',
  check: 'm5 12 4.5 4.5L19 7',
  shield: 'M12 2 3.5 5.5V11c0 5 4.5 9 8.5 11 4-2 8.5-6 8.5-11V5.5L12 2Zm-4 10 2.5 2.5L16 9',
  settings: 'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10M10 4v4h4V4Zm4 6v4h4v-4ZM6 16v4h4v-4Z',
  copy: 'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2M3 16V5q0-2 2-2h10',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5M4 14a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  expand: 'M14 3h7v7M21 3 10 14m0-10H5q-2 0-2 2v13q0 2 2 2h13q2 0 2-2v-5',
  inbox: 'M3 13 6 4h12l3 9v6q0 1-1 1H4q-1 0-1-1Zm0 0h5l1 3h6l1-3h5',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5M9 12h6m-6 4h4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8v.2',
  eye: 'M2 12q4-7 10-7t10 7q-4 7-10 7T2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M6 7q-2 1-4 5 5 9 15 6M10 5q7-1 12 7-1 3-3 4M10 10a3 3 0 0 0 4 4',
  qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h4M14 18v3h4M21 21v-.1M21 13v.1',
  pen: 'M4 16 16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4M13 21h8',
  alert: 'M10 4q2-3 4 0l8 14q1 2-2 2H4q-3 0-2-2zM12 9v4m0 3v.2',
  key: 'M14 13a6 6 0 1 0-3-3l-8 8v3h4v-3h3l4-5ZM17 7v.1',
  hash: 'M9 3 6 21M18 3l-3 18M4 8h17M3 16h17',
} as const
export type Icon = keyof typeof shapes

function svg(size: number, className: string, paths: [string, string][]) {
  const ns = 'http://www.w3.org/2000/svg'
  const node = document.createElementNS(ns, 'svg')
  node.setAttribute('viewBox', `0 0 ${size} ${size}`)
  node.setAttribute('class', className)
  node.setAttribute('aria-hidden', 'true')
  for (const [d, fill] of paths) {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('fill', fill)
    path.setAttribute('d', d)
    node.append(path)
  }
  return node
}

export function icon(name: Icon) {
  return svg(24, 'icon', [[shapes[name], 'none']])
}

export function seal(address: string) {
  const bytes = unhex(digest(utf8(address)))
  const colors = ['#a6b2ff', '#7185e3', '#86e4c5']
  const shapes = colors.map(() => '')
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 4; x++) {
      const byte = bytes[y * 4 + x]!
      if (byte < 100) continue
      for (const col of new Set([x, 6 - x])) shapes[byte % 3] += `M${col * 5 + 5} ${y * 5 + 5}h4v4h-4z`
    }
  }
  return svg(44, 'seal', shapes.map((path, i) => [path, colors[i]!]))
}

export function qr(address: string) {
  const { size, data } = encode(address, { ecc: 'M', border: 4 })
  const dots = data.map((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')
  const node = svg(size, 'qr', [[dots, '#0c101b']])
  node.removeAttribute('aria-hidden')
  node.setAttribute('role', 'img')
  node.setAttribute('aria-label', '내 지갑 주소 QR 코드')
  return node
}

export function brand() {
  const mark = el('img', '')
  mark.src = 'mark.svg'
  mark.alt = ''
  return div('brand', mark, el('span', '', 'tomei', el('b', '', ' Wallet')))
}

export function button(title: string, className: string, action: (() => void) | null,
  name?: Icon, only = false) {
  const btn = el('button', className + (only ? ' icon-only' : ''),
    name && icon(name), !only && el('span', '', title))
  btn.type = action ? 'button' : 'submit'
  if (action) btn.onclick = action
  if (only) {
    btn.title = title
    btn.setAttribute('aria-label', title)
  }
  return btn
}

export function field(title: string, input: HTMLInputElement | HTMLTextAreaElement, note?: string) {
  const label = el('label', 'field-label', title)
  const line = div('field-input', input)
  input.id = input.name
  label.htmlFor = input.id
  if (input instanceof HTMLInputElement && input.type === 'password') {
    const toggle = button('비밀번호 표시', 'muted', () => {
      const show = input.type === 'password'
      input.type = show ? 'text' : 'password'
      toggle.title = show ? '비밀번호 숨기기' : '비밀번호 표시'
      toggle.setAttribute('aria-label', toggle.title)
      toggle.replaceChildren(icon(show ? 'hide' : 'eye'))
    }, 'eye', true)
    line.append(toggle)
  }
  const help = note ? hint(note) : null
  if (help) {
    help.id = input.id + '-note'
    input.setAttribute('aria-describedby', help.id)
  }
  return div('field', label, line, help)
}

export function input(name: string, type = 'text', placeholder = '') {
  const node = el('input', '')
  node.name = name
  node.type = type
  node.placeholder = placeholder
  node.spellcheck = false
  node.autocomplete = 'off'
  node.autocapitalize = 'none'
  node.required = true
  node.maxLength = type === 'password' ? 256 : 512
  return node
}

export function warn(text: string) {
  return div('warning', icon('alert'), el('p', '', text))
}

export function fact(title: string, value: string | Node) {
  return div('fact', el('span', 'fact-name', title), div('fact-value', value))
}

export function stamp(ms: number) {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(ms)
}

export function short(value: string) {
  return value.slice(0, 11) + '…' + value.slice(-7)
}
