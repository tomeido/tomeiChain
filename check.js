// Compare the downloaded bytes locally with the five published SHA256SUMS entries.
// The page's CSP blocks network requests, including fetch and form submission.
const picker = document.querySelector('#package')
const result = document.querySelector('#result')
const packages = Array.from(document.querySelectorAll('.packages a'))
const mismatch = 'tomei Wallet 1.0.0의 설치 파일과 일치하지 않습니다. 실행하지 말고 위 목록에서 다시 내려받으세요.'

function report(state, message, digest) {
  result.dataset.state = state
  result.textContent = message
  if (digest) {
    const hash = document.createElement('code')
    hash.textContent = 'SHA-256  ' + digest
    result.append(hash)
  }
}

async function verify() {
  const file = picker.files[0]
  if (!file) return
  picker.value = ''
  // Reject unexpected sizes before allocating memory or reading any content.
  const candidates = packages.filter(link => Number(link.dataset.size) === file.size)
  if (!candidates.length) return report('error', mismatch)
  picker.disabled = true
  report('checking', '파일을 확인하고 있습니다.')
  try {
    const bytes = await file.arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
    const match = candidates.find(link => link.dataset.sha256 === digest)
    if (!match) return report('error', mismatch, digest)
    const name = match.pathname.split('/').pop()
    report('ok', '배포 파일과 일치합니다. ' + name, digest)
  } catch {
    report('error', '파일을 읽지 못했습니다. 다시 선택하거나 배포 목록과 직접 비교하세요.')
  } finally {
    picker.disabled = false
  }
}

if (window.crypto?.subtle && window.File?.prototype.arrayBuffer) {
  picker.addEventListener('change', verify)
  picker.closest('label').hidden = false
  document.querySelector('#fallback').hidden = true
}
