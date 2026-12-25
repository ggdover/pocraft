import { bounds, type Item, type Mod } from './item'
import { targetTier, type PriceMap, type Target } from './engine'

export const EX = 'CurrencyAddModToRare'
export const DIV = 'CurrencyModValues'
export const CHAOS = 'CurrencyRerollRare'
export const units = {
  ex: { name: 'Exalted Orb', code: EX },
  chaos: { name: 'Chaos Orb', code: CHAOS },
  div: { name: 'Divine Orb', code: DIV },
}
export type Unit = keyof typeof units

export function rate(values: PriceMap, unit: Unit) {
  if (unit === 'ex') return 1
  const n = Number(values[units[unit].code])
  return n > 0 && Number.isFinite(n) ? n : null
}

export function currencyAmount(n: number, unit: Unit, signed = false) {
  const digits = Math.abs(n) < 0.01 ? 5 : unit === 'div' ? 4 : 2
  const amount = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: digits })
  const sign = n < 0 ? '−' : n > 0 && signed ? '+' : ''
  return sign + (amount === '0' && n !== 0 ? '<0.00001' : amount) + ' ' + unit
}

export function inEx(values: PriceMap, key: string) {
  const unit = (values[key + 'Unit'] || 'ex') as Unit
  const factor = rate(values, unit)
  return factor && values[key]?.trim() ? String(Number(values[key]) * factor) : ''
}
export type Settings = { league: string; client: string; contact: string }
export type Snapshot = { league: string; hour: number; prices: PriceMap }
export const equipmentKeys = ['base', 'win', 'miss', 'winMagic', 'missMagic']

// Keep the original quote in its entered unit. Only the calculation uses normalized values.
export function normalized(values: PriceMap, separateMagic = false) {
  const amounts = { ...values }
  for (const key of equipmentKeys) {
    if (values[key + 'Unit']) amounts[key] = inEx(values, key)
  }
  if (separateMagic) {
    amounts.win = amounts.winMagic
    amounts.miss = amounts.missMagic
  }
  return amounts
}

type Market = { league: string; volume_traded: Record<string, number> }
export function exchange(data: { markets: Market[]; next_change_id: number }, league: string): Snapshot {
  if (!Array.isArray(data?.markets) || !Number.isInteger(data.next_change_id))
    throw Error('Expected a Currency Exchange JSON digest.')
  const prefix = 'Metadata/Items/Currency/'
  const prices: PriceMap = { [EX]: '1' }
  for (const market of data.markets) {
    if (market.league !== league) continue
    const volumes = market.volume_traded
    const ex = volumes[prefix + EX]
    if (!(ex > 0)) continue
    for (const [id, n] of Object.entries(volumes)) {
      if (n > 0 && /^Metadata\/Items\/Currency\/Currency\w+$/.test(id) && Number.isFinite(ex / n))
        prices[id.slice(prefix.length)] = String(+(ex / n).toPrecision(6))
    }
  }
  if (Object.keys(prices).length === 1)
    throw Error('No direct Exalted Orb quotes for this league and hour. Previous prices kept.')
  return { league, hour: (data.next_change_id - 3600) * 1000, prices }
}

// Construct a user-opened link. No requests to the game's internal trade API.
export type Goal = { target: Target; min: number }
// Use the verified first stat range on a retained modifier. Unknown tiers
// and fixed stats keep the original value. Starting item searches stay exact.
export function retainedMinimum(mod: Mod) {
  const range = mod.display?.match(/\d+(?:\.\d+)?(\([\d.]+-[\d.]+\))?/)?.[1]
  return range ? bounds(range)?.low : mod.number
}

export function goalMinimum(target: Target, min: number) {
  return targetTier(target, min)?.low ?? min
}

export function searchGoal({ target, min }: Goal) {
  if (target.alternatives)
    return (
      'Any T1 · ' +
      target.alternatives
        .map((t) => t.family.replace('Resistance', '') + ' ≥ ' + bounds(t.text)!.low + '%')
        .join(' / ')
    )
  const tier = targetTier(target, min)
  return target.label + (tier ? ' · T' + tier.rank : '') + ' ≥ ' + goalMinimum(target, min)
}

export function tradeLink(
  item: Item,
  league: string,
  rarity: string,
  target?: Target,
  min?: number,
  extra: Goal[] = [],
) {
  const stats = item.mods.flatMap((m) =>
    m.tier?.stat && m.number !== undefined
      ? [
          {
            id: 'explicit.stat_' + m.tier.stat,
            value: { min: target ? retainedMinimum(m) : m.number },
            disabled: false,
          },
        ]
      : [],
  )
  if (target?.tier.stat && min !== undefined)
    stats.push({
      id: 'explicit.stat_' + target.tier.stat,
      value: { min: goalMinimum(target, min) },
      disabled: false,
    })
  const groups = []
  for (const g of extra) {
    if (g.target.alternatives) {
      const filters = g.target.alternatives.flatMap((t) =>
        t.stat
          ? [{ id: 'explicit.stat_' + t.stat, value: { min: bounds(t.text)!.low }, disabled: false }]
          : [],
      )
      if (filters.length) groups.push({ type: 'count', value: { min: 1 }, filters })
    } else if (g.target.tier.stat)
      stats.push({
        id: 'explicit.stat_' + g.target.tier.stat,
        value: { min: goalMinimum(g.target, g.min) },
        disabled: false,
      })
  }
  const request = {
    query: {
      status: { option: 'online' },
      type: item.base,
      ...(rarity === 'Unique' ? { name: item.name } : {}),
      stats: [{ type: 'and', filters: stats }, ...groups],
      filters: {
        type_filters: { filters: { rarity: { option: rarity.toLowerCase() } } },
        misc_filters: {
          filters: {
            corrupted: { option: String(item.flags.some((f) => /corrupted/i.test(f))) },
            ...(item.level && !target ? { ilvl: { min: item.level } } : {}),
          },
        },
      },
    },
    sort: { price: 'asc' },
  }
  return (
    'https://www.pathofexile.com/trade2/search/poe2/' +
    encodeURIComponent(league) +
    '?q=' +
    encodeURIComponent(JSON.stringify(request))
  )
}
