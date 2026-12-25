import {
  eligible,
  existing,
  paired,
  possible,
  spawnWeight,
  strategies,
  type Method,
  type Roll,
  type Strategy,
  type Target,
} from './engine'
import { bounds, type Tier, type Item } from './item'
import { elements, finalKey, resistanceLimits, resolveGoals } from './finals'
import { totalRes, type Goal } from './market'
import { route, type Route, type Step, type Wish } from './routes'

type Pool = { tiers: Tier[]; weight: number; estimated: boolean }
type Edge = { tier: Tier; low: number; high: number; step: number; probability: number; next?: Node }
type Node = { pool: Pool; edges: Edge[]; reach: number[]; estimated: boolean }

// A step after the first can have different pools and roll thresholds depending
// on earlier hits. Show the true conditional mix only when the inspector opens.
function inspect(root: Node, depth: number): Roll[] {
  let frontier = new Map([[root, 1]])
  for (let i = 0; i < depth; i++) {
    const next = new Map<Node, number>()
    for (const [node, mass] of frontier)
      for (const edge of node.edges)
        if (edge.next) next.set(edge.next, (next.get(edge.next) ?? 0) + mass * edge.probability)
    frontier = next
  }
  const total = [...frontier.values()].reduce((a, b) => a + b, 0)
  const mix = new Map<Tier, Roll>()
  for (const [node, mass] of frontier) {
    for (const tier of node.pool.tiers) {
      let r = mix.get(tier)
      if (!r) mix.set(tier, (r = { tier, chance: 0, hit: 0 }))
      r.chance += ((mass / total) * spawnWeight(tier)) / node.pool.weight
    }
    for (const edge of node.edges) {
      const row = mix.get(edge.tier)!
      row.minimum = Math.min(row.minimum ?? Infinity, edge.low)
      row.hit += (mass / total) * edge.probability
    }
  }
  return [...mix.values()].map((r) => ({ ...r, hit: Math.min(1, r.hit / r.chance) }))
}

// A complete path is sampled in proportion to its probability AND the
// probability of completing its remaining steps. It can never miss the sum.
function preview(root: Node, random: () => number, initial: boolean) {
  const values: { tier: Tier; value: number }[] = []
  let node: Node | undefined = root
  while (node) {
    let edge: Edge = node.edges[0]
    if (initial) {
      for (const candidate of node.edges) if (candidate.low < edge.low) edge = candidate
    } else {
      let x = random() * node.reach.at(-1)!
      for (const candidate of node.edges) {
        edge = candidate
        x -= edge.probability * (edge.next?.reach.at(-1) ?? 1)
        if (x <= 0) break
      }
    }
    const count = Math.round((edge.high - edge.low) / edge.step) + 1
    values.push({ tier: edge.tier, value: +(edge.low + Math.floor(random() * count) * edge.step).toFixed(3) })
    node = edge.next
  }
  return values
}

function methodKey(m: Method) {
  return (m.omen ? m.omen.code + '/' : '') + m.code
}
type Result = { rows: Route[]; missing: boolean; reason?: string; depth?: number }

export function solve(
  item: Item,
  choices: Target[],
  wishes: Wish[],
  approximate = false,
  exampleOnly = false,
): Result {
  const empty = (reason: string): Result => ({ rows: [], missing: false, reason })
  if (item.blocked) return empty(item.blocked)
  const goals = resolveGoals(choices, wishes)
  if (!goals.length || goals.length !== wishes.length)
    return empty('Choose an additional modifier or raise the resistance minimum.')
  const { base, max, slots } = resistanceLimits(item, choices)
  const total = goals.find((g) => g.target.family === totalRes)
  if (total && total.min > max)
    return empty(
      'Up to ' +
        max +
        '% elemental resistance with regular affixes. The base has ' +
        base +
        '% and ' +
        slots +
        ' open suffix ' +
        (slots === 1 ? 'slot' : 'slots') +
        ' can add at most ' +
        (max - base) +
        '%.',
    )
  for (const { target: t, min } of goals)
    if (!Number.isFinite(min) || min > t.max || min < t.min)
      return empty(t.label + ' ranges from ' + t.min + ' to ' + t.max + ' on this base.')
  const key = finalKey(wishes)
  const [first] = goals
  // Keep the full tier inspector (including floor comparisons) and optional
  // single-miss retries where the requested minimum is a tier boundary.
  if (
    goals.length === 1 &&
    (first.target.alternatives || first.target.tiers.some((t) => t.low === first.min))
  ) {
    const run = (retry: boolean) => strategies(item, first.target.family, first.min, retry, approximate, true)
    const single = run(false),
      again = run(true)
    const rows: Route[] = [...single.plans, ...again.plans.filter((m) => m.follow)].map((method) => ({
      ...route([{ ...first, method }], false),
      goals,
      saleKey: key,
    }))
    if (!first.target.alternatives) return { rows, missing: single.missing || again.missing, depth: 1 }
    // T1 groups may also be hit by fixed essences, handled by the solver below.
    const extra = multi(item, choices, goals, key, approximate)
    return {
      rows: [...rows, ...extra.rows.filter((r) => r.steps[0].method.fixed)],
      missing: single.missing || again.missing,
      depth: 1,
    }
  }
  return multi(item, choices, goals, key, approximate, exampleOnly)
}

function multi(
  item: Item,
  choices: Target[],
  goals: Goal[],
  saleKey: string,
  approximate: boolean,
  exampleOnly = false,
): Result {
  const sum = goals.find((g) => g.target.family === totalRes)
  const need = sum ? sum.min - resistanceLimits(item, choices).base : 0
  const exact = goals.filter((g) => g !== sum && !g.target.alternatives)
  const groups = goals.flatMap((g) => (g.target.alternatives ? [g.target.alternatives] : []))
  const candidates = choices.filter(
    (t) =>
      !t.alternatives &&
      t.family !== totalRes &&
      ((need > 0 && elements[t.family]) ||
        exact.some((g) => g.target === t) ||
        groups.some((group) => group.some((tier) => tier.family === t.family))),
  )
  const bit = (family: string) => {
    const i = candidates.findIndex((t) => t.family === family)
    return i < 0 ? 0 : 1 << i
  }
  const groupMask = (t: Tier) => groups.reduce((b, g, i) => (g.includes(t) ? b | (1 << i) : b), 0)
  const required = exact.reduce((b, g) => b | bit(g.target.family), 0)
  const allGroups = (1 << groups.length) - 1
  const initial = existing(item)
  if (initial.length + exact.length > 6)
    return { rows: [], missing: false, reason: 'These modifiers need more than six affix slots.' }
  const available = eligible(item.pool, initial, item.level, false, 0)
  const options = new Map<
    Tier,
    { low: number; high: number; step: number; factor: number; family: number; group: number }
  >()
  for (const t of available) {
    const family = bit(t.family)
    if (!family) continue
    const { low, high, step } = bounds(t.text)!
    const threshold = exact.find((g) => g.target.family === t.family)?.min ?? low
    if (high < threshold) continue
    const group = groupMask(t)
    const factor = need > 0 ? elements[t.family] || 0 : 0
    if (!factor && !group && !(required & family)) continue
    options.set(t, {
      low: +(low + Math.max(0, Math.ceil((threshold - low) / step - 1e-8)) * step).toFixed(3),
      high,
      step,
      factor,
      family,
      group,
    })
  }
  const byFamily = candidates.map((t) =>
    [...options].filter(([tier]) => tier.family === t.family).map(([, v]) => v),
  )
  const prior = new Map<number, Tier[]>()
  function existingAt(mask: number) {
    if (!prior.has(mask))
      prior.set(mask, initial.concat(candidates.flatMap((t, i) => (mask & (1 << i) ? [t.tier] : []))))
    return prior.get(mask)!
  }
  // Find the smallest sufficient sets of distinct, legal affixes. This
  // prevents counting a padding modifier as another successful craft.
  let depth = 7
  const sets: number[] = []
  for (let mask = 1; mask < 1 << candidates.length; mask++) {
    if ((mask & required) !== required) continue
    const filled = existingAt(mask),
      n = filled.length - initial.length
    if (n > depth || filled.length > 6) continue
    const prefixes = filled.filter((t) => t.side === 'Prefix').length
    if (prefixes > 3 || filled.length - prefixes > 3) continue
    let best = 0,
      groups = 0,
      valid = true
    for (const [i, opts] of byFamily.entries())
      if (mask & (1 << i)) {
        if (!opts.length) valid = false
        best += Math.max(...opts.map((t) => t.high * t.factor))
        for (const t of opts) groups |= t.group
      }
    if (!valid || best < need || groups !== allGroups) continue
    if (n < depth) {
      sets.length = 0
      depth = n
    }
    sets.push(mask)
  }
  if (!sets.length)
    return {
      rows: [],
      missing: false,
      reason:
        'These modifiers cannot fit together. Check the three prefix and three suffix slots, item level and existing modifiers.',
    }
  const masks = new Set<number>()
  for (const set of sets) for (let part = set; part; part = (part - 1) & set) masks.add(part)
  const pools = new Map<string, Pool>()
  function rollPool(mask: number, m: Method) {
    const key = mask + ':' + methodKey(m)
    let p = pools.get(key)
    if (!p) {
      const pool = eligible(item.pool, existingAt(mask), item.level, m.result === 'Magic', m.floor)
      const tiers = m.fixed
        ? pool.filter((t) => t === m.fixed)
        : m.restrict
          ? pool.filter((t) => t.side === m.restrict)
          : pool
      p = {
        tiers,
        weight: tiers.reduce((s, t) => s + spawnWeight(t), 0),
        estimated: !m.fixed && tiers.some((t) => t.weight <= 1),
      }
      pools.set(key, p)
    }
    return p
  }

  // Cache a continuation by occupied families, outstanding group hits and
  // resistance shortfall. No simulated trials or independent-marginal guesses.
  const memo = new Map<string, Node | null>()
  function solveTail(seq: Method[], mask: number, left: number, hits: number): Node | null {
    const id = seq.map(methodKey).join('/') + ':' + mask + ',' + left + ',' + hits
    if (memo.has(id)) return memo.get(id)!
    const [m, ...tail] = seq
    const pool = rollPool(mask, m)
    const reach = seq.map(() => 0),
      edges: Edge[] = []
    let estimated = pool.estimated

    for (const tier of pool.tiers) {
      const opt = options.get(tier)
      if (!opt) continue
      const { low, high, step, factor, family, group } = opt
      const nextMask = mask | family
      if (!masks.has(nextMask)) continue
      const all = bounds(tier.text)!
      const count = 1 + Math.round((all.high - all.low) / step)
      const mass = spawnWeight(tier) / pool.weight / count
      // Only a resistance contribution can change what must happen later.
      // Keep other ranges as a single interval, even for large life rolls.
      const split = !!factor && left > 0
      const start = !tail.length && factor ? Math.max(low, Math.ceil(left / factor)) : low
      for (let v = start; v <= high; v++) {
        const end = split && tail.length && v * factor < left ? v : high
        const short = Math.max(0, left - v * factor)
        const found = hits | group
        const next = tail.length ? solveTail(tail, nextMask, short, found) : undefined
        if (tail.length ? !!next : !short && found === allGroups) {
          const probability = mass * (Math.round((end - v) / step) + 1)
          edges.push({ tier, low: v, high: end, step, probability, next: next ?? undefined })
          reach[0] += probability
          if (next) {
            estimated ||= next.estimated
            next.reach.forEach((p, i) => {
              reach[i + 1] += probability * p
            })
          }
        }
        if (end === high) break
      }
    }

    const node = edges.length ? { pool, edges, reach, estimated } : null
    memo.set(id, node)
    return node
  }
  let missing = false
  const rows: Route[] = []
  const selectable = candidates.filter((_, i) => masks.has(1 << i))
  const cache = new Map<string, Method[]>()
  function methods(rarity: Item['rarity'], count: number) {
    const key = rarity + count
    if (!cache.has(key)) {
      const all = selectable.flatMap((t) => possible({ ...item, rarity }, t.family, count))
      const distinct = [...new Map(all.map((m) => [m.code, m])).values()]
      const sides = new Set(selectable.map((t) => t.tier.side))
      cache.set(
        key,
        distinct.flatMap((m) => [m, ...[...sides].flatMap((side) => paired(m, side))]),
      )
    }
    return cache.get(key)!
  }
  function search(seq: Method[]) {
    if (exampleOnly && rows.length) return
    if (seq.length < depth) {
      const rarity = seq.at(-1)?.result ?? item.rarity
      for (const m of methods(rarity, initial.length + seq.length)) {
        // On very long plans keep one Exalted Orb variant throughout.
        if (
          depth > 3 &&
          rarity === 'Rare' &&
          seq.at(-1)?.code.startsWith('CurrencyAddModToRare') &&
          methodKey(m) !== methodKey(seq.at(-1)!)
        )
          continue
        search([...seq, m])
      }
      return
    }
    const root = solveTail(seq, 0, need, 0)
    if (!root) return
    if (root.estimated && !approximate) {
      missing = true
      return
    }
    const steps: Step[] = seq.map((m, i) => {
      const success = Math.min(1, root.reach[i] / (i ? root.reach[i - 1] : 1))
      let pool: Roll[] | undefined
      const conditional = () => (pool ??= inspect(root, i))
      const method: Strategy = {
        ...m,
        success,
        rolls: [],
        second: 0,
        placeholder: root.estimated,
        conditional,
      }
      const instruction = () => {
        const rolls = conditional().filter((r) => r.hit > 0)
        const labels = [...new Set(rolls.map((r) => r.tier.family))].map((f) => {
          const t = candidates.find((c) => c.family === f)!
          const min = Math.min(...rolls.filter((r) => r.tier.family === f).map((r) => r.minimum!))
          if (i > 0 && sum && elements[f] && rolls.some((r) => r.tier.family === f && r.hit < 1 - 1e-10))
            return t.label
          return t.label + ' ≥ ' + min + (t.tier.text.includes('%') ? '%' : '')
        })
        return (
          labels.join(' / ') +
          (i > 0 && sum && rolls.some((r) => elements[r.tier.family])
            ? ' · ' +
              (i === depth - 1 ? 'reach ' + sum.min + '% total' : 'keep ' + sum.min + '% within reach')
            : '')
        )
      }
      return { ...goals[0], method, instruction }
    })
    const materials = seq.flatMap((m) => (m.omen ? [m.omen, m] : [m]))
    const id = seq.map(methodKey).join('/') + '-' + saleKey
    rows.push({
      id,
      steps,
      goals,
      materials,
      rarity: seq.at(-1)!.result,
      success: steps.reduce((n, s) => n * s.method.success, 1),
      saleKey,
      missKey: 'miss',
      preview: (random, initial) => preview(root, random, initial),
    })
  }
  search([])
  return { rows, missing, depth }
}
