import { invoke, isTauri } from '@tauri-apps/api/core'
import { check, UserError } from './data.ts'
import { MAX_VAULT } from './vault.ts'

const desktop = isTauri()
const STORE = 'encrypted'
const KEY = 'wallet'
const conflict = '다른 창에서 지갑이 변경되었습니다. 잠근 뒤 다시 열어 주세요.'

// One read/write transaction keeps two popups from silently replacing each
// other's wallet. No key, password, node token or cleartext enters IndexedDB.
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('tomei-wallet', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new UserError('지갑 저장소를 열지 못했습니다.'))
  })
}

async function transact(update?: { previous: string | null, text: string }) {
  const db = await database()
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE, update ? 'readwrite' : 'readonly')
      const store = tx.objectStore(STORE)
      const read = store.get(KEY)
      tx.onabort = () => reject(new UserError('지갑 저장소를 확인하세요. 데이터가 바뀌지 않았습니다.'))
      tx.oncomplete = () => resolve(read.result ?? null)
      read.onsuccess = () => {
        if (!update) return
        if ((read.result ?? null) !== update.previous) {
          reject(new UserError(conflict))
          tx.abort()
        } else {
          store.put(update.text, KEY)
        }
      }
    })
  } finally {
    db.close()
  }
}

export async function load() {
  const text = desktop ? await invoke<string | null>('load_wallet') : await transact()
  check(text === null || (typeof text === 'string' && text.length > 0 && text.length <= MAX_VAULT),
    '지갑 파일이 올바르지 않습니다. 백업 파일을 확인하세요.')
  return text
}

export async function store(previous: string | null, text: string) {
  if (desktop) {
    check(await invoke<boolean>('store_wallet', { previous, text }), conflict)
  } else {
    await transact({ previous, text })
  }
}

export async function saveCopy(name: string, text: string) {
  if (desktop) return invoke<boolean>('save_copy', { name, text })
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  return true
}

export async function readFile(file: File | undefined, max = MAX_VAULT) {
  check(file && file.size > 0 && file.size <= max, '파일이 비었거나 크기 제한을 초과했습니다.')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw new UserError('파일을 읽지 못했습니다. 원본 JSON 파일을 다시 선택하세요.')
  }
}
