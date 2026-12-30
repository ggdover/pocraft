import catalog from './data/special.json'
import type { Tier } from './item'

export type SpecialMod = {
  text: string
  side: string
  level: number
  families: string[]
  tags: string[]
  name: string
}
export type Pool = Record<
  | 'bloodmark'
  | 'desecrated'
  | 'corrupted'
  | 'corruption_upgrade'
  | 'breach_otherworldly'
  | 'essence_only'
  | 'perfect_essence'
  | 'liquid',
  SpecialMod[]
>
export const pools: Record<string, Pool> = catalog

// These modifiers can occupy slots on a pasted item. They must never be
// included as outcomes of an ordinary Exalted Orb.
export function exclusiveTiers(key: string, origin: string): Tier[] {
  const table = pools[key]
  if (!table) return []
  const group = origin.toLowerCase()
  const list =
    group === 'desecrated'
      ? [...table.desecrated, ...table.breach_otherworldly]
      : group === 'crafted'
        ? [...table.perfect_essence, ...table.liquid, ...table.essence_only]
        : group === 'fractured'
          ? [...table.bloodmark, ...table.liquid, ...table.perfect_essence]
          : []
  return list.map((m) => ({
    name: m.name,
    level: m.level,
    side: m.side,
    family: m.families[0] ?? m.name,
    blocks: m.families,
    text: m.text,
    stat: null,
    weight: 0,
  }))
}
