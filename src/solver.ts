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
import type { Tier, Item } from './item'
import { material } from './currencies'
import { multipleDraws } from './draws'
import { rollBounds } from './groups'
import { affixSets, finalKey, hasModifiers, resistanceLimits, resolveGoals } from './finals'
import { totalRes, type Goal } from './market'
import { route, type Route, type Step, type Wish } from './routes'

type Pool = { uniform?: boolean; tiers: Tier[]; weight: number; estimated: boolean }
type Edge = { tier: Tier; low: number; high: number; step: number; probability: number; next?: Node }
type Node = {
  pool: Pool
  edges: Edge[]
  reach: number[]
  finish: number[]
  success: number
  estimated: boolean
}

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
      r.chance += ((mass / total) * (node.pool.uniform ? 1 : spawnWeight(tier))) / node.pool.weight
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
      let x = random() * node.success
      for (const candidate of node.edges) {
        edge = candidate
        x -= edge.probability * (edge.next?.success ?? 1)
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
type Result = { rows: Route[]; missing: boolean; reason?: string; depth?: number; limited?: boolean }

export function solve(item: Item, choices: Target[], selections: Wish[], approximate = false): Result {
  const empty = (reason: string): Result => ({ rows: [], missing: false, reason })
  if (item.blocked) return empty(item.blocked)
  const wishes = selections.filter(hasModifiers)
  if (selections.length && !wishes.length) return empty('Choose modifiers for the group on the right.')
  const goals = resolveGoals(choices, wishes)
  if (!goals.length || goals.length !== wishes.length)
    return empty('Choose a tier for a prefix or suffix on the right to see crafting options.')
  const { base, max, slots } = resistanceLimits(item, choices)
  const total = goals.find((g) => g.target.family === totalRes)
  if (total && total.min <= base) return empty('Raise the resistance minimum above the base roll.')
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
  for (const { target: t, min } of goals) {
    if (t.group) {
      const { members, type } = t.group
      if (new Set(members.map((m) => m.target.family)).size !== members.length)
        return empty('Choose each modifier only once per group.')
      if (type === 'count') {
        if (!Number.isInteger(min) || min < 1 || min > members.length)
          return empty('Count must be a whole number between 1 and the number of modifiers in the group.')
        if (members.some((m) => m.min !== undefined && (!Number.isFinite(m.min) || m.min < 0)))
          return empty('Use a positive minimum or leave it blank for any roll.')
      } else if (members.some((m) => !Number.isFinite(m.weight ?? 1) || (m.weight ?? 1) <= 0))
        return empty('Enter a positive weight for each modifier.')
    }
    if ((t.pseudo || t.group) && !(min > 0)) return empty('Enter a minimum above zero for ' + t.label + '.')
    if (!Number.isFinite(min) || min > t.max || min < t.min)
      return empty(t.label + ' ranges from ' + t.min + ' to ' + t.max + ' on this base.')
  }
  const key = finalKey(wishes)
  const [first] = goals
  function includeDraws(result: Result): Result {
    if (result.reason) return result
    const extra = multipleDraws(item, choices, goals, key, approximate)
    return {
      ...result,
      rows: result.rows.concat(extra.rows),
      missing: result.missing || extra.missing,
      limited: result.limited || extra.limited,
    }
  }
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
    if (!first.target.alternatives)
      return includeDraws({ rows, missing: single.missing || again.missing, depth: 1 })
    // T1 groups may also be hit by fixed essences, handled by the solver below.
    const extra = multi(item, choices, goals, key, approximate)
    return includeDraws({
      rows: [...rows, ...extra.rows.filter((r) => r.steps[0].method.fixed || r.steps[0].method.choices)],
      missing: single.missing || again.missing,
      depth: 1,
    })
  }
  return includeDraws(multi(item, choices, goals, key, approximate))
}

function multi(item: Item, choices: Target[], goals: Goal[], saleKey: string, approximate: boolean): Result {
  const {
    exact,
    candidates,
    sets,
    mandatory,
    depth,
    max,
    initial: deficits,
    advance,
    aggregate,
  } = affixSets(item, choices, goals)
  const sum = goals.find((g) => g.target.family === totalRes)
  if (depth === 0)
    return {
      rows: [],
      missing: false,
      reason: 'The base already meets these requirements. Raise a minimum or add another modifier.',
    }
  if (!sets.length)
    return {
      rows: [],
      missing: false,
      reason:
        sum && sum.min > max
          ? 'With these modifiers, the item can reach at most ' + max + '% elemental resistance.'
          : 'These requirements cannot be met together. Check the minimums, item level and available prefix and suffix slots.',
    }

  const initial = existing(item)
  const options = new Map<Tier, { low: number; high: number; step: number; count: number; family: number }>()
  for (const t of eligible(item.pool, initial, item.level, false, 0)) {
    const i = candidates.findIndex((c) => c.family === t.family)
    if (i < 0) continue
    const { low, high, step } = rollBounds(t)
    const threshold = exact.find((g) => g.target.family === t.family)?.min ?? low
    if (high < threshold) continue
    options.set(t, {
      low: +(low + Math.max(0, Math.ceil((threshold - low) / step - 1e-8)) * step).toFixed(3),
      high,
      step,
      count: 1 + Math.round((high - low) / step),
      family: 1 << i,
    })
  }
  const prior = new Map<number, Tier[]>()
  function existingAt(mask: number) {
    if (!prior.has(mask))
      prior.set(mask, initial.concat(candidates.flatMap((t, i) => (mask & (1 << i) ? [t.tier] : []))))
    return prior.get(mask)!
  }
  // A partial set can only continue if some legal completion fits the remaining rolls.
  const masks = new Map<number, number>()
  const completions = new Map<number, number[]>()
  const lengths = new Set<number>()
  function size(n: number) {
    let count = 0
    for (; n; n &= n - 1) count++
    return count
  }
  for (const set of sets) {
    lengths.add(size(set))
    for (let part = set; part; part = (part - 1) & set) {
      masks.set(part, Math.min(masks.get(part) ?? Infinity, size(set ^ part)))
      if (set !== part) {
        if (!completions.has(part)) completions.set(part, [])
        completions.get(part)!.push(set ^ part)
      }
    }
  }
  const pools = new Map<string, Pool>()
  function rollPool(mask: number, m: Method) {
    const key = mask + ':' + methodKey(m)
    let p = pools.get(key)
    if (!p) {
      const pool = eligible(item.pool, existingAt(mask), item.level, m.result === 'Magic', m.floor)
      const tiers = m.choices
        ? pool.filter((t) => m.choices!.includes(t))
        : m.fixed
          ? pool.filter((t) => t === m.fixed)
          : m.restrict
            ? pool.filter((t) => t.side === m.restrict)
            : pool
      p = {
        tiers,
        uniform: !!m.choices,
        weight: m.choices ? tiers.length : tiers.reduce((s, t) => s + spawnWeight(t), 0),
        estimated: m.choices ? tiers.length > 1 : !m.fixed && tiers.some((t) => t.weight <= 1),
      }
      pools.set(key, p)
    }
    return p
  }

  // Check whether a partial total could still be reached even with the
  // best remaining rolls. Cache across orb grades and omens.
  const possibleTails = new Map<number, Map<string, boolean>>()
  function canFinish(mask: number, left: number[], key: string, rolls: number) {
    if (!mask || !left.some(Boolean)) return true
    const id = mask * 8 + rolls
    let known = possibleTails.get(id)
    if (!known) possibleTails.set(id, (known = new Map()))
    if (known.has(key)) return known.get(key)!
    const ok =
      completions.get(mask)?.some((extra) => {
        if (size(extra) > rolls) return false
        let best = left
        for (let part = extra; part; part &= part - 1) {
          const t = candidates[31 - Math.clz32(part & -part)]
          best = advance(best, t.family, t.max)
        }
        return !best.some(Boolean)
      }) ?? false
    known.set(key, ok)
    return ok
  }

  // The same occupied affixes and remaining thresholds share a continuation,
  // even when different roll orders brought us here. Bound the retained graph
  // for very broad combinations so the editor can still respond to changes.
  const memo = new Map<string, Map<string, Node | null>>()
  const limit = Symbol()
  let states = 0,
    intervals = 0
  function solveTail(seq: Method[], mask: number, left: number[]): Node | null {
    const id = seq.map(methodKey).join('/') + ':' + mask
    let cache = memo.get(id)
    if (!cache) memo.set(id, (cache = new Map()))
    const key = left.join(',')
    if (cache.has(key)) return cache.get(key)!
    if (!canFinish(mask, left, key, seq.length)) return null
    if (++states > 200000 || intervals > 1200000) throw limit
    const [m, ...tail] = seq
    const pool = rollPool(mask, m)
    const reach = seq.map(() => 0),
      finish = seq.map(() => 0),
      edges: Edge[] = []
    let estimated = pool.estimated

    for (const tier of pool.tiers) {
      const opt = options.get(tier)
      if (!opt) continue
      const { low, high, step, count, family } = opt
      const nextMask = mask | family
      if ((masks.get(nextMask) ?? Infinity) > tail.length) continue
      const mass = (pool.uniform ? 1 : spawnWeight(tier)) / pool.weight / count
      const required = !!(mandatory & family)
      const complete = (nextMask & mandatory) === mandatory
      // Only split a tier where different rolls change a later requirement.
      // Keep consecutive values with the same continuation in one interval.
      const last = Math.round((high - low) / step)
      const at = (i: number) => Math.round((low + i * step) * 1000) / 1000
      const best = advance(left, tier.family, high)
      if (!required && best === left) continue
      if (!tail.length && (!complete || best.some(Boolean))) continue
      for (let i = 0; i <= last; i++) {
        const v = at(i)
        const remaining = advance(left, tier.family, v)
        if (!required && remaining === left) continue
        const done = complete && !remaining.some(Boolean)
        if (!done && !tail.length) continue
        const end = remaining === best || remaining.every((n, j) => n === best[j]) ? last : i
        const probability = mass * (end - i + 1)
        i = end
        const next = done ? undefined : solveTail(tail, nextMask, remaining)
        if (next === null) continue
        const prev = edges.at(-1)
        if (prev && prev.tier === tier && prev.next === next && Math.abs(prev.high + step - v) < 1e-8) {
          prev.high = at(end)
          prev.probability += probability
        } else edges.push({ tier, low: v, high: at(end), step, probability, next })
        reach[0] += probability
        if (!next) finish[0] += probability
        else {
          estimated ||= next.estimated
          next.reach.forEach((p, j) => {
            reach[j + 1] += probability * p
            finish[j + 1] += probability * next.finish[j]
          })
        }
      }
    }
    const success = Math.min(
      1,
      finish.reduce((a, b) => a + b, 0),
    )
    const node = edges.length ? { pool, edges, reach, finish, success, estimated } : null
    intervals += edges.length
    cache.set(key, node)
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
  function search(seq: Method[], depth: number) {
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
        search([...seq, m], depth)
      }
      return
    }
    const root = solveTail(seq, 0, deficits)
    if (!root || !root.finish.at(-1)) return
    const early = root.finish.slice(0, -1).some(Boolean)
    if (root.estimated && !approximate) {
      missing = true
      return
    }
    const steps: Step[] = seq.map((m, i) => {
      const reach = i ? root.reach[i - 1] - root.finish[i - 1] : 1
      const success = Math.min(1, root.reach[i] / reach)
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
          if (i > 0 && aggregate(f) && rolls.some((r) => r.tier.family === f && r.hit < 1 - 1e-10))
            return t.label
          return (
            t.label +
            ' ≥ ' +
            min +
            (t.family !== 'BaseLocalDefencesAndLife' && t.tier.text.includes('%') ? '%' : '')
          )
        })
        return (
          labels.join(' / ') +
          (i > 0 && rolls.some((r) => aggregate(r.tier.family))
            ? i === depth - 1
              ? ' · Reach the required total'
              : ' · Keep the total within reach'
            : '')
        )
      }
      return { ...goals[0], method, instruction, ...(early ? { reach, finish: root.finish[i] } : {}) }
    })
    const materials = seq.flatMap((m) => (m.omen ? [m.omen, m] : [m]))
    const id = seq.map(methodKey).join('/') + '-' + saleKey
    rows.push({
      id,
      steps,
      goals,
      materials,
      rarity: seq.at(-1)!.result,
      mixedRarity: root.finish.some((p, i) => p > 0 && seq[i].result !== seq.at(-1)!.result),
      success: root.success,
      saleKey,
      missKey: 'miss',
      preview: (random, initial) => preview(root, random, initial),
    })
    // When both final hits are mandatory the ordinary two-roll tree is
    // identical, but Greater Exaltation consumes the orb only once.
    const last = seq.at(-1)!
    if (
      !early &&
      seq.length > 2 &&
      last.code.startsWith('CurrencyAddModToRare') &&
      methodKey(seq.at(-2)!) === methodKey(last)
    ) {
      const first = steps.at(-2)!
      const second = steps.at(-1)!
      const omen = material('OmenOnExaltAddTwoMods')
      const method: Strategy = {
        ...last,
        ...(last.omen ? { extraOmen: omen } : { omen }),
        draws: 2,
        rolls: [],
        second: 0,
        placeholder: root.estimated,
        success: first.method.success * second.method.success,
      }
      const step = {
        ...first,
        method,
        instruction: () => first.instruction!() + ' · ' + second.instruction!(),
      }
      const paid = last.omen
        ? materials.slice(0, -4).concat(omen, last.omen, last)
        : materials.slice(0, -2).concat(omen, last)
      rows.push({
        ...rows.at(-1)!,
        id: paid.map((m) => m.code).join('/') + '-' + saleKey,
        steps: [...steps.slice(0, -2), step],
        materials: paid,
      })
    }
  }
  try {
    for (const length of [...lengths].sort()) search([], length)
  } catch (error) {
    if (error !== limit) throw error
    return {
      rows,
      missing,
      depth,
      limited: true,
      reason: 'Too many combinations to evaluate. Try fewer members or narrower groups.',
    }
  }
  return { rows, missing, depth: Math.max(...lengths) }
}
