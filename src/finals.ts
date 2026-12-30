import { sideLimit } from './item'
import { cutoff, existing, targets, targetTier, type Target } from './engine'
import { parseItem, type Item } from './item'
import { searchGoal, totalRes, type Goal } from './market'
import { routes, saleSource, tierPlan, type Member, type Plan, type Wish } from './routes'

import { elemental, elements, requirements } from './groups'
export { elemental } from './groups'

export function resistanceLimits(item: Item, choices: Target[]) {
  const base = elemental(item)
  const slots = sideLimit(item.pool, 'Suffix') - existing(item).filter((t) => t.side === 'Suffix').length
  const available = choices.filter((t) => t.fixed === undefined && elements[t.family])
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

// Enumerate only sets that fit the actual free slots. A single affix can
// satisfy several groups and an explicit minimum at the same time.
export function affixSets(item: Item, choices: Target[], goals: Goal[], showCeiling = false) {
  const rules = requirements(item, choices, goals)
  const { exact, initial, possible, contributes, advance } = rules
  const required = new Map(exact.map((g) => [g.target.family, g.min]))
  const candidates = possible.filter(
    (t) => required.has(t.family) || contributes(t) || (showCeiling && elements[t.family]),
  )
  const prior = existing(item)
  const fixed = prior.concat(exact.map((g) => g.target.tier))
  const p = fixed.filter((t) => t.side === 'Prefix').length
  const s = fixed.length - p
  let prefixes = Infinity,
    suffixes = Infinity,
    depth = Infinity
  let max = elemental(item)
  let mandatory = 0,
    best = initial,
    least = initial,
    res = max
  for (const [i, t] of candidates.entries()) {
    if (!required.has(t.family)) continue
    mandatory |= 1 << i
    best = advance(best, t.family, t.max)
    least = advance(least, t.family, required.get(t.family)!)
    res += t.max * (elements[t.family] ?? 0)
  }
  const sets: number[] = []
  function visit(
    start: number,
    mask: number,
    pre: number,
    suf: number,
    high: number[],
    low: number[],
    total: number,
  ) {
    if (pre > sideLimit(item.pool, 'Prefix') || suf > sideLimit(item.pool, 'Suffix')) return
    max = Math.max(max, total)
    if (!high.some(Boolean)) {
      sets.push(mask)
      depth = Math.min(depth, pre + suf - prior.length)
      prefixes = Math.min(prefixes, pre)
      suffixes = Math.min(suffixes, suf)
      if (!showCeiling && !low.some(Boolean)) return
    }
    if (!showCeiling && pre + suf - prior.length >= rules.limit) return
    for (let i = start; i < candidates.length; i++) {
      if (mandatory & (1 << i)) continue
      const t = candidates[i]
      const prefix = t.tier.side === 'Prefix'
      if ((prefix ? pre : suf) >= sideLimit(item.pool, t.tier.side)) continue
      const upper = advance(high, t.family, t.max)
      if (
        !showCeiling &&
        upper === high &&
        !rules.aggregate(t.family) &&
        advance(low, t.family, t.max) === low
      )
        continue
      visit(
        i + 1,
        mask | (1 << i),
        pre + Number(prefix),
        suf + Number(!prefix),
        upper,
        advance(low, t.family, t.min),
        total + t.max * (elements[t.family] ?? 0),
      )
    }
  }
  visit(0, mandatory, p, s, best, least, res)
  return {
    ...rules,
    candidates,
    sets,
    mandatory,
    depth,
    max,
    prefixes: sets.length ? prefixes : p,
    suffixes: sets.length ? suffixes : s,
  }
}

function wishKey(w: Wish) {
  if (!w.members) return w.family + '-' + w.min
  const members = w.members.map(
    (m) => m.family + '=' + (w.family === 'count' ? (m.min ?? '*') : (m.weight ?? 1)),
  )
  return w.family + '-' + w.min + '(' + members.sort().join(',') + ')'
}

export const finalKey = (wishes: Wish[]) => 'sale_final_' + wishes.map(wishKey).sort().join('_')

// Empty groups are saved destinations. They don't affect the target until a modifier is added.
export const hasModifiers = (wish: Wish) => wish.members?.length !== 0

export function resolveMembers(choices: Target[], members: Member[]) {
  return members.flatMap(({ family, ...values }) => {
    const target = choices.find((t) => t.family === family)
    return target ? [{ target, ...values }] : []
  })
}

export function resolveGoals(choices: Target[], wishes: Wish[]): Goal[] {
  return wishes.flatMap(({ family, min, members }) => {
    if (members) {
      const resolved = resolveMembers(choices, members)
      if (!resolved.length || resolved.length !== members.length) return []
      const target: Target = {
        family,
        label: family === 'count' ? 'Count' : 'Weight',
        min: 0,
        max: Infinity,
        tiers: [],
        tier: resolved[0].target.tier,
        group: { type: family, members: resolved },
      }
      return [{ target, min, exact: true }]
    }
    const target = choices.find((t) => t.family === family && t.fixed === undefined)
    return target ? [{ target, min, exact: true }] : []
  })
}

// Keep the original plan intact until the user applies the reviewed tiers.
// A retired filter or a minimum inside a tier must not silently change a quote.
export function tierWishes(choices: Target[], wishes: Wish[]): Wish[] {
  return wishes.flatMap<Wish>((wish) => {
    if (!hasModifiers(wish)) return [wish]
    const [goal] = resolveGoals(choices, [wish])
    if (!goal) return []
    const { target, min } = goal
    if (target.group || target.pseudo) return [wish]
    const tier = targetTier(target, min)
    return tier ? [{ family: target.family, min: tier.low }] : []
  })
}

export function goalLabel({ target, min }: Goal) {
  if (target.group || target.pseudo) return searchGoal({ target, min })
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
