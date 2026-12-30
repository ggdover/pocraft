import type { Item, Mod } from './item'
import { quote, type PriceMap } from './engine'
import { bit, moves, type Move, type SearchConfig } from './searchMoves'
import { protectedMod, type Destination } from './searchBases'

export type Order = 'cost' | 'chance' | 'steps'
type Link = { end: State; move: Move }
type State = { item: Item; done: boolean; links?: Link[]; finishes?: Link[] }
type Stage = { move: Move; end: State; cost: number | null }
type Parent = { set: Paths; stage: Stage }
type Rank = {
  chance: number
  spend: number
  unknownChance: number
  unknownCost: number
  steps: number
  prev?: Rank
  stage?: Stage
}
type Cursor = { parent: Parent; index: number; rank: Rank }
export type Paths = {
  count: bigint
  best?: Rank
  parents?: Parent[]
  order: Order
  top?: Rank[]
  heap?: Cursor[]
}
export type StepView = Move & { cost: number | null; mods: Mod[]; rarity: string }
export type Report = {
  chance: number | null
  estimated: boolean
  steps: StepView[]
  materials: number | null
  bases: number | null
  cost: number | null
}
export type Summary = { key: string; count: string; best?: Report; depth: number }

function signature(item: Item) {
  return [
    item.level,
    item.rarity,
    item.flags.join(','),
    ...item.mods
      .filter((m) => m.tier)
      .map((m) =>
        [
          m.side,
          m.tier!.family,
          m.tier!.level,
          m.origin || '',
          m.text,
          m.added ? 1 : 0,
          m.levels?.join('/'),
          m.revealFloor,
        ].join(':'),
      )
      .sort(),
  ].join('|')
}
function price(move: Move, values: PriceMap) {
  let cost = 0
  for (const s of move.supplies) {
    if (s.uses === 0) continue
    const unit = quote(values[s.code])
    if (s.uses === null || unit === null) return null
    cost += s.uses * unit
  }
  return cost
}

function compare(a: Rank, b: Rank, order: Order) {
  const steps = a.steps - b.steps
  const probability = a.unknownChance - b.unknownChance || b.chance - a.chance
  const expense = a.unknownChance - b.unknownChance || a.unknownCost - b.unknownCost || a.spend - b.spend
  return (
    (order === 'steps' ? steps : 0) ||
    (order === 'chance' ? probability : expense) ||
    probability ||
    expense ||
    steps
  )
}
// Appending the very same edge preserves prefix order. Missing components
// are counted first in the rank and never presented as zero-priced supplies.
function extend(prev: Rank, stage: Stage): Rank {
  const p = stage.move.chance ?? 1
  return {
    prev,
    stage,
    steps: prev.steps + 1,
    chance: prev.chance * p,
    spend: (prev.spend + (stage.cost ?? 0)) / p,
    unknownChance: prev.unknownChance + Number(stage.move.chance === null),
    unknownCost: prev.unknownCost + Number(stage.cost === null),
  }
}
function offer(set: Paths, source: Paths, stage: Stage) {
  set.count += source.count
  const rank = extend(source.best!, stage)
  if (!set.best || compare(rank, set.best, set.order) < 0) set.best = rank
  set.parents?.push({ set: source, stage })
}

// Lazily merge the sorted predecessor streams. Only the current page needs
// concrete recipes, regardless of how many paths share a state.
function nth(set: Paths, i: number): Rank | undefined {
  if (i === 0) return set.best
  if (!set.parents?.length || BigInt(i) >= set.count) return
  const before = (a: Cursor, b: Cursor) => compare(a.rank, b.rank, set.order) < 0
  function push(c: Cursor) {
    const heap = set.heap!
    let pos = heap.length
    while (pos > 0) {
      const parent = (pos - 1) >> 1
      if (!before(c, heap[parent])) break
      heap[pos] = heap[parent]
      pos = parent
    }
    heap[pos] = c
  }
  if (!set.heap) {
    set.top = []
    set.heap = []
    for (const parent of set.parents) push({ parent, index: 0, rank: extend(parent.set.best!, parent.stage) })
  }
  const heap = set.heap
  const top = set.top!
  while (top.length <= i && heap.length) {
    const c = heap[0],
      last = heap.pop()!
    if (heap.length) {
      let j = 0
      while (j * 2 + 1 < heap.length) {
        let k = j * 2 + 1
        if (k + 1 < heap.length && before(heap[k + 1], heap[k])) k++
        if (!before(heap[k], last)) break
        heap[j] = heap[k]
        j = k
      }
      heap[j] = last
    }
    top.push(c.rank)
    const next = nth(c.parent.set, c.index + 1)
    if (next) push({ parent: c.parent, index: c.index + 1, rank: extend(next, c.parent.stage) })
  }
  return top[i]
}

export function report(paths: Paths, base: number | null, index = 0): Report | undefined {
  let rank = nth(paths, index)
  if (!rank) return
  const steps: StepView[] = []
  const chance = rank.unknownChance ? null : rank.chance
  const bases = chance ? 1 / chance : null
  const cost = base !== null && !rank.unknownCost && chance ? rank.spend : null
  let materials: number | null = rank.unknownCost || !chance ? null : 0
  let multiplier = 1
  while (rank?.stage) {
    const { move, cost, end } = rank.stage
    const { mods, rarity } = end.item
    steps.unshift({ ...move, cost, mods: mods.filter((m) => m.tier), rarity })
    multiplier /= move.chance ?? 1
    if (materials !== null && cost !== null) materials += multiplier * cost
    rank = rank.prev
  }
  return { steps, chance, cost, bases, materials, estimated: steps.some((s) => s.estimated) }
}

export function page(paths: Paths, base: number | null, offset: number, size: number) {
  const rows: Report[] = []
  for (let i = offset; i < offset + size; i++) {
    const r = report(paths, base, i)
    if (!r) break
    rows.push(r)
  }
  return rows
}

export type Progress = { depth: number; positions: number; expanded: number; paths: Paths }
export function graph(goal: Destination, cfg: SearchConfig) {
  const states = new Map<string, State>()
  // Large searches can revisit the same state at many depths and from many
  // starting items. Limit cached edges, never the number of paths searched.
  const recent = new Set<State>()
  let cached = 0
  const wanted = cfg.required.reduce((mask, t) => mask | bit(t), 0)
  let expanded = 0
  function get(item: Item) {
    const id = signature(item)
    let state = states.get(id)
    if (!state) {
      state = { item, done: goal.complete(item.mods) }
      states.set(id, state)
    }
    return state
  }
  function remember(state: State) {
    recent.delete(state)
    while (cached > 95000 && recent.size) {
      const oldest = recent.values().next().value!
      recent.delete(oldest)
      cached -= oldest.links?.length ?? oldest.finishes?.length ?? 0
      oldest.links = oldest.finishes = undefined
    }
    recent.add(state)
  }
  function outgoing(state: State) {
    if (!state.links) {
      expanded++
      cached -= state.finishes?.length ?? 0
      state.finishes = undefined
      state.links = []
      for (const edge of moves(state.item, goal, cfg)) {
        const end = edge.terminal ? { item: edge.item, done: true } : get(edge.item)
        if (end === state) continue
        state.links.push({ end, move: edge.move })
      }
      cached += state.links.length
    }
    remember(state)
    return state.links
  }
  // At the last depth we need no setup rolls or successor states. Keeping
  // only exits here also avoids materializing a very wide unused frontier.
  function finishing(state: State) {
    if (state.links) return state.links.filter((l) => l.end.done)
    if (!state.finishes) {
      expanded++
      state.finishes = []
      for (const edge of moves(state.item, goal, { ...cfg, extras: 0 }, true)) {
        if (edge.terminal || goal.complete(edge.item.mods))
          state.finishes.push({ move: edge.move, end: { item: edge.item, done: true } })
      }
      cached += state.finishes.length
    }
    remember(state)
    return state.finishes
  }
  function* explore(
    start: Item,
    base: number | null,
    prices: PriceMap,
    order: Order,
    retain = false,
  ): Generator<Progress, Paths> {
    const make = (): Paths => ({ count: 0n, order, parents: retain ? [] : undefined })
    const root = get(start)
    const initial: Paths = {
      count: 1n,
      order,
      best: { spend: base ?? 0, chance: 1, unknownCost: 0, unknownChance: 0, steps: 0 },
    }
    const done = make()
    if (root.done) return wanted ? done : initial
    // A fractured input can never complete an upgrade to a stronger roll in
    // the same family. Other unneeded modifiers remain available to remove.
    if (
      !goal.grouped &&
      start.mods.some(
        (m) => protectedMod(m) && goal.pending(start.mods).some((t) => t.family === m.tier?.family),
      )
    )
      return done
    type Layer = Map<State, Map<number, Paths>>
    let frontier: Layer = new Map([[root, new Map([[0, initial]])]])
    let positions = 0
    for (let depth = 1; depth <= cfg.depth && frontier.size; depth++) {
      const after: Layer = new Map()
      for (const [state, prefixes] of frontier) {
        // Once rare, nothing can restore Alchemy eligibility, and even a
        // double Exalt adds at most two of the missing regular families.
        if (
          state.item.rarity === 'Rare' &&
          !goal.grouped &&
          goal.pending(state.item.mods).length > 2 * (cfg.depth - depth + 1)
        )
          continue
        let impossible = 0
        if (state.item.rarity === 'Rare') impossible |= bit('Alchemy')
        if (state.item.mods.some(protectedMod)) impossible |= bit('Fracture')
        for (const mask of prefixes.keys()) if (wanted & ~mask & impossible) prefixes.delete(mask)
        if (!prefixes.size) continue
        for (const link of depth === cfg.depth ? finishing(state) : outgoing(state)) {
          const stage = { ...link, cost: price(link.move, prices) }
          for (const [reached, source] of prefixes) {
            const mask = reached | (link.move.flags & wanted)
            if (link.end.done) {
              if (mask === wanted) offer(done, source, stage)
            } else {
              let targets = after.get(link.end)
              if (!targets) {
                targets = new Map()
                after.set(link.end, targets)
              }
              let target = targets.get(mask)
              if (!target) {
                target = make()
                targets.set(mask, target)
              }
              offer(target, source, stage)
            }
          }
        }
        positions++
        yield { depth, positions, expanded, paths: done }
      }
      frontier = after
    }
    return done
  }
  return { explore, states }
}
export function finish(search: Generator<Progress, Paths>) {
  let entry = search.next()
  while (!entry.done) entry = search.next()
  return entry.value
}
