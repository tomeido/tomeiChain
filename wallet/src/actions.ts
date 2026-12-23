import { UserError } from './data.ts'
import { saveCopy } from './storage.ts'
import { button, code, div, el, icon, type Icon } from './ui.ts'

let timer = 0
export function toast(text: string) {
  const target = document.querySelector<HTMLElement>('#toast')!
  clearTimeout(timer)
  target.textContent = text
  timer = window.setTimeout(() => { target.textContent = '' }, 3600)
}

export function explain(error: unknown) {
  return error instanceof UserError ? error.message :
    typeof error === 'string' ? error : '작업을 마치지 못했습니다. 잠시 후 다시 시도하세요.'
}

export function form(title: string, name: Icon, run: () => Promise<void>, ...content: Node[]) {
  const submit = button(title, 'primary', null, name)
  const error = div('error')
  error.setAttribute('role', 'alert')
  const node = el('form', 'form', ...content, error, submit)
  node.autocomplete = 'off'
  node.onsubmit = async event => {
    event.preventDefault()
    if (submit.disabled) return
    error.textContent = ''
    const label = submit.querySelector('span')!
    const controls = Array.from(node.querySelectorAll('input, textarea, button')).filter(control =>
      !control.hasAttribute('disabled'))
    controls.forEach(control => control.setAttribute('disabled', ''))
    node.setAttribute('aria-busy', 'true')
    label.textContent = '처리 중…'
    try {
      await run()
    } catch (err) {
      error.textContent = explain(err)
      if (node.isConnected) error.scrollIntoView({ block: 'nearest' })
    } finally {
      node.removeAttribute('aria-busy')
      controls.forEach(control => control.removeAttribute('disabled'))
      label.textContent = title
    }
  }
  return node
}

export function copy(text: string, title = '주소 복사', full = false) {
  const btn = button(title, full ? 'secondary' : 'muted', async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
      else throw Error()
    } catch {
      const area = el('textarea', 'clipboard')
      area.value = text
      document.body.append(area)
      area.select()
      const done = document.execCommand('copy')
      area.remove()
      if (!done) return toast('복사할 내용을 직접 선택해 주세요.')
    }
    btn.querySelector('svg')!.replaceWith(icon('check'))
    setTimeout(() => btn.querySelector('svg')?.replaceWith(icon('copy')), 1500)
    toast('클립보드에 복사했습니다.')
  }, 'copy', !full)
  return btn
}

export const copyValue = (value: string, label: string) => div('copy-value', code(value), copy(value, label + ' 복사'))

export function download(name: string, source: string | (() => Promise<string>), title: string, primary = false) {
  const btn = button(title, primary ? 'primary' : 'secondary', async () => {
    btn.disabled = true
    try {
      const text = typeof source === 'string' ? source : await source()
      if (!btn.isConnected) return
      if (await saveCopy(name, text)) toast('저장한 파일을 확인하세요.')
    } catch (err) {
      toast(explain(err))
    } finally {
      btn.disabled = false
    }
  }, 'download')
  return btn
}
