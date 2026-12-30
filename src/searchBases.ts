import {
  annotate,
  bounds,
  magicOnly,
  parseItem,
  rankOf,
  realize,
  shape,
  sideLimit,
  type Item,
  type Mod,
  type Tier,
} from './item'
import { modifierLabel, type Target } from './engine'
import { plannerTargets, requirements, rollBounds } from './groups'
import { hasModifiers, resolveGoals } from './finals'
import type { Wish } from './routes'

export type Start = {
  key: string
  item: Item
  title: string
  source: 'current' | 'owned' | 'generated'
  board?: number
}
export type SearchTarget = {
  family: string
  side: string
  label: string
  min: number
  tier: Tier
  spare?: boolean
}
export const canSearch = (i: Item) => !i.blocked || i.blocked.includes('modifier slots are filled')
export const protectedMod = (m: Mod) => /fractured|bloodforged/i.test(m.origin ?? '')
export const isVeiled = (m: Mod) => /desecrated/i.test(m.origin ?? '')

// Rebuild the base so no explicit armour, quality, sockets or item flags leak into
// a hypothetical purchase. Keep the copied intrinsic rolls for pseudo stats.
export function cleanBase(item: Item): Item {
  const clean = parseItem('Rarity: Normal\n' + item.base + '\nItem Level: ' + item.level)
  const implicit = item.mods.filter((m) => m.side === 'Implicit')
  if (implicit.length) {
    clean.mods = implicit
    clean.baseImplicit = []
  }
  return clean
}
export function defaultGoals(current: Item, choices: Target[], wished: Wish[]) {
  const locked: Wish[] = []
  for (const m of current.mods) {
    const t = choices.find((c) => c.family === m.tier?.family && c.tiers.length)
    const tier =
      t?.tiers.find((t) => t.rank === m.rank) ??
      t?.tiers.find((t) => t.low <= m.number! && t.high >= m.number!)
    if (t && tier && !wished.some((w) => w.family === t.family))
      locked.push({ family: t.family, min: tier.low })
  }
  return [...locked, ...wished]
}

export function asMod(item: Item, tier: Tier, min?: number, origin?: string): Mod {
  const r = tier.family === 'BaseLocalDefencesAndLife' ? rollBounds(tier) : bounds(tier.text)
  const fraction =
    r && r.low < r.high && min !== undefined ? Math.min(1, Math.max(0, (min - r.low) / (r.high - r.low))) : 0
  const text = realize(tier.text, fraction)
  return {
    tier,
    text,
    display: annotate(text, tier.text),
    side: tier.side,
    number: bounds(text)?.low,
    rank: rankOf(tier, item.pool),
    affix: tier.name,
    origin,
  }
}
export const labelOf = (t: SearchTarget) =>
  t.spare
    ? 'Spare ' + modifierLabel(t.tier).toLowerCase()
    : t.label + ' ' + t.min + (t.tier.text.includes('%') ? '%' : '') + '+'
export const modLabel = (m: Mod) =>
  (protectedMod(m) ? 'Fractured ' : isVeiled(m) ? 'Desecrated ' : '') + m.text
export function matchesTarget(m: Mod, t: SearchTarget) {
  if (m.tier?.family !== t.family || m.side !== t.side) return false
  if (t.spare) return true
  const value = t.family === 'BaseLocalDefencesAndLife' ? +m.text.split('+').at(-1)!.split(' ')[0] : m.number
  return (
    value !== undefined &&
    value >= t.min &&
    (shape(m.tier.text) === shape(t.tier.text) || t.family === 'BaseLocalDefencesAndLife')
  )
}

// Static selections are tier thresholds. Count and sum requirements are rechecked
// on every state, including pasted affixes. A planned contributor must meet its
// displayed minimum even if a different split of that sum would also work.
export function destination(base: Item, wishes: Wish[]) {
  const choices = plannerTargets(base)
  const active = wishes.filter(hasModifiers)
  const goals = resolveGoals(choices, active)
  const rules = requirements(base, choices, goals)
  const exact = new Map(rules.exact.map((g) => [g.target.family, g.min]))
  const candidates = rules.possible.filter((t) => exact.has(t.family) || rules.contributes(t))
  const targets: SearchTarget[] = []
  for (const c of candidates) {
    const memberMins = goals.flatMap((g) =>
      g.target.group?.type === 'count'
        ? g.target.group.members.filter((m) => m.target === c).map((m) => m.min ?? c.min)
        : [],
    )
    const min = Math.max(
      exact.get(c.family) ?? c.min,
      memberMins.length && !exact.has(c.family) ? Math.min(...memberMins) : 0,
    )
    const levels = base.pool.filter(
      (t) => t.family === c.family && t.level <= base.level && rollBounds(t).high >= min,
    )
    if (!levels.length) continue
    // For sums use a sufficient contribution and lower it as earlier hits settle
    // the total. Group members need not all be present.
    const tier = levels.sort((a, b) => a.level - b.level)[0]
    targets.push({ family: c.family, side: tier.side, label: c.label, min, tier })
  }
  function left(mods: Mod[]) {
    let remaining = rules.initial
    for (const m of mods) {
      if (!m.tier) continue
      const t = targets.find((t) => t.family === m.tier!.family)
      if (!t || !matchesTarget(m, { ...t, min: -Infinity })) continue
      const value =
        t.family === 'BaseLocalDefencesAndLife' ? parseFloat(m.text.split('+').at(-1)!) : m.number!
      remaining = rules.advance(remaining, t.family, value)
    }
    return remaining
  }
  function next(t: SearchTarget, mods: Mod[], remaining = left(mods)) {
    if (t.spare || !remaining.some(Boolean)) return t
    const c = candidates.find((c) => c.family === t.family)!
    const best = rules.advance(remaining, t.family, c.max)
    const smallest = rules.advance(remaining, t.family, t.min)
    if (best.every((n, i) => n === smallest[i])) return t
    const r = rollBounds(c.tier)
    let low = 0,
      high = Math.ceil((c.max - t.min) / r.step)
    while (low < high) {
      const mid = (low + high) >> 1
      const hits = rules.advance(remaining, t.family, t.min + mid * r.step)
      if (hits.every((n, i) => n === best[i])) high = mid
      else low = mid + 1
    }
    const min = +(t.min + low * r.step).toFixed(4)
    const tier = base.pool
      .filter((v) => v.family === t.family && v.level <= base.level && rollBounds(v).high >= min)
      .sort((a, b) => a.level - b.level)[0]
    return tier ? { ...t, min, tier } : t
  }
  function pending(mods: Mod[]) {
    const remaining = left(mods)
    return targets
      .filter(
        (t) =>
          !mods.some((m) => matchesTarget(m, t)) &&
          (exact.has(t.family) ||
            rules.advance(remaining, t.family, candidates.find((c) => c.family === t.family)!.max) !==
              remaining),
      )
      .map((t) => next(t, mods, remaining))
  }
  function complete(mods: Mod[]) {
    return (
      targets.every((t) => !exact.has(t.family) || mods.some((m) => matchesTarget(m, t))) &&
      !left(mods).some(Boolean)
    )
  }
  const error = !active.length
    ? 'Choose a final modifier on the right.'
    : goals.length !== active.length ||
        targets.length < exact.size ||
        goals.some(
          ({ min, target }) =>
            !Number.isFinite(min) ||
            min <= 0 ||
            min > target.max ||
            (target.group?.type === 'count' &&
              (!Number.isInteger(min) || min > target.group.members.length)) ||
            target.group?.members.some((m) => (m.weight ?? 1) <= 0 || (m.min ?? 0) < 0),
        )
      ? 'Check the modifier minimums and group members on the right.'
      : ''
  return { targets, goals, pending, complete, error, next, grouped: goals.length !== exact.size }
}
export type Destination = ReturnType<typeof destination>
export function startOptions(
  current: Item,
  base: Item,
  goal: Destination,
  compare: boolean,
  fractured: boolean,
  others: { item: Item; board: number }[] = [],
): Start[] {
  const starts: Start[] = [{ key: 'base', item: current, title: 'Selected item', source: 'current' }]
  if (!compare || goal.error) return starts
  for (const { item, board } of others)
    if (canSearch(item) && item.base === base.base && item.raw !== current.raw)
      starts.push({
        item,
        board,
        key: 'owned_' + board,
        title: 'Saved base ' + (board + 1) + ' · iLvl ' + item.level,
        source: 'owned',
      })
  const prefix = sideLimit(base.pool, 'Prefix'),
    suffix = sideLimit(base.pool, 'Suffix')
  function visit(index: number, subset: SearchTarget[], p: number, s: number) {
    const variants: Item['rarity'][] = []
    if (!subset.length) variants.push('Normal')
    else {
      if (p <= 1 && s <= 1) variants.push('Magic')
      if (!magicOnly(base.kind)) variants.push('Rare')
    }
    for (const rarity of variants) {
      for (let lock = -1; lock < (fractured && rarity === 'Rare' ? subset.length : 0); lock++) {
        const mods = subset.map((t, i) => asMod(base, t.tier, t.min, i === lock ? 'Fractured' : undefined))
        // Never reuse a quote from a different rarity, threshold or fracture.
        const key =
          'start_' +
          rarity +
          '_' +
          subset
            .map((t, i) => t.family + '=' + t.min + (i === lock ? '!' : ''))
            .sort()
            .join('_')
        const item = {
          ...base,
          rarity,
          mods: [...base.mods, ...mods],
          flags: lock < 0 ? [] : ['Fractured Item'],
        }
        const title = subset.length
          ? subset.map((t, i) => (lock === i ? 'Fractured ' : '') + labelOf(t)).join(' · ')
          : 'White base · no explicit modifiers'
        starts.push({ item, key, title, source: 'generated' })
      }
    }
    for (let i = index; i < goal.targets.length; i++) {
      const t = goal.next(
        goal.targets[i],
        subset.map((x) => asMod(base, x.tier, x.min)),
      )
      const pre = p + Number(t.side === 'Prefix'),
        suf = s + Number(t.side === 'Suffix')
      if (pre <= prefix && suf <= suffix) visit(i + 1, subset.concat(t), pre, suf)
    }
  }
  visit(0, [], 0, 0)
  return starts
}
