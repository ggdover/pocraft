import upgrades from './data/upgrades.json'
import forgeData from './data/forge.json'
import instils from './data/instils.json'
import rules from './data/socketRules.json'
import sockets from './data/socketables.json'
import { baseKey, type Item } from './item'
import { labels, material, growth } from './currencies'
import type { Method } from './engine'

export type Recipe = {
  name: string
  note: string
  materials: Method[]
  certain: boolean
  independent?: boolean
  allInputs?: boolean
  output?: string
  quantity?: number
}
export const waystoneOmens: Record<string, Method[]> = {
  CurrencyAddModToRare: ['OmenOnExaltAddPrefixes', 'OmenOnExaltAddSuffixes', 'OmenOnExaltAddTwoMods'].map(
    material,
  ),
  CurrencyRerollRare: ['OmenOnChaosPrefix', 'OmenOnChaosSuffix'].map(material),
  CurrencyRemoveMod: [
    'OmenOnAnnulRemovePrefixes',
    'OmenOnAnnulRemoveSuffixes',
    'OmenOnAnnulRemoveAbyssMod',
  ].map(material),
  AbyssalBenchTicketWaystone: [
    'OmenOnAbyssAddPrefixes',
    'OmenOnAbyssAddSuffixes',
    'OmenOnAbyssRerollOptions',
  ].map(material),
}
const forge: Record<string, { output: string; inputs: Record<string, number> }[]> = forgeData
const socketRules: Record<
  string,
  { level: number; bound: boolean; limited: boolean; unique: boolean; locked: boolean }
> = rules
const augments: Record<string, Record<string, string[]>> = sockets
export function ingredients(codes: string[]) {
  const quantities: Record<string, number> = {}
  for (const code of codes) quantities[code] = (quantities[code] ?? 0) + 1
  return Object.entries(quantities).map(([code, quantity]) => ({ ...material(code), quantity }))
}

export const liquids = Object.keys(labels).filter((k) => /^(Endgame)?DistilledEmotion\d+$/.test(k))
export const otherCrafts: Record<string, Recipe[]> = {}
function add(group: string, code: string, note: string, certain = true, quantity?: number) {
  const row = { materials: [material(code)], name: labels[code], certain, note, quantity, independent: true }
  ;(otherCrafts[group] ??= []).push(row)
}
for (const n of [3, 4, 5])
  add(
    'Skill gems',
    'CurrencyAddSkillGemSocket' + n,
    'Set a compatible Skill Gem to ' +
      n +
      ' support sockets. The gem must currently have fewer than ' +
      n +
      '.',
  )
add(
  'Skill gems',
  'CurrencyGemQuality',
  'Each prism adds 5% quality up to 20%. A gem starting at zero needs four applications for maximum quality.',
  true,
  4,
)
for (let level = 5; level <= 20; level++)
  add(
    'Skill gems',
    'CurrencySetKalguuranSkillGemLevel' + level,
    'Upgrade a lower-level Kalguuran Skill Gem to level ' + level + '.',
  )
add('Skill gems', 'CurrencyCorrupt', 'Corrupt a Skill Gem. Choose the chance of the outcome you want.', false)
add(
  'Skill gems',
  'CurrencyIncursionDoubleCorruptGem',
  'Apply to an already corrupted Skill Gem. It may be destroyed.',
  false,
)
add(
  'Soul cores',
  'CurrencyIncursionModifySoulCore',
  'Modify a Soul Core unpredictably, with a chance of destruction.',
  false,
)
add('Tablets', 'CurrencyIncursionCorruptTablet', 'Unpredictably modify and corrupt a Tablet.', false)
add(
  'Waystones',
  'AbyssalBenchTicketWaystone',
  'Desecrate a rare Waystone. The chance of a desired reveal is unknown.',
  false,
)
for (const group of ['Waystones', 'Tablets']) {
  for (const code of [
    'CurrencyUpgradeToMagic',
    'CurrencyAddModToMagic',
    'CurrencyUpgradeToRare',
    'CurrencyUpgradeMagicToRare',
    'CurrencyAddModToRare',
    'CurrencyRerollRare',
    'CurrencyRemoveMod',
    'CurrencyModValues',
    'CurrencyCorrupt',
  ]) {
    if (group === 'Tablets' && code === 'CurrencyCorrupt') continue
    add(
      group,
      code,
      'One application on a compatible ' +
        (group === 'Tablets' ? 'Tablet' : 'Waystone') +
        '. Supply the chance of your desired modifier outcome.',
      false,
    )
  }
}
otherCrafts['Starlit ore'] = Object.entries(forge)
  .filter(([base]) => base.endsWith('Starlit Ore'))
  .map(([name, [r]]) => ({
    name,
    allInputs: true,
    note: 'Runeforge ' + r.output + '. The ore is included in the recipe.',
    certain: true,
    materials: Object.keys(r.inputs).map(material),
    independent: true,
  }))

// The Forgemaster's Bench consumes the inputs themselves. Equipment
// and Waystones have manual unit prices instead of currency market IDs.
const codes = new Map(Object.entries(labels).map(([id, name]) => [name, id]))
function input(label: string, quantity = 1): Method {
  const code = codes.get(label)
  return code
    ? { ...material(code), quantity }
    : { label, quantity, code: 'Equipment/' + label, floor: 0, result: 'Rare' }
}
otherCrafts['Forgemaster’s Bench'] = Object.entries(upgrades).map(([from, to]) => ({
  name: '3 × ' + from + ' → ' + to,
  note: 'Combine three identical inputs for one ' + to + '.',
  materials: [input(from, 3)],
  certain: true,
  independent: true,
  allInputs: true,
  output: codes.get(to),
}))
function combine(name: string, inputs: Method[], note: string, certain = true): Recipe {
  return { name, materials: inputs, note, certain, independent: true, allInputs: true }
}
otherCrafts['Currency shards'] = [
  'CurrencyUpgradeToMagic',
  'CurrencyAddEquipmentSocket',
  'CurrencyUpgradeMagicToRare',
  'CurrencyUpgradeRandomly',
].map((output) => ({
  ...combine(
    labels[output] + ' from shards',
    [{ ...material(output + 'Shard'), quantity: 10 }],
    'A complete stack converts into one orb.',
  ),
  output,
}))
otherCrafts['Gemcutting'] = Object.keys(labels)
  .filter((code) => code.startsWith('Gems/') && code.includes('GemUncut'))
  .sort((a, b) => labels[a].localeCompare(labels[b], 'en', { numeric: true }))
  .map((code) =>
    combine(
      labels[code],
      [material(code)],
      code.includes('Support')
        ? 'Cut one available support at the selected level.'
        : 'Cut a compatible new gem at this level. Use an existing lower-level gem for an upgrade.',
    ),
  )
otherCrafts['Gem upgrades'] = otherCrafts['Gemcutting']
  .filter(
    (r) =>
      !r.materials[0].code.includes('Support') &&
      !/(?:Skill Gem \(Level 1|Spirit Gem \(Level 4)\)$/.test(r.name),
  )
  .map((r) => ({
    ...r,
    allInputs: false,
    note: 'Price the compatible lower-level starting gem. The uncut gem sets its new level.',
  }))
otherCrafts['Equipment recipes'] = [
  combine(
    'Pearlescent Amulet',
    ['Jade Amulet', 'Amber Amulet', 'Lapis Amulet'].map((s) => input(s)),
    'Combine three attribute amulets. Price each input separately.',
  ),
  ...['', 'Time-Lost '].map((p) =>
    combine(
      p + 'Diamond',
      ['Ruby', 'Emerald', 'Sapphire'].map((s) => input(p + s)),
      'Combine one jewel of each colour from the same series.',
    ),
  ),
  combine(
    'Grasping Mail',
    [input('Breach Ring', 60)],
    'At the Genesis Tree, trade 60 Breach Rings for an unidentified rare Grasping Mail.',
  ),
  combine(
    'The Taming',
    ["Berek's Grip", "Berek's Pass", "Berek's Respite"].map((s) => input(s)),
    'Combine all three rings in the Azmerian Ranges.',
  ),
  combine(
    'Origin Core',
    [input('Origin Spark'), input('Origin Cradle')],
    'Combine the Spark and Cradle at the Origin Tower.',
  ),
]

otherCrafts['Genesis Tree'] = Object.entries(growth).map(([type, output]) =>
  combine(
    type + ' Wombgift → ' + output,
    [material('Wombgift/' + type), input('Hiveblood for ' + type + ' Wombgift')],
    'Grow ' +
      output +
      ' at the Genesis Tree. Enter the cost of the required Hiveblood as one lot or zero for self-farmed blood. For random results, estimate the chance of the outcome you want.',
    type === 'Revelatory',
  ),
)
otherCrafts['Three-to-one rerolls'] = Object.keys(labels)
  .filter((code) =>
    /^(Currency(Jewel(lery)?Quality|GreaterEssence|PerfectEssence)|SoulCores\/SoulCore|Wombgift\/(?!Revelatory))/.test(
      code,
    ),
  )
  .filter((code) => !code.startsWith('SoulCores/') || labels[code].startsWith('Soul Core of '))
  .map((code) =>
    combine(
      '3 × ' + labels[code],
      [{ ...material(code), quantity: 3 }],
      'Combine three copies at the Forgemaster’s Bench. The output distribution is unknown. Enter the chance of your desired result.',
      false,
    ),
  )

export function itemRecipes(item: Item) {
  const recipes: Record<string, Recipe[]> = {}
  if (item.flags.some((f) => /mirrored|unidentified/i.test(f))) return recipes
  const locked = item.flags.some((f) => /sanctified|corrupted/i.test(f))
  const key = item.rarity === 'Unique' ? item.name + ' ' + item.base : item.base
  if (!locked && !/\bRune(?:forged|mastered)\b/.test(item.raw) && Object.hasOwn(forge, key)) {
    recipes.Runeforging = forge[key].map(({ output, inputs }) => ({
      name: output,
      note: 'Runeforge ' + key + ' at the bench. Price the required starting item and all listed materials.',
      materials: Object.entries(inputs).map(([code, quantity]) => ({ ...material(code), quantity })),
      certain: true,
    }))
  }
  if (!locked && item.kind === 'Amulets') {
    recipes.Instilling = Object.entries(instils).map(([name, parts]) => ({
      name,
      materials: ingredients(parts),
      certain: true,
      note: 'Instil this notable on the amulet. This replaces any existing instil.',
    }))
  }
  if (!locked && item.rarity !== 'Normal' && !item.flags.some((f) => /fractured/i.test(f))) {
    const label = item.rarity === 'Unique' ? item.name : item.rarity + ' ' + item.base
    recipes['Reforge equipment'] = [
      combine(
        'Reforge ' + label,
        [input(label, 3)],
        'Reforge three eligible copies of the same base and rarity. Use identical uniques for a unique reforge. Enter the chance of the new rolls you want.',
        false,
      ),
    ]
  }
  const legacy = 'Legacy of ' + item.name
  const created = item.rarity === 'Unique' && Object.hasOwn(socketRules, legacy)
  if (created && !locked) {
    recipes['Legacy rune'] = [
      {
        name: legacy,
        note: 'Socket Aldur’s Legacy to destroy the starting unique and create its Legacy rune. The new rune is socket-bound and cannot go into the unique it came from.',
        materials: [material('SoulCores/RuneWarpingOlrothsLegacy')],
        certain: true,
      },
    ]
  }
  const socketables = Object.entries(augments[baseKey(item)] ?? {}).filter(([code]) => {
    if (code === 'SoulCores/RuneWarpingOlrothsLegacy' || labels[code] === legacy) return false
    const rule = socketRules[labels[code]]
    return (!locked || rule?.locked) && (item.rarity !== 'Unique' || rule?.unique)
  })
  if (socketables.length) {
    recipes.Augments = socketables
      .map(([code, lines]) => ({
        name: labels[code],
        materials:
          !locked && item.kind !== 'Sceptres' && !/^Sockets:\s*\S/im.test(item.raw)
            ? [material('CurrencyAddEquipmentSocket'), material(code)]
            : [material(code)],
        certain: true,
        note:
          lines.join(' · ') +
          ' · Requires a compatible socket.' +
          (!locked && item.kind !== 'Sceptres' && !/^Sockets:\s*\S/im.test(item.raw)
            ? ' The price includes adding one socket.'
            : ' Use an existing socket.') +
          (socketRules[labels[code]]?.level
            ? ' Required level ' + socketRules[labels[code]].level + '.'
            : '') +
          (socketRules[labels[code]]?.limited ? ' Limit one.' : '') +
          (socketRules[labels[code]]?.bound ? ' Socket-bound.' : ''),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  return recipes
}
