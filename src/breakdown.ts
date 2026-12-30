import { quote, spawnWeight, type Method, type PriceMap, type Strategy } from './engine'
import { inEx } from './market'
import { economics, saleSource, type Route, type Step } from './routes'

export function weightTotals(method: Strategy) {
  if (method.choices)
    return { total: method.rolls.length, qualifying: method.rolls.reduce((sum, r) => sum + r.hit, 0) }
  if (method.fixed) return { total: 1, qualifying: 1 }
  const total = method.rolls.reduce((sum, r) => sum + spawnWeight(r.tier), 0)
  const qualifying = method.rolls.reduce((sum, r) => sum + spawnWeight(r.tier) * r.hit, 0)
  return { total, qualifying }
}

type Input = {
  step?: Step
  method?: Method
  retry?: boolean
  chance?: number
  reach: number
  quantity: number
  each: number | null
  total: number | null
}

// A batch fails only if every independent base fails. Keep small hit
// probabilities accurate and distinguish rounded near-certainty from 100%.
export function attemptOdds(success: number, tries: number) {
  if (!Number.isSafeInteger(tries) || tries < 1) return null
  const logMiss = tries * Math.log1p(-success)
  return { hit: -Math.expm1(logMiss), miss: Math.exp(logMiss) }
}

export type Breakdown = ReturnType<typeof breakdown>

// Each new base starts an independent attempt. Over repeated attempts until
// one success, an input used with probability q is consumed q / p times.
export function breakdown(row: Route, amounts: PriceMap) {
  const { cost, ev } = economics(row, amounts)
  const attempts = 1 / row.success
  const misses = attempts - 1
  const batch = Math.ceil(+attempts.toPrecision(14))
  const batchOdds = attemptOdds(row.success, batch)!
  const base = quote(inEx(amounts, 'base'))
  const sale = quote(inEx(amounts, saleSource(row, amounts)))
  const recovery = misses === 0 || amounts.recover !== 'yes' ? 0 : quote(inEx(amounts, row.missKey))
  const inputs: Input[] = []
  function add(
    each: number | null,
    reach: number,
    step?: Step,
    chance?: number,
    retry = false,
    omen?: Method,
  ) {
    const quantity = reach * attempts
    inputs.push({
      step,
      method: omen ?? (retry ? step!.method.follow : step?.method),
      retry,
      chance,
      reach,
      quantity,
      each,
      total: each === null ? null : quantity * each,
    })
  }
  add(base, 1)
  let reach = 1
  for (const step of row.steps) {
    reach = step.reach ?? reach
    const m = step.method
    const direct = m.follow ? m.rolls.reduce((sum, r) => sum + r.chance * r.hit, 0) : m.success
    if (m.extraOmen) add(quote(amounts[m.extraOmen.code]), reach, undefined, undefined, false, m.extraOmen)
    if (m.omen) add(quote(amounts[m.omen.code]), reach, undefined, undefined, false, m.omen)
    add(quote(amounts[m.code]), reach, step, direct)
    // Only eligible misses spend another orb. The retry chance is conditional
    // on reaching that branch, with a different pool for each first miss.
    if (m.follow) {
      add(quote(amounts[m.follow.code]), reach * m.second, step, (m.success - direct) / m.second, true)
    }
    reach *= m.success
  }
  const total = base === null || cost === null ? null : base + cost
  const spent = total === null ? null : total * attempts
  const materials = cost === null ? null : cost * attempts
  const recovered = recovery === null ? null : recovery * misses
  const netCost = spent === null || recovered === null ? null : spent - recovered
  return {
    attempts,
    perAttempt: { base, materials: cost, total },
    misses,
    inputs,
    batch,
    batchOdds,
    sale,
    recovery,
    spent,
    materials,
    recovered,
    netCost,
    profit: ev?.profit ?? null,
  }
}
