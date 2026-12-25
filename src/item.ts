import basesJson from './data/bases.json'
import poolsJson from './data/pools.json'
import tiersJson from './data/tiers.json'

export type Tier = (typeof tiersJson)[number]
export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique'
export type Mod = { text: string; side: string; tier?: Tier; number?: number }
export type Item = {
  name: string
  base: string
  kind: string
  rarity: Rarity
  level: number
  raw: string
  stats: string[]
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

function identify(lines: string[], pool: Tier[], implicitCount: number) {
  const mods: Mod[] = []
  let side = '',
    affix = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const header = line.match(/^\{\s*(Prefix|Suffix|Implicit) Modifier(?:\s+["“]([^"”]+))?/i)
    if (header) {
      side = header[1]
      affix = header[2] ?? ''
      continue
    }
    const forced = line.match(/\{(prefix|suffix)\}/i)?.[1] || side
    const special = line.match(/\((implicit|rune|enchant|scourge)\)$|\{(implicit|enchant|rune)\}/i)
    const implicit = !!special || implicitCount > 0 || side === 'Implicit'
    implicitCount--
    const text = clean(line)
    if (!text) continue
    const choices = implicit
      ? []
      : pool.filter(
          (t) => (!forced || t.side.toLowerCase() === forced.toLowerCase()) && (!affix || t.name === affix),
        )
    // Hybrid affixes can occupy two stat lines but only use one slot.
    const pair = text + ' ' + clean(lines[i + 1] ?? '')
    const hybrid =
      lines[i + 1] &&
      !/^\{|\(implicit\)/.test(lines[i + 1]) &&
      choices.find((t) => shape(t.text) === shape(pair))
    const value = Number(text.match(numeric)?.[0])
    const matches = choices.filter((t) => shape(t.text) === shape(text))
    const ranged = matches.filter((t) => {
      const range = bounds(t.text)
      return !range || (value >= range.low && value <= range.high)
    })
    const candidates = ranged.length ? ranged : matches
    const tier = hybrid || (new Set(candidates.map((t) => t.family)).size === 1 ? candidates[0] : undefined)
    if (hybrid) i++
    mods.push({
      text: hybrid ? pair : text,
      tier,
      number: Number.isFinite(value) ? value : undefined,
      side: implicit ? (special?.[1] === 'rune' ? 'Rune' : 'Implicit') : (tier?.side ?? 'Unknown'),
    })
    side = affix = ''
  }
  return mods
}
function clean(s: string) {
  const fraction = s.match(/\{range:([\d.]+)\}/)?.[1]
  const plain = s
    .replace(/\{[^}]*\}/g, '')
    .replace(/\s*\((?:implicit|rune|enchant|fractured|crafted|augmented|desecrated)\)/gi, '')
    .replace(/(\d(?:\.\d+)?)\([\d.]+-[\d.]+\)/g, '$1')
    .trim()
  return fraction ? realize(plain, +fraction) : plain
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
  const key = bases[base] || ''
  const bareClass = list[index + (named ? 3 : 2)]
  const classHeader = list
    .find((x) => /^Item Class:/i.test(x))
    ?.split(':')[1]
    ?.trim()
  const kind = classOf(key) || classHeader || (kinds.includes(bareClass) ? bareClass : 'Equipment')
  const pool = (pools[key] || []).map((i) => tiersJson[i])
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
    lines: string[] = [],
    flags: string[] = []
  let count = 0
  for (const s of list.slice(index + (named ? 3 : 2))) {
    if (/^-{3,}$/.test(s) || s === kind || s === classHeader) continue
    if (/^(?:Corrupted|Twice Corrupted|Mirrored|Sanctified|Unidentified|Split|Fractured Item)$/i.test(s)) {
      flags.push(s)
      continue
    }
    if (/^Implicits:/i.test(s)) count = parseInt(s.split(':')[1]) || 0
    if (
      /^(Armour|Energy Shield|Evasion(?: Rating)?|Quality|Sockets|Physical Damage|Attacks per Second|Charm Slots):/i.test(
        s,
      )
    )
      stats.push(s.replace(/ \(augmented\)/gi, ''))
    if (/^[^{}:]+:|^Requires\b|^<|^\(.*\)$|^Right click /i.test(s)) continue
    lines.push(s)
  }
  const mods = identify(lines, pool, count)
  const explicit = mods.filter((m) => m.tier)
  const cap = rarity === 'Rare' ? 3 : rarity === 'Magic' ? 1 : 0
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
            : mods.some((m) => m.side === 'Unknown')
              ? 'Some explicit modifiers could not be identified unambiguously. Check the original text before planning.'
              : ['Prefix', 'Suffix'].some((side) => explicit.filter((m) => m.side === side).length > cap) ||
                  new Set(explicit.map((m) => m.tier!.family)).size !== explicit.length
                ? 'The detected modifiers conflict with the slots on this item. Check the original text.'
                : rarity === 'Rare' && explicit.length === 6
                  ? 'All six modifier slots are filled.'
                  : ''
  return {
    name,
    base,
    rarity,
    level,
    kind,
    stats,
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
