import type { PriceMap } from './engine'
import type { Order, Report, Summary } from './pathSearch'
import type { SearchConfig } from './searchMoves'
import { cleanBase, destination, startOptions } from './searchBases'
import { parseItem } from './item'
import type { Wish } from './routes'

export type SearchJob = {
  raw: string
  others: { raw: string; board: number }[]
  wishes: Wish[]
  compare: boolean
  fractured: boolean
  config: SearchConfig
}
export type Pricing = { prices: PriceMap; bases: Record<string, number | null>; order: Order }
export const pageSize = 20
export type SearchRequest =
  | { kind: 'start'; job: SearchJob }
  | { kind: 'price'; pricing: Pricing; version: number }
  | { kind: 'browse'; key: string; offset: number }
  | { kind: 'pause'; paused: boolean }
export type SearchResponse =
  | {
      kind: 'update'
      version: number
      summary: Summary
      done: boolean
      index: number
      positions: number
      expanded: number
    }
  | { kind: 'results'; version: number; key: string; offset: number; rows: Report[] }
  | { kind: 'error'; message: string }

export function prepareJob(job: SearchJob) {
  const item = parseItem(job.raw)
  const base = cleanBase(item)
  const goal = destination(base, job.wishes)
  const starts = startOptions(
    item,
    base,
    goal,
    job.compare,
    job.fractured,
    job.others.map(({ raw, board }) => ({ item: parseItem(raw), board })),
  )
  // Generated bases inherit the selected implicit roll, never its runes.
  // Pasted starts can have different implicit and socketed contributions.
  const variations = new Map<string, typeof goal>()
  if (goal.grouped)
    for (const start of starts) {
      if (start.source === 'generated') continue
      const mods = start.item.mods.filter((m) => !m.tier)
      if (mods.map((m) => m.text).join('\n') !== base.mods.map((m) => m.text).join('\n'))
        variations.set(start.key, destination({ ...base, mods }, job.wishes))
    }
  return { goal, starts, base, variations }
}
