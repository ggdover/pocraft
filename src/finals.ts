import { cutoff, existing, targets, type Target } from './engine'
import { parseItem, type Item } from './item'
import { totalRes, type Goal } from './market'
import { routes, saleSource, tierPlan, type Plan, type Wish } from './routes'

export const elements: Record<string, number> = {
  FireResistance: 1,
  ColdResistance: 1,
  LightningResistance: 1,
  AllResistances: 3,
}

export function elemental(item: Item) {
  // Copied implicits and runes also contribute. Never invent a roll for an
  // implicit whose range is only known from the catalogue.
  return item.mods.reduce((sum, m) => {
    const hit = /^([+-]?\d+)% to (Fire|Lightning|Cold|all Elemental) Resistances?$/i.exec(m.text)
    return sum + (hit ? +hit[1] * (/^all/i.test(hit[2]) ? 3 : 1) : 0)
  }, 0)
}

export function resistanceLimits(item: Item, choices: Target[]) {
  const base = elemental(item)
  const slots = 3 - existing(item).filter((t) => t.side === 'Suffix').length
  const available = choices.filter((t) => elements[t.family])
  const ceiling = available
    .map((t) => t.max * elements[t.family])
    .sort((a, b) => b - a)
    .slice(0, slots)
  return { base, slots, available, max: base + ceiling.reduce((n, x) => n + x, 0) }
}

export function goalChoices(item: Item) {
  const list = targets(item)
  const { base, max, available } = resistanceLimits(item, list)
  if (available.length)
    list.unshift({
      family: totalRes,
      label: 'Total elemental resistance',
      min: base,
      max,
      tiers: [],
      tier: available[0].tier,
    })
  return list
}

export const finalKey = (wishes: Wish[]) =>
  'sale_final_' +
  wishes
    .map((w) => w.family + '-' + w.min)
    .sort()
    .join('_')

export function resolveGoals(choices: Target[], wishes: Wish[]): Goal[] {
  return wishes.flatMap(({ family, min }) => {
    const target = choices.find((t) => t.family === family)
    return target ? [{ target, min, exact: true }] : []
  })
}

export function goalLabel({ target, min }: Goal) {
  if (target.alternatives) return target.label
  if (target.family === totalRes) return min + '% elemental res.'
  if (target.family === 'IncreasedLife') return min + ' life'
  return min + (target.tier.text.includes('%') ? '% ' : ' ') + target.label.toLowerCase()
}

// Bootstrap a board once, keeping legacy quotes attached to the outcome they
// were entered for. Unpriced extra suggestions are no longer pinned.
export function withFinals(input: Plan): Plan {
  const p = tierPlan(input)
  if (p.finals) return p
  const item = parseItem(p.raw)
  const choices = targets(item)
  const first = choices.find((t) => t.family === p.family) ?? choices[0]
  if (!first) return { ...p, finals: [], activeFinal: 0 }
  const min = +p.min || cutoff(first)
  const finals: Wish[][] = []
  const ensure = (w: Wish[]) => {
    const i = finals.findIndex((f) => finalKey(f) === finalKey(w))
    if (i !== -1) return i
    finals.push(w)
    return finals.length - 1
  }
  const last = choices.find((t) => t.family === p.finish)
  const original = [{ family: first.family, min }, ...(last ? [{ family: last.family, min: last.min }] : [])]
  ensure(original)
  let activeFinal = 0
  const amounts = { ...p.amounts }
  const leagueQuotes = Object.fromEntries(Object.entries(p.leagueQuotes ?? {}).map(([k, v]) => [k, { ...v }]))
  const quotes = [amounts, ...Object.values(leagueQuotes)]
  if (
    p.selected ||
    quotes.some((q) => Object.keys(q).some((k) => k.startsWith('sale_') || k.startsWith('win')))
  ) {
    const { rows } = routes(
      item,
      first,
      min,
      p.retry,
      p.approx,
      p.amounts.separate === 'yes',
      p.finish,
      p.omens,
    )
    for (const row of rows) {
      const w = row.steps.map((s) => ({ family: s.target.family, min: s.min }))
      const selected = p.selected === row.id
      if (selected) activeFinal = ensure(w)
      for (const q of quotes) {
        const source = saleSource(row, q)
        if (!q[source]) continue
        ensure(w)
        const key = finalKey(w)
        if (!q[key] || selected) {
          q[key] = q[source]
          q[key + 'Unit'] = q[source + 'Unit'] || 'ex'
        }
      }
    }
  }
  return { ...p, amounts, leagueQuotes, finals, activeFinal }
}
