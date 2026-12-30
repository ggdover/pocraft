import { exclusiveTiers } from './exclusive'
import basesJson from './data/bases.json'
import poolsJson from './data/pools.json'
import tiersJson from './data/tiers.json'
import equipmentJson from './data/equipment.json'

export type Tier = (typeof tiersJson)[number] & { limit?: number; extraSide?: string; blocks?: string[] }
export const sideLimit = (pool: Tier[], side: string) =>
  (pool[0]?.limit ?? 3) + Number(pool[0]?.extraSide === side)
export const baseKey = (item: Pick<Item, 'base'>) => bases[item.base]
export const isJewel = (kind: string) => /^(Time-Lost )?(Ruby|Emerald|Sapphire|Diamond)$/.test(kind)
export const magicOnly = (kind: string) => /^(Life Flasks|Mana Flasks|Charms)$/.test(kind)
export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique'
export type Mod = {
  text: string
  side: string
  tier?: Tier
  number?: number
  display?: string
  rank?: number
  rankSource?: 'copied' | 'catalog'
  affix?: string
  origin?: string
  added?: boolean
  // Conditional level distribution of a search roll accepting several tiers.
  levels?: [number, number][]
  revealFloor?: number
}
type Equipment = {
  stats?: Record<string, string>
  req?: Record<string, string>
  implicit?: string[]
}
export const equipment: Record<string, Equipment> = equipmentJson
const propertyAliases: Record<string, string> = {
  Evasion: 'Evasion Rating',
  'Critical Strike Chance': 'Critical Hit Chance',
  'Chance to Block': 'Block Chance',
}
export function propertyKey(label: string) {
  return propertyAliases[label] || label
}
export type Item = {
  name: string
  base: string
  kind: string
  rarity: Rarity
  level: number
  raw: string
  stats: string[]
  augmented: string[]
  baseStats: string[]
  requires: string
  baseRequires: boolean
  baseImplicit: string[]
  mods: Mod[]
  pool: Tier[]
  blocked: string
  price?: string
  unit: 'ex' | 'div' | 'chaos'
  flags: string[]
  source: string
}
const bases: Record<string, string> = basesJson
const pools: Record<string, number[]> = poolsJson
const orderedBases = Object.keys(bases).sort((a, b) => b.length - a.length)
const kinds = [...new Set(Object.keys(pools).map(classOf))]
// Pool names are plural. Trade prints the class of an individual item.
export function tradeClass(kind: string) {
  if (isJewel(kind)) return 'Jewel'
  if (kind === 'Boots' || kind === 'Gloves') return kind
  if (kind === 'Foci') return 'Focus'
  if (kind === 'Staves') return 'Staff'
  if (kind === 'Quarterstaves') return 'Quarterstaff'
  return kinds.includes(kind) ? kind.replace(/s$/, '') : kind
}
function classOf(key: string) {
  return key.split(/_(?:str|dex|int)\b|_(?:str|dex|int)_/)[0].replaceAll('_', ' ')
}
const interval = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g
const numeric = /\d+(?:\.\d+)?/g
export function shape(s: string) {
  return s.toLowerCase().replace(interval, '#').replace(numeric, '#').replace(/\s+/g, ' ').trim()
}

export function bounds(text: string) {
  const match = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)|(\d+(?:\.\d+)?)/.exec(text)
  if (!match) return null
  const a = +(match[1] ?? match[3]),
    b = +(match[2] ?? match[3])
  return { low: Math.min(a, b), high: Math.max(a, b), step: match[0].includes('.') ? 0.1 : 1 }
}

export function realize(s: string, fraction = 0.5) {
  return s.replace(interval, (_, low, high) => {
    const multiplier = (low + high).includes('.') ? 10 : 1
    return String(Math.round((+low + (+high - +low) * fraction) * multiplier) / multiplier)
  })
}

// Compare every numeric roll, including separate low and high damage rolls.
function fits(template: string, text: string) {
  if (shape(template) !== shape(text)) return false
  const numbers = text.match(numeric) || []
  const slots = template.match(/\([\d.]+-[\d.]+\)|\d+(?:\.\d+)?/g) || []
  return (
    slots.length === numbers.length &&
    slots.every((part, i) => {
      const { low, high } = bounds(part)!
      return +numbers[i] >= low && +numbers[i] <= high
    })
  )
}

// Count stronger tiers across the entire base pool, even when the pasted
// item's level would prevent it from rolling them. Never renumber by ilvl.
export function rankOf(tier: Tier, pool: Tier[]) {
  const group = pool.filter(
    (t) => t.family === tier.family && t.side === tier.side && shape(t.text) === shape(tier.text),
  )
  if (new Set(group.map((t) => t.level)).size !== group.length) return undefined
  return 1 + group.filter((t) => t.level > tier.level).length
}

export function annotate(text: string, template?: string) {
  if (!template || !fits(template, text)) return text
  const slots = template.match(/\([\d.]+-[\d.]+\)|\d+(?:\.\d+)?/g) || []
  let i = 0
  return text.replace(numeric, (n) => {
    const slot = slots[i++]
    return slot?.startsWith('(') ? n + slot : n
  })
}

function identify(
  lines: string[],
  pool: Tier[],
  implicitCount: number,
  implicitLines: string[],
  unique: boolean,
  key: string,
) {
  const mods: Mod[] = []
  let side = '',
    affix = '',
    header = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const meta = line.match(
      /^\{\s*(?:(?:Crafted|Fractured|Desecrated|Veiled)\s+)?(Prefix|Suffix|Implicit|Rune|Enchant) Modifier(?:\s+["“]([^"”]+))?/i,
    )
    if (meta) {
      side = meta[1]
      affix = meta[2] ?? ''
      header = line
      continue
    }
    const forced = line.match(/\{(prefix|suffix)\}/i)?.[1] || side
    const special = line.match(/\((implicit|rune|enchant|scourge)\)\s*$|\{(implicit|enchant|rune)\}/i)
    const implicit =
      special?.[1] ||
      special?.[2] ||
      (/^(implicit|rune|enchant)$/i.test(side) ? side : implicitCount > 0 ? 'Implicit' : '')
    const first = clean(line)
    if (!first) continue
    implicitCount--
    const origin = (header + ' ' + line).match(/(?:\{\s*|\()(fractured|desecrated|crafted|veiled)\b/i)?.[1]
    const choices =
      implicit || unique
        ? []
        : [...pool, ...(origin ? exclusiveTiers(key, origin) : [])].filter(
            (t) =>
              (!forced || t.side.toLowerCase() === forced.toLowerCase()) &&
              (!affix || t.name.toLowerCase() === affix.toLowerCase() || !!t.blocks),
          )
    // A two-line hybrid uses one affix slot and shares one tier.
    const next = lines[i + 1]
    const pair = next && !/^\{|\(implicit\)/i.test(next) ? first + ' ' + clean(next) : ''
    const hybrid = pair && choices.some((t) => shape(t.text) === shape(pair))
    const text = hybrid ? pair : first
    const original = stripTags(hybrid ? line + ' ' + lines[++i] : line)
    const matches = choices.filter((t) => shape(t.text) === shape(text))
    const ranged = matches.filter((t) => fits(t.text, text))
    const candidates = ranged.length ? ranged : matches
    const hidden = text.match(
      /^(?:Unrevealed|Desecrated|Veiled)(?: Desecrated)?(?: (Prefix|Suffix))?(?: Modifier)?$/i,
    )
    const hiddenSide = hidden?.[1] || forced
    const tier: Tier | undefined =
      hidden && /^(Prefix|Suffix)$/i.test(hiddenSide)
        ? {
            side: /^prefix$/i.test(hiddenSide) ? 'Prefix' : 'Suffix',
            family: 'Unrevealed',
            text,
            name: 'Unrevealed',
            level: 1,
            weight: 0,
            stat: null,
          }
        : new Set(candidates.map((t) => t.side + ':' + t.family)).size === 1
          ? candidates[0]
          : undefined
    const exact = ranged.length === 1 ? ranged[0] : undefined
    const intrinsic = implicit.toLowerCase() === 'implicit' ? implicitLines.filter((s) => fits(s, text)) : []
    const copied = (header + ' ' + line).match(/\bTier\s*:?\s*(\d+)\b/i)
    const inferred = exact && !exact.blocks ? rankOf(exact, pool) : undefined
    const rank = copied ? Number(copied[1]) : inferred
    const template =
      copied && rank !== inferred
        ? undefined
        : (exact?.text ?? (intrinsic.length === 1 ? intrinsic[0] : undefined))
    const supplied = /\([\d.]+-[\d.]+\)/.test(original)
    const display = supplied
      ? original === text || /\d\([\d.]+-[\d.]+\)/.test(original)
        ? original
        : annotate(text, original)
      : annotate(text, template)
    const value = Number(text.match(numeric)?.[0])
    const label = /^scourge$/i.test(implicit) ? 'Enchant' : implicit || tier?.side || forced || 'Unknown'
    mods.push({
      text,
      display,
      tier,
      rank,
      rankSource: copied ? 'copied' : rank ? 'catalog' : undefined,
      origin: hidden || origin?.toLowerCase() === 'veiled' ? 'Desecrated' : origin,
      affix: affix || exact?.name,
      number: Number.isFinite(value) ? value : undefined,
      side: label[0].toUpperCase() + label.slice(1).toLowerCase(),
    })
    side = affix = header = ''
  }
  return mods
}
function stripTags(s: string) {
  return s
    .replace(/\{[^}]*\}/g, '')
    .replace(
      /\s*\((?:implicit|rune|enchant|scourge|fractured|crafted|augmented|desecrated|tier:?\s*\d+)\)/gi,
      '',
    )
    .replace(/(\d)\s+(?=\([\d.]+-[\d.]+\))/g, '$1')
    .trim()
}
function clean(s: string) {
  const fraction = s.match(/\{range:([\d.]+)\}/)?.[1]
  const plain = stripTags(s).replace(/(\d)\([\d.]+-[\d.]+\)/g, '$1')
  return fraction ? realize(plain, +fraction) : plain
}

function requirements(lines: string[]) {
  const result: string[] = []
  for (const s of lines) {
    const combined = s.match(/^(?:Requires|Requirements):?\s+(.+)/i)
    if (combined) result.push(combined[1])
    const part = s.match(/^(LevelReq|Level|Str|Strength|Dex|Dexterity|Int|Intelligence):\s*(\d+)/i)
    if (part) result.push(/^level/i.test(part[1]) ? 'Level ' + part[2] : part[2] + ' ' + part[1].slice(0, 3))
  }
  return [...new Set(result)].join(', ')
}

export function parseItem(raw: string): Item {
  if (raw.length > 32000) throw Error('Paste a single item, up to 32,000 characters.')
  const list = raw
    .replace(/^\uFEFF/, '')
    .replaceAll('\u00a0', ' ')
    .replace(/[–—]/g, '-')
    .split(/\r\n?|\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  const index = list.findIndex((x) => /^Rarity:/i.test(x))
  const rarity = (['Normal', 'Magic', 'Rare', 'Unique'] as const).find(
    (r) => list[index]?.split(':')[1]?.trim().toLowerCase() === r.toLowerCase(),
  )
  if (!rarity || list.filter((x) => /^Rarity:/i.test(x)).length !== 1)
    throw Error('Paste one English equipment item with a Rarity line. Try a sample below to see the format.')
  const name = list[index + 1]
  if (!name || /:|^-{3}/.test(name)) throw Error('The item name is missing beneath Rarity.')
  const named = rarity === 'Rare' || rarity === 'Unique'
  const fullBase = named ? list[index + 2] : name
  if (!fullBase || /:|^-{3}/.test(fullBase)) throw Error('Add the base type on the line under the item name.')
  const lower = ' ' + fullBase.toLowerCase() + ' '
  const found = orderedBases.find((b) => lower.includes(' ' + b.toLowerCase() + ' '))
  const base = found || fullBase
  const key = found ? bases[found] : ''
  const reference: Equipment = found ? equipment[found] || {} : {}
  const bareClass = list[index + (named ? 3 : 2)]
  const classHeader = list
    .find((x) => /^Item Class:/i.test(x))
    ?.split(':')[1]
    ?.trim()
  const kind =
    classOf(key) ||
    classHeader ||
    kinds.find((k) => k === bareClass || tradeClass(k) === bareClass) ||
    'Equipment'
  const limit = isJewel(kind) ? 2 : magicOnly(kind) ? 1 : 3
  const extraSide =
    limit === 2 ? raw.match(/^\+1 (Prefix|Suffix) Modifier allowed(?: \(fractured\))?\s*$/m)?.[1] : undefined
  const pool = (pools[key] || []).map((i) =>
    limit === 3 ? tiersJson[i] : { ...tiersJson[i], limit, extraSide },
  )
  const level = Number(list.find((x) => /^Item Level:/i.test(x))?.match(/\d+/)?.[0] || 0)
  const listing = list
    .find((x) => /^Note: ~(?:price|b\/o) \d+(?:\.\d+)? (ex|exalted|div|divine|chaos)$/i.test(x))
    ?.split(/\s+/)
  const price = listing?.[2]
  const unit = listing?.[3]?.toLowerCase().startsWith('div')
    ? 'div'
    : listing?.[3]?.toLowerCase() === 'chaos'
      ? 'chaos'
      : 'ex'
  const stats: string[] = [],
    augmented: string[] = [],
    lines: string[] = [],
    flags: string[] = []
  let count = 0
  const body = list.slice(index + (named ? 3 : 2))
  for (const s of body) {
    if (/^-{3,}$/.test(s) || s === kind || s === classHeader || s === tradeClass(kind)) continue
    if (/^(?:Corrupted|Twice Corrupted|Mirrored|Sanctified|Unidentified|Split|Fractured Item)$/i.test(s)) {
      flags.push(s)
      continue
    }
    if (/^Implicits:/i.test(s)) count = parseInt(s.split(':')[1]) || 0
    if (
      /^(Armour|Energy Shield|Evasion(?: Rating)?|Quality(?: \([^)]+\))?|Sockets|(?:Physical|Elemental|Chaos|Fire|Lightning|Cold) Damage|Critical (?:Hit|Strike) Chance|Attacks per Second|Weapon Range|Range|Block Chance|Chance to Block|Reload Time|Charm Slots|Spirit|Ward|Grants Skill):/i.test(
        s,
      )
    ) {
      if (/\(augmented\)/i.test(s)) augmented.push(s.split(':')[0])
      stats.push(s.replace(/ \(augmented\)/gi, ''))
    }
    if (/^[^{}:]+:|^Requires\b|^<|^\(.*\)$|^Right click /i.test(s)) continue
    lines.push(s)
  }
  const mods = identify(lines, pool, count, reference.implicit || [], rarity === 'Unique', key)
  const baseStats = Object.entries(reference.stats || {})
    .filter(([k]) => {
      return !stats.some(
        (s) =>
          propertyKey(s.split(':')[0]) === k ||
          (s.startsWith('Elemental Damage:') && /^(?:Fire|Lightning|Cold) Damage$/.test(k)),
      )
    })
    .map(([k, v]) => k + ': ' + v)
  const required = requirements(body)
  const fallback = Object.entries(reference.req || {})
    .map(([k, v]) => (k === 'level' ? 'Level ' + v : v + ' ' + k[0].toUpperCase() + k.slice(1)))
    .join(', ')
  const baseImplicit =
    rarity !== 'Unique' && !mods.some((m) => m.side === 'Implicit')
      ? (reference.implicit || []).filter(
          (t) => !stats.includes(t) && !mods.some((m) => shape(m.text) === shape(t)),
        )
      : []
  const explicit = mods.filter((m) => m.tier)
  const cap = (side: string) => (rarity === 'Rare' ? sideLimit(pool, side) : rarity === 'Magic' ? 1 : 0)
  const blocked = flags.find((x) => !/^(Split|Fractured Item)$/i.test(x))
  const problem =
    rarity === 'Unique'
      ? 'Unique items are available for inspection and price checks only.'
      : blocked
        ? blocked + ' items cannot use the modeled crafts.'
        : !level || level > 100
          ? 'Add an Item Level line between 1 and 100 to calculate odds.'
          : !pool.length
            ? 'This base has no compatible modifier pool in the snapshot.'
            : mods.some((m) => !m.tier && ['Unknown', 'Prefix', 'Suffix'].includes(m.side))
              ? 'Some explicit modifiers could not be identified unambiguously. Check the original text before planning.'
              : ['Prefix', 'Suffix'].some(
                    (side) => explicit.filter((m) => m.side === side).length > cap(side),
                  ) || new Set(explicit.map((m) => m.tier!.family)).size !== explicit.length
                ? 'The detected modifiers conflict with the slots on this item. Check the original text.'
                : (rarity === 'Rare' || limit === 1) && explicit.length === cap('Prefix') + cap('Suffix')
                  ? limit === 3
                    ? 'All six modifier slots are filled.'
                    : 'All modifier slots are filled.'
                  : ''
  return {
    name,
    base,
    rarity,
    level,
    kind,
    stats,
    augmented,
    baseStats,
    requires: required || fallback,
    baseRequires: !required && !!fallback,
    baseImplicit,
    raw,
    mods,
    pool,
    blocked: problem,
    price,
    unit,
    flags,
    source: list.some((x) => /^Implicits:/i.test(x))
      ? 'Path of Building'
      : classHeader
        ? 'Item clipboard'
        : 'Trade text',
  }
}
