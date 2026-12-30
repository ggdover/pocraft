import type { Pick } from './catalog'
import { expectedCost, specialCost } from './currencies'
import type { Method, PriceMap } from './engine'
import { rankOf, shape, type Item, type Tier } from './item'
import { catalysing, putrefaction, supplies, echoes } from './omens'
import { accepts, missingWeights, outcomeOdds, removals, specialResults, type Special } from './special'

export type Alternative = {
  pick: Pick
  materials: Method[]
  loss: string
  probability: number | null
  partial: boolean
  missing: boolean
}

export function combinations(item: Item, action: Special, code: string) {
  const groups: string[][] = [[]]
  for (const omen of action.omens) {
    for (const stack of groups.slice()) {
      const choice = [...stack, omen.code]
      if (accepts(item, action, code, choice)) groups.push(choice)
    }
  }
  return groups
}

// Each row must satisfy the *same* tier goal. Replacements also require
// losing the named affix, so that each row has a well-defined outcome and
// can be priced separately from preserving all existing rolls.
export function compareMethods(
  item: Item,
  list: Special[],
  target: Tier,
  orBetter: boolean,
  approximate = false,
) {
  const rank = rankOf(target, item.pool)
  const hits = new Set(
    item.pool.filter(
      (t) =>
        t === target ||
        (orBetter &&
          rank &&
          t.family === target.family &&
          t.side === target.side &&
          shape(t.text) === shape(target.text) &&
          (rankOf(t, item.pool) ?? Infinity) <= rank),
    ),
  )
  const rows: Alternative[] = []
  for (const action of list) {
    if (
      action.previewOnly ||
      ['Annulment', 'Fracture', 'Sacrifice', 'Corruption', 'Bloodmark'].includes(action.kind)
    )
      continue
    for (const orb of action.materials) {
      const code = orb.code
      for (const stack of combinations(item, action, code)) {
        if (stack.includes(putrefaction)) continue
        const options = removals(item, action, code, stack)
        const losses = action.remove.length ? options : [undefined]
        losses.forEach((removed, remove) => {
          const outcomes = specialResults(item, action, code, removed, stack)
          const match = outcomes.reduce((best, m, i) => {
            if (!m.tier || !hits.has(m.tier)) return best
            return best === -1 || (m.rank ?? 0) > (outcomes[best].rank ?? 0) ? i : best
          }, -1)
          if (match < 0) return
          const added = outcomes[match]
          const probability = outcomeOdds(item, action, code, removed, added, stack, {
            orBetter,
            approximate,
          })
          const loss = removed
            ? (action.random ? 'Lose ' : 'Replace ') + removed.text
            : action.kind === 'Alchemy' && item.rarity === 'Magic'
              ? 'Reroll all explicit modifiers'
              : ''
          rows.push({
            pick: { craft: action.kind, code, stack, remove, target: match, orBetter },
            materials: supplies(orb, stack),
            probability,
            missing: missingWeights(action, outcomes),
            partial: stack.includes(catalysing) || stack.includes(echoes),
            loss,
          })
        })
      }
    }
  }
  return rows
}

export function pricedMethods(rows: Alternative[], prices: PriceMap, start: number | null) {
  return rows
    .map((row) => {
      const cost = row.partial ? null : specialCost(row.materials, prices)
      const average = expectedCost(start, cost, row.probability)
      return { ...row, cost, average, rank: expectedCost(start ?? 0, cost, row.probability) }
    })
    .sort(
      (a, b) =>
        (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
        (b.probability ?? 0) - (a.probability ?? 0) ||
        a.materials.length - b.materials.length,
    )
}
