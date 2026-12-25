import { quote, spawnWeight, type Method, type PriceMap, type Strategy } from './engine'
import { bounds } from './item'
import { inEx } from './market'
import { economics, type Route, type Step } from './routes'

export function weightTotals(method: Strategy) {
  if (method.fixed) {
    const { low, high, step } = bounds(method.fixed.text)!
    const total = Math.round((high - low) / step) + 1
    return { total, qualifying: Math.round(total * method.success) }
  }
  // Partial tiers contribute only the share of their rolls above the minimum.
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

// Each new base starts an independent attempt. Over repeated attempts until
// one success, an input used with probability q is consumed q / p times.
export function breakdown(row: Route, amounts: PriceMap) {
  const { cost, ev } = economics(row, amounts)
  const attempts = 1 / row.success
  const misses = attempts - 1
  const batch = Math.ceil(+attempts.toPrecision(14))
  const batchChance = -Math.expm1(batch * Math.log1p(-row.success))
  const base = quote(inEx(amounts, 'base'))
  const sale = quote(inEx(amounts, row.saleKey))
  const recovery = misses === 0 ? 0 : quote(inEx(amounts, row.missKey))
  const inputs: Input[] = []
  function add(each: number | null, reach: number, step?: Step, chance?: number, retry = false) {
    const quantity = reach * attempts
    inputs.push({
      step,
      method: retry ? step!.method.follow : step?.method,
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
    const m = step.method
    const direct = m.follow ? m.rolls.reduce((sum, r) => sum + r.chance * r.hit, 0) : m.success
    add(quote(amounts[m.code]), reach, step, direct)
    // Only eligible misses spend another orb. The retry chance is conditional
    // on reaching that branch, with a different pool for each first miss.
    if (m.follow) {
      add(quote(amounts[m.follow.code]), reach * m.second, step, (m.success - direct) / m.second, true)
    }
    reach *= m.success
  }
  const spent = base === null || cost === null ? null : (base + cost) * attempts
  const recovered = recovery === null ? null : recovery * misses
  const netCost = spent === null || recovered === null ? null : spent - recovered
  return {
    attempts,
    misses,
    inputs,
    batch,
    batchChance,
    sale,
    recovery,
    spent,
    recovered,
    netCost,
    profit: ev ? ev.profit * attempts : null,
    perAttempt: ev?.profit ?? null,
  }
}
