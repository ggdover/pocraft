type Operation = 'load' | 'save' | 'paste' | 'trade' | 'external' | 'market' | 'loadBases' | 'saveBases'
type Reply = { resolve: (s: string) => void; reject: (e: Error) => void }
declare global {
  interface Window {
    pocraft?: (op: Operation, arg: unknown) => Promise<string>
    webkit?: { messageHandlers?: { pocraft?: { postMessage: (s: string) => void } } }
    receive?: (id: number, value: string, err?: string) => void
  }
}
let serial = 0
const waiting = new Map<number, Reply>()
window.receive = (id, value, error) => {
  const reply = waiting.get(id)
  waiting.delete(id)
  if (error) reply?.reject(Error(error))
  else reply?.resolve(value)
}
export async function desktop(op: Operation, arg: unknown = null): Promise<string> {
  if (window.pocraft) return window.pocraft(op, arg)
  const bridge = window.webkit?.messageHandlers?.pocraft
  if (bridge)
    return new Promise((resolve, reject) => {
      const id = ++serial
      waiting.set(id, { resolve, reject })
      bridge.postMessage(JSON.stringify([id, op, arg]))
    })
  // Development in a browser. Native builds keep the plan library in SQLite.
  if (op === 'load') return localStorage.getItem('plans') || '[]'
  if (op === 'save') localStorage.setItem('plans', String(arg))
  if (op === 'loadBases') return localStorage.getItem('bases') || 'null'
  if (op === 'saveBases') localStorage.setItem('bases', String(arg))
  if (op === 'paste') return navigator.clipboard.readText()
  if (op === 'trade' || op === 'external') window.open(String(arg), '_blank', 'noopener,noreferrer')
  if (op === 'market') throw Error('Open the desktop app to refresh from GGG.')
  return ''
}
