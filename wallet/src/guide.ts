import { hash } from './data.ts'

const link = 'https://tomeido.github.io/tomeiChain/verify/#check'
const englishLink = 'https://tomeido.github.io/tomeiChain/verify/en/#check'

// IDs are plain text, never URL parameters. A sender can deliver this note
// through a channel independent of the receipt and the file.
export function fileGuide(id: string, chain: string, english = false) {
  return [english ? englishLink : link, 'Transaction ID ' + hash(id), 'Chain ID ' + hash(chain)].join('\n')
}

export function parseGuide(text: string) {
  const [url, tx, chain, extra] = text.trim().split(/\r?\n/, 4)
  if ((url !== link && url !== englishLink) || extra !== undefined) return
  const id = /^Transaction ID ([0-9a-f]{64})$/.exec(tx ?? '')?.[1]
  const pin = /^Chain ID ([0-9a-f]{64})$/.exec(chain ?? '')?.[1]
  if (id && pin) return { id, chain: pin }
}
