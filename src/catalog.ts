import { labels } from './currencies'
import { omens } from './omens'
import { accepts, type Special } from './special'
import { itemRecipes, otherCrafts, liquids } from './recipes'
import type { Item } from './item'
import essences from './data/essences.json'
import augments from './data/socketables.json'
import special from './data/special.json'
import forge from './data/forge.json'

export type Entry = { code: string; group: string; effect: string; need: string; utility?: boolean }
export type Pick = {
  craft?: string
  code?: string
  omen?: string
  recipe?: string
  index?: number
  liquid?: string
  target?: number
  remove?: number
  stack?: string[]
  orBetter?: boolean
}
export type Link = { name: string; pick: Pick }
const rows = new Map<string, Entry>()
function add(code: string, group: string, need: string) {
  if (!rows.has(code)) rows.set(code, { code, group, need, effect: '' })
}
for (const o of omens)
  rows.set(o.code, {
    ...o,
    group: o.utility
      ? o.code.startsWith('Expedition/')
        ? 'Expedition Sagas'
        : 'Utility Omens'
      : 'Crafting Omens',
  })
for (const [stem, need] of Object.entries({
  UpgradeToMagic: 'Use on a normal item.',
  AddModToMagic: 'Needs a magic item with a free modifier slot.',
  UpgradeMagicToRare: 'Upgrade a magic item to rare.',
  AddModToRare: 'Needs a rare item with a free modifier slot.',
  RerollRare: 'Needs a rare item with a removable modifier.',
})) {
  for (const grade of ['', '2', '3']) {
    const floor = (stem.endsWith('ToMagic') ? [0, 44, 70] : [0, 35, 50])[+grade - 1]
    add('Currency' + stem + grade, 'Orbs', need + (floor ? ' Minimum item level ' + floor + '.' : ''))
  }
}
for (const [id, need] of Object.entries({
  UpgradeToRare: 'Roll four modifiers on a normal or magic base.',
  UpgradeRandomly: 'Try for a unique on an eligible normal base.',
  ModValues: 'Reroll the values of an eligible item.',
  RemoveMod: 'Needs a removable modifier.',
  FractureRare: 'Needs at least four fracturable modifiers on an unfractured rare.',
  HinekorasLock: 'Preview the effect of currency on an eligible item.',
  Duplicate: 'Copy an eligible non-unique item.',
  Identification: 'Identify an unidentified item.',
  Corrupt: 'Corrupt an eligible item.',
  AddEquipmentSocket: 'Needs equipment below its socket limit.',
  UpgradeInherentTo20: 'Raise a granted skill to level 20.',
}))
  add('Currency' + id, id === 'Corrupt' ? 'Corruption' : 'Orbs', need)
for (const key of Object.keys(labels)) {
  if (/^ConquerorsReforge(Armour|Weapon|Jewellery|Jewel)(Low|ModTier|High)?$/.test(key))
    add(key, 'Forgemarks', 'Check item class, level and fracture status. Needs a replaceable modifier.')
  if (/^ConquerorsReforge(Ezomyte|Karui|Maraketh|VampireJewellery)$/.test(key))
    add(
      key,
      'Bloodmarks',
      'Needs an eligible unfractured item of level 65 or higher with a replaceable suffix.',
    )
  if (/^CurrencyJewel(lery)?Quality\w+$/.test(key))
    add(
      key,
      'Catalysts',
      key.startsWith('CurrencyJewellery') ? 'Use on a ring or amulet.' : 'Use on a jewel.',
    )
  if (/^AbyssalBenchTicket(Weapon|Armour|Jewellery|Jewel|Breach)(Low|High)?$/.test(key))
    add(
      key,
      'Abyssal bones',
      'Needs a matching rare item without a desecrated modifier. Check class and level.',
    )
}
for (const kind of ['Flask', 'Armour', 'Weapon', 'Magic'])
  add('Currency' + kind + 'Quality', 'Quality', 'Needs a compatible item below 20% quality.')
for (const element of ['Fire', 'Cold', 'Lightning', 'Chaos'])
  add(
    'CurrencyArcaneFlux' + element,
    'Resistance flux',
    'Needs a convertible elemental resistance and no conflicting ' + element + ' resistance.',
  )
for (const key of [
  'CasterWeaponQuality',
  'DoubleCorrupt',
  'ExtractAllSocketablesCurrency',
  'JewelleryQuality',
  'MartialWeaponQuality',
  'MutateUnique',
  'VaalIncubator',
  'WeaponOrArmourQualityHigh',
  ...['Armour', 'Jewel', 'Jewellery', 'Weapon'].map((k) => 'MutateCorruptionEnchant' + k),
])
  add(
    'CurrencyIncursion' + key,
    'Corruption',
    key.startsWith('MutateCorruption')
      ? 'Needs an eligible corruption enchantment to upgrade.'
      : 'Check equipment class, corruption and sockets.',
  )
for (const pool of Object.values(essences))
  for (const code of Object.keys(pool))
    add(code, 'Essences', 'Upgrade a compatible magic item with an open crafted modifier.')
for (const pool of Object.values(special)) {
  for (const { name } of pool.essence_only) add(name, 'Essences', 'Upgrade a compatible magic item.')
  for (const { name } of pool.perfect_essence)
    add(
      name,
      name.includes('Alloy')
        ? 'Alloys'
        : name.startsWith('CurrencyPerfect')
          ? 'Perfect Essences'
          : 'Corrupted Essences',
      'Needs a compatible rare with a replaceable modifier and a free crafted slot.',
    )
  for (const { name } of pool.liquid)
    add(name, 'Liquid Emotions', 'Check jewel type and available crafted modifiers.')
}
for (const group of Object.values(forge))
  for (const recipe of group)
    for (const code of Object.keys(recipe.inputs))
      add(code, 'Runeforging', 'Requires a base or unique with a matching bench recipe.')
for (const group of Object.values(augments))
  for (const code of Object.keys(group))
    add(code, 'Augments', 'Check socket compatibility, unique restrictions and corruption.')
for (const code of liquids) add(code, 'Liquid Emotions', 'Apply to an amulet or waystone.')
for (const [group, list] of Object.entries(otherCrafts))
  for (const row of list)
    for (const m of row.materials) if (!m.code.startsWith('Equipment/')) add(m.code, group, row.note)

export const catalog = Array.from(rows.values()).sort(
  (a, b) =>
    Number(!!a.utility) - Number(!!b.utility) ||
    a.group.localeCompare(b.group) ||
    labels[a.code].localeCompare(labels[b.code]),
)
export const materials = catalog.filter((row) => !row.utility)

// One material may trigger multiple actions (for instance Crystallisation),
// so link each distinct method and keep the first valid grade for its picker.
export function itemActions(item: Item, list: Special[]) {
  return list.flatMap((a) =>
    a.omens.flatMap(({ code: omen, label }) => {
      const m = a.materials.find((m) => accepts(item, a, m.code, omen))
      return m ? [{ craft: a.kind, code: m.code, omen, label }] : []
    }),
  )
}

export function actionsFor(item: Item, list: Special[], recipes: ReturnType<typeof itemRecipes>) {
  const links = new Map<string, Link[]>()
  function link(code: string, name: string, pick: Pick) {
    const group = links.get(code) ?? []
    if (group.some((l) => l.name === name)) return
    group.push({ name, pick })
    links.set(code, group)
  }
  for (const a of list) {
    for (const { code } of a.materials) link(code, a.kind, { craft: a.kind, code })
  }
  for (const p of itemActions(item, list)) link(p.omen, p.craft, p)
  for (const [group, entries] of Object.entries({ ...recipes, ...otherCrafts }))
    entries.forEach((r, index) => {
      for (const m of r.materials) {
        if (
          m.code.startsWith('Equipment/') ||
          (m.code === 'CurrencyAddEquipmentSocket' && group === 'Augments')
        )
          continue
        link(m.code, group, { recipe: group, index })
      }
    })
  for (const liquid of liquids) link(liquid, 'Waystone instilling', { recipe: 'Waystone instilling', liquid })
  return links
}
