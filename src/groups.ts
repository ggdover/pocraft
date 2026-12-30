import { sideLimit } from './item'
import { eligible, existing, explicitTargets, modifierLabel, type Target } from './engine'
import { bounds, shape, type Item, type Tier } from './item'
import { totalRes, type Goal } from './market'

export const elements: Record<string, number> = {
  FireResistance: 1,
  ColdResistance: 1,
  LightningResistance: 1,
  AllResistances: 3,
}
const life = { IncreasedLife: 1, BaseLocalDefencesAndLife: 1, Strength: 2, AllAttributes: 2 }

// Use only actual, copied rolls, including implicits and runes. Catalog ranges
// without a known roll are not evidence of a contribution.
export function elemental(item: Item) {
  return item.mods.reduce((sum, m) => {
    const hit = /^([+-]?\d+)% to (Fire|Lightning|Cold|all Elemental) Resistances?$/i.exec(m.text)
    return sum + (hit ? +hit[1] * (/^all/i.test(hit[2]) ? 3 : 1) : 0)
  }, 0)
}

export function maximumLife(item: Item) {
  return item.mods.reduce((sum, m) => {
    const flat = /(?:^|\s)\+(\d+) to maximum Life$/i.exec(m.text)
    const strength = /^\+(\d+) to (?:Strength|all Attributes)$/i.exec(m.text)
    return sum + Number(flat?.[1] ?? 0) + 2 * Number(strength?.[1] ?? 0)
  }, 0)
}

// Hybrid defence/life prefixes contribute their second range. They remain
// one affix and aren't offered as standalone single-stat tier choices.
export function rollBounds(tier: Tier) {
  return bounds(
    tier.family === 'BaseLocalDefencesAndLife' ? tier.text.slice(tier.text.lastIndexOf('+')) : tier.text,
  )!
}

function hybridLife(item: Item): Target[] {
  const tiers = eligible(item.pool, existing(item), item.level, false, 0).filter(
    (t) => t.family === 'BaseLocalDefencesAndLife',
  )
  if (!tiers.length) return []
  return [
    {
      family: tiers[0].family,
      tier: tiers[0],
      label: 'Life from hybrid defence',
      tiers: [],
      min: Math.min(...tiers.map((t) => rollBounds(t).low)),
      max: Math.max(...tiers.map((t) => rollBounds(t).high)),
    },
  ]
}

export function plannerTargets(item: Item) {
  const choices = explicitTargets(item)
  if (item.blocked || !item.pool.length) return choices
  for (const { tier, number } of item.mods) {
    if (!tier || number === undefined || shape(tier.text).split('#').length !== 2) continue
    choices.push({
      family: tier.family,
      label: modifierLabel(tier),
      min: number,
      max: number,
      fixed: number,
      tier,
      tiers: [],
    })
  }
  const sources = [...choices, ...hybridLife(item)]
  const add = (
    family: string,
    label: string,
    id: string,
    base: number,
    factors: Record<string, number>,
    description: string,
  ) => {
    const contributors = sources.filter((t) => t.fixed === undefined && factors[t.family])
    if (!contributors.length && !base) return
    let max = base
    for (const side of ['Prefix', 'Suffix']) {
      const slots = sideLimit(item.pool, side) - existing(item).filter((t) => t.side === side).length
      max += contributors
        .filter((t) => t.tier.side === side)
        .map((t) => t.max * factors[t.family])
        .sort((a, b) => b - a)
        .slice(0, slots)
        .reduce((a, b) => a + b, 0)
    }
    choices.push({
      family,
      label,
      min: 1,
      max,
      tier: contributors[0]?.tier ?? item.pool[0],
      tiers: [],
      pseudo: { id, base, factors, description },
    })
  }
  // Some sceptre rolls in the same family affect allies, not the wearer.
  const resistance = { ...elements }
  if (sources.some((t) => t.family === 'AllResistances' && !t.tier.text.startsWith('+')))
    delete resistance.AllResistances
  add(
    'PseudoElementalResistance',
    'Total elemental resistance',
    'pseudo.pseudo_total_elemental_resistance',
    elemental(item),
    resistance,
    'Fire + cold + lightning. All elemental resistances count three times.',
  )
  add(
    'PseudoMaximumLife',
    'Total maximum life',
    'pseudo.pseudo_total_life',
    maximumLife(item),
    life,
    'Flat life + 2 per Strength, including all attributes and hybrid life rolls.',
  )
  return choices
}

// Each weighted sum has one remaining threshold. A count group has one per
// member, so a pseudo member counts only once even if several rolls build it.
type Term = { left: number; factors: Record<string, number>; single?: boolean }
type Rule = { count: number; terms: Term[] }
function term(target: Target, min: number): Term {
  if (target.pseudo)
    return { left: Math.max(min, target.min) - target.pseudo.base, factors: target.pseudo.factors }
  return {
    left: Math.max(min, target.min) - (target.fixed ?? 0),
    factors: { [target.family]: 1 },
    single: true,
  }
}

function rule({ target, min }: Goal, item: Item, choices: Target[]): Rule {
  if (target.alternatives) {
    return {
      count: 1,
      terms: target.alternatives.map((t) =>
        term(choices.find((c) => c.family === t.family)!, bounds(t.text)!.low),
      ),
    }
  }
  if (target.family === totalRes)
    return { count: 1, terms: [{ left: min - elemental(item), factors: elements }] }
  if (!target.group) return { count: 1, terms: [term(target, min)] }
  const { type, members } = target.group
  if (type === 'count')
    return { count: min, terms: members.map((m) => term(m.target, m.min ?? m.target.min)) }
  const total: Term = { left: min, factors: {} }
  for (const { target: t, weight = 1 } of members) {
    total.left -= weight * (t.pseudo?.base ?? t.fixed ?? 0)
    const factors = t.pseudo?.factors ?? { [t.family]: 1 }
    for (const [family, factor] of Object.entries(factors))
      total.factors[family] = (total.factors[family] ?? 0) + factor * weight
  }
  return { count: 1, terms: [total] }
}

export function requirements(item: Item, choices: Target[], goals: Goal[]) {
  const exact = goals.filter(
    ({ target: t }) => !t.group && !t.pseudo && !t.alternatives && t.family !== totalRes,
  )
  const rules = goals.filter((g) => !exact.includes(g)).map((g) => rule(g, item, choices))
  const terms = rules.flatMap((r) => r.terms)
  function settle(left: number[]) {
    let i = 0
    for (const r of rules) {
      const end = i + r.terms.length
      let hits = 0
      for (let j = i; j < end; j++) if (left[j] <= 0) hits++
      if (hits >= r.count) left.fill(0, i, end)
      i = end
    }
    return left
  }
  const initial = settle(terms.map((t) => Math.max(0, +t.left.toFixed(8))))
  const possible = choices.filter(
    (t) => !t.group && !t.pseudo && !t.alternatives && t.fixed === undefined && t.family !== totalRes,
  )
  if (terms.some((t) => t.factors.BaseLocalDefencesAndLife)) possible.push(...hybridLife(item))
  const factors = new Map(possible.map((t) => [t.family, terms.map((x) => x.factors[t.family] ?? 0)]))
  function advance(left: number[], family: string, value: number) {
    const effects = factors.get(family)!
    let next = left
    for (let i = 0; i < effects.length; i++) {
      if (!effects[i] || !left[i]) continue
      const remaining = Math.max(0, Math.round((left[i] - effects[i] * value) * 1e8) / 1e8)
      if (terms[i].single && remaining > 0) continue
      if (next === left) next = left.slice()
      next[i] = remaining
    }
    return next === left ? left : settle(next)
  }
  const contributes = (t: Target) => factors.get(t.family)!.some((n, i) => n && initial[i] > 0)
  const aggregate = (family: string) => factors.get(family)!.some((n, i) => n && !terms[i].single)
  // Each ordinary count hit uses at most one roll. An aggregate can draw
  // on several families, but each family can only occur once on the item.
  let limit = exact.length + possible.filter((t) => contributes(t) && aggregate(t.family)).length
  for (const { count, terms } of rules) {
    const needed = count - terms.filter((t) => t.left <= 0).length
    if (needed > 0) limit += Math.min(needed, terms.filter((t) => t.single).length)
  }
  return { exact, initial, possible, contributes, aggregate, advance, limit }
}
