import {
  cutoff,
  explicitTargets,
  price,
  materialPrice,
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
import { EX, equipmentOnly, inEx, type Goal } from './market'
import { resistanceBoots } from './samples'

export type Member = { family: string; min?: number; weight?: number }
export type Group = { family: 'count' | 'weight'; min: number; members: Member[] }
export type Wish = { family: string; min: number; members?: never } | Group
export type Plan = {
  target?: Wish[]
  searchTarget?: Wish[]
  // Read older boards without losing their previously saved configurations.
  finals?: Wish[][]
  activeFinal?: number
  raw: string
  family: string
  finish?: string
  min: string
  amounts: PriceMap
  leagueQuotes?: Record<string, PriceMap>
  retry: boolean
  approx: boolean
  selected: string
  sample: boolean
  league: string
  equipmentOnly?: boolean
  omens?: boolean
  previewSeeds?: Record<string, number>
}
export type Saved = { plan: Plan; time: number }
export type Step = Goal & {
  method: Strategy
  instruction?: () => string
  // Absolute probabilities on routes that can finish before the last step.
  reach?: number
  finish?: number
}
export type Route = {
  id: string
  goals?: Goal[]
  preview?: (random: () => number, initial: boolean) => { tier: Tier; value?: number }[]
  steps: Step[]
  materials: Method[]
  rarity: 'Magic' | 'Rare'
  mixedRarity?: boolean
  success: number
  saleKey: string
  missKey: string
}

// A base may be priced in several economies. Never carry a trade quote to
// another league. Changing the goal clears generic sales in every league.
export function changeLeague(plan: Plan, league: string): Plan {
  if (plan.league === league) return plan
  const quotes = { ...plan.leagueQuotes, [plan.league]: equipmentOnly(plan.amounts) }
  const amounts = Object.hasOwn(quotes, league) ? quotes[league] : {}
  delete quotes[league]
  return { ...plan, league, amounts, leagueQuotes: quotes }
}

export function changeGoal(plan: Plan, family: string, min: string): Partial<Plan> {
  function clearSales(values: PriceMap) {
    const amounts = { ...values }
    for (const k of ['win', 'winMagic', 'winBeforeTier', 'winMagicBeforeTier']) delete amounts[k]
    return amounts
  }
  return {
    family,
    min,
    amounts: clearSales(plan.amounts),
    finish: family === plan.family ? plan.finish : undefined,
    leagueQuotes: Object.fromEntries(
      Object.entries(plan.leagueQuotes ?? {}).map(([k, v]) => [k, clearSales(v)]),
    ),
  }
}

// Old plans saved raw roll thresholds. Reopen them on the corresponding
// whole tier without transferring a stricter sale quote to a broader search.
export function tierPlan(plan: Plan): Plan {
  const amounts = equipmentOnly(plan.amounts)
  if (plan.sample && !plan.equipmentOnly) {
    // Previous starter plans stored synthetic prices in the same fields as user edits.
    const defaults: PriceMap = {
      base: parseItem(plan.raw).price || '20',
      win: '80',
      winMagic: '80',
      miss: '19',
      missMagic: '19',
    }
    for (const key of Object.keys(amounts)) {
      const old = key.startsWith('sale_') ? ['80', '420', '2400'][key.split('_').length - 3] : defaults[key]
      if (amounts[key] === old && (!amounts[key + 'Unit'] || amounts[key + 'Unit'] === 'ex'))
        delete amounts[key]
    }
    plan = { ...plan, raw: plan.raw.replace(/\n--------\nNote: ~price 4 exalted$/, '') }
  }
  plan = { ...plan, equipmentOnly: true, amounts }
  if (plan.target || plan.finals) return plan
  const item = parseItem(plan.raw)
  const target = targets(item).find((t) => t.family === plan.family)
  if (!target) return plan
  const min = (plan.min !== '' ? targetTier(target, +plan.min)?.low : undefined) ?? cutoff(target)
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
      plan.omens,
    )
    if (!rows.some((r) => r.id === selected))
      selected = rows.find((r) => signature(r.id) === signature(selected))?.id ?? selected
  }
  return { ...plan, selected, amounts, min: String(min) }
}

export function fresh(raw: string, sample: boolean, league: string): Plan {
  const item = parseItem(raw)
  const choices = explicitTargets(item)
  const example = sample && raw === resistanceBoots.raw
  const target = example ? choices.find((t) => t.family === 'ColdResistance') : choices[0]
  const amounts = { base: sample ? '' : item.price || '', baseUnit: item.unit }
  return {
    raw,
    finish: undefined,
    sample,
    league,
    amounts,
    equipmentOnly: true,
    selected: '',
    previewSeeds: {},
    family: target?.family || '',
    min: target ? String(example ? target.tiers.at(-1)!.low : cutoff(target)) : '',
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

export function route(goals: Step[], separate: boolean): Route {
  const steps = goals.map(pricedStep)
  const rarity = steps[steps.length - 1].method.result
  const materials = steps.flatMap(({ method: m }) => [
    ...(m.omen ? [m.omen] : []),
    m,
    ...(m.follow ? [m.follow] : []),
  ])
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
function finishes(item: Item, first: Step, family: string, approx: boolean, omens = false) {
  const base = afterHit(item, first)
  const target = suffixTargets(base).find((t) => t.family === family)
  if (!target) return { steps: [], missing: false }
  const { plans, missing } = strategies(base, family, target.min, false, approx, omens)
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
  omens = false,
) {
  if (!target || !Number.isFinite(min) || min < 0 || min > target.max) return { rows: [], missing: false }
  min = target.alternatives ? target.min : targetTier(target, min)!.low
  const { plans, missing } = strategies(item, target.family, min, retry, approx, omens)
  const singles = plans.map((method) => route([{ method, target, min }], separate))
  if (retry || !plans.length || target.alternatives) return { rows: singles, missing }
  const ordered = [...singles].sort(
    (a, b) => Number(!!a.steps[0].method.omen) - Number(!!b.steps[0].method.omen) || b.success - a.success,
  )
  const rows: Route[] = []
  if (finish) {
    let incomplete = missing
    for (const single of ordered) {
      const first = single.steps[0]
      const last = finishes(item, first, finish, approx, omens)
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
    if (second && !first.method.omen) {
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
    const last = finishes(item, first, 'AnyT1Resistance', approx, omens).steps.filter(
      (s) => s.method.code === EX + '2',
    )
    rows.splice(2, 0, ...last.map((step) => route([first, step], separate)))
  }
  return { rows: rows.concat(ordered.slice(2)), missing }
}

// Old boards saved price overrides by route. New boards use a single
// quote for the entire target, regardless of which materials are selected.
export function rowQuote(row: Route) {
  return 'sale_route_' + row.rarity + '_' + row.id
}
export function saleSource(row: Route, amounts: PriceMap) {
  if (row.goals) return row.saleKey
  const key = rowQuote(row)
  return Object.hasOwn(amounts, key) ? key : row.saleKey
}
export function economics(r: Route, amounts: PriceMap) {
  const base = inEx(amounts, 'base')
  const win = inEx(amounts, saleSource(r, amounts))
  const miss = inEx(amounts, r.missKey)
  if (r.steps.length === 1 && !r.preview) return price(r.steps[0].method, { ...amounts, base, win, miss })
  const b = quote(base),
    w = quote(win),
    m = r.success === 1 || amounts.recover !== 'yes' ? 0 : quote(miss)
  let reach = 1,
    cost = 0,
    spent = 0,
    loss = 0
  for (const { method, finish } of r.steps) {
    const c = materialPrice(method, amounts)
    if (c === null) return { cost: null, ev: null }
    cost += reach * c
    spent += c
    if (b !== null && m !== null && m < b + spent) loss += reach * (1 - method.success)
    if (finish && b !== null && w !== null && w < b + spent) loss += finish
    reach = Math.max(0, reach * method.success - (finish ?? 0))
  }
  if (b === null || w === null || m === null) return { cost, ev: null }
  if (w < b + spent) loss += reach
  return { cost, ev: { ...value(r.success, b, cost, w, m), loss: Math.min(loss, 1) } }
}

// Rank the complete spend per success even before a sale quote exists.
// Until a base is priced, compare only known material spend and label it as such.
export function rankedRoutes(rows: Route[], amounts: PriceMap, sort: string, compare = false) {
  const pool = compare ? rows.filter((r) => r.steps.length === 1) : rows
  if (sort === 'Crafting steps') return pool
  const base = sort === 'Average cost' ? (quote(inEx(amounts, 'base')) ?? 0) : 0
  return pool
    .map((row) => {
      if (sort === 'Hit chance') return { row, score: -row.success }
      const { cost, ev } = economics(row, amounts)
      const score =
        sort === 'Total profit'
          ? -(ev?.profit ?? -Infinity)
          : cost === null
            ? Infinity
            : (base + cost) / row.success
      return { row, score }
    })
    .sort((a, b) => a.score - b.score)
    .map((r) => r.row)
}

export function resultLine(step: Step, stage: 'first' | 'retry' | 'all' = 'all') {
  if (step.instruction) return step.instruction()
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
