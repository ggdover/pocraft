import type { Roll } from './engine'
import { annotate, bounds, rankOf, type Item, type Mod, type Tier } from './item'
import type { Route, Step } from './routes'
import { finalProperties } from './properties'

// Use a stable middle example until the user asks for another. Saving the
// seed keeps that example identical across dialogs, price changes and reloads.
function sampler(seed: number) {
  if (!seed) return () => 0.5
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

const hitWeight = (roll: Roll) => roll.chance * roll.hit
function pick(rolls: Roll[], weight: (r: Roll) => number, fraction: number) {
  const weights = rolls.map(weight)
  let cursor = weights.reduce((sum, w) => sum + w, 0) * fraction
  for (const [i, w] of weights.entries()) {
    cursor -= w
    if (cursor < 0) return rolls[i]
  }
  throw Error('A craft preview needs at least one qualifying roll.')
}

function rolledMod(item: Item, tier: Tier, random: () => number, hit = 1): Mod {
  // A goal has one numeric slot. Only the successful part of that tier
  // qualifies. An earlier miss may have several independent numeric slots.
  const text = tier.text.replace(/\([\d.]+-[\d.]+\)/g, (slot) => {
    const { low, high, step } = bounds(slot)!
    const count = Math.round(((high - low) / step + 1) * hit)
    const offset = count - 1 - Math.floor(random() * count)
    return String(+(high - offset * step).toFixed(2))
  })
  const rank = rankOf(tier, item.pool)
  return {
    text,
    display: annotate(text, tier.text),
    number: bounds(text)?.low,
    tier,
    side: tier.side,
    affix: tier.name,
    rank,
    rankSource: rank ? 'catalog' : undefined,
    added: true,
  }
}

function rollStep(item: Item, { method }: Step, random: () => number, initial: boolean) {
  const { rolls, follow, success } = method
  const direct = rolls.reduce((sum, r) => sum + hitWeight(r), 0)
  // Show the optional step on the initial preview. Subsequent examples
  // include first-roll successes in proportion to their share of all hits.
  if (follow && (initial || random() * success >= direct)) {
    const miss = pick(
      rolls,
      (r) => r.chance * (r.next?.reduce((sum, x) => sum + hitWeight(x), 0) || 0),
      random(),
    )
    const retry = pick(miss.next!, hitWeight, random())
    return [rolledMod(item, miss.tier, random), rolledMod(item, retry.tier, random, retry.hit)]
  }
  const roll = pick(rolls, hitWeight, random())
  return [rolledMod(item, roll.tier, random, roll.hit)]
}

export function canReroll(row: Route) {
  return row.steps.some(({ method }) => {
    if (method.follow) return true
    const hits = method.rolls.filter((r) => r.hit > 0)
    if (hits.length > 1) return true
    const { low, high, step } = bounds(hits[0].tier.text)!
    return Math.round(((high - low) / step + 1) * hits[0].hit) > 1
  })
}

// A new rare's actual name is random. Give its example a stable name, and
// leave an already named rare alone when adding more modifiers.
const exampleNames: Record<string, string> = {
  Boots: 'Dusk Tread',
  Gloves: 'Gale Grasp',
  Rings: 'Havoc Loop',
  Helmets: 'Doom Crown',
  'Body Armours': 'Storm Mantle',
  Amulets: 'Dusk Pendant',
  Belts: 'Gale Cord',
  Bows: 'Havoc Branch',
  Quivers: 'Doom Flight',
}
function finalName(item: Item, row: Route, added: Mod[]) {
  if (item.rarity === 'Rare') return item.name
  if (row.rarity === 'Rare') return exampleNames[item.kind] || 'Storm Ward'
  return [
    added.find((m) => m.side === 'Prefix')?.affix,
    item.name,
    added.find((m) => m.side === 'Suffix')?.affix,
  ]
    .filter(Boolean)
    .join(' ')
}

export function successfulItem(item: Item, row: Route, seed = 0): Item {
  const random = sampler(seed)
  const added = row.steps.flatMap((step) => rollStep(item, step, random, !seed))
  return {
    ...item,
    ...finalProperties(item, added),
    name: finalName(item, row, added),
    rarity: row.rarity,
    mods: [...item.mods, ...added],
  }
}
