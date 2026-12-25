import bases from './data/bases.json'
import catalog from './data/special.json'
import names from './data/exchangeNames.json'
import { eligible, quote, type Method, type PriceMap } from './engine'
import { annotate, bounds, rankOf, realize, type Item, type Mod, type Tier } from './item'
import { finalProperties } from './properties'

type SpecialMod = {
  text: string
  side: string
  level: number
  families: string[]
  tags: string[]
  name: string
}
type Pool = Record<'bloodmark' | 'desecrated' | 'corrupted', SpecialMod[]>
const pools: Record<string, Pool> = catalog
const baseKeys: Record<string, string> = bases
const labels: Record<string, string> = names
export function material(code: string): Method {
  return { code, label: labels[code], floor: 0, result: 'Rare' }
}
export type Special = {
  kind: 'Desecration' | 'Bloodmark' | 'Forgemark' | 'Corruption' | 'Chaos Orb' | 'Annulment'
  materials: Method[]
  omens: Method[]
  remove: Mod[]
  note: string
}
function specialPool(item: Item) {
  return pools[baseKeys[item.base]]
}
const vialTag: Record<string, string> = {
  Ezomyte: 'ezomyte',
  Maraketh: 'maraketh',
  Karui: 'karui',
  VampireJewellery: 'vampire',
}
const hasOrigin = (m: Mod, origin: string) => m.origin?.toLowerCase() === origin
export function specialCrafts(item: Item) {
  const list: Special[] = []
  const pool = specialPool(item)
  if (
    !pool ||
    (item.blocked && item.blocked !== 'All six modifier slots are filled.') ||
    item.rarity === 'Unique' ||
    item.flags.some((f) => /corrupt|mirrored/i.test(f))
  )
    return list
  const explicit = item.mods.filter((m) => m.tier)
  const movable = explicit.filter((m) => !hasOrigin(m, 'fractured'))
  const suffix = movable.filter((m) => m.side === 'Suffix')
  const type = /^(?:Amulets|Rings|Belts)$/.test(item.kind)
    ? 'Jewellery'
    : /^(?:Boots|Helmets|Body Armours|Gloves|Foci|Bucklers|Targes|.*Shields)$/.test(item.kind)
      ? 'Armour'
      : 'Weapon'
  const rare = item.rarity === 'Rare'
  if (rare && explicit.length < 6 && !item.mods.some((m) => hasOrigin(m, 'desecrated'))) {
    const materials = ['Low', '', 'High']
      .filter((s) => (s === 'Low' ? item.level <= 64 : s === 'High' ? item.level >= 40 : true))
      .map((s) => material('AbyssalBenchTicket' + type + s))
    const omens = ['Prefix', 'Suffix']
      .filter((side) => explicit.filter((m) => m.side === side).length < 3)
      .map((side) => material('OmenOnAbyssAdd' + (side === 'Suffix' ? 'Suffixes' : 'Prefixes')))
    omens.push(material('OmenOnAbyssRerollOptions'))
    list.push({
      kind: 'Desecration',
      materials,
      omens,
      remove: [],
      note: 'Reveal at the Well of Souls. Choose one of the offered modifiers. Ancient materials require modifier level 40 or higher.',
    })
  }
  if (
    movable.length &&
    movable.length === explicit.length &&
    !item.flags.some((f) => /fractured/i.test(f)) &&
    !/\b(?:fractured|forgemark|bloodmark|unrevealed|essence of the breach)\b/i.test(item.raw)
  ) {
    const tags = new Set(pool.bloodmark.filter((m) => m.level <= item.level).flatMap((m) => m.tags))
    const vials = Object.keys(vialTag)
      .filter((k) => tags.has(vialTag[k]))
      .map((k) => material('ConquerorsReforge' + k))
    if (suffix.length && vials.length)
      list.push({
        kind: 'Bloodmark',
        materials: vials,
        omens: [],
        remove: suffix,
        note: 'Replace one chosen suffix with a Bloodmark. Reforge at the bench for an exclusive fractured suffix.',
      })
    const group = item.kind === 'Belts' ? 'Armour' : type
    list.push({
      kind: 'Forgemark',
      materials: ['Low', '', 'High']
        .filter((s) => item.level >= (s === 'High' ? 50 : s === '' ? 35 : 1))
        .map((s) => material('ConquerorsReforge' + group + s)),
      omens: [],
      remove: movable,
      note: 'Mark one modifier and reforge at the bench. Preview a fractured replacement on the same side. Greater and Perfect marks have level floors of 35 and 50.',
    })
  }
  if (pool.corrupted.some((m) => m.level <= item.level)) {
    list.push({
      kind: 'Corruption',
      materials: [material('CurrencyCorrupt')],
      omens: [material('OmenOnVaalRemoveDoNothingOutcome')],
      remove: [],
      note: 'Preview the enchantment outcome. Other Vaal outcomes can change or ruin the item. The Omen rules out an unchanged item.',
    })
  }
  if (rare && movable.length)
    list.push({
      kind: 'Chaos Orb',
      materials: [material('CurrencyRerollRare')],
      omens: [],
      remove: movable,
      note: 'Removes a random modifier and adds a random modifier. Both selections below describe the desired outcome.',
    })
  if (movable.length)
    list.push({
      kind: 'Annulment',
      materials: [material('CurrencyRemoveMod')],
      omens: [],
      remove: movable,
      note: 'Removes one random non-fractured modifier. Select the outcome you want to inspect.',
    })
  return list
}

function standard(tier: Tier, item: Item): Mod {
  const text = realize(tier.text, 0)
  const rank = rankOf(tier, item.pool)
  return {
    tier,
    text,
    display: annotate(text, tier.text),
    side: tier.side,
    rank,
    rankSource: rank ? 'catalog' : undefined,
    affix: tier.name,
    number: bounds(text)?.low,
    added: true,
  }
}
function special(mod: SpecialMod, origin: string): Mod {
  const text = realize(mod.text, 0)
  return {
    text,
    display: annotate(text, mod.text),
    side: origin === 'Corrupted' ? 'Enchant' : mod.side,
    origin,
    affix: mod.name,
    added: true,
  }
}
export function specialResults(item: Item, action: Special, code: string, removed?: Mod, omen = ''): Mod[] {
  if (
    !action.materials.some((m) => m.code === code) ||
    (omen && !action.omens.some((m) => m.code === omen)) ||
    (action.remove.length ? !removed || !action.remove.includes(removed) : !!removed)
  )
    return []
  const pool = specialPool(item)
  const retained = item.mods.flatMap((m) => (m !== removed && m.tier ? [m.tier] : []))
  const available = (mod: SpecialMod) =>
    mod.level <= item.level && !retained.some((t) => mod.families.includes(t.family))
  const normal = eligible(item.pool, retained, item.level, item.rarity === 'Magic', 0)
  switch (action.kind) {
    case 'Corruption':
      return pool.corrupted.filter((m) => m.level <= item.level).map((m) => special(m, 'Corrupted'))
    case 'Annulment':
      return []
    case 'Bloodmark': {
      const tag = vialTag[code.slice('ConquerorsReforge'.length)]
      return pool.bloodmark
        .filter((m) => m.tags.includes(tag) && available(m) && m.side === 'Suffix')
        .map((m) => special(m, 'Bloodforged'))
    }
    case 'Forgemark': {
      const floor = code.endsWith('High') ? 50 : code.endsWith('Low') ? 0 : 35
      return normal
        .filter((t) => t.level >= floor && t.side === removed?.side)
        .map((t) => ({ ...standard(t, item), origin: 'Fractured' }))
    }
    case 'Chaos Orb':
      return normal.map((t) => standard(t, item))
    case 'Desecration': {
      const floor = code.endsWith('High') ? 40 : 0
      const side = omen.endsWith('Prefixes') ? 'Prefix' : omen.endsWith('Suffixes') ? 'Suffix' : ''
      const matches = (m: { side: string; level: number }) =>
        (!side || m.side === side) && m.level >= floor && retained.filter((t) => t.side === m.side).length < 3
      return [
        ...pool.desecrated.filter((m) => available(m) && matches(m)).map((m) => special(m, 'Desecrated')),
        ...normal.filter(matches).map((t) => ({ ...standard(t, item), origin: 'Desecrated' })),
      ]
    }
  }
}

export function previewSpecial(item: Item, kind: Special['kind'], removed?: Mod, added?: Mod): Item {
  const mods: Mod[] = item.mods.filter((m) => m !== removed).map((m) => ({ ...m, added: false }))
  const flags = [...item.flags]
  if (kind === 'Corruption') flags.push('Corrupted')
  if (kind === 'Forgemark' || kind === 'Bloodmark') flags.push('Fractured Item')
  const extra = added ? [added] : []
  const name =
    item.rarity === 'Magic' && removed
      ? ['Prefix', 'Base', 'Suffix']
          .map((side) =>
            side === 'Base' ? item.base : mods.concat(extra).find((m) => m.side === side)?.affix,
          )
          .filter(Boolean)
          .join(' ')
      : item.name
  return {
    ...item,
    name,
    ...finalProperties(item, extra, removed),
    mods: mods.concat(extra),
    flags,
    raw: item.raw.replace(/^Note:.*$/gm, ''),
    blocked: 'Preview only',
  }
}
export function specialCost(materials: Method[], amounts: PriceMap) {
  let cost = 0
  for (const m of materials) {
    const value = quote(amounts[m.code])
    if (value === null) return null
    cost += value
  }
  return cost
}
