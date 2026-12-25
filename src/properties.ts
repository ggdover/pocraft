import { equipment, propertyKey, type Item, type Mod } from './item'

function requirements(item: Item, added: Mod[]) {
  // A copied requirement may already include runes or a higher-level affix.
  const relevant = item.baseRequires ? [...item.mods, ...added] : added
  const level = Math.max(...relevant.map((m) => Math.floor((m.tier?.level ?? 0) * 0.8)))
  let requires = item.requires
  const current = requires.match(/\bLevel\s+(\d+)/i)
  if (level > Number(current?.[1] || 0)) {
    const next = 'Level ' + level
    requires = current ? requires.replace(current[0], next) : [next, requires].filter(Boolean).join(', ')
  }
  const reduction = relevant.find((m) => m.tier?.family === 'LocalAttributeRequirements')?.number
  if (reduction) {
    requires = requires.replace(/\d+(?=\s+(?:Str|Dex|Int))/gi, (value) =>
      String(Math.floor((+value * (100 - reduction)) / 100)),
    )
  }
  return { requires, baseRequires: item.baseRequires && requires === item.requires }
}

// Match local property wording only. A character's global armour, spell
// critical chance or bonuses to allies must never change equipment stats.
function bonus(key: string, mods: Mod[]) {
  let flat = 0,
    percent = 0,
    high = 0
  for (const { text } of mods) {
    if (['Armour', 'Evasion Rating', 'Energy Shield'].includes(key)) {
      for (const [, value, name] of text.matchAll(
        /\+(\d+) to (?:maximum )?(Armour|Evasion Rating|Energy Shield)\b/g,
      )) {
        if (name === key) flat += +value
      }
      const inc = text.match(
        /^.*?(\d+)% increased ((?:Armour|Evasion(?: Rating)?|Energy Shield)(?:(?:, | and )(?:Evasion|Energy Shield))*)(?= \+|$)/,
      )
      if (inc?.[2].includes(key.replace(' Rating', ''))) percent += +inc[1]
    } else if (key.endsWith(' Damage')) {
      const damage = text.match(/^Adds (\d+) to (\d+) (Physical|Cold|Fire|Lightning) Damage$/)
      if (damage && key === damage[3] + ' Damage') {
        flat += +damage[1]
        high += +damage[2]
      }
      if (key === 'Physical Damage')
        percent += Number(text.match(/^(\d+)% increased Physical Damage(?: \+|$)/)?.[1] || 0)
    } else {
      const name = key === 'Attacks per Second' || key === 'Reload Time' ? 'Attack Speed' : key
      const inc = text.match(
        /^([\d.]+)% increased (Attack Speed|Critical Hit Chance|Block chance|Spirit)(?: \+|$)/i,
      )
      if (inc?.[2].toLowerCase() === name.toLowerCase()) percent += +inc[1]
    }
  }
  return { flat, high, percent }
}

export function finalProperties(item: Item, added: Mod[], removed?: Mod) {
  const reference = equipment[item.base]?.stats || {}
  const augmented = new Set(item.augmented)
  const quality = Number(item.stats.join('\n').match(/^Quality: \+?(\d+)%/im)?.[1] || 0)
  const stats: string[] = [],
    baseStats: string[] = []
  function apply(line: string, base: boolean) {
    const [label, value] = line.split(/:\s*/, 2)
    const key = propertyKey(label)
    const extra = bonus(key, added)
    if (removed) {
      const prior = bonus(key, [removed])
      extra.flat -= prior.flat
      extra.high -= prior.high
      extra.percent -= prior.percent
    }
    const before = bonus(key, item.mods)
    const scale = ['Armour', 'Evasion Rating', 'Energy Shield', 'Physical Damage'].includes(key)
      ? 1 + quality / 100
      : 1
    if (!extra.flat && !extra.percent && !(base && (before.flat || before.percent || scale !== 1))) {
      if (base) baseStats.push(line)
      else stats.push(line)
      return
    }
    const small = ['Attacks per Second', 'Critical Hit Chance', 'Reload Time'].includes(key)
    const round = (n: number) =>
      key === 'Block Chance' ? Math.floor(n + 1e-8) : +(n + 1e-8).toFixed(small ? 2 : 0)
    const factor = (percent: number) =>
      key === 'Reload Time' ? 100 / (100 + percent) : ((100 + percent) / 100) * scale
    const natural = reference[key]?.split('-') || []
    let i = 0
    const projected = value.replace(/\d+(?:\.\d+)?/g, (n) => {
      const index = i++
      const original = parseFloat(natural[index]) + (index ? before.high : before.flat)
      // Prefer exact unrounded catalog values when they explain the copy.
      // Otherwise retain the pasted item's own effective starting value.
      const current =
        base || round(original * factor(before.percent)) === +n ? original : +n / factor(before.percent)
      const total = (current + (index ? extra.high : extra.flat)) * factor(before.percent + extra.percent)
      return round(total).toFixed(small ? 2 : 0)
    })
    if (projected !== value) augmented.add(label)
    stats.push(label + ': ' + projected)
  }
  item.stats.forEach((line) => apply(line, false))
  item.baseStats.forEach((line) => apply(line, true))
  // On retry the first roll may add an entirely new elemental damage line.
  if (reference['Attacks per Second']) {
    for (const element of ['Fire', 'Cold', 'Lightning']) {
      const key = element + ' Damage'
      if (
        !reference[key] &&
        !item.stats.some((s) => s.startsWith(key + ':') || s.startsWith('Elemental Damage:'))
      ) {
        const { flat, high } = bonus(key, added)
        if (flat) {
          augmented.add(key)
          stats.push(key + ': ' + flat + '-' + high)
        }
      }
    }
  }
  return {
    stats,
    baseStats,
    augmented: [...augmented],
    ...requirements(removed ? { ...item, mods: item.mods.filter((m) => m !== removed) } : item, added),
  }
}
