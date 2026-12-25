import {
  cutoff,
  demoCosts,
  price,
  quote,
  strategies,
  suffixTargets,
  targetTier,
  targets,
  value,
  type Method,
  type PriceMap,
  type Strategy,
  type Target,
} from './engine'
import { bounds, parseItem, type Item, type Tier } from './item'
import { CHAOS, DIV, EX, inEx, type Goal, type Snapshot } from './market'
import { resistanceBoots } from './samples'

export type Plan = {
  raw: string
  family: string
  finish?: string
  min: string
  amounts: PriceMap
  retry: boolean
  approx: boolean
  selected: string
  sample: boolean
  league: string
  asOf?: number
  previewSeeds?: Record<string, number>
}
export type Saved = { plan: Plan; time: number }
export type Step = Goal & { method: Strategy }
export type Route = {
  id: string
  steps: Step[]
  materials: Method[]
  rarity: 'Magic' | 'Rare'
  success: number
  saleKey: string
  missKey: string
}

// Old plans saved raw roll thresholds. Reopen them on the corresponding
// whole tier without transferring a stricter sale quote to a broader search.
export function tierPlan(plan: Plan): Plan {
  const item = parseItem(plan.raw)
  const target = targets(item).find((t) => t.family === plan.family)
  if (!target) return plan
  const min = (plan.min !== '' ? targetTier(target, +plan.min)?.low : undefined) ?? cutoff(target)
  const amounts = { ...plan.amounts }
  if (!plan.sample && min < +plan.min) {
    for (const key of ['win', 'winMagic']) {
      if (amounts[key]) {
        amounts[key + 'BeforeTier'] = amounts[key] + ' ' + (amounts[key + 'Unit'] || 'ex') + ' at ' + plan.min
        amounts[key] = ''
      }
    }
  }
  let selected = plan.selected
  if (selected) {
    const signature = (id: string) => id.replace(/-[\d.]+(?=_|$)/g, '')
    const { rows } = routes(
      item,
      target,
      min,
      plan.retry,
      plan.approx,
      amounts.separate === 'yes',
      plan.finish,
    )
    if (!rows.some((r) => r.id === selected))
      selected = rows.find((r) => signature(r.id) === signature(selected))?.id ?? selected
  }
  return { ...plan, selected, amounts, min: String(min) }
}

export function fresh(raw: string, sample: boolean, league: string, snapshot?: Snapshot): Plan {
  const item = parseItem(raw)
  const choices = targets(item)
  const target =
    sample && raw === resistanceBoots.raw ? choices.find((t) => t.family === 'AnyT1Resistance') : choices[0]
  const current = snapshot?.league === league ? snapshot : undefined
  const amounts = sample
    ? { ...demoCosts, base: item.price || '20', win: '80', miss: '19', [CHAOS]: '5', [DIV]: '100' }
    : { ...current?.prices, base: item.price || '', baseUnit: item.unit, [EX]: '1' }
  return {
    raw,
    finish: undefined,
    sample,
    league,
    amounts,
    asOf: sample ? undefined : current?.hour,
    selected: '',
    previewSeeds: {},
    family: target?.family || '',
    min: target ? String(cutoff(target)) : '',
    retry: false,
    approx: sample,
  }
}

function winningTiers(method: Strategy, stage: 'first' | 'retry' | 'all') {
  const pools = new Set<typeof method.rolls>()
  if (stage !== 'retry') pools.add(method.rolls)
  if (method.follow && stage !== 'first') {
    for (const roll of method.rolls) if (roll.next) pools.add(roll.next)
  }
  const tiers = new Set<Tier>()
  for (const pool of pools) {
    for (const roll of pool) if (roll.hit) tiers.add(roll.tier)
  }
  return [...tiers]
}

// A currency floor or a fixed essence can guarantee a better tier than
// requested. Price the weakest possible success, including any retry path.
function pricedStep(step: Step): Step {
  if (step.target.alternatives) return step
  const low = Math.min(...winningTiers(step.method, 'all').map((t) => bounds(t.text)!.low))
  return low === step.min ? step : { ...step, min: low }
}

function route(goals: Step[], separate: boolean): Route {
  const steps = goals.map(pricedStep)
  const rarity = steps[steps.length - 1].method.result
  const materials = steps.flatMap(({ method: m }) => (m.follow ? [m, m.follow] : [m]))
  const outcome = steps.map((s) => s.target.family + '-' + s.min).join('_')
  const saleKey =
    steps.length === 1 && steps[0].min === goals[0].min
      ? separate && rarity === 'Magic'
        ? 'winMagic'
        : 'win'
      : 'sale_' + rarity + '_' + outcome
  const missKey = steps.length === 1 && separate && rarity === 'Magic' ? 'missMagic' : 'miss'
  return {
    id: materials.map((m) => m.code).join('/') + '-' + outcome,
    steps,
    materials,
    rarity,
    success: steps.reduce((p, s) => p * s.method.success, 1),
    saleKey,
    missKey,
  }
}

// Qualifying tiers in a family occupy the same slot and block the same family.
// Continue only on a hit. Miss-based retries are independent alternatives.
function afterHit(item: Item, step: Step): Item {
  const tier = step.method.rolls.find((r) => r.hit > 0)!.tier
  return {
    ...item,
    rarity: step.method.result,
    mods: [...item.mods, { side: tier.side, tier, text: tier.text }],
  }
}

function nextStep(item: Item, variant: number, approx: boolean) {
  const next = targets(item).filter((t) => !t.alternatives)
  // Prefer movement and resistance rolls when a useful slot is available.
  const preferred = [
    'MovementVelocity',
    'AllResistances',
    'ColdResistance',
    'LightningResistance',
    'FireResistance',
    'ChaosResistance',
    'IncreasedLife',
  ]
  const choices = [...preferred.map((f) => next.find((t) => t.family === f)), ...next].filter(
    (t): t is Target => !!t,
  )
  for (const target of new Set(choices)) {
    const min = cutoff(target)
    const { plans } = strategies(item, target.family, min, false, approx)
    const matches = plans.filter((p) => !p.fixed)
    const method = matches[variant] || matches[0] || plans[0]
    if (method) return { target, min, method }
  }
}

// A group is terminal. Resolve its members after the first hit, since
// that affix may have filled the last suffix or blocked one of the families.
function finishes(item: Item, first: Step, family: string, approx: boolean) {
  const base = afterHit(item, first)
  const target = suffixTargets(base).find((t) => t.family === family)
  if (!target) return { steps: [], missing: false }
  const { plans, missing } = strategies(base, family, target.min, false, approx)
  return { steps: plans.map((method) => ({ target, min: target.min, method })), missing }
}

export function routes(
  item: Item,
  target: Target | undefined,
  min: number,
  retry: boolean,
  approx: boolean,
  separate: boolean,
  finish?: string,
) {
  if (!target || !Number.isFinite(min) || min < 0 || min > target.max) return { rows: [], missing: false }
  min = target.alternatives ? target.min : targetTier(target, min)!.low
  const { plans, missing } = strategies(item, target.family, min, retry, approx)
  const singles = plans.map((method) => route([{ method, target, min }], separate))
  if (retry || !plans.length || target.alternatives) return { rows: singles, missing }
  const ordered = [...singles].sort((a, b) => b.success - a.success)
  const rows: Route[] = []
  if (finish) {
    let incomplete = missing
    for (const single of ordered) {
      const first = single.steps[0]
      const last = finishes(item, first, finish, approx)
      incomplete ||= last.missing
      for (const step of last.steps) rows.push(route([first, step], separate))
    }
    return { rows, missing: incomplete }
  }
  // Include different lengths and entry methods, keeping the complete one-step list.
  for (const [index, single] of ordered.slice(0, 2).entries()) {
    const first = single.steps[0]
    const intermediate = afterHit(item, first)
    const second = nextStep(intermediate, index, approx)
    if (second) {
      rows.push(route([first, second], separate))
      if (index === 0) {
        const alt = nextStep(intermediate, 1, approx)!
        const third = nextStep(afterHit(intermediate, alt), 2, approx)
        if (third) rows.push(route([first, alt, third], separate))
      }
    }
    rows.push(single)
  }
  // An eligible essence guarantees the entire tier on the first step.
  for (const single of ordered) {
    const first = single.steps[0]
    if (!first.method.fixed || !first.method.code.startsWith('CurrencyGreaterEssence')) continue
    const last = finishes(item, first, 'AnyT1Resistance', approx).steps.find(
      (s) => s.method.code === EX + '2',
    )
    if (last) rows.splice(2, 0, route([first, last], separate))
  }
  return { rows: rows.concat(ordered.slice(2)), missing }
}

export function withExamples(plan: Plan, rows: Route[]): PriceMap {
  const result = { ...plan.amounts }
  if (plan.sample) {
    result[CHAOS] ??= '5'
    result[DIV] ??= '100'
    for (const r of rows) {
      result[r.saleKey] ??= r.steps.length === 3 ? '2400' : r.steps.length === 2 ? '420' : '80'
      result[r.missKey] ??= result.miss
      for (const m of r.materials) result[m.code] ??= '4'
    }
  }
  return result
}

export function economics(r: Route, amounts: PriceMap) {
  const base = inEx(amounts, 'base')
  const win = inEx(amounts, r.saleKey)
  const miss = inEx(amounts, r.missKey)
  if (r.steps.length === 1) return price(r.steps[0].method, { ...amounts, base, win, miss })
  const b = quote(base),
    w = quote(win),
    m = r.success === 1 || amounts.recover !== 'yes' ? 0 : quote(miss)
  let reach = 1,
    cost = 0,
    spent = 0,
    loss = 0
  for (const { method } of r.steps) {
    const c = quote(amounts[method.code])
    if (c === null) return { cost: null, ev: null }
    cost += reach * c
    spent += c
    if (b !== null && m !== null && m < b + spent) loss += reach * (1 - method.success)
    reach *= method.success
  }
  if (b === null || w === null || m === null) return { cost, ev: null }
  if (w < b + spent) loss += reach
  return { cost, ev: { ...value(reach, b, cost, w, m), loss: Math.min(loss, 1) } }
}

export function resultLine(step: Step, stage: 'first' | 'retry' | 'all' = 'all') {
  if (step.target.alternatives)
    return (
      step.target.label +
      ' · ' +
      step.target.alternatives.map((t) => t.family.replace('Resistance', '')).join(' / ')
    )
  const tiers = winningTiers(step.method, stage)
  const ranges = tiers.map((t) => bounds(t.text)!)
  const low = Math.min(...ranges.map((r) => r.low))
  const high = Math.max(...ranges.map((r) => r.high))
  const rank = targetTier(step.target, low)!.rank
  const label = 'T' + rank + (tiers.length > 1 ? ' or better' : '')
  return (
    label +
    ' · ' +
    tiers[0].text.replace(/\([\d.]+-[\d.]+\)|\d+(?:\.\d+)?/, low === high ? String(low) : low + '–' + high)
  )
}
