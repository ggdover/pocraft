import { eligible, existing, modifierLabel, possible, spawnWeight } from './engine'
import { magicOnly, sideLimit, shape, type Item, type Mod, type Tier } from './item'
import {
  asMod,
  isVeiled,
  labelOf,
  matchesTarget,
  modLabel,
  protectedMod,
  type Destination,
  type SearchTarget,
} from './searchBases'
import { removals, specialCrafts, specialResults } from './special'
import { echoes, greater, light, sideOf, whittling } from './omens'
import { multipleDraws } from './draws'
import type { Route } from './routes'
import { plannerTargets, rollBounds } from './groups'

export const techniques = [
  'Chaos spam',
  'Fracture',
  'Desecration',
  'Omens',
  'Essences',
  'Annulment',
  'Forgemark',
  'Alchemy',
  'Double exalt',
  'Flux',
] as const
export type Technique = (typeof techniques)[number]
export const bit = (t: Technique) => 1 << techniques.indexOf(t)
export type SearchConfig = {
  depth: number
  extras: number
  detours: boolean
  approximate: boolean
  reveal: number | null
  required: Technique[]
}
export const defaults: SearchConfig = {
  depth: 6,
  extras: 1,
  detours: false,
  approximate: false,
  reveal: null,
  required: [],
}
// Each move contains the expected supplies consumed per *entry* into that
// stage, including any number of retries on the very same item.
export type Supply = { code: string; uses: number | null }
export type Move = {
  name: string
  effect: string
  supplies: Supply[]
  chance: number | null
  estimated: boolean
  flags: number
  note?: string
}
export type Edge = { item: Item; move: Move; terminal?: boolean }
const sideName = (side: string) => (side === 'Prefix' ? 'Prefix' : 'Suffix')
const sides = ['Prefix', 'Suffix']
const sideCodes = (stem: string, side: string, plural = false) =>
  'OmenOn' + stem + sideName(side) + (plural ? 'es' : '')
const supplies = (codes: string[], uses: number | null = 1) => codes.map((code) => ({ code, uses }))
const family = (m: Mod) => m.tier!.family
const modHit = (m: Mod, t: SearchTarget) => matchesTarget(m, t)
const removalLabel = (m: Mod) =>
  m.tier?.family === 'Unrevealed'
    ? 'unrevealed ' + m.side.toLowerCase()
    : m.levels && m.tier
      ? 'rolled ' + modifierLabel(m.tier).toLowerCase()
      : modLabel(m)
const sum = (pool: Tier[]) => pool.reduce((a, t) => a + spawnWeight(t), 0)
const unknown = (pool: Tier[]) => pool.some((t) => t.weight <= 1)
function portion(t: Tier, goal: SearchTarget) {
  if (t.family !== goal.family || t.side !== goal.side) return 0
  if (goal.spare) return 1
  if (shape(t.text) !== shape(goal.tier.text) && t.family !== 'BaseLocalDefencesAndLife') return 0
  const { low, high, step } = rollBounds(t)
  if (high < goal.min) return 0
  return low >= goal.min
    ? 1
    : (1 + Math.floor((high - goal.min) / step + 1e-8)) / (1 + Math.round((high - low) / step))
}

type Hit = { goal: SearchTarget; mod: Mod; mass: number }
function hits(item: Item, pool: Tier[], goals: SearchTarget[], origin?: string) {
  const result: Hit[] = []
  for (const g of goals) {
    let chosen: Tier | undefined
    let mass = 0
    const weights = new Map<number, number>()
    for (const t of pool) {
      const frac = portion(t, g)
      if (!frac) continue
      mass += frac * spawnWeight(t)
      weights.set(t.level, (weights.get(t.level) ?? 0) + frac * spawnWeight(t))
      if (!chosen || t.level < chosen.level) chosen = t
    }
    if (chosen) {
      const levels: [number, number][] | undefined =
        weights.size > 1 && origin !== 'Desecrated'
          ? [...weights].map(([level, w]) => [level, w / mass])
          : undefined
      result.push({ goal: g, mod: { ...asMod(item, chosen, g.min, origin), added: true, levels }, mass })
    }
  }
  return result
}

function spareTargets(item: Item, goal: Destination, limit: number) {
  const result: SearchTarget[] = []
  if (!limit) return result
  for (const side of sides) {
    const byFamily = new Map<string, Tier[]>()
    for (const tier of item.pool) {
      if (tier.level > item.level || tier.side !== side || goal.targets.some((g) => g.family === tier.family))
        continue
      const group = byFamily.get(tier.family) ?? []
      group.push(tier)
      byFamily.set(tier.family, group)
    }
    for (const group of [...byFamily.values()].sort((a, b) => sum(b) - sum(a)).slice(0, limit)) {
      const tier = group[0]
      result.push({ tier, side, family: tier.family, min: 0, label: tier.name, spare: true })
    }
  }
  return result
}

export function changeItem(item: Item, added: Mod[], removed?: Mod, rarity = item.rarity): Item {
  return { ...item, blocked: '', rarity, mods: [...item.mods.filter((m) => m !== removed), ...added] }
}

type Lottery = { level: number; ties: number; spend: number; remove: number }
const levels = (m: Mod): [number, number][] => m.levels ?? [[m.tier!.level, 1]]
// Combine independent prior draws by their lowest level and number of ties.
// The player sees these rolls before paying. Skip an impossible Whittling.
export function removalLottery(victim: Mod, kept: Mod[], stack: string[]): Lottery[] {
  const side = sideOf(stack)
  if (protectedMod(victim) || (side && side !== victim.side)) return []
  const choices = kept.filter((m) => m.tier && !protectedMod(m) && (!side || side === m.side))
  if (!stack.includes(whittling))
    return [{ level: Infinity, ties: choices.length, spend: 1, remove: 1 / (1 + choices.length) }]
  let minimum = [{ level: Infinity, ties: 0, mass: 1 }]
  for (const other of choices) {
    const merged = new Map<number, (typeof minimum)[number]>()
    for (const prev of minimum)
      for (const [v, p] of levels(other)) {
        const level = Math.min(v, prev.level)
        const ties = v < prev.level ? 1 : prev.ties + Number(v === prev.level)
        const id = level * 10 + ties
        const cell = merged.get(id) ?? { level, ties, mass: 0 }
        cell.mass += prev.mass * p
        merged.set(id, cell)
      }
    minimum = [...merged.values()]
  }
  const scenarios: Lottery[] = []
  for (const { level, ties, mass } of minimum) {
    let remove = 0,
      spend = 0
    for (const [v, p] of levels(victim)) {
      if (v > level) continue
      spend += mass * p
      remove += (mass * p) / (v === level ? ties + 1 : 1)
    }
    if (spend) scenarios.push({ level, ties, remove, spend })
  }
  return scenarios
}
// A failed Chaos addition leaves a new removable modifier. Once that new
// modifier is removed the draw pool is identical to the previous one. Solve
// this loop analytically, including failures where an important roll is lost.
// The side and Whittling priority of the replacement can differ on every miss.
export function chaosLoop(
  pool: Tier[],
  goal: SearchTarget,
  kept: Mod[],
  stack: string[],
  firstRemoval: number,
  lottery?: Lottery,
) {
  const side = sideOf(stack)
  const lowest = stack.includes(whittling)
  const others = kept.filter((m) => m.tier && !protectedMod(m) && (!side || side === m.side))
  const level = lottery?.level ?? (lowest ? Math.min(...others.map((m) => m.tier!.level)) : Infinity)
  const ties =
    lottery?.ties ?? (lowest ? others.filter((m) => m.tier!.level === level).length : others.length)
  const total = sum(pool)
  let hit = 0,
    retry = 0,
    repeat = 0
  for (const t of pool) {
    const p = spawnWeight(t) / total
    const good = portion(t, goal)
    hit += p * good
    if ((side && t.side !== side) || t.level > level) continue
    const miss = p * (1 - good)
    retry += miss
    repeat += miss * (lowest && t.level < level ? 1 : 1 / (1 + ties))
  }
  if (!hit) return { chance: 0, uses: 1 }
  // Split out the exact no-risk case to avoid cancellation at tiny hit rates.
  const exit = Math.max(hit, 1 - repeat)
  return { chance: Math.min(1, (firstRemoval * hit) / exit), uses: 1 + (firstRemoval * retry) / exit }
}
export const repeatNote =
  'Repeat on the same rare while the missed roll can be removed. Restart if another modifier is lost or the new roll cannot be targeted.'

function omission(item: Item, tier: Tier, removed?: Mod) {
  return item.mods.some(
    (m) => m.tier && m !== removed && (family(m) === tier.family || m.tier.blocks?.includes(tier.family)),
  )
}

// Precompute the weight removed after drawing each family. Rejected tiers of a
// successful family are blocked too, and filling a side removes its entire pool.
function drawOrders(pool: Tier[], item: Item) {
  const full = [0, 0]
  const byFamily = new Map<string, number[]>()
  const room = sides.map(
    (side) => sideLimit(item.pool, side) - item.mods.filter((m) => m.tier && m.side === side).length,
  )
  for (const tier of pool) {
    const index = tier.side === 'Prefix' ? 0 : 1
    const masses = byFamily.get(tier.family) ?? [0, 0]
    masses[index] += spawnWeight(tier)
    full[index] += spawnWeight(tier)
    byFamily.set(tier.family, masses)
  }
  return (targets: Hit[]) => {
    if (new Set(targets.map((t) => t.goal.family)).size !== targets.length) return 0
    const blocked = targets.map((h) => byFamily.get(h.goal.family)!)
    const counts = targets.map((h) => (h.goal.side === 'Prefix' ? 0 : 1))
    const memo: number[] = [1]
    function order(mask: number, pre: number, suf: number, p: number, s: number): number {
      if (memo[mask] !== undefined) return memo[mask]
      const denom = (p > 0 ? pre : 0) + (s > 0 ? suf : 0)
      let total = 0
      if (denom > 0)
        for (let i = 0; i < targets.length; i++) {
          if (!(mask & (1 << i)) || (counts[i] === 0 ? p : s) <= 0) continue
          total +=
            (targets[i].mass / denom) *
            order(
              mask ^ (1 << i),
              pre - blocked[i][0],
              suf - blocked[i][1],
              p - Number(counts[i] === 0),
              s - counts[i],
            )
        }
      return (memo[mask] = total)
    }
    return order((1 << targets.length) - 1, full[0], full[1], room[0], room[1])
  }
}

export function* selections<T>(arr: T[], count: number, offset = 0): Generator<T[]> {
  if (!count) {
    yield []
    return
  }
  for (let i = offset; i <= arr.length - count; i++)
    for (const rest of selections(arr, count - 1, i + 1)) yield [arr[i], ...rest]
}

// Alchemy clears all magic affixes. A worker can finish the four-roll
// calculation without the interactive Quick planner's work limit.
const alchemy = new WeakMap<Destination, Map<number, Route | undefined>>()
function alchemyFinish(clean: Item, goal: Destination) {
  const cache = alchemy.get(goal) ?? new Map<number, Route | undefined>()
  if (!cache.has(clean.level)) {
    cache.set(
      clean.level,
      multipleDraws(clean, plannerTargets(clean), goal.goals, '', true, Infinity).rows[0],
    )
    alchemy.set(goal, cache)
  }
  return cache.get(clean.level)
}

// Enumerate distinct instructions. Alternative grades and Omen stacks can
// share a destination without sharing their probability or material cost.
export function moves(item: Item, goal: Destination, config: SearchConfig, last = false): Edge[] {
  const mods = item.mods.filter((m) => m.tier)
  const pending = goal.pending(mods)
  if (!pending.length) return []
  const result: Edge[] = []
  const list = specialCrafts(item)
  const wanted = (m: Mod) => goal.targets.some((t) => modHit(m, t))
  const expendable = mods.filter((m) => !protectedMod(m) && (config.detours || !wanted(m)))
  const fractured = mods.some(protectedMod) || item.flags.some((f) => /fractured/i.test(f))
  const extras = spareTargets(item, goal, config.extras)
  const goals = pending.concat(extras)
  const commit = (
    next: Item,
    name: string,
    effect: string,
    materials: Supply[],
    chance: number | null,
    flags = 0,
    estimated = false,
    note?: string,
    terminal = false,
  ) => {
    if (chance !== null && (!(chance > 0) || !Number.isFinite(chance))) return
    if (materials.some((m) => m.code.startsWith('Omen'))) flags |= bit('Omens')
    result.push({
      item: next,
      move: {
        name,
        effect,
        supplies: materials,
        chance: chance === null ? null : Math.min(1, chance),
        estimated,
        flags,
        note,
      },
      terminal,
    })
  }
  const ordinary = (p: number, pool: Tier[]) => (unknown(pool) && !config.approximate ? null : p)
  const removal = (m: Mod) => 'Lose ' + removalLabel(m) + ' → '
  const forAction = (kind: string) => list.find((a) => a.kind === kind)
  for (const orb of possible(item, '')) {
    if (item.rarity === 'Unique' || (item.rarity === 'Rare' && magicOnly(item.kind))) continue
    const rare = item.rarity === 'Rare'
    const pool = eligible(item.pool, existing(item), item.level, orb.result === 'Magic', orb.floor)
    if (!pool.length) continue
    for (const side of rare ? ['', ...sides] : ['']) {
      const legal = side ? pool.filter((t) => t.side === side) : pool
      if (!legal.length) continue
      const added = hits(item, legal, goals)
      const total = sum(legal)
      const pack = side ? [sideCodes('ExaltAdd', side, true), orb.code] : [orb.code]
      for (const h of added) {
        const next = changeItem(item, [h.mod], undefined, orb.result)
        commit(
          next,
          orb.label,
          labelOf(h.goal),
          supplies(pack),
          ordinary(h.mass / total, legal),
          0,
          unknown(legal),
        )
      }
      if (!rare || mods.length + 2 > sideLimit(item.pool, 'Prefix') + sideLimit(item.pool, 'Suffix')) continue
      const ordered = drawOrders(legal, item)
      for (const pair of selections(added, 2)) {
        if (pair.every((t) => t.goal.spare) && !config.extras) continue
        const next = changeItem(
          item,
          pair.map((h) => h.mod),
        )
        // With just one remaining target the single-hit finish below accepts
        // either draw. Avoid emitting a second narrower finish with a filler.
        if (pair.some((t) => t.goal.spare) && goal.complete(next.mods)) continue
        const p = ordered(pair)
        if (p > 0)
          commit(
            next,
            orb.label,
            pair.map((h) => labelOf(h.goal)).join(' + '),
            supplies([greater, ...pack]),
            ordinary(p, legal),
            bit('Double exalt'),
            unknown(legal),
            'Both roll orders count.',
          )
      }
    }
  }

  if (forAction('Essence upgrade')) {
    const checked = new Set<string>()
    for (const g of goals) {
      for (const m of possible(item, g.family)) {
        if (checked.has(m.code) || (!m.fixed && !m.choices)) continue
        checked.add(m.code)
        const options = (m.choices ?? [m.fixed!]).filter((t) => !omission(item, t))
        for (const t of options) {
          const target = goals.find((v) => portion(t, v) > 0)
          if (!target) continue
          const next = changeItem(
            item,
            [{ ...asMod(item, t, target.min, 'Crafted'), added: true }],
            undefined,
            'Rare',
          )
          const uncertain = options.length > 1
          commit(
            next,
            m.label,
            labelOf(target),
            supplies([m.code]),
            uncertain && !config.approximate ? null : portion(t, target) / options.length,
            bit('Essences'),
            uncertain,
            uncertain ? 'Assumes equally likely eligible Essence outcomes.' : undefined,
          )
        }
      }
    }
  }

  const annul = forAction('Annulment')
  if (annul && !last) {
    const code = annul.materials[0].code
    for (const m of expendable) {
      if (!config.detours && m.added && (!fractured || family(m) === 'Unrevealed')) continue
      const stacks = [[], [sideCodes('AnnulRemove', m.side, true)], ...(isVeiled(m) ? [[light]] : [])]
      for (const stack of stacks) {
        const choices = removals(item, annul, code, stack)
        if (choices.includes(m))
          commit(
            changeItem(item, [], m),
            'Annulment',
            'Remove ' + removalLabel(m),
            supplies([...stack, code]),
            1 / choices.length,
            bit('Annulment'),
          )
      }
    }
  }
  const fracture = forAction('Fracture')
  if (fracture && !last) {
    for (const m of fracture.remove.filter((m) => config.detours || wanted(m))) {
      const next = changeItem(item, [{ ...m, origin: 'Fractured', added: true }], m)
      commit(
        next,
        'Fracturing Orb',
        'Lock ' + modLabel(m),
        supplies([fracture.materials[0].code]),
        1 / fracture.remove.length,
        bit('Fracture'),
        false,
        'Only fracturable modifiers enter the lottery. Restart on a different fracture.',
      )
    }
  }
  const chaos = forAction('Chaos Orb')
  if (chaos) {
    for (const m of expendable) {
      const kept = mods.filter((v) => v !== m)
      const side = sideCodes('Chaos', m.side)
      const stacks = [[], [side], [whittling], [side, whittling]].map((stack) => ({
        stack,
        cases: removalLottery(m, kept, stack),
      }))
      for (const orb of chaos.materials) {
        const pool = eligible(
          item.pool,
          kept.map((x) => x.tier!),
          item.level,
          false,
          orb.code.endsWith('3') ? 50 : orb.code.endsWith('2') ? 35 : 0,
        )
        const attempts = hits(item, pool, config.detours ? goals : pending)
        for (const { stack, cases } of stacks) {
          if (!cases.length) continue
          const uses = cases.reduce((a, t) => a + t.spend, 0)
          const remove = cases.reduce((a, t) => a + t.remove, 0)
          const check =
            uses < 1 - 1e-10
              ? 'Check the rolled levels first. If the intended modifier cannot be removed, restart before spending. '
              : ''
          for (const h of attempts) {
            if (h.goal.spare && family(m) === h.goal.family) continue
            const next = changeItem(item, [h.mod], m)
            const effect = removal(m) + labelOf(h.goal)
            const cost = [...stack, orb.code]
            const estimate = unknown(pool) || (stack.includes(whittling) && mods.some((v) => v.added))
            commit(
              next,
              orb.label,
              effect,
              supplies(cost, uses),
              ordinary((h.mass / sum(pool)) * remove, pool),
              0,
              estimate,
              check,
            )
            const loop = { chance: 0, uses: 0 }
            for (const test of cases) {
              const single = chaosLoop(pool, h.goal, kept, stack, test.remove / test.spend, test)
              loop.chance += test.spend * single.chance
              loop.uses += test.spend * single.uses
            }
            if (loop.uses > uses + 1e-12) {
              const p = ordinary(loop.chance, pool)
              commit(
                next,
                'Chaos spam',
                effect,
                supplies(cost, p === null ? null : loop.uses),
                p,
                bit('Chaos spam'),
                estimate,
                check + repeatNote,
              )
            }
          }
        }
      }
    }
  }

  for (const a of list) {
    if (
      ![
        'Forgemark',
        'Upgrading Forgemark',
        'Resistance Flux',
        'Perfect Essence',
        'Corrupted Essence',
        'Alloy',
        'Liquid Emotions',
        'Bloodmark',
      ].includes(a.kind)
    )
      continue
    for (const orb of a.materials) {
      const raw = removals(item, a, orb.code)
      for (const m of raw.filter((x) => expendable.includes(x))) {
        if (a.kind === 'Forgemark') {
          const floor = orb.code.endsWith('High')
            ? 50
            : orb.code.endsWith('Low') || orb.code.endsWith('Jewel')
              ? 0
              : 35
          const pool = eligible(
            item.pool,
            mods.filter((x) => x !== m).map((x) => x.tier!),
            item.level,
            item.rarity === 'Magic',
            0,
          ).filter((t) => t.level >= floor && t.side === m.side)
          for (const h of hits(item, pool, pending, 'Fractured')) {
            commit(
              changeItem(item, [h.mod], m),
              orb.label,
              removal(m) + labelOf(h.goal) + ' · fractured',
              supplies([orb.code]),
              ordinary(h.mass / sum(pool), pool),
              bit('Forgemark'),
              true,
              'Estimated with ordinary weights on the same side.',
            )
          }
          continue
        }
        const outcomes = specialResults(item, a, orb.code, m)
        for (const target of config.detours ? goals : pending) {
          const hit = outcomes.find((v) => v.tier && portion(v.tier, target) > 0)
          if (!hit) continue
          const stacks = [[], ...a.omens.filter((o) => sideOf(o.code) === m.side).map((o) => [o.code])]
          for (const stack of stacks) {
            const lottery = removals(item, a, orb.code, stack)
            if (!lottery.includes(m)) continue
            const p =
              outcomes.length === 1 ? portion(hit.tier!, target) / (a.random ? lottery.length : 1) : null
            const mod = { ...asMod(item, hit.tier!, target.min, hit.origin), added: true }
            const flag =
              a.kind === 'Resistance Flux'
                ? bit('Flux')
                : a.kind === 'Upgrading Forgemark'
                  ? bit('Forgemark')
                  : a.kind.includes('Essence')
                    ? bit('Essences')
                    : 0
            commit(
              changeItem(item, [mod], m),
              orb.label,
              removal(m) + labelOf(target),
              supplies([...stack, orb.code]),
              p,
              flag,
              false,
              p === null ? 'The distribution between special outcomes is unknown.' : undefined,
            )
          }
        }
      }
    }
  }

  // A pasted item can be partway through a desecration. The bone was
  // already paid for. A planned deferred reveal keeps its original floor.
  const hidden = forAction('Reveal')?.remove[0]
  if (hidden && (!hidden.added || config.detours)) {
    const pool = eligible(
      item.pool,
      mods.filter((m) => m !== hidden).map((m) => m.tier!),
      item.level,
      false,
      0,
    ).filter((t) => t.side === hidden.side && t.level >= (hidden.revealFloor ?? 0))
    for (const h of hits(item, pool, pending, 'Desecrated')) {
      const next = changeItem(item, [h.mod], hidden)
      const r = config.reveal
      const note =
        'Reveal the existing ' +
        hidden.side.toLowerCase() +
        ' at the Well of Souls. No additional bone is needed.'
      commit(next, 'Reveal', labelOf(h.goal), [], r, bit('Desecration'), true, note)
      if (r !== 1)
        commit(
          next,
          'Reveal',
          labelOf(h.goal),
          supplies([echoes], r === null ? null : 1 - r),
          r === null ? null : r * (2 - r),
          bit('Desecration'),
          true,
          note + ' Use Echoes on a miss. The second reveal is assumed independent.',
        )
    }
  }

  const bone = forAction('Desecration')
  if (bone) {
    for (const orb of bone.materials) {
      const victims = bone.remove.length ? bone.remove.filter((m) => expendable.includes(m)) : [undefined]
      for (const removed of victims) {
        const kept = mods.filter((m) => m !== removed)
        const valid = eligible(
          item.pool,
          kept.map((m) => m.tier!),
          item.level,
          false,
          0,
        ).filter(
          (t) => (!removed || removed.side === t.side) && (!orb.code.endsWith('High') || t.level >= 40),
        )
        for (const side of sides) {
          if (!valid.some((t) => t.side === side)) continue
          const directional = sideCodes('AbyssAdd', side, true)
          if (!bone.omens.some((o) => o.code === directional)) continue
          // At the Well it is possible to stop before revealing. This makes
          // a level-one disposable modifier for Whittling or Light.
          if ((!removed || config.detours) && config.extras) {
            const hidden: Mod = {
              revealFloor: config.detours && orb.code.endsWith('High') ? 40 : undefined,
              text: 'Unrevealed ' + side,
              side,
              origin: 'Desecrated',
              added: true,
              tier: {
                name: 'Unrevealed',
                family: 'Unrevealed',
                side,
                level: 1,
                text: 'Unrevealed ' + side,
                weight: 0,
                stat: null,
              },
            }
            commit(
              changeItem(item, [hidden], removed),
              'Desecration',
              (removed ? removal(removed) : '') + 'Leave ' + side.toLowerCase() + ' unrevealed',
              supplies([directional, orb.code]),
              removed ? 1 / removals(item, bone, orb.code, [directional]).length : 1,
              bit('Desecration'),
              false,
              'The unrevealed modifier occupies one slot and counts as level one for Whittling.',
            )
          }
          for (const h of hits(
            item,
            valid.filter((t) => t.side === side),
            pending,
            'Desecrated',
          )) {
            const next = changeItem(item, [h.mod], removed)
            for (const stack of [[], [directional]]) {
              const loss = removed ? 1 / removals(item, bone, orb.code, stack).length : 1
              for (const echo of config.reveal === 1 ? [false] : [false, true]) {
                const r = config.reveal
                const per = r === null ? null : echo ? r * (2 - r) : r
                const paid = [
                  ...supplies([...stack, orb.code]),
                  ...(echo ? supplies([echoes], r === null ? null : loss * (1 - r)) : []),
                ]
                const effect = (removed ? removal(removed) : '') + labelOf(h.goal)
                const note =
                  'The reveal estimate must include the chance of the correct side and tier.' +
                  (echo ? ' Use Echoes only on a first miss. The second reveal is assumed independent.' : '')
                commit(
                  next,
                  'Desecration',
                  effect,
                  paid,
                  per === null ? null : per * loss,
                  bit('Desecration'),
                  true,
                  note,
                )
                if (!removed && per !== 1) {
                  const retry = paid.map((m) => ({
                    ...m,
                    uses: per && m.uses !== null ? m.uses / per : null,
                  }))
                  retry.push(...supplies([light, 'CurrencyRemoveMod'], per ? (1 - per) / per : null))
                  commit(
                    next,
                    'Repeat desecration',
                    effect,
                    retry,
                    per === null ? null : 1,
                    bit('Desecration') | bit('Annulment'),
                    true,
                    note +
                      ' On a miss use Light and Annulment to restore the prior item. Repeat until success.',
                  )
                }
              }
            }
          }
        }
      }
    }
  }

  if (forAction('Alchemy') && (config.detours || !mods.some((m) => m.added))) {
    const clean = { ...item, mods: item.mods.filter((m) => !m.tier), rarity: 'Normal' as const }
    const pool = eligible(item.pool, [], item.level, false, 0)
    const code = 'CurrencyUpgradeToRare'
    const terminal = alchemyFinish(clean, goal)
    if (terminal) {
      const values = terminal.preview!(() => 0.5, true)
      const next = changeItem(
        clean,
        values.map((v) => ({ ...asMod(item, v.tier, v.value), added: true })),
        undefined,
        'Rare',
      )
      commit(
        next,
        'Orb of Alchemy',
        'Meet the target in four rolls',
        supplies([code]),
        ordinary(terminal.success, pool),
        bit('Alchemy'),
        unknown(pool),
        'The four draws replace every magic modifier. Any qualifying roll order counts.',
        true,
      )
    }
    if (last) return result
    const useful = hits(item, pool, goal.pending([]).concat(extras))
    const ordered = drawOrders(pool, clean)
    for (const four of selections(useful, 4)) {
      if (!config.detours && !four.some((h) => !h.goal.spare)) continue
      const next = changeItem(
        clean,
        four.map((h) => h.mod),
        undefined,
        'Rare',
      )
      if (goal.complete(next.mods)) continue
      const p = ordered(four)
      if (p > 0)
        commit(
          next,
          'Orb of Alchemy',
          four.map((h) => labelOf(h.goal)).join(' · '),
          supplies([code]),
          ordinary(p, pool),
          bit('Alchemy'),
          unknown(pool),
          'Reroll all magic modifiers. All orders of these four families count.',
        )
    }
  }

  // With one goal left either of two rolls can qualify. Include the mass
  // of unrelated second modifiers rather than pricing only perfect pairs.
  if (
    pending.length === 1 &&
    item.rarity === 'Rare' &&
    forAction('Exalted Orb')?.omens.some((m) => m.code === greater)
  ) {
    const g = pending[0]
    for (const orb of possible(item, '')) {
      const all = eligible(item.pool, existing(item), item.level, false, orb.floor)
      for (const side of ['', g.side]) {
        const pool = side ? all.filter((t) => t.side === side) : all
        const hit = hits(item, pool, pending)[0]
        if (!hit || !goal.complete([...mods, hit.mod])) continue
        const weight = sum(pool)
        const counts = sides.map((s) => sideLimit(item.pool, s) - mods.filter((m) => m.side === s).length)
        if ((side ? counts[sides.indexOf(side)] : counts[0] + counts[1]) < 2) continue
        let p = hit.mass / weight
        const cache = new Map<string, number>()
        for (const t of pool) {
          if (t.family === g.family || (t.side === g.side && counts[sides.indexOf(g.side)] === 1)) continue
          let total = cache.get(t.family)
          if (!total) {
            total = sum(
              pool.filter(
                (u) => u.family !== t.family && (u.side !== t.side || counts[sides.indexOf(t.side)] > 1),
              ),
            )
            cache.set(t.family, total)
          }
          if (total) p += (spawnWeight(t) / weight) * (hit.mass / total)
        }
        const pack = side ? [greater, sideCodes('ExaltAdd', side, true), orb.code] : [greater, orb.code]
        commit(
          changeItem(item, [hit.mod]),
          orb.label,
          labelOf(g) + ' on either roll',
          supplies(pack),
          ordinary(p, pool),
          bit('Double exalt'),
          unknown(pool),
          'The other roll can be any legal modifier. It is omitted from the target preview.',
          true,
        )
      }
    }
  }
  return result
}
