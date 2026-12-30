import { eligible, existing, paired, possible, spawnWeight, type Method, type Target } from './engine'
import { magicOnly, sideLimit, type Item, type Tier } from './item'
import { requirements, rollBounds } from './groups'
import { searchGoal, type Goal } from './market'
import type { Route } from './routes'
import names from './data/exchangeNames.json'

type Draw = { tier: Tier; value?: number }
type Option = { tier: Tier; mass: number; low?: number; step?: number; count?: number }
type State = { used: Set<string>; prefix: number; left: number[]; required: number }
type Branch = { option: Option; next: State; probability: number }

// An orb pays for every draw, even when the first affix misses. Draws block
// the whole family, including its non-qualifying tiers, until the orb finishes.
function evaluate(
  item: Item,
  choices: Target[],
  goals: Goal[],
  pool: Tier[],
  draws: number,
  only?: Tier[],
  weight = spawnWeight,
  workLimit = 1500000,
) {
  const rules = requirements(item, choices, goals)
  const minima = new Map(rules.exact.map((g) => [g.target.family, g.min]))
  if (only) minima.set(only[0].family, 0)
  const relevant = new Set(rules.possible.filter(rules.contributes).map((t) => t.family))
  const weights = new Map<string, number>()
  const options: Option[] = []
  for (const tier of pool) {
    const mass = weight(tier)
    const key = tier.family
    weights.set(key, (weights.get(key) ?? 0) + mass)
    if (only && key === only[0].family) {
      if (only.includes(tier)) options.push({ tier, mass })
      continue
    }
    if (!minima.has(key) && !relevant.has(key)) {
      options.push({ tier, mass })
      continue
    }
    const { low, high, step } = rollBounds(tier)
    const size = Math.round((high - low) / step) + 1
    const skip = Math.max(0, Math.ceil(((minima.get(key) ?? low) - low) / step - 1e-8))
    // A lower roll permanently blocks a required family.
    if (skip >= size) continue
    if (relevant.has(key)) {
      for (let j = skip; j < size; j++)
        options.push({ tier, mass: mass / size, low: +(low + j * step).toFixed(4) })
    } else
      options.push({
        tier,
        mass: (mass * (size - skip)) / size,
        low: +(low + skip * step).toFixed(4),
        step,
        count: size - skip,
      })
  }
  const prior = existing(item)
  const root: State = {
    used: new Set(),
    prefix: prior.filter((t) => t.side === 'Prefix').length,
    left: rules.initial,
    required: minima.size,
  }
  const cache = new Map<string, number>()
  const exhausted = Symbol()
  // Non-target families with identical total weight and side are
  // interchangeable for the remaining probability, but not for the preview.
  const groups = new Map(
    pool.map((t) => [
      t.family,
      relevant.has(t.family) || minima.has(t.family) ? t.family : t.side + weights.get(t.family),
    ]),
  )
  let work = 0
  function branches(s: State, preview = false): Branch[] {
    const suffix = prior.length + s.used.size - s.prefix
    const legal = (t: Tier) =>
      !s.used.has(t.family) && (t.side === 'Prefix' ? s.prefix : suffix) < sideLimit(item.pool, t.side)
    let total = 0
    for (const t of pool) if (legal(t)) total += weight(t)
    const edges: Branch[] = []
    for (const option of options) {
      const { tier, mass, low } = option
      if (!legal(tier)) continue
      const f = tier.family
      const next = {
        used: new Set(s.used).add(f),
        prefix: s.prefix + Number(tier.side === 'Prefix'),
        required: s.required - Number(minima.has(f)),
        left: relevant.has(f) ? rules.advance(s.left, f, low!) : s.left,
      }
      const p = probability(next)
      if (p > 0) edges.push({ option, next, probability: (mass / total) * p })
    }
    if (!preview && (work += options.length) > workLimit) throw exhausted
    return edges
  }
  function probability(s: State): number {
    const remaining = draws - s.used.size
    if (!s.required && !s.left.some(Boolean)) return 1
    if (!remaining || s.required > remaining) return 0
    const id =
      [...s.used]
        .map((f) => groups.get(f))
        .sort()
        .join('/') +
      '|' +
      s.left.join(',')
    const cached = cache.get(id)
    if (cached !== undefined) return cached
    const p = Math.min(
      1,
      branches(s).reduce((sum, b) => sum + b.probability, 0),
    )
    cache.set(id, p)
    return p
  }
  function preview(random: () => number) {
    let state = root
    const result: Draw[] = []
    while (result.length < draws) {
      const options = branches(state, true)
      let cursor = random() * probability(state)
      const branch = options.find((b) => (cursor -= b.probability) <= 0) ?? options.at(-1)!
      const { tier, low, step, count } = branch.option
      result.push({
        tier,
        value:
          low === undefined
            ? undefined
            : +(low + (step ?? 0) * Math.floor(random() * (count ?? 1))).toFixed(4),
      })
      state = branch.next
    }
    return result
  }
  try {
    return { success: probability(root), preview }
  } catch (err) {
    if (err !== exhausted) throw err
  }
}

export function multipleDraws(
  item: Item,
  choices: Target[],
  goals: Goal[],
  saleKey: string,
  approximate: boolean,
  workLimit?: number,
) {
  const rows: Route[] = []
  let missing = false,
    limited = false
  const prior = existing(item)
  const materials: Method[] = []
  if (!magicOnly(item.kind) && item.rarity === 'Normal')
    materials.push({
      code: 'CurrencyUpgradeToRare',
      label: names.CurrencyUpgradeToRare,
      floor: 0,
      result: 'Rare',
      draws: 4,
    })
  if (
    item.rarity === 'Rare' &&
    prior.length + 2 <= sideLimit(item.pool, 'Prefix') + sideLimit(item.pool, 'Suffix')
  ) {
    const omen: Method = {
      code: 'OmenOnExaltAddTwoMods',
      label: names.OmenOnExaltAddTwoMods,
      floor: 0,
      result: 'Rare',
    }
    for (const m of possible(item, '')) {
      materials.push({ ...m, omen, draws: 2 })
      for (const side of ['Prefix', 'Suffix']) {
        if (prior.filter((t) => t.side === side).length + 2 > sideLimit(item.pool, side)) continue
        for (const restricted of paired(m, side)) materials.push({ ...restricted, extraOmen: omen, draws: 2 })
      }
    }
  }
  for (const m of materials) {
    const pool = eligible(item.pool, prior, item.level, false, m.floor).filter(
      (t) => !m.restrict || t.side === m.restrict,
    )
    if (!pool.length) continue
    const slots = ['Prefix', 'Suffix'].reduce(
      (sum, side) =>
        sum +
        Math.min(
          sideLimit(item.pool, side) - prior.filter((t) => t.side === side).length,
          new Set(pool.filter((t) => t.side === side).map((t) => t.family)).size,
        ),
      0,
    )
    if (slots < m.draws!) continue
    const placeholder = pool.some((t) => t.weight <= 1)
    if (placeholder && !approximate) {
      missing = true
      continue
    }
    const result = evaluate(item, choices, goals, pool, m.draws!, undefined, spawnWeight, workLimit)
    if (!result) {
      limited = true
      continue
    }
    const { success, preview } = result
    if (!success) continue
    const method = { ...m, success, placeholder, rolls: [], second: 0 }
    const instruction = () => m.draws + ' modifiers · ' + goals.map(searchGoal).join(' · ')
    rows.push({
      id: (m.extraOmen?.code ?? '') + '/' + (m.omen?.code ?? '') + '/' + m.code + '-' + saleKey,
      steps: [{ ...goals[0], method, instruction }],
      goals,
      materials: m.extraOmen ? [m.extraOmen, m.omen!, m] : m.omen ? [m.omen, m] : [m],
      rarity: 'Rare',
      success,
      saleKey,
      missKey: 'miss',
      preview,
    })
  }
  return { rows, missing, limited }
}

export function rollTier(
  item: Item,
  pool: Tier[],
  hits: Tier[],
  draws: number,
  weight = spawnWeight,
  approximate = false,
) {
  if (
    !hits.length ||
    (!approximate && pool.some((t) => t.weight <= 1)) ||
    hits.some((t) => !pool.includes(t) || t.family !== hits[0].family)
  )
    return null
  const sum = (rows: Tier[]) => rows.reduce((n, t) => n + weight(t), 0)
  if (draws === 1) return sum(hits) / sum(pool)
  return evaluate(item, [], [], pool, draws, hits, weight)?.success ?? null
}

export function alchemyTier(item: Item, tier: Tier, hits = [tier], approximate = false) {
  const cleared = { ...item, mods: item.mods.filter((m) => !m.tier) }
  const pool = eligible(item.pool, [], item.level, false, 0)
  return rollTier(cleared, pool, hits, 4, spawnWeight, approximate)
}
