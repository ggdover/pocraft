import currencyNames from './data/exchangeNames.json'
import bases from './data/bases.json'
import { bounds, type Item, type Mod } from './item'
import { statUnit, targetTier, type PriceMap, type Target } from './engine'

export const EX = 'CurrencyAddModToRare'
export const DIV = 'CurrencyModValues'
export const CHAOS = 'CurrencyRerollRare'
export const units = {
  ex: { name: 'Exalted Orb', code: EX },
  chaos: { name: 'Chaos Orb', code: CHAOS },
  div: { name: 'Divine Orb', code: DIV },
}
export type Unit = keyof typeof units

// Explicit suffixes take precedence over the field's current unit. Keep
// quotes in their original unit so each new exchange hour can reprice them.
export function parsePrice(text: string, fallback: Unit = 'ex') {
  const match =
    /^(\d+(?:[.,]\d*)?|[.,]\d+)\s*(e|ex|exalts?|exalted(?: orbs?)?|c|chaos(?: orbs?)?|d|divs?|divines?(?: orbs?)?)?$/i.exec(
      text.trim(),
    )
  if (!match) return null
  const value = match[1].replace(',', '.')
  if (!Number.isFinite(Number(value))) return null
  const suffix = match[2]?.toLowerCase()
  const unit: Unit = !suffix
    ? fallback
    : suffix.startsWith('e')
      ? 'ex'
      : suffix.startsWith('d')
        ? 'div'
        : 'chaos'
  return { value, unit }
}

export function rate(values: PriceMap, unit: Unit) {
  if (unit === 'ex') return 1
  const n = Number(values[units[unit].code])
  return n > 0 && Number.isFinite(n) ? n : null
}

const twoDecimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const tinyExalts = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 })

export function currencyNumber(value: number, unit: Unit) {
  if (value > 0 && value < 0.01) return unit === 'ex' ? tinyExalts.format(value) : '<0.01'
  return twoDecimals.format(value)
}

export function currencyAmount(n: number, unit: Unit, signed = false) {
  const sign = n < 0 ? '−' : n > 0 && signed ? '+' : ''
  return sign + currencyNumber(Math.abs(n), unit) + ' ' + unit
}

// The planner stores costs in exalts. Pick a readable unit for each unrounded
// value independently, using only rates from this league and exchange hour.
export function displayPrice(exalts: number | null, unit: Unit, amounts: PriceMap, signed = false) {
  let factor = rate(amounts, unit)
  if (exalts === null || !Number.isFinite(exalts) || !factor) return { unit, text: '—' }
  // Compare in exalts so an exact tenth stays in its unit even when
  // dividing the amount by the exchange rate rounds down (e.g. 0.3 / 3).
  const belowTenth = (exPerUnit: number) => Math.abs(exalts) < exPerUnit / 10
  if (exalts !== 0 && unit !== 'ex' && belowTenth(factor)) {
    const chaos = unit === 'div' ? rate(amounts, 'chaos') : null
    if (chaos && !belowTenth(chaos)) {
      unit = 'chaos'
      factor = chaos
    } else {
      unit = 'ex'
      factor = 1
    }
  }
  return { unit, text: currencyAmount(exalts / factor, unit, signed) }
}

export function moneyFor(amounts: PriceMap, unit: Unit) {
  return (value: number | null, signed = false) => displayPrice(value, unit, amounts, signed).text
}

export function inEx(values: PriceMap, key: string) {
  const unit = (values[key + 'Unit'] || 'ex') as Unit
  const factor = rate(values, unit)
  const raw = values[key]?.trim()
  if (!factor || !raw || !/^([0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(raw)) return ''
  const total = Number(raw) * factor
  return Number.isFinite(total) ? String(total) : ''
}
export const tradeTypes = {
  securable: 'Instant Buyout',
  online: 'In Person Online',
  available: 'Instant Buyout or Online',
  any: 'Any',
} as const
export type TradePreferences = {
  league: string
  tradeStatus: keyof typeof tradeTypes
}
export type Settings = TradePreferences & {
  client: string
  contact: string
  auto?: boolean
  manual?: boolean
  source?: Digest['source']
}
export type Snapshot = {
  league: string
  hour: number
  prices: PriceMap
  volume: Record<string, number>
  via: PriceMap
  names?: PriceMap
}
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

// An exchange snapshot is shared between plans. Keep only user equipment
// quotes, their original units and resale settings on individual plans.
export function equipmentOnly(values: PriceMap): PriceMap {
  return Object.fromEntries(
    Object.entries(values).filter(([k]) =>
      /^(?:base|win(?:Magic)?|miss(?:Magic)?)(?:BeforeTier|Unit)?$|^(?:recover|separate)$|^sale_|^start_(?:Normal|Magic|Rare)_/.test(
        k,
      ),
    ),
  )
}

export const HOUR = 3600000
export const latestHour = (now = Date.now()) => Math.floor(now / HOUR) * HOUR - HOUR
export type Digest = { hour: number; snapshots: Snapshot[]; source: 'file' | 'api' | 'scout' }
type Market = { league: string; volume_traded: Record<string, number> }

export function retiredCraft(code: string) {
  const key = code.replace(/^Currency\//, '')
  return (
    key === 'Expedition/Expedition2LogbookSpecial' ||
    key === 'ConquerorsReforgeVampireJewel' ||
    (/^Omen/.test(key) && !Object.hasOwn(currencyNames, key)) ||
    /^SoulCores\/RuneAccuracy(?:Lesser|Greater|Perfect)?$/.test(key)
  )
}
function codeFor(id: string) {
  if (!/^Metadata\/Items\/[\w./-]+$/.test(id)) return
  const path = id.slice('Metadata/Items/'.length)
  if (!path.includes('/') || path.includes('..')) return
  if (retiredCraft(path)) return
  // Only short known currency namespaces can overlap the plan key space.
  const code = path.slice(9)
  return path.startsWith('Currency/') && Object.hasOwn(currencyNames, code) ? code : path
}
// Old snapshots used a full currency path for IDs that were unknown when
// the quote was saved. Preserve the prices, volume and source hour together.
export function currentSnapshot(snapshot: Snapshot): Snapshot {
  function migrate<T>(table: Record<string, T>) {
    const mapped: Record<string, T> = {}
    for (const [code, value] of Object.entries(table)) {
      if (retiredCraft(code)) continue
      const key = code.startsWith('Currency/') ? codeFor('Metadata/Items/' + code) : code
      if (key && (key === code || !Object.hasOwn(table, key))) mapped[key] = value
    }
    return mapped
  }
  return {
    ...snapshot,
    prices: migrate(snapshot.prices),
    volume: migrate(snapshot.volume),
    via: migrate(snapshot.via),
    ...(snapshot.names ? { names: migrate(snapshot.names) } : {}),
  }
}
export function digest(
  data: { markets: Market[]; next_change_id: number },
  source: Digest['source'] = 'file',
  requested?: number,
): Digest {
  const next = data?.next_change_id
  if (
    !Array.isArray(data?.markets) ||
    !Number.isSafeInteger(next) ||
    next < 3600 ||
    next % 3600 ||
    next * 1000 > Date.now()
  )
    throw Error('Expected a completed GGG Currency Exchange hourly digest.')
  const hour = next * 1000 - HOUR
  if (requested !== undefined && hour !== requested)
    throw Error('GGG has not published the requested hour. Waiting until the next hour.')
  type Pair = [string, number]
  const groups = new Map<string, [Pair, Pair][]>()
  for (const market of data.markets) {
    if (typeof market?.league !== 'string' || !market.league.trim() || !market.volume_traded) continue
    const entries = Object.entries(market.volume_traded)
    if (entries.length !== 2 || entries.some(([, n]) => !Number.isSafeInteger(n) || n <= 0)) continue
    const [[a, x], [b, y]] = entries
    const left = codeFor(a),
      right = codeFor(b)
    if (!left || !right || left === right) continue
    if (!groups.has(market.league)) groups.set(market.league, [])
    groups.get(market.league)!.push([
      [left, x],
      [right, y],
    ])
  }
  if (!groups.size) throw Error('This digest contains no valid currency pairs.')
  const snapshots: Snapshot[] = []
  for (const [league, pairs] of groups) {
    const prices: PriceMap = { [EX]: '1' },
      via: PriceMap = {},
      volume: Record<string, number> = {}
    // Prefer a direct pair. Only allow a single bridge backed by an
    // independent direct divine/ex or chaos/ex market in the same digest.
    const book = new Map<string, Map<string, number>>()
    for (const [a, b] of pairs) {
      for (const [[code, qty], [other, n]] of [
        [a, b],
        [b, a],
      ]) {
        volume[code] = (volume[code] || 0) + qty
        if (!book.has(other)) book.set(other, new Map())
        book.get(other)!.set(code, n / qty)
      }
    }
    const direct = book.get(EX)
    for (const [code, n] of direct || []) {
      prices[code] = String(n)
      via[code] = EX
    }
    for (const bridge of [DIV, CHAOS]) {
      const factor = direct?.get(bridge)
      if (!factor) continue
      for (const [code, n] of book.get(bridge) || []) {
        if (prices[code]) continue
        prices[code] = String(n * factor)
        via[code] = bridge
      }
    }
    snapshots.push({ league, hour, prices, via, volume })
  }
  return { hour, source, snapshots }
}

export function exchange(data: Parameters<typeof digest>[0], league: string) {
  const snapshot = digest(data).snapshots.find((s) => s.league === league)
  if (!snapshot) throw Error('League missing from the exchange digest.')
  return snapshot
}

export const seasonalLeague = 'Conquerors of Wraeclast'
// Older builds copied the selected base's league into settings. Migrate
// their Standard default once. After a selection, the saved league wins.
export function plannerSettings(saved: Partial<Settings> = {}): Settings {
  const hasTradeChoice = !!saved.tradeStatus && Object.hasOwn(tradeTypes, saved.tradeStatus)
  const league = saved.league?.trim()
  return {
    client: '',
    contact: '',
    ...saved,
    league: league && (hasTradeChoice || league !== 'Standard') ? league : seasonalLeague,
    tradeStatus: hasTradeChoice ? saved.tradeStatus! : 'securable',
  }
}

export const scoutLeagues = [seasonalLeague, 'Standard', 'HC ' + seasonalLeague, 'Hardcore']
type ScoutPair = {
  CurrencyExchangeSnapshotId: number
  CurrencyOne: { BaseItemTypeId: string; Text: string }
  CurrencyTwo: { BaseItemTypeId: string; Text: string }
  CurrencyOneData: { VolumeTraded: number }
  CurrencyTwoData: { VolumeTraded: number }
  Volume: number
}

// Scout serves the hour and pairs separately. Reject a rollover during the
// two calls. Its value in reference currency is only a consistency check.
export function scoutDigest(
  data: { summary: { Epoch: number; Volume: number }; pairs: ScoutPair[] },
  league: string,
): Digest {
  const { summary, pairs } = data
  if (
    !scoutLeagues.includes(league) ||
    !Number.isSafeInteger(summary?.Epoch) ||
    !Number.isFinite(summary.Volume) ||
    !Array.isArray(pairs) ||
    !Number.isSafeInteger(pairs[0]?.CurrencyExchangeSnapshotId)
  )
    throw Error('No valid Scout exchange snapshot for ' + league + '.')
  let total = 0
  const names: PriceMap = {}
  const markets = pairs.map((row) => {
    if (
      row.CurrencyExchangeSnapshotId !== pairs[0].CurrencyExchangeSnapshotId ||
      !Number.isFinite(row.Volume)
    )
      throw Error('Scout returned different exchange hours. Waiting for the next update.')
    total += row.Volume
    for (const currency of [row.CurrencyOne, row.CurrencyTwo]) {
      const code = codeFor(currency.BaseItemTypeId)
      if (code && typeof currency.Text === 'string') names[code] = currency.Text
    }
    return {
      league,
      volume_traded: {
        [row.CurrencyOne.BaseItemTypeId]: row.CurrencyOneData.VolumeTraded,
        [row.CurrencyTwo.BaseItemTypeId]: row.CurrencyTwoData.VolumeTraded,
      },
    }
  })
  if (Math.abs(summary.Volume - total) > Math.max(0.00001, pairs.length * 1e-8, summary.Volume * 1e-10))
    throw Error('Scout exchange volumes changed during the update. Waiting for a consistent hour.')
  const result = digest({ next_change_id: summary.Epoch + 3600, markets }, 'scout')
  result.snapshots[0].names = names
  return result
}

export function weightsLink(item: Pick<Item, 'base'>) {
  const key = (bases as Record<string, string>)[item.base]
  return 'https://poe2db.tw/us/' + (key ? key + '#ModifiersCalc' : 'Modifiers')
}

export function compareLinks(league: string) {
  const slug = league
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 70)
  const scout = ['conquerors', 'standard', 'conquerorshc', 'hardcore'][scoutLeagues.indexOf(league)]
  return {
    ninja: 'https://poe.ninja/poe2/economy' + (slug ? '/' + slug + '/currency' : ''),
    scout: 'https://poe2scout.com/' + (scout ? 'poe2/' + scout + '/economy/currencies/currency' : ''),
  }
}
// Construct a user-opened link. No requests to the game's internal trade API.
export const totalRes = 'TotalElementalResistance'
export type Goal = { target: Target; min: number; exact?: boolean }
// Use the verified first stat range on a retained modifier. Unknown tiers
// and fixed stats keep the original value. Starting item searches stay exact.
export function retainedMinimum(mod: Mod) {
  const range = mod.display?.match(/\d+(?:\.\d+)?(\([\d.]+-[\d.]+\))?/)?.[1]
  return range ? bounds(range)?.low : mod.number
}

export function goalMinimum(target: Target, min: number) {
  return targetTier(target, min)?.low ?? min
}

function statId(target: Target) {
  return target.pseudo?.id ?? (target.tier.stat ? 'explicit.stat_' + target.tier.stat : undefined)
}

export function missingTradeId(t: Target): boolean {
  if (t.group) return t.group.members.some((m) => missingTradeId(m.target))
  return t.alternatives ? t.alternatives.some((tier) => !tier.stat) : !statId(t)
}

export function groupMembers({ type, members }: NonNullable<Target['group']>) {
  return members
    .map(({ target: t, min, weight }) =>
      type === 'count'
        ? t.label + (min === undefined ? '' : ' ≥ ' + min + statUnit(t))
        : (weight ?? 1) + ' × ' + t.label,
    )
    .join(type === 'count' ? ', ' : ' + ')
}

export function searchGoal({ target, min, exact }: Goal) {
  if (target.group)
    return (
      (target.group.type === 'count' ? 'At least ' + min + ' of ' : 'Weight ≥ ' + min + ' · ') +
      groupMembers(target.group)
    )
  if (target.pseudo) return target.label + ' ≥ ' + min + statUnit(target)
  if (exact && !target.alternatives)
    return target.label + ' ≥ ' + min + (target.tier.text.includes('%') ? '%' : '')
  if (target.alternatives)
    return (
      'Any T1 · ' +
      target.alternatives
        .map(
          (t) =>
            t.family.replace('Resistance', '') +
            ' ≥ ' +
            bounds(t.text)!.low +
            (t.text.includes('%') ? '%' : ''),
        )
        .join(' / ')
    )
  const tier = targetTier(target, min)
  return target.label + (tier ? ' · T' + tier.rank : '') + ' ≥ ' + goalMinimum(target, min)
}

export function tradeLink(
  item: Item,
  { league, tradeStatus }: TradePreferences,
  rarity: string,
  target?: Target,
  min?: number,
  extra: Goal[] = [],
  finished = !!target,
  exact = false,
) {
  const stats = item.mods.flatMap((m) =>
    m.tier?.stat && m.number !== undefined
      ? [
          {
            id: 'explicit.stat_' + m.tier.stat,
            value: { min: finished ? retainedMinimum(m) : m.number },
            disabled: false,
          },
        ]
      : [],
  )
  const groups = []
  const goals = target && min !== undefined ? [{ target, min, exact }, ...extra] : extra
  for (const g of goals) {
    if (g.target.group) {
      const { type, members } = g.target.group
      const filters = members.flatMap(({ target, min, weight }) => {
        const id = statId(target)
        const value = type === 'count' ? { min } : { weight: weight ?? 1 }
        return id ? [{ id, value, disabled: false }] : []
      })
      if (filters.length) groups.push({ type, value: { min: g.min }, filters })
    } else if (g.target.pseudo) {
      stats.push({ id: g.target.pseudo.id, value: { min: g.min }, disabled: false })
    } else if (g.target.family === totalRes) {
      stats.push({ id: 'pseudo.pseudo_total_elemental_resistance', value: { min: g.min }, disabled: false })
    } else if (g.target.alternatives) {
      const filters = g.target.alternatives.flatMap((t) =>
        t.stat
          ? [{ id: 'explicit.stat_' + t.stat, value: { min: bounds(t.text)!.low }, disabled: false }]
          : [],
      )
      if (filters.length) groups.push({ type: 'count', value: { min: 1 }, filters })
    } else if (g.target.tier.stat)
      stats.push({
        id: 'explicit.stat_' + g.target.tier.stat,
        value: { min: g.exact ? g.min : goalMinimum(g.target, g.min) },
        disabled: false,
      })
  }
  const request = {
    query: {
      status: { option: tradeStatus },
      type: item.base,
      ...(rarity === 'Unique' ? { name: item.name } : {}),
      stats: [{ type: 'and', filters: stats }, ...groups],
      filters: {
        ...(rarity ? { type_filters: { filters: { rarity: { option: rarity.toLowerCase() } } } } : {}),
        misc_filters: {
          filters: {
            corrupted: { option: String(item.flags.some((f) => /corrupted/i.test(f))) },
            ...(item.level && !finished ? { ilvl: { min: item.level } } : {}),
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
