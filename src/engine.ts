import exchangeNames from './data/exchangeNames.json'
import essences from './data/essences.json'
import tiers from './data/tiers.json'
import { baseKey, sideLimit, magicOnly, bounds, rankOf, shape, type Item, type Tier } from './item'

export type PriceMap = Record<string, string>
export type Target = {
  family: string
  label: string
  min: number
  max: number
  tiers: { rank: number; low: number; high: number }[]
  tier: Tier
  alternatives?: Tier[]
  fixed?: number
  pseudo?: { id: string; base: number; factors: Record<string, number>; description: string }
  group?: {
    type: 'count' | 'weight'
    members: { target: Target; min?: number; weight?: number }[]
  }
}
export type Method = {
  label: string
  code: string
  floor: number
  fixed?: Tier
  choices?: Tier[]
  draws?: number
  quantity?: number
  omen?: Method
  extraOmen?: Method
  restrict?: string
  result: 'Magic' | 'Rare'
}
export type Roll = { tier: Tier; chance: number; hit: number; minimum?: number; next?: Roll[] }
export type Strategy = Method & {
  conditional?: () => Roll[]
  rolls: Roll[]
  success: number
  second: number
  follow?: Method
  placeholder: boolean
  beforeFloor?: { tiers: number; chance: number | null }
}
export function eligible(pool: Tier[], existing: Tier[], level: number, magic: boolean, floor: number) {
  if (level < floor) return []
  const blocked = new Set(existing.flatMap((m) => [m.family, ...(m.blocks ?? [])]))
  const prefix = existing.filter((m) => m.side === 'Prefix').length
  const all = pool.filter(
    (t) =>
      t.level <= level &&
      !blocked.has(t.family) &&
      (t.side === 'Prefix' ? prefix : existing.length - prefix) < (magic ? 1 : sideLimit(pool, t.side)),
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

export function modifierLabel(tier: Tier) {
  return (
    names[tier.family] ||
    shape(tier.text)
      .replace(/^\+?#%?\s*(to )?/, '')
      .replace(/^./, (s) => s.toUpperCase())
  )
}

// Each member has its own T1 threshold. In particular a T1 chaos roll
// must never make a lower elemental tier qualify at the same percentage.
const suffixGroups = [
  {
    family: 'AnyT1Resistance',
    label: 'Any T1 resistance',
    members: ['FireResistance', 'ColdResistance', 'LightningResistance', 'ChaosResistance'],
  },
  {
    family: 'AnyT1Attribute',
    label: 'Any T1 attribute',
    members: ['Strength', 'Dexterity', 'Intelligence'],
  },
]
function groupTiers(item: Item, members: string[]) {
  return item.pool.filter(
    (t) => t.side === 'Suffix' && members.includes(t.family) && rankOf(t, item.pool) === 1,
  )
}

export function explicitTargets(item: Item): Target[] {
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
    result.push({
      family,
      label: modifierLabel(tier),
      min: Math.min(...ranges.map((r) => r.low)),
      max: Math.max(...ranges.map((r) => r.high)),
      tiers: ranges.map(({ rank, low, high }) => ({ rank: rank!, low, high })).sort((a, b) => a.low - b.low),
      tier,
    })
  }
  const rank = (f: string) => (names[f] ? Object.keys(names).indexOf(f) : 100)
  result.sort((a, b) => rank(a.family) - rank(b.family) || a.label.localeCompare(b.label))
  return result
}

// Older plans may reference a group instead of an explicit affix.
export function targets(item: Item): Target[] {
  return explicitTargets(item).concat(suffixTargets(item))
}

export function suffixTargets(item: Item, after?: Tier): Target[] {
  if (item.blocked) return []
  const prior = existing(item)
  if (after) prior.push(after)
  const all = eligible(item.pool, prior, item.level, false, 0)
  const result: Target[] = []
  for (const { family, label, members } of suffixGroups) {
    const alternatives = groupTiers(item, members).filter((t) => all.includes(t))
    if (!alternatives.length) continue
    const ranges = alternatives.map((t) => bounds(t.text)!)
    result.push({
      family,
      label,
      alternatives,
      tier: alternatives[0],
      tiers: [],
      min: Math.min(...ranges.map((r) => r.low)),
      max: Math.max(...ranges.map((r) => r.high)),
    })
  }
  return result
}
// Numeric minima from earlier plans select the entire tier they fall in.
// If the old threshold was in a gap, keep the first tier above that gap.
export function targetTier(t: Target, min: number) {
  return t.tiers.find((range) => range.high >= min)
}

export function cutoff(t: Target) {
  if (t.alternatives) return t.min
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

export function possible(item: Item, family: string, count = existing(item).length): Method[] {
  if (item.rarity === 'Rare') return exalt
  if (item.rarity === 'Normal') return transmute
  const list = magicOnly(item.kind) ? [] : [...regal]
  if (count < 2) list.push(...aug)
  if (item.mods.some((m) => m.origin?.toLowerCase() === 'crafted')) return list
  const recipes: Record<string, number[]> =
    (essences as Record<string, Record<string, number[]>>)[baseKey(item)] ?? {}
  for (const [code, indices] of Object.entries(recipes)) {
    const choices = indices.map((i) => tiers[i]).filter((t) => t.level <= item.level && item.pool.includes(t))
    if (!choices.some((t) => t.family === family)) continue
    const label = (exchangeNames as Record<string, string>)[code]
    list.push({
      code,
      label,
      floor: 0,
      result: 'Rare',
      ...(choices.length === 1 ? { fixed: choices[0] } : { choices }),
    })
  }
  return list
}

export function paired(method: Method, side: string): Method[] {
  if (!method.code.startsWith('CurrencyAddModToRare')) return []
  const code = side === 'Prefix' ? 'OmenOnExaltAddPrefixes' : 'OmenOnExaltAddSuffixes'
  return [{ ...method, restrict: side, omen: { label: exchangeNames[code], code, result: 'Rare', floor: 0 } }]
}
export function strategies(
  item: Item,
  family: string,
  min: number,
  retry = false,
  approximate = false,
  omens = false,
) {
  const plans: Strategy[] = []
  let missing = false
  if (!family || item.blocked) return { plans, missing }
  const current = existing(item)
  const group = suffixGroups.find((g) => g.family === family)
  const accepted = group && new Set(groupTiers(item, group.members))
  const qualifies = (t: Tier) =>
    accepted ? accepted.has(t) : t.family === family && (bounds(t.text)?.high ?? -Infinity) >= min
  const methods = [...possible(item, family)]
  const side = group ? 'Suffix' : item.pool.find((t) => t.family === family)?.side
  if (omens && side) methods.push(...methods.flatMap((m) => paired(m, side)))
  for (const method of methods) {
    let placeholder = false
    const roll = (m: Method, prior: Tier[]): Roll[] => {
      let pool = eligible(item.pool, prior, item.level, m.result === 'Magic', m.floor)
      if (m.fixed) pool = pool.filter((t) => t === m.fixed)
      if (m.choices) {
        pool = pool.filter((t) => m.choices!.includes(t))
        if (!pool.some(qualifies)) return []
        placeholder ||= pool.length > 1
        return pool.map((tier) => ({ tier, chance: 1 / pool.length, hit: qualifies(tier) ? 1 : 0 }))
      }
      if (m.restrict) pool = pool.filter((t) => t.side === m.restrict)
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
      if (!retry || r.hit || r.tier.family === family) continue
      // A low fire roll blocks fire on retry, but leaves the other
      // resistances eligible if the item still has a free suffix.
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
    // Keep all other restrictions identical to isolate the level floor's
    // effect. This is the first roll only, before any optional retry.
    let beforeFloor: Strategy['beforeFloor']
    if (method.floor) {
      const pool = eligible(item.pool, current, item.level, method.result === 'Magic', 0).filter(
        (t) => !method.restrict || method.restrict === t.side,
      )
      const sum = (rows: Tier[]) => rows.reduce((n, t) => n + spawnWeight(t), 0)
      beforeFloor = {
        tiers: pool.length,
        chance: pool.some((t) => t.weight <= 1) ? null : sum(pool.filter(qualifies)) / sum(pool),
      }
    }
    plans.push({
      ...method,
      beforeFloor,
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
export function materialPrice(method: Method, amounts: PriceMap) {
  const orb = quote(amounts[method.code])
  const omen = method.omen ? quote(amounts[method.omen.code]) : 0
  const extra = method.extraOmen ? quote(amounts[method.extraOmen.code]) : 0
  return orb === null || omen === null || extra === null ? null : orb + omen + extra
}
export function price(plan: Strategy, amounts: PriceMap) {
  const { success, second, follow } = plan
  const first = materialPrice(plan, amounts),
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
  const pool = plan.conditional?.() ?? plan.rolls
  let hits = 0,
    followups = 0
  for (let i = 0; i < attempts; i++) {
    const r = pick(pool)
    if (r.hit === 1 || (r.hit > 0 && random() < r.hit)) hits++
    else if (r.next?.length) {
      followups++
      if (pick(r.next).hit) hits++
    }
  }
  return { hits, followups, attempts }
}

export const statUnit = (t: Target) =>
  t.pseudo ? (t.family === 'PseudoElementalResistance' ? '%' : '') : t.tier.text.includes('%') ? '%' : ''
