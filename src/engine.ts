import essences from './data/essences.json'
import { bounds, rankOf, shape, type Item, type Tier } from './item'

export type PriceMap = Record<string, string>
export type Target = {
  family: string
  label: string
  min: number
  max: number
  tiers: { rank: number; low: number; high: number }[]
  tier: Tier
  alternatives?: Tier[]
}
export type Method = {
  label: string
  code: string
  floor: number
  fixed?: Tier
  result: 'Magic' | 'Rare'
}
export type Roll = { tier: Tier; chance: number; hit: 0 | 1; next?: Roll[] }
export type Strategy = Method & {
  rolls: Roll[]
  success: number
  second: number
  follow?: Method
  placeholder: boolean
}
export const demoCosts: PriceMap = {
  CurrencyUpgradeMagicToRare: '0.3',
  CurrencyUpgradeMagicToRare2: '1.2',
  CurrencyUpgradeMagicToRare3: '5',
  CurrencyAddModToRare: '1',
  CurrencyAddModToRare2: '3',
  CurrencyAddModToRare3: '7',
  CurrencyAddModToMagic: '0.1',
  CurrencyAddModToMagic2: '0.4',
  CurrencyAddModToMagic3: '1.1',
  CurrencyUpgradeToMagic: '0.1',
  CurrencyUpgradeToMagic2: '0.5',
  CurrencyUpgradeToMagic3: '1.5',
}

export function eligible(pool: Tier[], existing: Tier[], level: number, magic: boolean, floor: number) {
  if (level < floor) return []
  const blocked = new Set(existing.map((m) => m.family))
  const prefix = existing.filter((m) => m.side === 'Prefix').length
  const limit = magic ? 1 : 3
  const all = pool.filter(
    (t) =>
      t.level <= level &&
      !blocked.has(t.family) &&
      (t.side === 'Prefix' ? prefix : existing.length - prefix) < limit,
  )
  if (!floor) return all
  // If a minimum level would remove an entire family, retain its best available tier.
  const highest = new Map<string, number>()
  for (const t of all) highest.set(t.family, Math.max(highest.get(t.family) || 0, t.level))
  return all.filter((t) => t.level >= floor || t.level === highest.get(t.family))
}

export const existing = (item: Item) => item.mods.flatMap((m) => (m.tier ? [m.tier] : []))
const names: Record<string, string> = {
  IncreasedLife: 'Maximum life',
  IncreasedMana: 'Maximum mana',
  MovementVelocity: 'Movement speed',
  LocalPhysicalDamagePercent: 'Increased physical damage',
  AllResistances: 'All elemental resistances',
  FireResistance: 'Fire resistance',
  ColdResistance: 'Cold resistance',
  LightningResistance: 'Lightning resistance',
  ChaosResistance: 'Chaos resistance',
  IncreasedAttackSpeed: 'Attack speed',
  IncreasedCastSpeed: 'Cast speed',
}
export function targets(item: Item): Target[] {
  if (item.blocked) return []
  const all = eligible(item.pool, existing(item), item.level, false, 0)
  const result: Target[] = []
  for (const family of new Set(all.map((t) => t.family))) {
    const tiers = all.filter((t) => t.family === family)
    const tier = tiers[0]
    const simple = shape(tier.text)
    if (simple.split('#').length !== 2 || !tiers.every((t) => shape(t.text) === simple)) continue
    const ranges = tiers.map((t) => ({ ...bounds(t.text)!, rank: rankOf(t, item.pool) }))
    if (ranges.some((r) => r.rank == null)) continue
    const label =
      names[family] || simple.replace(/^\+?#%?\s*(to )?/, '').replace(/^./, (s) => s.toUpperCase())
    result.push({
      family,
      label,
      min: Math.min(...ranges.map((r) => r.low)),
      max: Math.max(...ranges.map((r) => r.high)),
      tiers: ranges.map(({ rank, low, high }) => ({ rank: rank!, low, high })).sort((a, b) => a.low - b.low),
      tier,
    })
  }
  const rank = (f: string) => (names[f] ? Object.keys(names).indexOf(f) : 100)
  return result.sort((a, b) => rank(a.family) - rank(b.family) || a.label.localeCompare(b.label))
}
// Numeric minima from earlier plans select the entire tier they fall in.
// If the old threshold was in a gap, keep the first tier above that gap.
export function targetTier(t: Target, min: number) {
  return t.tiers.find((range) => range.high >= min)
}

export function cutoff(t: Target) {
  const desired =
    t.family === 'IncreasedLife' ? 100 : t.family === 'MovementVelocity' ? 30 : Math.ceil(t.max * 0.8)
  return targetTier(t, Math.min(desired, t.max))?.low ?? t.min
}

function variants(label: string, id: string, magic = false): Method[] {
  return ['', 'Greater ', 'Perfect '].map((p, i) => ({
    code: 'Currency' + id + (i ? i + 1 : ''),
    label: p + label,
    result: magic ? 'Magic' : 'Rare',
    floor: (magic ? [0, 44, 70] : [0, 35, 50])[i],
  }))
}
const exalt = variants('Exalted Orb', 'AddModToRare')
const aug = variants('Orb of Augmentation', 'AddModToMagic', true)
const regal = variants('Regal Orb', 'UpgradeMagicToRare')
const transmute = variants('Orb of Transmutation', 'UpgradeToMagic', true)

export const spawnWeight = (tier: Tier) => (tier.weight > 1 ? tier.weight : 1000)

function weightedPool(pool: Tier[], hit: (tier: Tier) => 0 | 1): Roll[] {
  const total = pool.reduce((sum, tier) => sum + spawnWeight(tier), 0)
  return pool.map((tier) => ({ tier, chance: spawnWeight(tier) / total, hit: hit(tier) }))
}

// This group is a terminal step. All four resistance families compete in
// one pool, with distinct tier requirements and exclusions from earlier hits.
export function resistanceFinish(item: Item, approximate: boolean) {
  const method = exalt[1]
  const pool = eligible(item.pool, existing(item), item.level, false, method.floor)
  const alternatives = pool.filter(
    (t) =>
      ['FireResistance', 'ColdResistance', 'LightningResistance', 'ChaosResistance'].includes(t.family) &&
      rankOf(t, item.pool) === 1,
  )
  if (!alternatives.length) return
  const placeholder = pool.some((t) => t.weight <= 1)
  if (placeholder && !approximate) return
  const rolls = weightedPool(pool, (t) => (alternatives.includes(t) ? 1 : 0))
  const ranges = alternatives.map((t) => bounds(t.text)!)
  const target: Target = {
    family: 'AnyT1Resistance',
    label: 'Any T1 resistance',
    alternatives,
    tier: alternatives[0],
    min: Math.min(...ranges.map((r) => r.low)),
    max: Math.max(...ranges.map((r) => r.high)),
    tiers: [],
  }
  const success = rolls.reduce((sum, r) => sum + r.chance * r.hit, 0)
  return { target, min: target.min, method: { ...method, rolls, placeholder, success, second: 0 } }
}

function possible(item: Item, family: string): Method[] {
  if (item.rarity === 'Rare') return exalt
  if (item.rarity === 'Normal') return transmute
  const list = [...regal]
  if (existing(item).length === 1) list.push(...aug)
  for (const e of essences.filter((e) => e.family === family && e.kind.replaceAll('_', ' ') === item.kind)) {
    const fixed = item.pool.find(
      (t) => t.name === e.name && t.family === family && t.text === e.text && t.level <= item.level,
    )
    if (fixed) list.push({ code: e.code, label: e.label, floor: 0, result: 'Rare', fixed })
  }
  return list
}

export function strategies(item: Item, family: string, min: number, retry = false, approximate = false) {
  const plans: Strategy[] = []
  let missing = false
  if (!family || item.blocked) return { plans, missing }
  const current = existing(item)
  const qualifies = (t: Tier) => t.family === family && (bounds(t.text)?.high ?? -Infinity) >= min
  for (const method of possible(item, family)) {
    let placeholder = false
    const roll = (m: Method, prior: Tier[]): Roll[] => {
      const pool = m.fixed ? [m.fixed] : eligible(item.pool, prior, item.level, m.result === 'Magic', m.floor)
      if (!pool.some(qualifies)) return []
      if (!m.fixed && pool.some((t) => t.weight <= 1)) placeholder = true
      return weightedPool(pool, (t) => (qualifies(t) ? 1 : 0))
    }
    const rolls = roll(method, current)
    if (!rolls.length) continue
    let success = 0,
      second = 0
    const follow = method.result === 'Rare' ? exalt[0] : aug[0]
    const memo = new Map<string, Roll[]>()
    for (const r of rolls) {
      success += r.chance * r.hit
      if (!retry || r.tier.family === family) continue
      // Landing a weaker tier of the same family blocks another try.
      const k = r.tier.family
      if (!memo.has(k)) memo.set(k, roll(follow, [...current, r.tier]))
      r.next = memo.get(k)
      if (r.next?.length) {
        second += r.chance
        success += r.chance * r.next.reduce((s, x) => s + x.chance * x.hit, 0)
      }
    }
    if (placeholder && !approximate) {
      missing = true
      continue
    }
    plans.push({
      ...method,
      rolls,
      success: Math.min(1, success),
      second,
      follow: second ? follow : undefined,
      placeholder,
    })
  }
  return { plans, missing }
}

export function quote(s: string | undefined) {
  return s?.trim() && Number.isFinite(+s) && +s >= 0 ? +s : null
}
export function value(p: number, base: number, cost: number, win: number, miss: number) {
  // Repeat with fresh bases until one sale. Material cost already accounts
  // for how often each stage is reached on a single base.
  const attempts = 1 / p
  const revenue = win + (attempts - 1) * miss
  const spent = (base + cost) * attempts
  const profit = revenue - spent
  return { revenue, profit, roi: spent > 0 ? profit / spent : null, bid: revenue * p - cost }
}
export function price(plan: Strategy, amounts: PriceMap) {
  const { success, second, code, follow } = plan
  const first = quote(amounts[code]),
    extra = follow ? quote(amounts[follow.code]) : 0
  const cost = first === null || extra === null ? null : first + second * extra
  const base = quote(amounts.base),
    win = quote(amounts.win),
    miss = success === 1 || amounts.recover !== 'yes' ? 0 : quote(amounts.miss)
  if (base === null || cost === null || win === null || miss === null) return { cost, ev: null }
  const firstHits = plan.rolls.reduce((sum, r) => sum + r.chance * r.hit, 0)
  const secondHits = success - firstHits
  const loss =
    (win < base + first! ? firstHits : 0) +
    (miss < base + first! ? Math.max(0, 1 - firstHits - second) : 0) +
    (win < base + first! + extra! ? secondHits : 0) +
    (miss < base + first! + extra! ? Math.max(0, second - secondHits) : 0)
  return { cost, ev: { ...value(success, base, cost, win, miss), loss: Math.min(1, loss) } }
}
export function simulate(plan: Strategy, attempts = 100000, random = Math.random) {
  function pick(rows: Roll[]) {
    let v = random()
    for (const row of rows) if ((v -= row.chance) <= 0) return row
    return rows[rows.length - 1]
  }
  let hits = 0,
    followups = 0
  for (let i = 0; i < attempts; i++) {
    const r = pick(plan.rolls)
    if (r.hit) hits++
    else if (r.next?.length) {
      followups++
      if (pick(r.next).hit) hits++
    }
  }
  return { hits, followups, attempts }
}
