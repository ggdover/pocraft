import { pools, type SpecialMod, type Pool } from './exclusive'
import { labels, material } from './currencies'
import { eligible, existing, possible, spawnWeight, type Method } from './engine'
import {
  annotate,
  baseKey,
  bounds,
  isJewel,
  magicOnly,
  rankOf,
  realize,
  shape,
  sideLimit,
  type Item,
  type Mod,
  type Tier,
} from './item'
import { finalProperties } from './properties'
import { rollTier, alchemyTier } from './draws'
import {
  greater,
  catalysing,
  putrefaction,
  whittling,
  light,
  lordPrefix,
  sideOf,
  selectedOmens,
  compatible,
  catalysts,
  type Selection,
  type Bias,
} from './omens'
export { material, specialCost } from './currencies'

export type Special = {
  kind:
    | 'Desecration'
    | 'Bloodmark'
    | 'Forgemark'
    | 'Upgrading Forgemark'
    | 'Corruption'
    | 'Chaos Orb'
    | 'Annulment'
    | 'Fracture'
    | 'Perfect Essence'
    | 'Corrupted Essence'
    | 'Alloy'
    | 'Liquid Emotions'
    | 'Resistance Flux'
    | 'Divine Orb'
    | 'Chance'
    | 'Alchemy'
    | 'Exalted Orb'
    | 'Transmutation'
    | 'Augmentation'
    | 'Regal Orb'
    | 'Reveal'
    | 'Sacrifice'
    | 'Vaal Siphoner'
    | 'Vaal Cultivation'
    | 'Double corruption'
    | 'Quality'
    | 'Catalyst'
    | 'Vaal infusion'
    | 'Augment socket'
    | 'Extraction'
    | 'Perfect Flux'
    | 'Mirror'
    | 'Foresee'
    | 'Identify'
    | 'Essence upgrade'
  materials: Method[]
  omens: Method[]
  remove: Mod[]
  note: string
  random?: boolean
  quantity?: number
  certain?: boolean
  previewOnly?: boolean
}
const vialTag: Record<string, string> = {
  Ezomyte: 'ezomyte',
  Maraketh: 'maraketh',
  Karui: 'karui',
  VampireJewellery: 'vampire',
}
const hasOrigin = (m: Mod, origin: string) => m.origin?.toLowerCase() === origin
const lords = ['ulaman_mod', 'amanamu_mod', 'kurgal_mod']
const resistance = /^(Fire|Cold|Lightning)Resistance$/
const crafted = (kind: Special['kind']) =>
  ['Perfect Essence', 'Corrupted Essence', 'Alloy', 'Liquid Emotions'].includes(kind)
const fractures = (code: string) =>
  code === 'CurrencyCorruptedEssenceBreach' || /^EndgameDistilledEmotion(TimeLost)?3$/.test(code)
const essenceMods = (pool: Pool) => [...pool.perfect_essence, ...pool.liquid]

function tierUp(item: Item, mod: Mod) {
  if (!mod.tier || !mod.rank || mod.rank === 1) return
  return item.pool.find(
    (t) =>
      t.family === mod.tier!.family &&
      shape(t.text) === shape(mod.tier!.text) &&
      rankOf(t, item.pool) === mod.rank! - 1,
  )
}
function flux(item: Item, mod: Mod, code: string) {
  const family = code.slice('CurrencyArcaneFlux'.length) + 'Resistance'
  if (
    !mod.rank ||
    !mod.tier ||
    !resistance.test(mod.tier.family) ||
    existing(item).some((t) => t.family === family)
  )
    return
  // The six Chaos tiers do not line up one-to-one with the eight elemental tiers.
  const rank = family === 'ChaosResistance' ? [0, 1, 2, 2, 3, 3, 4, 5, 6][mod.rank] : mod.rank
  return item.pool.find((t) => t.family === family && rankOf(t, item.pool) === rank)
}
function candidates(item: Item, code: string, removed: Mod) {
  const kept = item.mods.filter((m) => m !== removed && m.tier)
  return essenceMods(pools[baseKey(item)]).filter(
    (m) =>
      m.name === code &&
      m.level <= item.level &&
      !kept.some((t) => [t.tier!.family, ...(t.tier!.blocks ?? [])].some((f) => m.families.includes(f))) &&
      kept.filter((t) => t.side === m.side).length < sideLimit(item.pool, m.side),
  )
}

// Restrict the removal lottery before rolling a replacement. A prefix-only
// Chaos removal still allows a suffix to be added when a slot is open.
export function removals(item: Item, action: Special, code: string, omen: Selection = '') {
  if (!compatible(action.omens, omen)) return []
  const active = selectedOmens(omen)
  if (active.includes(putrefaction)) return []
  const side = sideOf(omen)
  const filtered = action.remove.filter(
    (m) =>
      (!side || m.side === side) &&
      (!active.includes(light) || hasOrigin(m, 'desecrated')) &&
      (action.kind !== 'Resistance Flux' || flux(item, m, code)) &&
      (!crafted(action.kind) || candidates(item, code, m).length > 0),
  )
  if (!active.includes(whittling)) return filtered
  const lowest = Math.min(...filtered.map((m) => m.tier!.level))
  return filtered.filter((m) => m.tier!.level === lowest)
}

const ordinary = (kind: Special['kind']) =>
  ['Exalted Orb', 'Regal Orb', 'Transmutation', 'Augmentation'].includes(kind)

function normalPool(item: Item, action: Special, code: string, omen: Selection) {
  const orb = possible(item, '').find((m) => m.code === code)
  if (!orb || !ordinary(action.kind)) return []
  const side = sideOf(omen)
  return eligible(item.pool, existing(item), item.level, orb.result === 'Magic', orb.floor).filter(
    (t) => !side || side === t.side,
  )
}

export function accepts(item: Item, action: Special, code: string, omen: Selection) {
  if (!action.materials.some((m) => m.code === code) || !compatible(action.omens, omen)) return false
  const active = selectedOmens(omen)
  if (active.includes(putrefaction)) return true
  const allowed = removals(item, action, code, omen)
  if (action.remove.length && !allowed.length) return false
  if (action.kind === 'Exalted Orb') {
    const pool = normalPool(item, action, code, omen)
    if (!pool.length) return false
    if (active.includes(greater)) {
      const room = ['Prefix', 'Suffix'].reduce(
        (sum, side) =>
          sum +
          Math.min(
            sideLimit(item.pool, side) - existing(item).filter((t) => t.side === side).length,
            new Set(pool.filter((t) => t.side === side).map((t) => t.family)).size,
          ),
        0,
      )
      if (room < 2) return false
    }
  }
  if (action.kind === 'Desecration' && active.some((c) => c.startsWith(lordPrefix))) {
    // A guaranteed lord slot needs a legal outcome for every possible removal.
    return (allowed.length ? allowed : [undefined]).every(
      (m) => specialResults(item, action, code, m, omen).length > 0,
    )
  }
  return true
}

export function specialCrafts(item: Item) {
  const list: Special[] = []
  const pool = pools[baseKey(item)]
  const flagged = (pattern: RegExp) => item.flags.some((f) => pattern.test(f))
  const add = (kind: Special['kind'], codes: string[], note: string, options: Partial<Special> = {}) => {
    if (!codes.length) return
    const action: Special = {
      kind,
      materials: [...new Set(codes)].map(material),
      omens: [],
      remove: [],
      note,
      ...options,
    }
    if (action.remove.length) {
      action.materials = action.materials.filter((m) => removals(item, action, m.code).length)
    }
    action.omens = action.omens.filter((o) =>
      action.materials.some((m) => accepts(item, action, m.code, o.code)),
    )
    if (action.materials.length) list.push(action)
  }
  if (!pool || flagged(/mirrored|sanctified|twice corrupted/i)) return list
  if (flagged(/unidentified/i)) {
    add('Identify', ['CurrencyIdentification'], 'Identify the item before planning its modifiers.', {
      certain: true,
      previewOnly: true,
    })
    return list
  }
  const explicit = item.mods.filter((m) => m.tier)
  const movable = explicit.filter((m) => !hasOrigin(m, 'fractured') && !hasOrigin(m, 'bloodforged'))
  const suffix = movable.filter((m) => m.side === 'Suffix')
  const jewel = isJewel(item.kind)
  const flask = magicOnly(item.kind)
  const jewellery = /^(Amulets|Rings|Belts)$/.test(item.kind)
  const armour = /^(Boots|Helmets|Body Armours|Gloves|Foci|Bucklers|Targes|.*Shields)$/.test(item.kind)
  const type = jewel ? 'Jewel' : jewellery ? 'Jewellery' : armour ? 'Armour' : 'Weapon'
  const group = item.kind === 'Belts' ? 'Armour' : type
  const rare = item.rarity === 'Rare'
  const unique = item.rarity === 'Unique'
  const fractured =
    movable.length !== explicit.length ||
    flagged(/fractured/i) ||
    /\b(fractured|forgemark|bloodmark|essence of the breach)\b/i.test(item.raw)
  const desecrated = explicit.some((m) => hasOrigin(m, 'desecrated'))
  const open = (side: string) => explicit.filter((m) => m.side === side).length < sideLimit(item.pool, side)
  const room = open('Prefix') || open('Suffix')
  const sides = ['Prefix', 'Suffix']
  const paired = (stem: string, plural = false) =>
    sides.map((s) => material('OmenOn' + stem + s + (plural ? 'es' : '')))
  const quality = Number(item.raw.match(/^Quality(?: \([^)]+\))?:\s*\+?(\d+)/im)?.[1] ?? 0)
  const sockets =
    item.raw
      .match(/^Sockets:\s*([^\n\r]+)/im)?.[1]
      .trim()
      .split(/\s+/).length ?? 0
  const ringAmulet = item.kind === 'Rings' || item.kind === 'Amulets'
  const corrupted = flagged(/corrupted/i)
  const usable = !item.blocked || item.blocked.includes('modifier slots are filled') || corrupted
  const info = { previewOnly: true }
  if (!flask && unique)
    add(
      'Vaal Cultivation',
      ['CurrencyIncursionMutateUnique'],
      'Replaces up to two modifiers on a corrupted Vaal unique. Other uniques become a random corrupted unique of the same class.',
      info,
    )
  if (corrupted) {
    if (flask) return list
    add(
      'Double corruption',
      ['CurrencyIncursionDoubleCorrupt'],
      'The corrupted item can change again or be destroyed.',
      info,
    )
    if (rare && jewellery)
      add(
        'Vaal Siphoner',
        ['CurrencyIncursionVaalIncubator'],
        'After the kill requirement, siphon one random modifier and improve numeric values on the rest.',
        { remove: movable, random: true, ...info },
      )
    if (rare && movable.length && upgradeEnchants(item).length)
      add(
        'Sacrifice',
        ['CurrencyIncursionMutateCorruptionEnchant' + type],
        'Upgrade the existing corruption enchantment and lose one random modifier.',
        { remove: movable, random: true },
      )
    return list
  }
  const marked = movable.find((m) => m.tier?.family === 'EssenceAbyss')
  const unrevealed = movable.find((m) => m.tier?.family === 'Unrevealed')
  if (usable && rare && unrevealed) {
    add(
      'Reveal',
      ['OmenOnAbyssRerollOptions'],
      'Reveal the existing modifier at the Well of Souls. The starting item includes the original desecration. Only pay for the Omen on a miss.',
      { remove: [unrevealed] },
    )
  }
  if (usable && rare && (room || movable.length) && !desecrated && pool.desecrated.length) {
    const sacrifice = marked ? [marked] : room ? [] : movable
    const legalSide = (s: string) => (sacrifice.length ? sacrifice.some((m) => m.side === s) : open(s))
    const materials = jewel
      ? ['AbyssalBenchTicketJewel']
      : ['Low', '', 'High']
          .filter((s) => (s === 'Low' ? item.level <= 64 : s === 'High' ? item.level >= 40 : true))
          .map((s) => 'AbyssalBenchTicket' + type + s)
    if (jewellery && pool.breach_otherworldly.length) materials.push('AbyssalBenchTicketBreach')
    const omens = paired('AbyssAdd', true).filter((m) => legalSide(sideOf(m.code)))
    omens.push(material('OmenOnAbyssRerollOptions'))
    if (!jewel && !armour)
      lords.forEach((tag, i) => {
        if (pool.desecrated.some((m) => m.tags.includes(tag) && m.level <= item.level && legalSide(m.side)))
          omens.push(material('OmenOnAbyssGuarenteeLichTypeMod' + (i + 1)))
      })
    if (!fractured && !jewel) omens.push(material('OmenOnAbyssVeilAllAndCorrupt'))
    add(
      'Desecration',
      materials,
      (marked
        ? 'Replace the Mark of the Abyssal Lord for a higher-tier reveal. The tier boost is unverified. '
        : room
          ? ''
          : 'A full item loses one eligible modifier before the reveal. ') +
        'Choose at the Well of Souls. Ancient materials have a level 40 floor. Only the Altered Collarbone can offer otherworldly modifiers.',
      { omens, remove: sacrifice, random: !room && !marked },
    )
  }
  if (usable && !flask && movable.length && !fractured && (!jewel || rare)) {
    const tags = new Set(pool.bloodmark.filter((m) => m.level <= item.level).flatMap((m) => m.tags))
    if (suffix.length)
      add(
        'Bloodmark',
        Object.keys(vialTag)
          .filter((k) => tags.has(vialTag[k]))
          .map((k) => 'ConquerorsReforge' + k),
        'At the bench, replace a chosen suffix with a fractured bloodline suffix. Requires item level 65.',
        { remove: suffix },
      )
    const grades = jewel
      ? ['']
      : ['Low', '', 'High'].filter((s) =>
          s === 'Low' ? item.level <= 64 : item.level >= (s === 'High' ? 50 : 35),
        )
    add(
      'Forgemark',
      grades.map((s) => 'ConquerorsReforge' + group + s),
      'Replace the chosen modifier with a fractured roll on the same side. Greater and Perfect marks have level floors of 35 and 50.',
      { remove: movable },
    )
    const upgrades = movable.filter((m) => tierUp(item, m))
    if (!jewel && item.level <= 35 && upgrades.length)
      add(
        'Upgrading Forgemark',
        ['ConquerorsReforge' + group + 'ModTier'],
        'Upgrade a selected modifier by one tier at the bench. Maximum item level 35.',
        { remove: upgrades, certain: true },
      )
  }
  if (!flask && pool.corrupted.some((m) => m.level <= item.level))
    add(
      'Corruption',
      ['CurrencyCorrupt'],
      'Preview the enchantment branch. Other Vaal outcomes may leave the item unchanged, add a socket, or change its modifiers.',
    )
  if (usable && rare && movable.length) {
    add(
      'Chaos Orb',
      ['', '2', '3'].filter((_, i) => item.level >= [0, 35, 50][i]).map((s) => 'CurrencyRerollRare' + s),
      'Remove one random modifier, then roll from the remaining open slots. Erasure targets only the removal. Whittling chooses the lowest modifier level, with ties split evenly.',
      { remove: movable, random: true, omens: [...paired('Chaos'), material('OmenOnChaosLowestLevelMod')] },
    )
    const canFracture = movable.filter((m) => !hasOrigin(m, 'desecrated'))
    if (!fractured && canFracture.length >= 4)
      add(
        'Fracture',
        ['CurrencyFractureRare'],
        'Lock one random fracturable modifier in place. Desecrated modifiers are excluded.',
        { remove: canFracture, random: true },
      )
    if (!explicit.some((m) => hasOrigin(m, 'crafted'))) {
      const mods = essenceMods(pool).filter((m) => m.level <= item.level && !(fractured && fractures(m.name)))
      for (const kind of ['Perfect Essence', 'Corrupted Essence', 'Alloy', 'Liquid Emotions'] as const) {
        const codes = mods
          .filter((m) =>
            kind === 'Alloy'
              ? m.name.includes('Alloy')
              : kind === 'Liquid Emotions'
                ? m.name.includes('DistilledEmotion')
                : kind === 'Perfect Essence'
                  ? m.name.startsWith('CurrencyPerfect')
                  : m.name.startsWith('CurrencyCorrupted') || m.name.startsWith('CurrencyConquerors'),
          )
          .map((m) => m.name)
        add(
          kind,
          codes,
          'Replace a random eligible modifier with a crafted modifier. A guaranteed modifier can have a roll range. Multiple possible results have no verified split.',
          {
            remove: movable,
            random: true,
            omens: kind === 'Liquid Emotions' ? [] : paired('PerfectEssence'),
          },
        )
      }
    }
  }
  if (usable && movable.length) {
    add(
      'Annulment',
      ['CurrencyRemoveMod'],
      'Remove a random eligible modifier. A fractured modifier is protected.',
      {
        remove: movable,
        random: true,
        omens: [
          ...paired('AnnulRemove', true),
          ...(desecrated ? [material('OmenOnAnnulRemoveAbyssMod')] : []),
        ],
      },
    )
    const res = movable.filter((m) => resistance.test(m.tier!.family))
    if (res.length)
      add(
        'Resistance Flux',
        ['Fire', 'Cold', 'Lightning', 'Chaos'].map((s) => 'CurrencyArcaneFlux' + s),
        'Convert a random eligible elemental resistance into the target resistance at the equivalent tier.',
        { remove: res, random: true },
      )
  }
  if (item.rarity === 'Magic' && usable && !flask && !explicit.some((m) => hasOrigin(m, 'crafted'))) {
    const methods = essenceMethods(item)
    const legal = eligible(item.pool, existing(item), item.level, false, 0)
    add(
      'Essence upgrade',
      methods
        .filter((m) => (m.fixed ? legal.includes(m.fixed) : m.choices!.some((t) => legal.includes(t))))
        .map((m) => m.code)
        .concat(pool.essence_only.filter((m) => m.level <= item.level && open(m.side)).map((m) => m.name)),
      'Upgrade to rare and add the listed modifier. Multiple possible attributes share one Essence.',
    )
  }
  if (!flask && !fractured && (item.rarity === 'Normal' || item.rarity === 'Magic'))
    add(
      'Alchemy',
      ['CurrencyUpgradeToRare'],
      'Roll a rare item with four random modifiers. Existing magic rolls are lost. Select the tier to get at least once.',
    )
  if (usable && !unique && room) {
    const methods = possible(item, '').filter(
      (m) =>
        eligible(
          item.pool,
          explicit.map((m) => m.tier!),
          item.level,
          m.result === 'Magic',
          m.floor,
        ).length,
    )
    const codes = (stem: string) =>
      methods.filter((m) => m.code.startsWith('Currency' + stem)).map((m) => m.code)
    if (rare)
      add(
        'Exalted Orb',
        codes('AddModToRare'),
        'Add a modifier to a rare item. Greater and Perfect orbs use level floors of 35 and 50.',
        {
          omens: [
            ...paired('ExaltAdd', true),
            material(greater),
            ...(ringAmulet || jewel ? [material(catalysing)] : []),
          ],
        },
      )
    if (item.rarity === 'Normal')
      add(
        'Transmutation',
        codes('UpgradeToMagic'),
        'Make a magic item with one modifier. Greater and Perfect orbs use level floors of 44 and 70.',
      )
    if (item.rarity === 'Magic') {
      add(
        'Augmentation',
        codes('AddModToMagic'),
        'Fill the empty side on a magic item. Greater and Perfect orbs use level floors of 44 and 70.',
      )
      add(
        'Regal Orb',
        codes('UpgradeMagicToRare'),
        'Upgrade to rare and roll an additional modifier. Greater and Perfect orbs use level floors of 35 and 50.',
      )
    }
  }
  if (item.rarity === 'Normal' && !flask && usable)
    add(
      'Chance',
      ['CurrencyUpgradeRandomly'],
      'Check that the base is eligible. With Omen of Chance, enter the probability of any unique upgrade. An unwanted unique still consumes the base.',
      { omens: ['OmenOnChanceNotDestroy', 'OmenOnChanceAncientOrb'].map(material), ...info },
    )
  if (item.rarity !== 'Normal') {
    const implicit = item.mods.some((m) => m.side === 'Implicit') || item.baseImplicit.length
    if (implicit || explicit.length || unique)
      add(
        'Divine Orb',
        ['CurrencyModValues'],
        'Reroll values within existing tiers. Target one roll. Other eligible rolls may change too. Fractured modifiers are protected.',
        {
          omens: [
            ...(implicit ? [material('OmenOnDivineRerollImplicits')] : []),
            ...(rare ? [material('OmenOnDivineSanctify')] : []),
          ],
          ...info,
        },
      )
  }
  if (!flask && /Grants Skill:.*Level (?:[1-9]|1\d)\b/i.test(item.raw))
    add('Perfect Flux', ['CurrencyUpgradeInherentTo20'], 'Raise the item’s granted skills to level 20.', {
      certain: true,
      ...info,
    })
  const caster = /^(Wands|Sceptres|Staves)$/.test(item.kind)
  const weapon = type === 'Weapon' && item.kind !== 'Quivers' && !flask
  if (armour || weapon || item.kind.endsWith('Flasks')) {
    const name = armour ? 'Armour' : caster ? 'Magic' : weapon ? 'Weapon' : 'Flask'
    if (quality < 20)
      add(
        'Quality',
        ['Currency' + name + 'Quality'],
        'Improve quality up to 20%. Enter the number of uses for your starting quality and item level.',
        { quantity: 20 - quality, certain: true, ...info },
      )
  }
  if (jewel || ringAmulet) {
    const options = catalysts(item)
    const max = options[0].limit
    add(
      'Catalyst',
      options.filter((c) => c.remaining).map((c) => c.code),
      'Enhance matching modifiers. Changing catalyst type replaces existing quality. Enter how many catalysts you will apply. Maximum quality ' +
        max +
        '%.',
      { quantity: max, certain: true, ...info },
    )
  }
  if (armour || weapon || ringAmulet) {
    const name = armour
      ? 'WeaponOrArmourQualityHigh'
      : caster
        ? 'CasterWeaponQuality'
        : weapon
          ? 'MartialWeaponQuality'
          : 'JewelleryQuality'
    add(
      'Vaal infusion',
      ['CurrencyIncursion' + name],
      'One application can exceed maximum quality by up to 10% and may corrupt the item. Estimate the chance of your desired outcome.',
      info,
    )
  }
  const maxSockets = /^(Body Armours|Bows|Crossbows|Quarterstaves|Staves|Two Hand .*|Talismans)$/.test(
    item.kind,
  )
    ? 2
    : 1
  if ((armour || weapon) && item.kind !== 'Sceptres' && sockets < maxSockets)
    add(
      'Augment socket',
      ['CurrencyAddEquipmentSocket'],
      'Add one socket per orb, up to the item’s socket limit.',
      { quantity: maxSockets - sockets, certain: true, ...info },
    )
  if (sockets)
    add(
      'Extraction',
      ['CurrencyIncursionExtractAllSocketablesCurrency'],
      'Destroy the item and return all augments that are not socket-bound.',
      { certain: true, ...info },
    )
  if (!unique && !flask)
    add(
      'Mirror',
      ['CurrencyDuplicate'],
      'Create a mirrored copy. The original remains yours. The total includes acquiring it once.',
      { certain: true, ...info },
    )
  if (!flask)
    add(
      'Foresee',
      ['CurrencyHinekorasLock'],
      'Preview the next currency outcome. Any modification clears foresight. This prices the preview alone.',
      { certain: true, ...info },
    )
  return list
}

// The comparison table may use the same tier across hundreds of outcomes.
const originals = new WeakMap<Tier[], Map<Tier, Mod>>()
function standard(tier: Tier, item: Item, origin?: string): Mod {
  let templates = originals.get(item.pool)
  if (!templates) originals.set(item.pool, (templates = new Map()))
  const cached = templates.get(tier)
  if (cached) return { ...cached, origin }
  const text = realize(tier.text, 0)
  const rank = rankOf(tier, item.pool)
  const mod: Mod = {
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
  templates.set(tier, mod)
  return { ...mod, origin }
}
function special(mod: SpecialMod, origin: string): Mod {
  const text = realize(mod.text, 0)
  return {
    text,
    display: annotate(text, mod.text),
    side: origin === 'Corrupted' ? 'Enchant' : mod.side,
    origin,
    ...(origin === 'Corrupted'
      ? {}
      : {
          tier: {
            text: mod.text,
            family: mod.families[0] ?? mod.name,
            blocks: mod.families,
            side: mod.side,
            name: mod.name,
            level: mod.level,
            weight: 0,
            stat: null,
          },
          number: bounds(text)?.low,
        }),
    affix: labels[mod.name] ?? mod.name,
    added: true,
  }
}
function upgradeEnchants(item: Item) {
  const pool = pools[baseKey(item)]
  const shapes = item.mods.filter((m) => m.side === 'Enchant').map((m) => shape(m.text))
  return pool.corruption_upgrade.filter((m) => shapes.includes(shape(m.text)))
}
export function specialResults(
  item: Item,
  action: Special,
  code: string,
  removed?: Mod,
  omen: Selection = '',
): Mod[] {
  if (
    !action.materials.some((m) => m.code === code) ||
    !compatible(action.omens, omen) ||
    (action.remove.length ? !removed || !removals(item, action, code, omen).includes(removed) : !!removed)
  )
    return []
  const pool = pools[baseKey(item)]
  const retained = item.mods.flatMap((m) => (m !== removed && m.tier ? [m.tier] : []))
  const available = (mod: SpecialMod) =>
    mod.level <= item.level &&
    !retained.some((t) => [t.family, ...(t.blocks ?? [])].some((f) => mod.families.includes(f))) &&
    retained.filter((t) => t.side === mod.side).length < sideLimit(item.pool, mod.side)
  const normal = (floor = 0) => eligible(item.pool, retained, item.level, item.rarity === 'Magic', floor)
  const grade = code.endsWith('3') ? 50 : code.endsWith('2') ? 35 : 0
  switch (action.kind) {
    case 'Corruption':
      return pool.corrupted.filter((m) => m.level <= item.level).map((m) => special(m, 'Corrupted'))
    case 'Sacrifice':
      return upgradeEnchants(item).map((m) => special(m, 'Corrupted'))
    case 'Bloodmark':
      return pool.bloodmark
        .filter(
          (m) =>
            m.tags.includes(vialTag[code.slice('ConquerorsReforge'.length)]) &&
            available(m) &&
            m.side === 'Suffix',
        )
        .map((m) => special(m, 'Bloodforged'))
    case 'Forgemark': {
      const floor = code.endsWith('High') ? 50 : code.endsWith('Low') || isJewel(item.kind) ? 0 : 35
      return normal()
        .filter((t) => t.level >= floor && t.side === removed?.side)
        .map((t) => standard(t, item, 'Fractured'))
    }
    case 'Upgrading Forgemark':
      return [standard(tierUp(item, removed!)!, item, 'Fractured')]
    case 'Fracture':
      return [{ ...removed!, origin: 'Fractured', added: true }]
    case 'Resistance Flux':
      return [standard(flux(item, removed!, code)!, item)]
    case 'Chaos Orb':
      return normal(grade).map((t) => standard(t, item))
    case 'Transmutation':
    case 'Augmentation':
    case 'Regal Orb':
    case 'Exalted Orb':
      if (!accepts(item, action, code, omen)) return []
      return normalPool(item, action, code, omen).map((t) => standard(t, item))
    case 'Alchemy':
      return eligible(item.pool, [], item.level, false, 0).map((t) => standard(t, item))
    case 'Essence upgrade': {
      const exclusive = pool.essence_only.filter((m) => m.name === code && available(m))
      if (exclusive.length) return exclusive.map((m) => special(m, 'Crafted'))
      const methods = essenceMethods(item)
      const m = methods.find((m) => m.code === code)
      if (!m) return []
      return eligible(item.pool, retained, item.level, false, 0)
        .filter((t) => t === m.fixed || m.choices?.includes(t))
        .map((t) => standard(t, item, 'Crafted'))
    }
    case 'Alloy':
    case 'Perfect Essence':
    case 'Corrupted Essence':
    case 'Liquid Emotions':
      return candidates(item, code, removed!).map((m) =>
        special(m, fractures(code) ? 'Fractured' : 'Crafted'),
      )
    case 'Reveal':
    case 'Desecration': {
      const active = selectedOmens(omen)
      if (active.includes(putrefaction)) return []
      const guarantee = active.find((c) => c.startsWith(lordPrefix))
      const lord = guarantee ? lords[+guarantee.slice(-1) - 1] : undefined
      const floor = code.endsWith('High') ? 40 : 0
      const side = removed?.side ?? sideOf(omen)
      const matches = (m: { side: string; level: number }) => (!side || m.side === side) && m.level >= floor
      const unique =
        code === 'AbyssalBenchTicketBreach'
          ? pool.desecrated.concat(pool.breach_otherworldly)
          : pool.desecrated
      return [
        ...unique
          .filter((m) => available(m) && matches(m) && (!lord || m.tags.includes(lord)))
          .map((m) => special(m, 'Desecrated')),
        ...(lord
          ? []
          : normal()
              .filter(matches)
              .map((t) => standard(t, item, 'Desecrated'))),
      ]
    }
    default:
      return []
  }
}

function essenceMethods(item: Item) {
  const families = new Set(item.pool.map((t) => t.family))
  return [...families].flatMap((f) => possible(item, f)).filter((m) => m.fixed || m.choices)
}

export function divineRolls(item: Item, omen: string) {
  if (omen === 'OmenOnDivineSanctify') return []
  const implicit = omen === 'OmenOnDivineRerollImplicits'
  const templates = [
    ...(implicit
      ? []
      : item.mods.flatMap((m) =>
          m.tier && !hasOrigin(m, 'fractured') && !hasOrigin(m, 'bloodforged') ? [m.tier.text] : [],
        )),
    ...item.baseImplicit,
    ...item.mods.filter((m) => m.side === 'Implicit').map((m) => m.display ?? m.text),
  ]
  return templates.flatMap((text) =>
    [...text.matchAll(/\([\d.]+-[\d.]+\)/g)].flatMap((match, i) => {
      const range = bounds(match[0])!
      return range.high > range.low ? [{ text, position: i + 1, ...range }] : []
    }),
  )
}

// Apply the 1.0 multiplier to the *current* roll, without a prior Divine
// reroll. Multiple multipliers can round to the same result. Only model
// positive integer scalar stats, avoiding skill levels and compound lines.
export function sanctifiedRolls(item: Item) {
  return item.mods.flatMap((m) => {
    if (
      !m.tier ||
      hasOrigin(m, 'fractured') ||
      hasOrigin(m, 'bloodforged') ||
      /level|[.\-]|(?:allowed|socket|grants)/i.test(m.text)
    )
      return []
    const values = m.text.match(/\d+/g)
    if (values?.length !== 1 || +values[0] <= 0) return []
    const current = +values[0]
    const rolls = Array.from({ length: 45 }, (_, i) => Math.ceil((current * (78 + i)) / 100))
    return [{ text: m.text, position: 1, low: rolls[0], high: rolls[44], step: 1, rolls }]
  })
}
export function rollChance(
  range: { low: number; high: number; step: number; rolls?: number[] },
  min: number,
) {
  const { low, high, step } = range
  if (!Number.isFinite(min) || min < low || min > high) return null
  if (range.rolls) return range.rolls.filter((value) => value >= min).length / range.rolls.length
  return (1 + Math.floor((high - min) / step + 1e-8)) / (1 + Math.round((high - low) / step))
}

export function missingWeights(action: Special, results: Mod[]) {
  return (
    (ordinary(action.kind) || ['Chaos Orb', 'Forgemark', 'Alchemy'].includes(action.kind)) &&
    results.some((m) => m.tier && m.tier.weight <= 1)
  )
}

export function secondExalt(item: Item, results: Mod[], first: Mod) {
  const count = existing(item).filter((t) => t.side === first.side).length + 1
  return results.filter(
    (m) =>
      m.tier?.family !== first.tier?.family &&
      (m.side !== first.side || count < sideLimit(item.pool, m.side)),
  )
}

export function outcomeOdds(
  item: Item,
  action: Special,
  code: string,
  removed?: Mod,
  added?: Mod,
  omen: Selection = '',
  {
    bias,
    orBetter,
    approximate = false,
    second,
  }: { bias?: Bias; orBetter?: boolean; approximate?: boolean; second?: Mod } = {},
) {
  if (second && !selectedOmens(omen).includes(greater)) return null
  if (!accepts(item, action, code, omen) || selectedOmens(omen).includes(putrefaction)) return null
  const allowed = removals(item, action, code, omen)
  if (action.remove.length ? !removed || !allowed.includes(removed) : !!removed) return null
  const p = action.random ? 1 / allowed.length : 1
  if (
    action.certain ||
    action.kind === 'Annulment' ||
    action.kind === 'Fracture' ||
    action.kind === 'Resistance Flux' ||
    action.kind === 'Vaal Siphoner'
  )
    return p
  if (!added) return null
  const results = specialResults(item, action, code, removed, omen)
  if (
    !results.some(
      (m) =>
        (m.tier === added.tier ||
          (m.tier?.blocks && m.tier.name === added.tier?.name && m.tier.text === added.tier.text)) &&
        m.text === added.text &&
        m.side === added.side,
    )
  )
    return null
  if (crafted(action.kind) || action.kind === 'Essence upgrade' || action.kind === 'Sacrifice')
    return results.length === 1 ? p : null
  const hits = results.flatMap((m) =>
    m.tier &&
    (m.tier === added.tier ||
      (orBetter &&
        added.rank &&
        m.rank &&
        m.rank <= added.rank &&
        m.tier.family === added.tier?.family &&
        shape(m.tier.text) === shape(added.tier.text)))
      ? [m.tier]
      : [],
  )
  if (action.kind === 'Alchemy' && added.tier) return alchemyTier(item, added.tier, hits, approximate)
  if (ordinary(action.kind) && added.tier) {
    const active = selectedOmens(omen)
    const boosted = active.includes(catalysing)
    if (boosted && (!bias || !Number.isFinite(bias.multiplier) || bias.multiplier <= 1)) return null
    const weight = (t: Tier) => spawnWeight(t) * (boosted && bias?.matches.has(t) ? bias.multiplier : 1)
    if (second) {
      const afterFirst = secondExalt(item, results, added)
      if (
        !second.tier ||
        !afterFirst.some((m) => m.tier === second.tier) ||
        (!approximate && missingWeights(action, results))
      )
        return null
      // Either family can arrive first. Every tier in the first family
      // leaves the same open slots and the same second draw denominator.
      const total = (rows: Mod[]) => rows.reduce((n, m) => n + weight(m.tier!), 0)
      const secondWeight = weight(second.tier)
      const hitWeight = hits.reduce((n, t) => n + weight(t), 0)
      return (
        ((hitWeight * secondWeight) / total(results)) *
        (1 / total(afterFirst) + 1 / total(secondExalt(item, results, second)))
      )
    }
    return rollTier(
      item,
      results.map((m) => m.tier!),
      hits,
      active.includes(greater) ? 2 : 1,
      weight,
      approximate,
    )
  }
  if ((action.kind === 'Chaos Orb' || action.kind === 'Forgemark') && added.tier) {
    if (results.some((m) => !m.tier || (!approximate && m.tier.weight <= 1))) return null
    return (
      (p * hits.reduce((n, t) => n + spawnWeight(t), 0)) /
      results.reduce((n, m) => n + spawnWeight(m.tier!), 0)
    )
  }
  return null
}

export function previewSpecial(
  item: Item,
  kind: Special['kind'],
  removed?: Mod,
  added?: Mod,
  second?: Mod,
): Item {
  const mods = item.mods
    .filter(
      (m) =>
        m !== removed &&
        !(kind === 'Sacrifice' && m.side === 'Enchant' && shape(m.text) === shape(added!.text)),
    )
    .map((m) => ({ ...m, added: false }))
  const flags = [...item.flags]
  if (kind === 'Corruption') flags.push('Corrupted')
  if ((added?.origin === 'Fractured' || kind === 'Bloodmark') && !flags.includes('Fractured Item'))
    flags.push('Fractured Item')
  const extra = added ? (second ? [added, second] : [added]) : []
  const rarity =
    kind === 'Transmutation'
      ? 'Magic'
      : kind === 'Essence upgrade' || kind === 'Regal Orb'
        ? 'Rare'
        : item.rarity
  const name =
    rarity === 'Magic'
      ? ['Prefix', 'Base', 'Suffix']
          .map((side) =>
            side === 'Base'
              ? item.base
              : mods.concat(extra as typeof mods).find((m) => m.side === side)?.affix,
          )
          .filter(Boolean)
          .join(' ')
      : rarity === 'Rare' && item.rarity !== 'Rare'
        ? item.base
        : item.name
  return {
    ...item,
    name,
    rarity,
    ...finalProperties(item, extra, removed),
    mods: [...mods, ...extra],
    flags,
    raw: item.raw.replace(/^Note:.*$/gm, ''),
    blocked: '',
    pool: isJewel(item.kind)
      ? item.pool.map((t) => ({
          ...t,
          extraSide: [...mods, ...extra]
            .find((m) => /^\+1 (Prefix|Suffix) Modifier allowed/.test(m.text))
            ?.text.split(' ')[1],
        }))
      : item.pool,
  }
}
