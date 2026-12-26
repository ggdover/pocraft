import { cutoff, existing, targets, targetTier, type Target } from './engine'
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

// The picker and solver must agree on slot usage. A T1 cold suffix can
// satisfy a cold minimum, an "any T1" group and the elemental sum together.
// Only optional group members and elemental families vary between sets.
export function affixSets(item: Item, choices: Target[], goals: Goal[], showCeiling = false) {
  const sum = goals.find((g) => g.target.family === totalRes)
  const base = elemental(item)
  const need = sum ? Math.max(0, sum.min - base) : 0
  const exact = goals.filter((g) => g !== sum && !g.target.alternatives)
  const groups = goals.flatMap((g) => (g.target.alternatives ? [g.target.alternatives] : []))
  const required = exact.map((g) => g.target)
  const prior = existing(item)
  const fixedAffixes = prior.concat(required.map((t) => t.tier))
  const prefixes = fixedAffixes.filter((t) => t.side === 'Prefix').length
  const fixedSuffixes = fixedAffixes.length - prefixes
  const candidates = choices.filter(
    (t) =>
      !t.alternatives &&
      t.family !== totalRes &&
      (required.includes(t) ||
        ((need > 0 || showCeiling) && elements[t.family]) ||
        groups.some((group) => group.some((tier) => tier.family === t.family))),
  )
  const sets: number[] = []
  let depth = Infinity
  let max = base
  // All supported groups and total resistance are suffix requirements.
  let usedSuffixes = fixedSuffixes
  if (prefixes <= 3 && fixedSuffixes <= 3) {
    const fixed = candidates.reduce((mask, t, i) => (required.includes(t) ? mask | (1 << i) : mask), 0)
    const optional = ((1 << candidates.length) - 1) ^ fixed
    const hits = candidates.map((t) =>
      groups.reduce(
        (mask, group, i) => (group.some((r) => r.family === t.family) ? mask | (1 << i) : mask),
        0,
      ),
    )
    for (let extra = optional; ; extra = (extra - 1) & optional) {
      const mask = fixed | extra
      let n = 0,
        best = base,
        covered = 0
      for (const [i, t] of candidates.entries()) {
        if (!(mask & (1 << i))) continue
        n++
        best += (elements[t.family] || 0) * t.max
        covered |= hits[i]
      }
      const occupied = fixedSuffixes + n - required.length
      if (occupied <= 3 && covered === (1 << groups.length) - 1) {
        max = Math.max(max, best)
        if (best >= base + need && n <= depth) {
          if (n < depth) sets.length = 0
          depth = n
          usedSuffixes = occupied
          sets.push(mask)
        }
      }
      if (!extra) break
    }
  }
  return { base, sum, need, exact, groups, candidates, sets, depth, max, prefixes, suffixes: usedSuffixes }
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

// Keep the original plan intact until the user applies the reviewed tiers.
// A retired filter or a minimum inside a tier must not silently change a quote.
export function tierWishes(choices: Target[], wishes: Wish[]): Wish[] {
  return resolveGoals(choices, wishes).flatMap(({ target, min }) => {
    const tier = targetTier(target, min)
    return tier ? [{ family: target.family, min: tier.low }] : []
  })
}

export function goalLabel({ target, min }: Goal) {
  if (target.alternatives) return target.label
  if (target.family === totalRes) return min + '% elemental res.'
  if (target.family === 'IncreasedLife') return min + ' life'
  return min + (target.tier.text.includes('%') ? '% ' : ' ') + target.label.toLowerCase()
}

// Read the old board's selected card once. Keep old data and quotes intact,
// but subsequent edits only replace the single target on this base.
export function withTarget(input: Plan): Plan & { target: Wish[] } {
  const p = tierPlan(input)
  if (p.target) return { ...p, target: p.target }
  if (p.finals) return { ...p, target: p.finals[p.activeFinal ?? 0] ?? p.finals[0] ?? [] }
  const item = parseItem(p.raw)
  const choices = targets(item)
  const first = choices.find((t) => t.family === p.family) ?? choices[0]
  if (!first) return { ...p, target: [] }
  const min = +p.min || cutoff(first)
  const last = choices.find((t) => t.family === p.finish)
  let target = [{ family: first.family, min }, ...(last ? [{ family: last.family, min: last.min }] : [])]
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
      if (selected) target = w
      for (const q of quotes) {
        const source = saleSource(row, q)
        if (!q[source]) continue
        const key = finalKey(w)
        if (!q[key] || selected) {
          q[key] = q[source]
          q[key + 'Unit'] = q[source + 'Unit'] || 'ex'
        }
      }
    }
  }
  return { ...p, amounts, leagueQuotes, target }
}
