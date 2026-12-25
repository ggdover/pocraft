import {
  cutoff,
  demoCosts,
  price,
  quote,
  resistanceFinish,
  strategies,
  targets,
  value,
  type Method,
  type PriceMap,
  type Strategy,
  type Target,
} from './engine'
import { bounds, parseItem, type Item } from './item'
import { CHAOS, DIV, EX, inEx, type Goal, type Snapshot } from './market'

export type Plan = {
  raw: string
  family: string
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

export function fresh(raw: string, sample: boolean, league: string, snapshot?: Snapshot): Plan {
  const item = parseItem(raw)
  const target = targets(item)[0]
  const current = snapshot?.league === league ? snapshot : undefined
  const amounts = sample
    ? { ...demoCosts, base: item.price || '20', win: '80', miss: '19', [CHAOS]: '5', [DIV]: '100' }
    : { ...current?.prices, base: item.price || '', baseUnit: item.unit, [EX]: '1' }
  return {
    raw,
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

function route(steps: Step[], separate: boolean): Route {
  const rarity = steps[steps.length - 1].method.result
  const materials = steps.flatMap(({ method: m }) => (m.follow ? [m, m.follow] : [m]))
  const outcome = steps.map((s) => s.target.family + '-' + s.min).join('_')
  const saleKey =
    steps.length === 1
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
  const next = targets(item)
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
    const min = target.family.endsWith('Resistance') ? Math.min(30, cutoff(target)) : cutoff(target)
    const { plans } = strategies(item, target.family, min, false, approx)
    const matches = plans.filter((p) => !p.fixed)
    const method = matches[variant] || matches[0] || plans[0]
    if (method) return { target, min, method }
  }
}

export function routes(
  item: Item,
  target: Target | undefined,
  min: number,
  retry: boolean,
  approx: boolean,
  separate: boolean,
) {
  if (!target || !Number.isFinite(min) || min < 0 || min > target.max) return { rows: [], missing: false }
  const { plans, missing } = strategies(item, target.family, min, retry, approx)
  const singles = plans.map((method) => route([{ method, target, min }], separate))
  if (retry || !plans.length) return { rows: singles, missing }
  const ordered = [...singles].sort((a, b) => b.success - a.success)
  const rows: Route[] = []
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
  // Keep the selected minimum on the essence. Only spend the Greater
  // Exalted Orb on a qualifying result with at least one available T1.
  for (const single of ordered) {
    const first = single.steps[0]
    if (!first.method.fixed || !first.method.code.startsWith('CurrencyGreaterEssence')) continue
    const finish = resistanceFinish(afterHit(item, first), approx)
    if (finish) rows.splice(2, 0, route([first, finish], separate))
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
    m = r.success === 1 ? 0 : quote(miss)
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

export function resultLine(step: Step) {
  if (step.target.alternatives)
    return (
      step.target.label +
      ' · ' +
      step.target.alternatives.map((t) => t.family.replace('Resistance', '')).join(' / ')
    )
  const tiers = step.method.rolls.filter((r) => r.hit > 0).map((r) => r.tier)
  const ranges = tiers.map((t) => bounds(t.text)!)
  const low = +Math.max(
    Math.min(...ranges.map((r) => r.low)),
    Math.ceil(step.min / step.target.step - 1e-8) * step.target.step,
  ).toFixed(2)
  const high = Math.max(...ranges.map((r) => r.high))
  return tiers[0].text.replace(
    /\([\d.]+-[\d.]+\)|\d+(?:\.\d+)?/,
    low === high ? String(low) : low + '–' + high,
  )
}
