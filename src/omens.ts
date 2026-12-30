import { labels, material, specialCost, revealEstimate } from './currencies'
import type { Method, PriceMap } from './engine'
import type { Item, Tier } from './item'
import { baseKey, isJewel } from './item'
import tags from './data/catalystTags.json'

type Omen = {
  code: string
  trigger: string
  effect: string
  need: string
  slot: string
  utility?: boolean
}
export const omens: Omen[] = []
function add(code: string, trigger: string, effect: string, need: string, slot: string) {
  omens.push({ code, trigger, effect, need, slot })
}
export const greater = 'OmenOnExaltAddTwoMods'
export const catalysing = 'OmenOnExaltConsumeQuality'
export const echoes = 'OmenOnAbyssRerollOptions'
export const putrefaction = 'OmenOnAbyssVeilAllAndCorrupt'
export const lordPrefix = 'OmenOnAbyssGuarenteeLichTypeMod'
export const light = 'OmenOnAnnulRemoveAbyssMod'
export const whittling = 'OmenOnChaosLowestLevelMod'
export const ancients = 'OmenOnChanceAncientOrb'
export const blessed = 'OmenOnDivineRerollImplicits'
export const sanctify = 'OmenOnDivineSanctify'
export const protection = 'OmenOnChanceNotDestroy'

const exalt = 'Exalted Orb'
const chaos = 'Chaos Orb'
const annul = 'Orb of Annulment'
const bone = 'Desecration'
const chance = 'Orb of Chance'
const divine = 'Divine Orb'
for (const side of ['Prefix', 'Suffix']) {
  const name = side.toLowerCase()
  add(
    'OmenOnExaltAdd' + side + 'es',
    exalt,
    'Add only ' + name + 'es.',
    'Needs a rare with an open ' + name + '.',
    'side',
  )
  add(
    'OmenOnChaos' + side,
    chaos,
    'Remove only a ' + name + '. The replacement can fill either open side.',
    'Needs a rare with a removable ' + name + '.',
    'side',
  )
  add(
    'OmenOnAnnulRemove' + side + 'es',
    annul,
    'Remove only a ' + name + '.',
    'Needs a removable ' + name + ' on a magic or rare item.',
    'side',
  )
  add(
    'OmenOnPerfectEssence' + side,
    'Alloy, Perfect or Corrupted Essence',
    'Remove only a ' + name + ' before applying the crafted modifier.',
    'Needs a rare with an eligible ' + name + ' and an available crafted modifier.',
    'side',
  )
  add(
    'OmenOnAbyssAdd' + side + 'es',
    bone,
    'Add a desecrated ' + name + '.',
    'Needs an eligible rare with an open ' + name + ' or a full rare with a removable ' + name + '.',
    'side',
  )
}
add(
  greater,
  exalt,
  'Roll two modifiers with one orb. The first blocks its family on the second roll.',
  'Needs two open rare slots and two eligible families.',
  'count',
)
add(
  catalysing,
  exalt,
  'Consume catalyst quality to favour modifiers with a matching tag.',
  'Needs a rare ring, amulet or jewel with a free slot. You can price the catalysts here.',
  'bias',
)
add(
  whittling,
  chaos,
  'Remove the lowest-level eligible modifier. With Erasure, compare only that side.',
  'Needs a rare with a removable modifier.',
  'level',
)
add(
  light,
  annul,
  'Remove only a desecrated modifier.',
  'Needs an item with a removable desecrated modifier.',
  'annul',
)
add(
  echoes,
  bone,
  'Reroll the choices once at the Well of Souls. Pay only if the first reveal misses.',
  'Needs an eligible rare or an unrevealed modifier.',
  'reveal',
)
export const lords = ['Ulaman', 'Amanamu', 'Kurgal']
lords.forEach((name, i) =>
  add(
    lordPrefix + (i + 1),
    bone,
    'Guarantee a random ' + name + ' option in the reveal.',
    'Needs a rare weapon or jewellery with an eligible ' + name + ' roll.',
    'lord',
  ),
)
add(
  putrefaction,
  bone,
  'Replace all modifiers with up to six unrevealed modifiers and corrupt the item.',
  'Needs an eligible rare weapon, armour or jewellery without a fracture.',
  'all',
)
add(
  blessed,
  divine,
  'Reroll only the implicit values, keeping explicit rolls.',
  'Needs an eligible item with an implicit modifier.',
  'divine',
)
add(
  sanctify,
  divine,
  'Sanctify the item. Values can change and ordinary crafting stops.',
  'Needs an uncorrupted rare.',
  'divine',
)
add(
  protection,
  chance,
  'Keep the base after a failed upgrade. Each retry uses a new orb and Omen.',
  'Needs a normal base eligible for chancing.',
  'chance',
)
add(
  ancients,
  chance,
  'Guarantee a random unique of this class. Its base can change.',
  'Needs an eligible normal item.',
  'chance',
)
const utility: Record<string, [string, string]> = {
  OmenGambleNoGoldCost: ['Gambling', 'A gamble has a 50% chance to cost no gold and leave the Omen unspent.'],
  OmenSellVendorRandomise: ['Vendor sale', 'Change the vendor’s gold valuation of the next item sold.'],
  OmenStrongboxOpenableAgain: ['Strongbox', 'Open the next strongbox a second time.'],
  OmenShrineAdditionalEffect: ['Shrine', 'Gain an additional effect from the next shrine.'],
  OmenRogueExileSummonsPartyMember: ['Rogue Exile', 'The next Rogue Exile summons an ally.'],
  OmenTormentedMonsterReleased: ['Possessed monster', 'Release and manifest its Azmeri Spirits on kill.'],
  OmenOnLowLifeRecoverCharges: ['Low Life', 'Refill all flask and charm charges.'],
  OmenOnLowLifeFullyHeal: ['Low Life', 'Restore life, mana and energy shield.'],
  OmenOnDeathPreventExpLoss: ['Death', 'Prevent 75% of experience loss.'],
}
for (const name of ['Medved', 'Olroth', 'Uhtred', 'Vorana'])
  utility['Expedition/Expedition2Logbook' + name] = [
    'Expedition Logbook',
    'Guarantee an encounter with ' + name + ' in the revealed biome.',
  ]
for (const [code, [trigger, effect]] of Object.entries(utility))
  omens.push({ code, trigger, effect, need: '', slot: 'utility', utility: true })
export const omenByCode = new Map(omens.map((o) => [o.code, o]))
export const craftingOmens = omens.filter((o) => !o.utility)
export type Selection = string | readonly string[]
export const selectedOmens = (s: Selection) => (typeof s === 'string' ? (s ? [s] : []) : s)
export const sideOf = (s: Selection) => {
  const side = selectedOmens(s).find((code) => omenByCode.get(code)?.slot === 'side')
  return !side ? '' : /Prefix(es)?$/.test(side) ? 'Prefix' : 'Suffix'
}
export function compatible(available: Method[], selection: Selection) {
  const selected = selectedOmens(selection)
  const slots = new Set<string>()
  for (const code of selected) {
    const omen = omenByCode.get(code)
    if (!omen || omen.utility || !available.some((m) => m.code === code) || slots.has(omen.slot)) return false
    slots.add(omen.slot)
  }
  // Putrefaction replaces the whole item, so it has no single side or lord.
  return !slots.has('all') || slots.size === 1
}

export function catalysts(item: Item) {
  const stem = isJewel(item.kind) ? 'CurrencyJewelQuality' : 'CurrencyJewelleryQuality'
  const limit = Math.min(
    50,
    (/Breach Ring/.test(item.base) ? 40 : 20) +
      (item.mods.some((m) => m.side !== 'Implicit' && /to Maximum Quality/i.test(m.text)) ? 20 : 0),
  )
  const current = item.raw.match(/^Quality(?: \(([^)]+)\))?:\s*\+?(\d+)/im)
  const tag = current?.[1]?.toLowerCase().split(' ')[0]
  const codes = Object.keys(labels).filter((k) => k.startsWith(stem))
  return codes.map((code) => {
    const type = code.slice(stem.length).toLowerCase()
    const quality = tag === type ? Number(current?.[2]) : 0
    return { code, type, quality, limit, remaining: Math.max(0, limit - quality) }
  })
}
export function catalystMatches(item: Item, type: string) {
  const list = (tags as Record<string, string[][]>)[baseKey(item)]
  return new Set(item.pool.filter((_, i) => list?.[i]?.includes(type)))
}
export type Bias = { matches: Set<Tier>; multiplier: number }

export function supplies(orb: Method, selection: Selection, catalyst?: Method) {
  const codes = selectedOmens(selection)
  return [
    ...(codes.includes(catalysing) && catalyst ? [catalyst] : []),
    ...codes.filter((c) => c !== echoes).map(material),
    orb,
    ...(codes.includes(echoes) ? [material(echoes)] : []),
  ]
}

// On a full item stop as soon as the wrong modifier is removed. Echoes
// is optional at reveal, after all the attempt's other materials are spent.
export function revealCost(chance: number, removal: number, materials: Method[], amounts: PriceMap) {
  const upfront = specialCost(
    materials.filter((m) => m.code !== echoes),
    amounts,
  )
  const retry = specialCost(
    materials.filter((m) => m.code === echoes),
    amounts,
  )
  const result = revealEstimate(chance, upfront, retry === null ? null : retry * removal)
  return { chance: result.chance * removal, materials: result.materials }
}
