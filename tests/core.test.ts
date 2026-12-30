import assert from 'node:assert/strict'
import test from 'node:test'
import { fitColumns } from '../src/Workspace'
import { successfulItem, canReroll } from '../src/outcome'
import { attemptOdds, breakdown, weightTotals } from '../src/breakdown'
import { resistanceBoots, samples } from '../src/samples'
import { parseItem, tradeClass, type Tier } from '../src/item'
import { cutoff, eligible, price, targetTier, simulate, strategies, targets, value } from '../src/engine'
import {
  exchange,
  displayPrice,
  currencyNumber,
  tradeLink,
  plannerSettings,
  tradeTypes,
  searchGoal,
  EX,
  DIV,
  CHAOS,
  normalized,
  inEx,
  rate,
} from '../src/market'
import { economics, fresh, tierPlan, routes, resultLine, type Plan, type Route } from '../src/routes'
import pools from '../src/data/pools.json'
import tiers from '../src/data/tiers.json'
import { currencyArt, itemArt } from '../src/art'
import art from '../src/data/art.json'
import bases from '../src/data/bases.json'
import essences from '../src/data/essences.json'
import { existsSync } from 'node:fs'

type PriceMap = Record<string, string>
const [boots, ring, gloves, plain] = samples.map((s, i) =>
  parseItem(s.raw + (i === 2 ? '\n--------\nNote: ~price 4 exalted' : '')),
)
export const demoCosts: PriceMap = {
  CurrencyUpgradeMagicToRare: '0.3',
  CurrencyUpgradeMagicToRare2: '1.2',
  CurrencyUpgradeMagicToRare3: '5',
  CurrencyAddModToRare: '1',
  CurrencyAddModToRare2: '3',
  CurrencyAddModToRare3: '7',
  CurrencyAddModToMagic: '0.1',
  CurrencyAddModToMagic2: '0.4',
  CurrencyAddModToMagic3: '1.1',
  CurrencyUpgradeToMagic: '0.1',
  CurrencyUpgradeToMagic2: '0.5',
  CurrencyUpgradeToMagic3: '1.5',
}

export function withExamples(plan: Plan, rows: Route[]): PriceMap {
  const result: PriceMap = plan.sample
    ? { ...demoCosts, base: parseItem(plan.raw).price || '20', win: '80', miss: '19' }
    : { ...plan.amounts }
  if (plan.sample) {
    result[CHAOS] ??= '5'
    result[DIV] ??= '100'
    for (const r of rows) {
      result[r.saleKey] ??= r.steps.length === 3 ? '2400' : r.steps.length === 2 ? '420' : '80'
      result[r.missKey] ??= result.miss
      for (const m of r.materials) result[m.code] ??= '4'
    }
  }
  return result
}

const life = 'IncreasedLife'
test('every equipment base, orb grade and essence resolves to a local inventory image', () => {
  assert.deepEqual(Object.keys(art.bases).sort(), Object.keys(bases).sort())
  for (const code of new Set(Object.values(essences).flatMap(Object.keys))) assert(currencyArt(code), code)
  for (const family of [
    EX,
    'CurrencyUpgradeMagicToRare',
    'CurrencyAddModToMagic',
    'CurrencyUpgradeToMagic',
  ]) {
    for (const suffix of ['', '2', '3']) assert(currencyArt(family + suffix))
  }
  for (const code of [CHAOS, DIV]) assert(currencyArt(code))
  const paths = new Set(Object.values(art).flatMap((group) => Object.values(group)))
  assert.equal(new Set([...paths].map((p) => p.toLowerCase())).size, paths.size)
  for (const path of paths) {
    assert.match(path, /^[a-zA-Z0-9_/-]+$/)
    assert(existsSync('public/poe2/' + path + '.webp'), path)
  }
})
test('art follows exact base and unique identity, without turning pasted text into paths', () => {
  assert.match(itemArt(boots)!, /BootsStr05\.webp$/)
  assert.match(itemArt(gloves)!, /GlovesStrDex01\.webp$/)
  assert.notEqual(itemArt(plain), itemArt(ring))
  const unique = parseItem('Rarity: Unique\nCracklecreep\nRuby Ring')
  assert.match(itemArt(unique)!, /Uniques\/Cracklecreep\.webp$/)
  assert.equal(itemArt({ ...unique, name: '../Ruby Ring' }), undefined)
  assert.equal(itemArt({ ...ring, base: 'constructor' }), undefined)
  assert.equal(currencyArt('__proto__'), undefined)
  assert.notEqual(currencyArt('CurrencyEssenceLife'), currencyArt('CurrencyGreaterEssenceLife'))
})
const options = strategies(boots, life, 110).plans
const regal = options.find((p) => p.label === 'Regal Orb')!
const essence = options.find((p) => p.fixed)!
const near = (x: number, y: number, d = 1e-8) => assert(Math.abs(x - y) < d, x + ' vs ' + y)
const examples = (text: string) =>
  parseItem(
    'Item Class: Boots\nRarity: Rare\nSun Step\nVaal Greaves\n--------\nItem Level: 82\n--------\n' + text,
  )
test('clipboard with BOM and Windows line endings', () => {
  const item = parseItem('\uFEFF' + boots.raw.replaceAll('\n', '\r\n'))
  assert.equal(item.level, 82)
  assert.equal(item.base, 'Vaal Greaves')
  assert.deepEqual(
    item.mods.map((m) => m.side),
    ['Prefix', 'Suffix'],
  )
  assert.deepEqual(
    item.mods.map((m) => m.tier!.family),
    ['MovementVelocity', 'FireResistance'],
  )
})
test('trade class names are not parsed as modifiers', () => {
  for (const [kind, label] of [
    ['Rings', 'Ring'],
    ['Boots', 'Boots'],
    ['Gloves', 'Gloves'],
    ['Staves', 'Staff'],
    ['Quarterstaves', 'Quarterstaff'],
    ['Foci', 'Focus'],
    ['Body Armours', 'Body Armour'],
  ]) {
    assert.equal(tradeClass(kind), label)
  }
  const parsed = parseItem(plain.raw.replace('Gold Ring\n', 'Gold Ring\nRing\n'))
  assert.deepEqual(parsed.mods, plain.mods)
  assert.equal(parsed.kind, plain.kind)
})
test('PoB annotations and implicit count', () => {
  assert.equal(ring.source, 'Path of Building')
  assert.equal(ring.blocked, '')
  assert.equal(ring.mods[0].side, 'Implicit')
  assert(targets(ring).some((t) => t.family === 'FireResistance'))
  assert(!targets(ring).some((t) => t.family === 'ColdResistance'))
})
test('PoB fractional ranges', () => {
  const item = examples('{tags:resource,life}{range:0.5}+(100-119) to maximum Life')
  assert.equal(item.mods[0].text, '+110 to maximum Life')
})
test('bare class from trade, price note and requirements', () => {
  const x = parseItem(gloves.raw.replace('Gloves\n', 'Gloves\nRequires: Level 78, 40 Str\n'))
  assert.equal(x.kind, 'Gloves')
  assert.equal(x.price, '4')
  assert.equal(x.mods.length, 1)
  assert.equal(x.blocked, '')
})
test('advanced copy tier metadata and parenthesized rolls', () => {
  const x = examples(
    '{ Prefix Modifier "Rotund" (Tier: 3) — Life }\n+110(100-119) to maximum Life\n{ Suffix Modifier "of the Volcano" (Tier: 3) }\n+32(31-35)% to Fire Resistance',
  )
  assert.equal(x.blocked, '')
  assert.equal(x.mods[0].number, 110)
  assert.equal(x.mods[1].tier?.name, 'of the Volcano')
})
test('unknown bases, absent item level and unusual explicit mods keep raw text but block unsupported rolls', () => {
  const x = examples('mysterious extra bonus')
  assert.match(x.blocked, /unambiguously/)
  assert.equal(strategies(x, life, 110).plans.length, 0)
  assert.match(parseItem(boots.raw.replace('Vaal Greaves', 'Test Object')).blocked, /pool/)
  assert.match(parseItem(boots.raw.replace('Item Level: 82', '')).blocked, /Item Level/)
})
test('invalid paste, multiple items and excessive length rejected', () => {
  assert.throws(() => parseItem('random'))
  assert.throws(() => parseItem(boots.raw + '\n' + gloves.raw))
  assert.throws(() => parseItem('Y'.repeat(32001)))
})
test('locked and unique items inspection only', () => {
  for (const flag of ['Corrupted', 'Mirrored', 'Sanctified', 'Unidentified'])
    assert(parseItem(boots.raw + '\n' + flag).blocked)
  assert.match(parseItem(ring.raw.replace('RARE', 'UNIQUE')).blocked, /Unique/)
})
test('normal, magic and rare currency applicability', () => {
  assert(strategies(plain, life, 110, false, true).plans.every((p) => p.label.includes('Transmutation')))
  assert(options.every((p) => p.label.includes('Regal') || p.fixed))
  assert(strategies(gloves, life, 110).plans.some((p) => p.label.includes('Augmentation')))
  assert(strategies(ring, life, 110, false, true).plans.every((p) => p.label.includes('Exalted')))
})
test('snapshot indices are valid and unweighted pools require opt-in', () => {
  assert.equal(Object.keys(pools).length, 63)
  for (const [key, ids] of Object.entries(pools)) {
    assert(ids.length > 0)
    assert(ids.every((i) => tiers[i].weight >= (/Flasks|Charms/.test(key) ? 0 : 1)))
  }
})
test('placeholder weights require explicit opt-in', () => {
  assert(strategies(ring, life, 110).missing)
  assert(strategies(ring, life, 110, false, true).plans.some((p) => p.placeholder))
})
test('slots, blocked families and item level filter the pool', () => {
  const x = examples('30% increased Movement Speed\n+110 to maximum Life\n+60 to maximum Mana')
  assert.equal(x.blocked, '')
  assert(targets(x).every((t) => t.tier.side === 'Suffix'))
  assert(!regal.rolls.some((r) => ['MovementVelocity', 'FireResistance'].includes(r.tier.family)))
  const low = parseItem(boots.raw.replace('Item Level: 82', 'Item Level: 33'))
  assert.equal(strategies(low, life, 30).plans.filter((p) => p.floor).length, 0)
})
test('minimum level family exception keeps only highest tier', () => {
  const rows = boots.pool.filter((t) => t.family === 'Strength' && t.level < 35)
  assert(rows.length > 1)
  assert.deepEqual(eligible(rows, [], 60, false, 50), [rows[rows.length - 1]])
})
test('only enabled numeric targets with a valid default', () => {
  assert.equal(targets(boots)[0].family, life)
  for (const i of [boots, gloves, ring, plain]) for (const t of targets(i)) assert(cutoff(t) <= t.max)
})
test('the essence grants the entire life tier, even with a legacy minimum inside it', () => {
  assert.equal(essence.label, 'Greater Essence of the Body')
  for (const n of [100, 110, 115, 119]) {
    const plan = strategies(boots, life, n).plans.find((p) => p.fixed)
    assert.equal(plan?.success, 1)
  }
  assert(!strategies(boots, life, 120).plans.some((p) => p.fixed))
})
test('level floor alters probabilities and preserves normalization', () => {
  for (const p of options)
    near(
      p.rolls.reduce((sum, r) => sum + r.chance, 0),
      1,
    )
  const [a, b, c] = options
  assert(c.success > b.success && b.success > a.success)
})
test('synthetic two-step pool charges second currency only on eligible paths', () => {
  const make = (family: string, weight: number, side: string): Tier => ({
    family,
    name: family,
    side,
    level: 1,
    stat: null,
    weight,
    text: '+(1-2) to ' + family,
  })
  const pool = [make('Desired', 100, 'Prefix'), make('Other', 300, 'Suffix')]
  const [p] = strategies({ ...boots, mods: [], pool }, 'Desired', 2, true).plans
  near(p.second, 0.75)
  near(p.success, 1)
  assert(!p.rolls[0].next)
  const econ = price(p, { base: '1', win: '10', miss: '0', [p.code]: '1', [p.follow!.code]: '4' })
  near(econ.cost!, 4)
  near(econ.ev!.profit, 5)
  near(econ.ev!.loss, 0)
})
test('a miss that fills the last prefix prevents retry', () => {
  const pool = boots.pool.filter((t) => ['BaseLocalDefences', 'IncreasedLife'].includes(t.family))
  const x = examples('30% increased Movement Speed\n+60 to maximum Mana')
  const [p] = strategies({ ...x, pool }, life, 110, true).plans
  near(p.second, 0)
})
test('100,000 trials converge to analytical two-step odds', () => {
  let seed = 927
  const p = strategies(boots, life, 110, true).plans[0]
  const sim = simulate(p, 100000, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  near(sim.hits / sim.attempts, p.success, 0.003)
  near(sim.followups / sim.attempts, p.second, 0.005)
})
test('phone handoff economics: better hit rate can still lose money', () => {
  near(value(0.05, 20, 1, 100, 18).profit, 22)
  near(value(0.1053, 20, 7, 100, 18).profit, -0.3654 / 0.1053)
  near(value(0.05, 20, 1, 100, 18).bid, 21.1)
})
test('missing quotes stay unknown, zero recovery is valid, negative costs invalid', () => {
  const q = { base: '20', win: '80', miss: '0', [essence.code]: '4' }
  near(price(essence, { ...q, miss: '' }).ev!.profit, 56)
  assert.equal(price(regal, { ...q, recover: 'yes', miss: '', [regal.code]: '1' }).ev, null)
  assert.equal(price(essence, { ...q, [essence.code]: '-1' }).ev, null)
  near(price(essence, q).ev!.profit, 56)
})
test('trade URL includes encoded league, existing modifier filters and target', () => {
  const url = new URL(
    tradeLink(boots, { league: 'Test / &', tradeStatus: 'securable' }, 'Rare', targets(boots)[0], 110),
  )
  assert.equal(url.host, 'www.pathofexile.com')
  assert(url.pathname.includes('Test%20%2F%20%26'))
  const query = JSON.parse(url.searchParams.get('q')!).query
  assert.equal(query.type, 'Vaal Greaves')
  assert.equal(query.filters.type_filters.filters.rarity.option, 'rare')
  assert.equal(query.stats[0].filters.length, 3)
  const mins = (q: typeof query) => q.stats[0].filters.map((f: { value: { min: number } }) => f.value.min)
  assert.deepEqual(mins(query), [30, 31, 100])
  const start = new URL(tradeLink(boots, { league: 'Standard', tradeStatus: 'securable' }, 'Magic'))
  assert.deepEqual(mins(JSON.parse(start.searchParams.get('q')!).query), [30, 34])
})
test('exchange volumes normalized to ex, no league mixing', () => {
  const prefix = 'Metadata/Items/Currency/'
  const data = {
    next_change_id: 7200,
    markets: [
      { league: 'Standard', volume_traded: { [prefix + EX]: 500, [prefix + DIV]: 5 } },
      { league: 'Test', volume_traded: { [prefix + EX]: 1, [prefix + DIV]: 5 } },
    ],
  }
  const snap = exchange(data, 'Standard')
  assert.equal(snap.prices[DIV], '100')
  assert.equal(snap.hour, 3600000)
  assert.throws(() => exchange(data, 'Wrong'))
})
test('a decimal threshold selects the whole matching tier', () => {
  const target = targets(boots).find((t) => t.family === 'LifeRegeneration')!
  assert.equal(targetTier(target, 22.75)?.low, 18.1)
})
test('T2 lightning accepts 36–40 and better, and searches from 36 for all of them', () => {
  const target = targets(boots).find((t) => t.family === 'LightningResistance')!
  assert.deepEqual(targetTier(target, 38), { rank: 2, low: 36, high: 40 })
  for (const n of [36, 38, 40]) {
    const [row] = routes(boots, target, n, false, false, false).rows.filter((r) => r.steps.length === 1)
    assert.equal(row.steps[0].min, 36)
    assert.deepEqual(
      row.steps[0].method.rolls
        .filter((r) => r.hit)
        .map((r) => r.tier.text)
        .sort(),
      ['+(36-40)% to Lightning Resistance', '+(41-45)% to Lightning Resistance'],
    )
    const url = new URL(tradeLink(boots, { league: 'Standard', tradeStatus: 'securable' }, 'Rare', target, n))
    assert.equal(JSON.parse(url.searchParams.get('q')!).query.stats[0].filters.at(-1).value.min, 36)
    assert.equal(successfulItem(boots, row).mods.at(-1)?.number, 36)
  }
})

test('a quote in Divines needs a known rate and converts once', () => {
  const listing = parseItem(gloves.raw.replace('4 exalted', '0.5 divine'))
  const raw = { base: listing.price!, baseUnit: listing.unit, win: '10', miss: '2' }
  assert.equal(normalized(raw).base, '')
  assert.deepEqual(normalized({ ...raw, [DIV]: '100' }), { ...raw, base: '50', [DIV]: '100' })
  assert.equal(raw.base, '0.5')
})
test('independent resale estimates for magic and rare outcomes', () => {
  const quotes = { win: '50', winMagic: '25', missMagic: '2', miss: '10' }
  assert.equal(normalized(quotes).win, '50')
  assert.equal(normalized(quotes, true).win, '25')
  assert.equal(normalized(quotes, true).miss, '2')
})

const samplePlan = fresh(boots.raw, true, 'Standard')
const rows = routes(boots, targets(boots)[0], 110, false, false, false).rows
const costs = withExamples(samplePlan, rows)
const chain = rows.find((r) => r.steps.length === 3)!

test('samples offer distinct, feasible sequences and respect slot and family limits after hits', () => {
  for (const item of [boots, ring, gloves, plain]) {
    const target = targets(item)[0]
    const { rows } = routes(item, target, cutoff(target), false, true, false)
    assert(rows.length >= 3)
    assert.equal(new Set(rows.map((r) => r.id)).size, rows.length)
    for (const r of rows) {
      const current = item.mods.flatMap((m) => (m.tier ? [m.tier] : []))
      for (const step of r.steps) {
        const { method, target } = step
        assert(!current.some((t) => t.family === target.family))
        for (const roll of method.rolls) assert(!current.some((t) => t.family === roll.tier.family))
        current.push(target.tier)
        for (const side of ['Prefix', 'Suffix'])
          assert(current.filter((t) => t.side === side).length <= (method.result === 'Magic' ? 1 : 3))
        assert(resultLine(step).length > 0)
      }
    }
  }
  assert.equal(resultLine(chain.steps[0]), 'T3 · +100–119 to maximum Life')
  assert.equal(rows.filter((r) => r.steps.length === 1).length, options.length)
})

test('three-step profit charges each material only when reached and weights miss recovery', () => {
  const [a, b, c] = chain.steps.map((s) => s.method.success)
  const expectedCost = 4 + a * 3 + a * b * 7
  const p = a * b * c
  const { cost, ev } = economics(chain, costs)
  near(chain.success, p)
  near(cost!, expectedCost)
  near(ev!.profit, 2400 - (20 + expectedCost) / p)
  near(economics(chain, { ...costs, recover: 'yes' }).ev!.profit, ev!.profit + 19 * (1 / p - 1))
  near(ev!.loss, 1 - p)
  // 28 covers the second step (20 + 4 + 3), but not the final step.
  near(economics(chain, { ...costs, recover: 'yes', miss: '28' }).ev!.loss, a * b - p)
  assert.equal(economics(chain, { ...costs, [chain.saleKey]: '' }).ev, null)
  assert.equal(economics(chain, { ...costs, [chain.materials[2].code]: '' }).cost, null)
})

test('manual bases never inherit example quotes or assumed weights', () => {
  const p = fresh(ring.raw, false, 'Standard')
  assert.equal(p.approx, false)
  const { rows, missing } = routes(ring, targets(ring)[0], 110, false, p.approx, false)
  assert(missing)
  assert.equal(rows.length, 0)
  assert.deepEqual(withExamples(p, [chain]), p.amounts)
  assert.equal(economics(chain, p.amounts).ev, null)
  assert.equal(rate(p.amounts, 'chaos'), null)
})

test('Chaos listings and mixed units convert once, including a multi-mod sale', () => {
  const listing = fresh(gloves.raw.replace('4 exalted', '4 chaos'), false, 'Standard')
  assert.equal(listing.amounts.baseUnit, 'chaos')
  assert.equal(inEx(listing.amounts, 'base'), '')
  const mixed = { ...costs, ...listing.amounts, [chain.saleKey]: '24', [chain.saleKey + 'Unit']: 'div' }
  assert.equal(inEx(mixed, 'base'), '20')
  near(economics(chain, mixed).ev!.profit, economics(chain, costs).ev!.profit)
  assert.equal(rate({ ...mixed, [CHAOS]: '0' }, 'chaos'), null)
  assert.equal(economics(chain, { ...mixed, [DIV]: '' }).ev, null)
})

test('the trade query includes every extra modifier on a successful chain', () => {
  const [first, ...extra] = chain.steps
  const url = new URL(
    tradeLink(
      boots,
      { league: 'Standard', tradeStatus: 'securable' },
      chain.rarity,
      first.target,
      first.min,
      extra,
    ),
  )
  const filters = JSON.parse(url.searchParams.get('q')!).query.stats[0].filters
  assert.deepEqual(
    filters.slice(2).map((f: { value: { min: number } }) => f.value.min),
    chain.steps.map((s) => s.min),
  )
})

test('retry alternatives keep a single goal and use conditional follow-up costs', () => {
  const result = routes(boots, targets(boots)[0], 110, true, false, false)
  assert(result.rows.every((r) => r.steps.length === 1))
  const r = result.rows.find((r) => r.materials.length === 2)!
  const m = r.steps[0].method
  near(economics(r, costs).cost!, Number(costs[m.code]) + m.second * Number(costs[m.follow!.code]))
})

test('ordinary item text resolves the full-pool tier, range and affix, including fixed rolls', () => {
  assert.deepEqual(
    boots.mods.map((m) => m.rank),
    [2, 3],
  )
  assert.equal(boots.mods[0].display, '30% increased Movement Speed')
  assert.equal(boots.mods[1].display, '+34(31-35)% to Fire Resistance')
  assert.equal(boots.mods[1].affix, 'of the Volcano')
  assert.equal(boots.mods[1].rankSource, 'catalog')
  const lower = parseItem(boots.raw.replace('Item Level: 82', 'Item Level: 70'))
  assert.deepEqual(
    lower.mods.map((m) => m.rank),
    [2, 3],
  )
  assert.equal(boots.requires, 'Level 75, 101 Str')
  assert.equal(boots.baseRequires, false)
  assert.deepEqual(boots.stats, ['Armour: 268', 'Sockets: S S'])
  assert.deepEqual(boots.baseStats, [])
})

test('inherent base ranges and PoB affixes stay separate from the rolled value', () => {
  assert.equal(ring.mods[0].rank, undefined)
  assert.equal(ring.mods[0].display, '+25(20-30)% to Fire Resistance')
  assert.equal(ring.mods[1].display, '+92(90-104) to maximum Mana')
  assert.deepEqual(
    ring.mods.map((m) => m.rank),
    [undefined, 5, 3, 2],
  )
  assert.equal(ring.requires, 'Level 60')
  assert.equal(plain.mods[0].display, '12(6-15)% increased Rarity of Items found')
  const pob = examples('{tags:resource,life}{range:0.5}+(100-119) to maximum Life')
  assert.equal(pob.mods[0].display, '+110(100-119) to maximum Life')
  assert.equal(pob.mods[0].number, 110)
})

test('copied metadata takes priority, including unfamiliar affixes and ranges', () => {
  const x = examples(
    '{ Suffix Modifier "of the Volcano" (Tier: 4) — Fire }\n+34(30–36)% to Fire Resistance\n{ Crafted Prefix Modifier "Unlisted" (Tier: 2) }\n+6(4-8) to Mystery',
  )
  assert.deepEqual(
    x.mods.map((m) => m.rank),
    [4, 2],
  )
  assert.equal(x.mods[0].rankSource, 'copied')
  assert.equal(x.mods[0].display, '+34(30-36)% to Fire Resistance')
  assert.equal(x.mods[1].side, 'Prefix')
  assert.equal(x.mods[1].text, '+6 to Mystery')
  assert.equal(x.mods[1].display, '+6(4-8) to Mystery')
  assert.equal(x.mods[1].origin, 'Crafted')
  assert(x.blocked)
})

test('all numeric parts of a hybrid and both weapon damage rolls get their own ranges', () => {
  const hybrid = examples('8% increased Armour\n+11 to Stun Threshold')
  assert.equal(hybrid.mods.length, 1)
  assert.equal(hybrid.mods[0].display, '8(6-13)% increased Armour +11(8-13) to Stun Threshold')
  const bow = parseItem('Rarity: Magic\nCrude Bow\nItem Level: 22\nAdds 2 to 5 Physical Damage')
  assert.equal(bow.mods[0].display, 'Adds 2(1-2) to 5(4-5) Physical Damage')
  assert.equal(examples('8% increased Armour\n+999 to Stun Threshold').mods[0].rank, undefined)
})

test('ambiguous rolls, rune mods, unknown and unique modifiers never gain an ordinary affix tier', () => {
  const unknown = examples('+999 to maximum Life')
  assert.equal(unknown.mods[0].display, unknown.mods[0].text)
  assert.equal(unknown.mods[0].rank, undefined)
  const ambiguous = parseItem(
    'Rarity: Rare\nSun Band\nRuby Ring\nItem Level: 82\n10% increased Rarity of Items found',
  )
  assert.equal(ambiguous.mods[0].rank, undefined)
  const rune = examples('+34% to Fire Resistance (rune)')
  assert.equal(rune.mods[0].side, 'Rune')
  assert.equal(rune.mods[0].rank, undefined)
  const unique = parseItem('Rarity: Unique\nUnique Gloves\nIronmail Gauntlets\n+34% to Fire Resistance')
  assert.equal(unique.mods[0].rank, undefined)
})

test('base references fill gaps but never replace item values or create unrolled affixes', () => {
  const missing = parseItem('Rarity: Normal\nRuby Ring\nItem Level: 72')
  assert.deepEqual(missing.baseImplicit, ['+(20-30)% to Fire Resistance'])
  assert.equal(missing.mods.length, 0)
  assert.equal(missing.baseRequires, true)
  const weapon = parseItem(
    'Rarity: Normal\nCrude Bow\nPhysical Damage: 22-32 (augmented)\nQuality: +10%\nCritical Hit Chance: 6%\nRequires: Level 40, 80 Dex\nItem Level: 70',
  )
  assert.deepEqual(weapon.stats, ['Physical Damage: 22-32', 'Quality: +10%', 'Critical Hit Chance: 6%'])
  assert.deepEqual(weapon.augmented, ['Physical Damage'])
  assert.deepEqual(weapon.baseStats, ['Attacks per Second: 1.2'])
  assert.equal(weapon.requires, 'Level 40, 80 Dex')
  assert.equal(weapon.baseRequires, false)
})

function singleResult(item: typeof boots, family: string, minimum?: number) {
  const target = targets(item).find((t) => t.family === family)!
  return routes(item, target, minimum ?? cutoff(target), false, true, false).rows.find(
    (r) => r.steps.length === 1,
  )!
}

test('the completed item keeps all original details and adds concrete rolls with their full natural tiers', () => {
  const before = structuredClone(boots)
  const result = successfulItem(boots, chain)
  assert.deepEqual(boots, before)
  assert.equal(result.rarity, 'Rare')
  assert.notEqual(result.name, boots.name)
  for (const key of ['level', 'base', 'kind', 'requires', 'stats', 'flags'] as const)
    assert.deepEqual(result[key], boots[key])
  assert.deepEqual(result.mods.slice(0, 2), boots.mods)
  assert.equal(result.mods.length, 5)
  assert.equal(result.mods[2].text, '+100 to maximum Life')
  assert.equal(result.mods[2].display, '+100(100-119) to maximum Life')
  assert.equal(result.mods[2].rank, 3)
  assert.equal(result.mods[2].rankSource, 'catalog')
  assert.deepEqual(
    result.mods.map((m) => m.side),
    ['Prefix', 'Suffix', 'Prefix', 'Suffix', 'Suffix'],
  )
  const rare = successfulItem(ring, singleResult(ring, life))
  assert.equal(rare.name, ring.name)
  assert.deepEqual(rare.mods.slice(0, ring.mods.length), ring.mods)
  assert.equal(rare.mods[0].display, '+25(20-30)% to Fire Resistance')
})

test('all displayed outcomes meet every threshold and respect eligible tiers across rerolls', () => {
  for (const item of [boots, ring, gloves, plain]) {
    const target = targets(item)[0]
    for (const row of routes(item, target, cutoff(target), false, true, false).rows) {
      for (const seed of [0, 1, 34567, 0xdeadbeef, 0xffffffff]) {
        const result = successfulItem(item, row, seed)
        assert.equal(result.rarity, row.rarity)
        const added = result.mods.filter((m) => m.added)
        assert.equal(added.length, row.steps.length)
        for (const [index, mod] of added.entries()) {
          const { target, method, min } = row.steps[index]
          if (target.alternatives) {
            assert(target.alternatives.includes(mod.tier!))
            assert.equal(mod.rank, 1)
          } else assert.equal(mod.tier?.family, target.family)
          assert(method.rolls.some((r) => r.tier === mod.tier && r.hit > 0))
          assert(mod.number! >= min && mod.number! <= target.max)
          assert(!mod.text.includes('('))
          assert.equal(mod.affix, mod.tier?.name)
        }
        if (row.rarity === 'Magic') {
          assert(result.name.includes(item.name))
          assert(added.every((m) => result.name.includes(m.affix!)))
        }
      }
    }
  }
})

test('the displayed retry includes its eligible first miss and never adds a phantom step to direct hits', () => {
  const row = routes(boots, targets(boots)[0], 110, true, false, false).rows.find(
    (r) => r.steps[0].method.follow,
  )!
  const method = row.steps[0].method
  const result = successfulItem(boots, row)
  const [miss, hit] = result.mods.filter((m) => m.added)
  assert.notEqual(miss.tier!.family, life)
  assert(method.rolls.find((r) => r.tier === miss.tier)?.next?.some((r) => r.tier === hit.tier && r.hit > 0))
  assert.equal(hit.tier!.family, life)
  assert(hit.number! >= 100)
  const direct = successfulItem(boots, row, 1)
  assert.equal(direct.mods.length, boots.mods.length + 1)
  assert.equal(direct.mods.at(-1)?.tier?.family, life)
  assert.deepEqual(successfulItem(boots, row, 1), direct)
})

test('decimal and integer previews use every roll in the tier, except fixed rolls', () => {
  const decimal = singleResult(boots, 'LifeRegeneration', 22.75)
  const values = new Set<number>()
  for (let seed = 1; seed < 60; seed++) {
    const value = successfulItem(boots, decimal, seed).mods.at(-1)!.number!
    values.add(value)
  }
  assert(values.size > 10)
  assert(Math.min(...values) >= 18.1 && Math.min(...values) < 22.8)
  assert(Math.max(...values) <= 23)
  const fixed = routes(boots, targets(boots)[0], 119, false, false, false).rows.find(
    (r) => r.steps.length === 1 && r.steps[0].method.fixed,
  )!
  assert.equal(canReroll(fixed), true)
  assert.equal(successfulItem(boots, fixed).mods.at(-1)!.display, '+100(100-119) to maximum Life')
  const normal = parseItem('Rarity: Normal\nVaal Greaves\nItem Level: 82')
  const movement = singleResult(normal, 'MovementVelocity', 35)
  assert.equal(canReroll(movement), false)
  assert.equal(successfulItem(normal, movement).mods[0].display, '35% increased Movement Speed')
})

test('equipment projections recalculate defences, level and attribute requirements and preserve unrelated stats', () => {
  const flat = successfulItem(boots, singleResult(boots, 'BaseLocalDefences'))
  assert.deepEqual(flat.stats, ['Armour: 396', 'Sockets: S S'])
  assert.deepEqual(flat.augmented, ['Armour'])
  assert.deepEqual(boots.augmented, [])
  const reduced = successfulItem(boots, singleResult(boots, 'LocalAttributeRequirements', 35))
  assert.equal(reduced.requires, 'Level 75, 65 Str')
  const scaled = successfulItem(gloves, singleResult(gloves, 'DefencesPercent'))
  assert.deepEqual(scaled.stats, ['Armour: 123', 'Evasion Rating: 111'])
  assert.deepEqual(scaled.augmented, ['Armour', 'Evasion Rating'])
  assert.equal(scaled.requires, 'Level 52, 32 Str, 32 Dex')
  assert.equal(scaled.baseRequires, false)
  const speed = successfulItem(gloves, singleResult(gloves, 'IncreasedAttackSpeed'))
  assert.deepEqual(speed.stats, gloves.stats)
})

test('quality, flat damage, attack speed and critical chance update only the affected weapon properties', () => {
  const bow = parseItem('Rarity: Normal\nShortbow\nItem Level: 82\nQuality: +20%')
  const phys = successfulItem(bow, singleResult(bow, 'LocalPhysicalDamagePercent'))
  assert.deepEqual(phys.stats, ['Quality: +20%', 'Physical Damage: 21-43'])
  assert(!phys.baseStats.some((s) => s.startsWith('Physical Damage')))
  assert.equal(phys.requires, 'Level 60, 12 Dex')
  const speed = successfulItem(bow, singleResult(bow, 'IncreasedAttackSpeed'))
  assert(speed.stats.includes('Attacks per Second: 1.46'))
  const crit = successfulItem(bow, singleResult(bow, 'CriticalStrikeChanceIncrease'))
  assert(crit.stats.includes('Critical Hit Chance: 7.85%'))
  const copied = parseItem(
    'Rarity: Magic\nShortbow\nItem Level: 82\nQuality: +20%\nPhysical Damage: 11-23\nAdds 2 to 5 Physical Damage',
  )
  const combined = successfulItem(copied, singleResult(copied, 'LocalPhysicalDamagePercent'))
  const factor = ((100 + combined.mods.at(-1)!.number!) / 100) * 1.2
  assert(
    combined.stats.includes('Physical Damage: ' + Math.round(9 * factor) + '-' + Math.round(19 * factor)),
  )
})

function resistanceRoute(item: typeof boots, min = 100, approx = false) {
  return routes(item, targets(item)[0], min, false, approx, false).rows.find(
    (r) => r.steps.at(-1)?.target.alternatives,
  )
}

test('changing the supply of bases changes the chance of finishing, even at fixed single-base odds', () => {
  for (const [tries, expected] of [
    [1, 0.05],
    [7, 0.301662704],
    [20, 0.641514078],
    [24, 0.708010976],
    [45, 0.900559743],
    [59, 0.951505475],
  ]) {
    const odds = attemptOdds(0.05, tries)!
    near(odds.hit, expected)
    near(odds.miss + odds.hit, 1)
  }
  for (const n of [0, -5, 2.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.equal(attemptOdds(0.05, n), null)
  assert.deepEqual(attemptOdds(1, 1), { hit: 1, miss: 0 })
  assert(attemptOdds(0.05, 1000)!.miss > 0)
  near(attemptOdds(1e-12, 1e12)!.hit, 1 - Math.exp(-1))
})

test('the gauntlets use fractional expected cost and a whole number of bases for the odds', () => {
  const target = targets(gloves)[0]
  const { rows } = routes(gloves, target, cutoff(target), false, true, false)
  const prices = withExamples(fresh(gloves.raw, true, 'Standard'), rows)
  const data = breakdown(rows[0], prices)
  near(data.attempts, 61.1)
  assert.deepEqual(data.perAttempt, { materials: 5, base: 4, total: 9 })
  near(data.materials!, 305.5)
  near(data.inputs[0].total!, 244.4)
  near(data.spent!, 549.9)
  near(data.profit!, -129.9)
  assert.equal(data.batch, 62)
  near(data.batchOdds.hit, 0.64053035)
  near(data.batchOdds.miss, 0.35946965)
})

test('one-in-twenty resistance finish needs an average of twenty bases, essences and Greater Exalts', () => {
  // Four unblocked T1 suffixes of weight 100 each compete with weight 7,600.
  const base = parseItem(boots.raw.replace('+34% to Fire Resistance', '+25 to Strength'))
  assert(!base.blocked)
  const suffixes = base.pool.filter(
    (t) => /^(Fire|Cold|Lightning|Chaos)Resistance$/.test(t.family) && t.level >= 81,
  )
  assert.equal(suffixes.length, 4)
  const other = base.pool.find((t) => t.family === 'IncreasedMana' && t.level >= 35)!
  const item = {
    ...base,
    pool: [essence.fixed!, ...suffixes.map((t) => ({ ...t, weight: 100 })), { ...other, weight: 7600 }],
  }
  const row = resistanceRoute(item)!
  assert.deepEqual(
    row.materials.map((m) => m.label),
    ['Greater Essence of the Body', 'Greater Exalted Orb'],
  )
  near(row.success, 0.05)
  const report = breakdown(row, { ...costs, [row.saleKey]: '420' })
  assert.deepEqual(report.perAttempt, { materials: 7, base: 20, total: 27 })
  near(report.materials!, 140)
  assert.deepEqual(
    report.inputs.map((x) => x.quantity),
    [20, 20, 20],
  )
  assert.deepEqual(
    report.inputs.map((x) => x.total),
    [400, 80, 60],
  )
  assert.equal(report.batch, 20)
  near(report.batchOdds.hit, 1 - Math.pow(0.95, 20))
  near(report.spent!, 540)
  near(report.recovered!, 0)
  near(report.netCost!, 540)
  near(report.profit!, -120)
  const recovered = breakdown(row, { ...costs, [row.saleKey]: '420', recover: 'yes', miss: '19' })
  near(recovered.recovered!, 361)
  near(recovered.netCost!, 179)
  near(recovered.profit!, 241)
})

test('the sample T1 pool excludes fire and cannot promote a lower tier when item level drops', () => {
  const row = resistanceRoute(boots)!
  const [first, finish] = row.steps
  assert.deepEqual(weightTotals(first.method), { total: 1, qualifying: 1 })
  assert.deepEqual(weightTotals(finish.method), { total: 50050, qualifying: 2250 })
  assert.deepEqual(
    finish.target.alternatives!.map((t) => t.family),
    ['ColdResistance', 'LightningResistance', 'ChaosResistance'],
  )
  near(row.success, 2250 / 50050)
  const limited = resistanceRoute({ ...boots, level: 81 })!
  assert.deepEqual(
    limited.steps[1].target.alternatives!.map((t) => t.family),
    ['ChaosResistance'],
  )
  assert.equal(resistanceRoute({ ...boots, level: 80 }), undefined)
  const link = new URL(
    tradeLink(boots, { league: 'Standard', tradeStatus: 'securable' }, row.rarity, first.target, first.min, [
      finish,
    ]),
  )
  const [required, oneOf] = JSON.parse(link.searchParams.get('q')!).query.stats
  assert.equal(required.filters.length, 3)
  assert.equal(oneOf.type, 'count')
  assert.equal(oneOf.value.min, 1)
  assert.deepEqual(
    oneOf.filters.map((f: { value: { min: number } }) => f.value.min),
    [41, 41, 24],
  )
  const missing = {
    ...boots,
    pool: boots.pool.map((t) => (t.family === 'ChaosResistance' ? { ...t, weight: 1 } : t)),
  }
  assert.equal(resistanceRoute(missing), undefined)
  assert(resistanceRoute(missing, 100, true)!.steps[1].method.placeholder)
})

const anyRes = 'AnyT1Resistance'
const strengthBoots = parseItem(resistanceBoots.raw)
const resGoal = targets(strengthBoots).find((t) => t.family === anyRes)!
test('movement boots with a T1 attribute can hit any of four T1 suffixes on a single Regal', () => {
  for (const [base, attribute] of [
    ['Vaal Greaves', 'Strength'],
    ['Studded Boots', 'Dexterity'],
    ['Wrapped Sandals', 'Intelligence'],
  ]) {
    const item = parseItem(
      'Rarity: Magic\n' + base + '\nItem Level: 82\n30% increased Movement Speed\n+32 to ' + attribute,
    )
    assert.equal(item.mods[1].rank, 1)
    const target = targets(item).find((t) => t.family === anyRes)!
    const { rows } = routes(item, target, cutoff(target), false, true, false)
    assert.deepEqual(
      rows.map((row) => row.materials[0].label),
      ['Regal Orb', 'Greater Regal Orb', 'Perfect Regal Orb'],
    )
    for (const row of rows) {
      const method = row.steps[0].method
      assert.equal(row.steps.length, 1)
      assert.deepEqual(
        method.rolls.filter((r) => r.hit).map((r) => r.tier.family),
        ['FireResistance', 'ColdResistance', 'LightningResistance', 'ChaosResistance'],
      )
      assert(!method.rolls.some((r) => r.tier.family === attribute))
      const { qualifying, total } = weightTotals(method)
      near(row.success, qualifying / total)
      near(breakdown(row, {}).attempts, total / qualifying)
    }
    const hits = new Set()
    for (let seed = 0; seed < 3200; seed += 79) {
      const result = successfulItem(item, rows[0], seed)
      assert.deepEqual(result.mods.slice(0, 2), item.mods)
      const hit = result.mods.at(-1)!
      assert.equal(hit.rank, 1)
      assert.equal(hit.side, 'Suffix')
      hits.add(hit.tier!.family)
    }
    assert.equal(hits.size, 4)
  }
  const { rows } = routes(strengthBoots, resGoal, cutoff(resGoal), false, false, false)
  assert.deepEqual(weightTotals(rows[0].steps[0].method), { qualifying: 3250, total: 99550 })
  const template = fresh(resistanceBoots.raw, true, 'Standard')
  assert.equal(template.family, 'ColdResistance')
  assert.equal(template.min, '41')
  assert.equal(
    tierPlan({ ...template, family: anyRes, min: String(cutoff(resGoal)), selected: rows[1].id }).selected,
    rows[1].id,
  )
})

test('a first-step trade group keeps movement and strength required with one resistance at its own floor', () => {
  const url = new URL(
    tradeLink(
      strengthBoots,
      { league: 'Standard', tradeStatus: 'securable' },
      'Rare',
      resGoal,
      cutoff(resGoal),
    ),
  )
  const [required, group] = JSON.parse(url.searchParams.get('q')!).query.stats
  assert.equal(required.type, 'and')
  assert.deepEqual(
    required.filters.map((f: { value: { min: number } }) => f.value.min),
    [30, 31],
  )
  assert.equal(group.type, 'count')
  assert.equal(group.value.min, 1)
  assert.deepEqual(
    group.filters.map((f: { value: { min: number } }) => f.value.min),
    [41, 41, 41, 24],
  )
  assert.equal(new Set(group.filters.map((f: { id: string }) => f.id)).size, 4)
  const attributes = targets(plain).find((t) => t.family === 'AnyT1Attribute')!
  assert.deepEqual(attributes.alternatives!.map((t) => t.family).sort(), [
    'Dexterity',
    'Intelligence',
    'Strength',
  ])
  assert(!searchGoal({ target: attributes, min: attributes.min }).includes('%'))
})

test('group retries stop on a hit and remove only the failed family when a suffix remains', () => {
  const { rows } = routes(strengthBoots, resGoal, resGoal.min, true, false, false)
  const step = rows[0].steps[0].method
  const lowFire = step.rolls.find((r) => !r.hit && r.tier.family === 'FireResistance')!
  assert(step.rolls.every((r) => !r.hit || !r.next))
  assert(!lowFire.next!.some((r) => r.tier.family === 'FireResistance'))
  assert.equal(lowFire.next!.filter((r) => r.hit).length, 3)
  const p = step.rolls.reduce(
    (sum, r) =>
      sum + r.chance * (r.hit || r.next!.filter((x) => x.hit).reduce<number>((s, x) => s + x.chance, 0)),
    0,
  )
  near(rows[0].success, p)
  const data = breakdown(rows[0], {})
  near(data.inputs[2].quantity, (1 - 3250 / 99550) / p)
  const twoSuffixes = parseItem(
    'Rarity: Rare\nDusk Tread\nVaal Greaves\nItem Level: 82\n+32 to Strength\n+32% to Fire Resistance',
  )
  const next = strategies(twoSuffixes, anyRes, 24, true).plans[0]
  assert(next.rolls.filter((r) => r.tier.side === 'Suffix').every((r) => !r.next?.length))
  assert(next.rolls.some((r) => r.tier.side === 'Prefix' && r.next?.length))
})

test('an explicit group finish follows a single target, recomputes blocked families and keeps separate quotes', () => {
  const first = targets(strengthBoots).find((t) => t.family === life)!
  const { rows } = routes(strengthBoots, first, 100, false, false, false, anyRes)
  assert.equal(rows.length, 12)
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length)
  assert(
    rows.every(
      (row) => row.steps.length === 2 && row.steps[1].target.family === anyRes && row.saleKey !== 'win',
    ),
  )
  for (const row of rows) near(row.success, row.steps[0].method.success * row.steps[1].method.success)
  const fixed = rows.find((r) => r.steps[0].method.fixed && r.steps[1].method.code === EX + '2')!
  const plan = {
    ...fresh(resistanceBoots.raw, true, 'Standard'),
    family: life,
    min: '100',
    finish: anyRes,
    selected: fixed.id,
  }
  assert.deepEqual(tierPlan(plan), plan)
  const fire = targets(strengthBoots).find((t) => t.family === 'FireResistance')!
  const second = routes(strengthBoots, fire, 31, false, false, false, anyRes).rows[0].steps[1]
  assert.equal(second.target.alternatives!.length, 3)
  assert(!second.method.rolls.some((r) => r.tier.family === 'FireResistance'))
  assert(!targets({ ...strengthBoots, level: 80 }).some((t) => t.family === anyRes))
  const lower = targets({ ...strengthBoots, level: 81 }).find((t) => t.family === anyRes)!
  assert.deepEqual(
    lower.alternatives!.map((t) => t.family),
    ['ChaosResistance'],
  )
})

test('all legacy thresholds within the life tier share odds and costs', () => {
  const all = resistanceRoute(boots)!
  const middle = resistanceRoute(boots, 110)!
  assert.equal(all.id, middle.id)
  const a = breakdown(all, withExamples(samplePlan, [all]))
  const b = breakdown(middle, withExamples(samplePlan, [middle]))
  assert.deepEqual(weightTotals(middle.steps[0].method), { total: 1, qualifying: 1 })
  near(b.attempts, a.attempts)
  assert.equal(b.inputs[2].reach, 1)
  near(b.profit!, a.profit!)
  near(b.profit!, b.sale! - b.netCost!)
})

test('old saved plans keep selection and costs and flag narrower quotes for review', () => {
  const current = rows[0]
  const old = {
    ...samplePlan,
    amounts: costs,
    sample: false,
    min: '110',
    selected: current.id.replace('Life-100', 'Life-110').replace('ColdResistance-36', 'ColdResistance-30'),
  }
  const updated = tierPlan(old)
  assert.equal(updated.min, '100')
  assert.equal(updated.selected, current.id)
  assert.equal(updated.amounts.win, '')
  assert.equal(updated.amounts.winBeforeTier, '80 ex at 110')
  assert.equal(updated.amounts.base, old.amounts.base)
  assert.equal(updated.amounts.miss, old.amounts.miss)
  assert.deepEqual(tierPlan(updated), updated)
})

test('a stronger orb and its weaker retry price the lowest possible successful tier', () => {
  const perfect = (retry: boolean) =>
    routes(boots, targets(boots)[0], 100, retry, false, false).rows.find(
      (r) => r.steps.length === 1 && r.materials[0].label === 'Perfect Regal Orb',
    )!
  const direct = perfect(false)
  const retry = perfect(true)
  assert.equal(direct.steps[0].min, 120)
  assert.equal(retry.steps[0].min, 100)
  assert.notEqual(direct.saleKey, retry.saleKey)
  assert.equal(resultLine(retry.steps[0], 'first'), 'T2 or better · +120–159 to maximum Life')
  assert.equal(resultLine(retry.steps[0], 'retry'), 'T3 or better · +100–159 to maximum Life')
  assert.equal(resultLine(retry.steps[0]), resultLine(retry.steps[0], 'retry'))
  for (const row of [direct, retry]) {
    const [step] = row.steps
    const url = new URL(
      tradeLink(boots, { league: 'Standard', tradeStatus: 'securable' }, row.rarity, step.target, step.min),
    )
    assert.equal(JSON.parse(url.searchParams.get('q')!).query.stats[0].filters.at(-1).value.min, step.min)
    assert.equal(successfulItem(boots, row).mods.at(-1)?.number, step.min)
  }
})
test('unavailable tiers stay numbered by the full pool and fixed rolls keep their exact search floor', () => {
  const lower = { ...boots, level: 70, mods: [] }
  const lightning = targets(lower).find((t) => t.family === 'LightningResistance')!
  assert(!lightning.tiers.some((t) => t.rank === 1))
  assert.equal(lightning.tiers.at(-1)!.rank, 3)
  const nextLevel = targets({ ...lower, level: 71 }).find((t) => t.family === 'LightningResistance')!
  assert.equal(nextLevel.tiers.at(-1)!.rank, 2)
  const movement = targets(lower).find((t) => t.family === 'MovementVelocity')!
  assert.deepEqual(targetTier(movement, 29), { rank: 2, low: 30, high: 30 })
})
test('each breakdown reconciles with one sale and total costs for every chain and retry', () => {
  for (const row of [...rows, ...routes(boots, targets(boots)[0], 110, true, false, false).rows]) {
    const report = breakdown(row, costs)
    const { inputs, attempts, misses, perAttempt } = report
    near(attempts, 1 / row.success)
    near(misses, attempts - 1)
    near(
      perAttempt.materials!,
      inputs.slice(1).reduce((sum, x) => sum + x.reach * x.each!, 0),
    )
    near(perAttempt.base! * attempts, inputs[0].total!)
    near(perAttempt.materials! * attempts, report.materials!)
    near(perAttempt.total! * attempts, report.spent!)
    near(
      inputs.reduce((sum, x) => sum + x.total!, 0),
      report.spent!,
    )
    near(report.profit!, report.sale! - report.spent!)
    near(breakdown(row, { ...costs, recover: 'yes' }).profit!, report.profit! + misses * 19)
    near(report.profit!, economics(row, costs).ev!.profit)
    const m = row.steps[0].method
    if (m.follow) {
      near(inputs[2].quantity, attempts * m.second)
      near(inputs[1].chance! + inputs[2].chance! * m.second, row.success)
    } else {
      let reach = 1
      for (const [index, s] of row.steps.entries()) {
        near(inputs[index + 1].quantity, attempts * reach)
        reach *= s.method.success
      }
    }
  }
})

test('costs remain available without resale quotes and missing inputs never become free', () => {
  const sure = routes(boots, targets(boots)[0], 100, false, false, false).rows.find(
    (r) => r.steps.length === 1 && r.steps[0].method.fixed,
  )!
  const free = breakdown(sure, { ...costs, miss: '', base: '0' })
  assert.deepEqual(free.perAttempt, { materials: 4, base: 0, total: 4 })
  assert.equal(free.recovered, 0)
  assert.equal(free.netCost, 4)
  assert.equal(free.profit, 76)
  assert.equal(free.batchOdds.hit, 1)
  const noSale = breakdown(chain, { ...costs, [chain.saleKey]: '' })
  assert(noSale.netCost! > 0)
  assert.equal(noSale.profit, null)
  const noBase = breakdown(sure, { ...costs, base: '' })
  assert.deepEqual(noBase.perAttempt, { materials: 4, base: null, total: null })
  assert.equal(noBase.materials, 4)
  assert.equal(noBase.spent, null)
  const gap = breakdown(chain, { ...costs, [chain.materials[1].code]: '' })
  assert.deepEqual(gap.perAttempt, { materials: null, base: 20, total: null })
  assert(gap.inputs[0].total! > 0)
  assert.equal(gap.inputs[2].total, null)
  assert.equal(gap.spent, null)
  assert.equal(gap.profit, null)
  const mix = breakdown(chain, { ...costs, base: '0.2', baseUnit: 'div', miss: '3.8', missUnit: 'chaos' })
  near(mix.netCost!, noSale.netCost!)
  assert.equal(breakdown(chain, { ...costs, baseUnit: 'div', [DIV]: '' }).spent, null)
})

import { compareLinks, digest, latestHour, HOUR } from '../src/market'
import { specialCrafts, specialResults, previewSpecial, specialCost } from '../src/special'
import exchangeArt from '../src/data/exchangeArt.json'
import { DatabaseSync } from 'node:sqlite'
import { reserve, delay, permitted, market } from '../desktop/exchange.cjs'

test('fresh plans have no synthetic prices, legacy user quotes survive rate cleanup', () => {
  for (const s of samples)
    assert.deepEqual(fresh(s.raw, true, 'Standard').amounts, { base: '', baseUnit: 'ex' })
  const sale = 'sale_Rare_IncreasedLife-100_ColdResistance-36'
  const legacy = {
    ...samplePlan,
    equipmentOnly: undefined,
    amounts: { base: '20', win: '80', miss: '19', [sale]: '420', [DIV]: '100', [EX]: '1' },
  }
  assert.deepEqual(tierPlan(legacy).amounts, {})
  assert.deepEqual(tierPlan({ ...legacy, sample: false }).amounts, {
    base: '20',
    win: '80',
    miss: '19',
    [sale]: '420',
  })
  const user = tierPlan({ ...legacy, amounts: { base: '20', baseUnit: 'div', win: '345', [sale]: '210' } })
  assert.deepEqual(user.amounts, { base: '20', baseUnit: 'div', win: '345', [sale]: '210' })
  assert.deepEqual(tierPlan(user), user)
})
test('completed digest handles omens, non-orbs, indirect and disconnected pairs without stale fallback', () => {
  const prefix = 'Metadata/Items/Currency/'
  const pair = (a: string, x: number, b: string, y: number, league = 'Standard') => ({
    league,
    volume_traded: { [prefix + a]: x, [prefix + b]: y },
  })
  const now = latestHour()
  const file = {
    next_change_id: (now + HOUR) / 1000,
    markets: [
      pair(EX, 634, DIV, 2),
      pair(DIV, 1, 'OmenOnChaosSuffix', 10),
      pair(EX, 2, 'AbyssalBenchTicketArmour', 3),
      pair(DIV, 2, 'AbyssalBenchTicketArmour', 2),
      pair('ConquerorsReforgeArmour', 4, 'CurrencyCorrupt', 1),
      pair(EX, 0, CHAOS, 5),
      pair(EX, 40, CHAOS, 10, 'Hardcore'),
      {
        league: 'Standard',
        volume_traded: { [prefix + EX]: 10, 'Metadata/Items/AtlasExiles/ApplyInfluence': 2 },
      },
    ],
  }
  const data = digest(file, 'api', now)
  const [s, h] = data.snapshots
  assert.equal(s.prices[DIV], '317')
  near(+s.prices.OmenOnChaosSuffix, 31.7)
  assert.equal(s.via.OmenOnChaosSuffix, DIV)
  near(+s.prices.AbyssalBenchTicketArmour, 2 / 3)
  assert.equal(s.volume.AbyssalBenchTicketArmour, 5)
  assert.equal(s.prices['AtlasExiles/ApplyInfluence'], '5')
  assert.equal(s.prices.ConquerorsReforgeArmour, undefined)
  assert.equal(s.volume.ConquerorsReforgeArmour, 4)
  assert.equal(s.prices[CHAOS], undefined)
  assert.equal(h.prices[CHAOS], '4')
  assert.equal(h.prices[DIV], undefined)
  assert.throws(() => digest(file, 'api', now + HOUR))
  assert.throws(() => digest({ ...file, next_change_id: file.next_change_id + 3600 }))
  assert.throws(() => digest({ ...file, markets: [pair(EX, 1, DIV, -1)] }))
})
test('native exchange gate respects UTC boundaries, contact checks, site allowlists and server backoff', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  await assert.rejects(market(db, { client: '', contact: '' }))
  assert.equal(reserve(db, 7201000), 3600)
  assert.throws(() => reserve(db, 10799999))
  assert.equal(reserve(db, 10800000), 7200)
  db.close()
  assert.equal(
    delay(new Headers({ 'retry-after': '90', 'x-rate-limit-ip-state': '8:60:330,4:90:80' }), 12000),
    342000,
  )
  assert.equal(delay(new Headers({ 'retry-after': 'Thu, 01 Jan 1970 01:00:00 GMT' }), 1), 3600000)
  for (const league of ['Standard', 'Conquerors of Wraeclast', 'Other']) {
    const links = compareLinks(league)
    assert(permitted.test(links.ninja) && permitted.test(links.scout))
  }
  assert(!permitted.test('https://poe2scout.com.evil.example/'))
  assert(!permitted.test('https://poe.ninja/poe2/economy/standard/currency?x=1'))
})
test('only Exalted rolls can target one side and pay for their Omen at reach', () => {
  const magic = parseItem(resistanceBoots.raw)
  const base: typeof magic = { ...magic, rarity: 'Rare' }
  const goal = targets(base).find((t) => t.family === 'AnyT1Resistance')!
  const direct = routes(base, goal, goal.min, false, true, false, undefined, true).rows
  const plain = direct[0]
  const paired = direct.find((r) => r.materials[0].code === 'OmenOnExaltAddSuffixes')!
  assert(paired.success > plain.success)
  assert(paired.steps[0].method.rolls.every((r) => r.tier.side === 'Suffix'))
  assert.equal(
    weightTotals(paired.steps[0].method).qualifying,
    weightTotals(plain.steps[0].method).qualifying,
  )
  assert.equal(breakdown(paired, costs).profit, null)
  const first = targets(magic)[0]
  const chains = routes(magic, first, 100, false, true, false, goal.family, true).rows
  assert(chains.every((r) => !r.steps[0].method.omen))
  const chain = chains.find((r) => r.steps[1].method.omen)!
  const q: PriceMap = { base: '10', [chain.saleKey]: '500' }
  for (const m of chain.materials) q[m.code] = '2'
  assert.deepEqual(
    chain.materials.map((m) => m.code).filter((c) => c.startsWith('Omen')),
    ['OmenOnExaltAddSuffixes'],
  )
  const data = breakdown(chain, q)
  near(data.inputs[2].quantity, chain.steps[0].method.success / chain.success)
  near(data.inputs[2].quantity, data.inputs[3].quantity)
  near(
    data.spent!,
    data.inputs.reduce((n, r) => n + r.total!, 0),
  )
  near(data.profit!, 500 - data.spent!)
  const retry = strategies(base, goal.family, goal.min, true, true, true).plans.find((p) => p.omen)!
  assert(retry.rolls.some((r) => r.next?.some((x) => x.tier.side === 'Prefix')))
})
test('special crafts respect affix slots, bloodline, level, item class and fracture constraints', () => {
  const blood = specialCrafts(boots).find((a) => a.kind === 'Bloodmark')!
  assert.equal(blood.materials[0].label, 'Bloodvial of Eldra')
  assert.equal(blood.remove.length, 1)
  const outcomes = specialResults(boots, blood, blood.materials[0].code, blood.remove[0])
  assert.equal(outcomes.length, 3)
  assert(outcomes.every((m) => m.side === 'Suffix'))
  const hit = previewSpecial(boots, blood.kind, blood.remove[0], outcomes[0])
  assert.equal(hit.mods.length, boots.mods.length)
  assert(hit.flags.includes('Fractured Item'))
  assert(!boots.flags.length)
  assert(!specialCrafts({ ...boots, level: 64 }).some((a) => a.kind === 'Bloodmark'))
  assert(!specialCrafts({ ...boots, flags: ['Fractured Item'] }).some((a) => a.kind === 'Forgemark'))
  assert.deepEqual(
    specialCrafts({ ...boots, flags: ['Corrupted'] }).map((a) => a.kind),
    ['Double corruption'],
  )
  const ringActions = specialCrafts(ring)
  assert.equal(ringActions.find((a) => a.kind === 'Bloodmark')!.materials[0].label, 'Bloodvial of Rithva')
  const abyss = ringActions.find((a) => a.kind === 'Desecration')!
  assert.deepEqual(
    abyss.materials.map((m) => m.label),
    ['Preserved Collarbone', 'Ancient Collarbone', 'Altered Collarbone'],
  )
  const suffix = specialResults(ring, abyss, abyss.materials[1].code, undefined, 'OmenOnAbyssAddSuffixes')
  assert(suffix.length > 0 && suffix.every((m) => m.side === 'Suffix' && (m.tier?.level ?? 40) >= 40))
  assert(!suffix.some((m) => m.tier?.family === 'ColdResistance'))
  const vaal = ringActions.find((a) => a.kind === 'Corruption')!
  const enchant = specialResults(ring, vaal, vaal.materials[0].code)[0]
  const corrupted = previewSpecial(ring, vaal.kind, undefined, enchant)
  assert(corrupted.mods.some((m) => m.origin === 'Corrupted' && m.side === 'Enchant'))
  assert(corrupted.flags.includes('Corrupted'))
  assert.deepEqual(vaal.omens, [])
  assert.equal(specialCost(vaal.materials, {}), null)
  assert.equal(specialCost(vaal.materials, { CurrencyCorrupt: '2' }), 2)
  for (const code of Object.keys(exchangeArt)) assert(existsSync('public/' + currencyArt(code)!))
})

test('repeating Omen comparisons neither mutates the Exalted Orb pool nor duplicates routes', () => {
  const base = parseItem(resistanceBoots.raw)
  const first = targets(base)[0]
  const compare = (omens: boolean) =>
    routes(base, first, 100, false, true, false, 'AnyT1Resistance', omens).rows
  const baseline = compare(false).map((r) => r.id)
  assert.equal(baseline.length, 12)
  for (let i = 0; i < 3; i++) {
    const rows = compare(true)
    assert.equal(rows.length, 24)
    assert.equal(new Set(rows.map((r) => r.id)).size, 24)
    assert.equal(rows.filter((r) => r.materials.length === 4).length, 0)
    assert.deepEqual(
      compare(false).map((r) => r.id),
      baseline,
    )
  }
})

test('desktop requests identify the app, use the public PoE 2 hour and retain a long 429 delay', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const real = globalThis.fetch
  const details = { client: 'offline-test', contact: 'test@example.invalid' }
  const started = Date.now()
  let calls = 0
  try {
    globalThis.fetch = async (url, options) => {
      calls++
      assert.equal(url, 'https://web.poecdn.com/api/currency-exchange/poe2/' + latestHour(started) / 1000)
      assert.equal(options?.redirect, 'error')
      const headers = new Headers(options?.headers)
      assert.match(
        headers.get('User-Agent')!,
        /^OAuth offline-test\/[\d.]+ \(contact: test@example.invalid\)$/,
      )
      assert.equal(headers.has('Authorization'), false)
      return new Response('', { status: 429, headers: { 'Retry-After': '7200' } })
    }
    await assert.rejects(market(db, details), /429/)
    await assert.rejects(market(db, details), /paused/)
    assert.equal(calls, 1)
    assert.throws(() => reserve(db, started + HOUR))
    assert.equal(reserve(db, started + 3 * HOUR), (latestHour(started) + 3 * HOUR) / 1000)
  } finally {
    globalThis.fetch = real
    db.close()
  }
})

import { scoutDigest, seasonalLeague, weightsLink } from '../src/market'
import { changeLeague, changeGoal, rankedRoutes } from '../src/routes'
test('Scout snapshots use the actual pair quantities for the same league, hour and snapshot only', () => {
  const prefix = 'Metadata/Items/Currency/'
  const pair = {
    CurrencyExchangeSnapshotId: 830,
    Volume: 2,
    CurrencyOne: { BaseItemTypeId: prefix + EX, Text: 'Exalted Orb' },
    CurrencyTwo: { BaseItemTypeId: prefix + DIV, Text: 'Divine Orb' },
    CurrencyOneData: { VolumeTraded: 634 },
    CurrencyTwoData: { VolumeTraded: 2 },
  }
  const data = { summary: { Epoch: 3600, Volume: 2 }, pairs: [pair] }
  const d = scoutDigest(data, seasonalLeague)
  assert.equal(d.hour, 3600000)
  assert.equal(d.source, 'scout')
  assert.equal(d.snapshots[0].prices[DIV], '317')
  assert.equal(d.snapshots[0].league, seasonalLeague)
  assert.throws(() => scoutDigest({ ...data, summary: { Epoch: 3600, Volume: 7 } }, seasonalLeague))
  assert.throws(() =>
    scoutDigest({ ...data, pairs: [pair, { ...pair, CurrencyExchangeSnapshotId: 831 }] }, seasonalLeague),
  )
  assert.throws(() => scoutDigest(data, 'unlisted league'))
})
test('Scout native adapter is league-scoped and never forwards GGG credentials', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const real = globalThis.fetch
  const calls: string[] = []
  try {
    globalThis.fetch = async (url, options) => {
      calls.push(String(url))
      const headers = new Headers(options?.headers)
      assert.match(headers.get('User-Agent')!, /^PoCraft\//)
      assert(!JSON.stringify(options).includes('secret.invalid'))
      assert.equal(options?.redirect, 'error')
      return new Response(calls.length === 1 ? '{"Epoch":3600}' : '[]')
    }
    const arg = { source: 'scout', league: seasonalLeague, contact: 'a@secret.invalid' }
    await assert.rejects(market(db, { ...arg, league: '../Standard' }))
    assert.deepEqual(JSON.parse(await market(db, arg)), { summary: { Epoch: 3600 }, pairs: [] })
    await assert.rejects(market(db, arg), /cooldown/)
    assert.deepEqual(
      calls,
      ['ExchangeSnapshot', 'SnapshotPairs'].map(
        (p) => 'https://api.poe2scout.com/poe2/Leagues/Conquerors%20of%20Wraeclast/' + p,
      ),
    )
  } finally {
    globalThis.fetch = real
    db.close()
  }
})
test('equipment quotes are isolated across league changes and invalidated on a new goal', () => {
  const plan = { ...samplePlan, amounts: { base: '8', baseUnit: 'div', win: '100' } }
  const other = changeLeague(plan, seasonalLeague)
  assert.deepEqual(other.amounts, {})
  const restored = changeLeague({ ...other, amounts: { base: '15', win: '300' } }, 'Standard')
  assert.deepEqual(restored.amounts, plan.amounts)
  const next = { ...restored, ...changeGoal(restored, 'ColdResistance', '36') }
  const sale = changeLeague(next, seasonalLeague)
  assert.equal(sale.amounts.base, '15')
  assert(!sale.amounts.win && !next.amounts.win)
})
test('cost comparison includes failed bases, omits unrelated extra goals and leaves missing prices last', () => {
  const singles = rows.filter((r) => r.steps.length === 1)
  const amounts = { ...costs, base: '1000', win: '' }
  const ranked = rankedRoutes(rows, amounts, 'Average cost', true)
  assert.equal(ranked.length, singles.length)
  assert.equal(ranked[0].success, 1)
  const totals = ranked.map((r) => breakdown(r, amounts).spent!)
  assert.deepEqual(
    totals,
    [...totals].sort((a, b) => a - b),
  )
  const code = ranked[0].materials[0].code
  const unknown = rankedRoutes(rows, { ...amounts, [code]: '' }, 'Average cost', true)
  assert.equal(unknown.at(-1)!.materials[0].code, code)
})
test('level floor comparison holds side, existing affixes and target constant', () => {
  const first = targets(boots)[0]
  const all = routes(boots, first, 100, false, true, false, 'AnyT1Resistance', true).rows
  const pair = all
    .filter((r) => r.steps[0].method.fixed && !r.steps[1].method.omen)
    .map((r) => r.steps[1].method)
  assert.equal(pair.length, 3)
  assert.equal(pair[1].beforeFloor?.tiers, 106)
  near(pair[1].beforeFloor!.chance!, pair[0].success)
  assert.equal(pair[1].rolls.length, 61)
  near(pair[1].success, 2250 / 50050)
  assert(pair[1].success > pair[0].success)
  assert.equal(weightsLink(boots), 'https://poe2db.tw/us/Boots_str#ModifiersCalc')
  for (const name of Object.keys(bases)) assert(permitted.test(weightsLink({ base: name })))
  assert(!permitted.test('https://poe2db.tw/us/Boots_str#untrusted'))
})

import { parsePrice, equipmentOnly } from '../src/market'
import { rowQuote, saleSource } from '../src/routes'
test('price fields accept shorthand and typed currency names, including decimal commas', () => {
  for (const [raw, value, unit] of [
    ['0.5d', '0.5', 'div'],
    ['17e', '17', 'ex'],
    ['51.5c', '51.5', 'chaos'],
    [' 0,5 DIV ', '0.5', 'div'],
    ['.5 chaos orbs', '.5', 'chaos'],
    ['4 EXALTED', '4', 'ex'],
    ['0', '0', 'chaos'],
    ['5.25', '5.25', 'chaos'],
    ['6 ex', '6', 'ex'],
  ]) {
    assert.deepEqual(parsePrice(raw, 'chaos'), { value, unit }, raw)
  }
  for (const raw of [
    '',
    '-1d',
    'abc',
    'd',
    '17e2',
    '1e-3',
    '0.1.1',
    '2c 1d',
    '0x11',
    'Infinity',
    'NaN',
    '1q',
    '...',
    '1,2.3',
  ])
    assert.equal(parsePrice(raw), null, raw)
})

test('row-specific sales use the true price per finished item and reprice after exchange changes', () => {
  const results = routes(boots, targets(boots)[0], 100, false, true, false, 'AnyT1Resistance').rows
  const chain = results.find((r) => r.steps[0].method.fixed && r.steps[1].method.floor === 35)!
  const other = results.find((r) => r.id !== chain.id && r.saleKey === chain.saleKey)!
  const key = rowQuote(chain)
  const quotes = {
    ...costs,
    base: '17',
    baseUnit: 'ex',
    [chain.saleKey]: '1',
    [key]: '0.5',
    [key + 'Unit']: 'div',
    [DIV]: '317',
  }
  const result = breakdown(chain, quotes)
  const expected = ((17 + 4 + 3) * 50050) / 2250
  near(result.spent!, expected)
  near(result.profit!, 158.5 - expected)
  assert.equal(result.sale, 158.5)
  assert.equal(breakdown(other, quotes).sale, 1)
  assert.equal(saleSource(other, quotes), other.saleKey)
  assert.equal(equipmentOnly(quotes)[key + 'Unit'], 'div')
  assert.equal(breakdown(chain, { ...quotes, [DIV]: '' }).profit, null)
  near(breakdown(chain, { ...quotes, [DIV]: '1200' }).profit!, 600 - expected)
  near(
    breakdown(chain, { ...quotes, [key]: '51.5', [key + 'Unit']: 'chaos', [CHAOS]: '5' }).profit!,
    257.5 - expected,
  )
  assert.equal(breakdown(chain, { ...quotes, [key]: '' }).profit, null)
  assert.equal(breakdown(chain, { ...quotes, [key]: '0' }).profit, -result.spent!)
})

test('new and legacy Standard planners use the seasonal Instant Buyout market', () => {
  const defaults = plannerSettings()
  assert.equal(defaults.league, 'Conquerors of Wraeclast')
  assert.equal(defaults.tradeStatus, 'securable')
  assert.deepEqual(plannerSettings({ league: 'Standard' }), defaults)
  assert.equal(plannerSettings({ league: 'Hardcore' }).league, 'Hardcore')
  for (const [tradeStatus] of Object.entries(tradeTypes)) {
    const chosen = plannerSettings({
      ...defaults,
      league: 'Standard',
      tradeStatus: tradeStatus as keyof typeof tradeTypes,
    })
    const link = new URL(tradeLink(boots, chosen, boots.rarity))
    assert.equal(link.pathname, '/trade2/search/poe2/Standard')
    assert.equal(JSON.parse(link.searchParams.get('q')!).query.status.option, tradeStatus)
  }
})

import {
  affixSets,
  elemental,
  resolveGoals,
  finalKey,
  goalChoices,
  resistanceLimits,
  tierWishes,
  withTarget,
} from '../src/finals'
import { solve } from '../src/solver'
import { swiftBoots } from '../src/samples'
import { totalRes } from '../src/market'
import { existing, explicitTargets, spawnWeight } from '../src/engine'

const swift = parseItem(swiftBoots.raw)
const bootChoices = goalChoices(swift)
const life100 = { family: 'IncreasedLife', min: 100 }
const res100 = { family: totalRes, min: 100 }
const combined = [res100, life100]
test('the picker offers explicit affixes only and proposes whole tiers for review on older plans', () => {
  const choices = explicitTargets(swift)
  assert(choices.every((t) => t.tiers.length && !t.alternatives && t.family === t.tier.family))
  assert(!choices.some((t) => ['MovementVelocity', 'FireResistance'].includes(t.family)))
  assert(explicitTargets(ring).some((t) => t.family === 'AllResistances'))
  const original = [res100, { family: anyRes, min: 24 }, { family: 'IncreasedLife', min: 115 }]
  const next = tierWishes(choices, original)
  assert.deepEqual(next, [life100])
  assert.notEqual(finalKey(next), finalKey(original))
  assert.equal(original[2].min, 115)
})

test('every selectable tier floor matches exactly the highlighted ranks in the bundled pools', () => {
  for (const [kind, ids] of Object.entries(pools)) {
    const item = { ...swift, pool: ids.map((i) => tiers[i]), mods: [], level: 100 }
    for (const target of explicitTargets(item)) {
      for (const selected of target.tiers) {
        for (const tier of target.tiers) {
          // Both ends must agree so no tier is counted only in part.
          const included = tier.rank <= selected.rank
          const description = kind + ' ' + target.family + ' T' + tier.rank + ' for T' + selected.rank + '+'
          assert.equal(tier.low >= selected.low, included, description)
          assert.equal(tier.high >= selected.low, included, description)
        }
      }
    }
  }
})

test('T3 cold counts T1 through T3 by spawn weight on both single and multi-step crafts', () => {
  const choices = explicitTargets(swift)
  const cold = choices.find((t) => t.family === 'ColdResistance')!
  const min = cold.tiers.find((t) => t.rank === 3)!.low
  assert.equal(min, 31)
  const wish = { family: cold.family, min }
  const regal = solve(swift, choices, [wish]).rows.find(
    (r) => r.materials.length === 1 && r.materials[0].label === 'Regal Orb',
  )!
  assert.deepEqual(weightTotals(regal.steps[0].method), { qualifying: 3000, total: 99550 })
  near(regal.success, 3000 / 99550)
  assert.deepEqual(
    regal.steps[0].method.rolls
      .filter((r) => r.hit)
      .map((r) => r.tier.level)
      .sort(),
    [60, 71, 82],
  )

  const afterLife = solve(swift, choices, [life100, wish]).rows.find(
    (r) => r.materials.map((m) => m.code).join('/') === 'CurrencyGreaterEssenceLife/CurrencyAddModToRare2',
  )!
  near(afterLife.success, 3000 / 50050)
  near(breakdown(afterLife, {}).attempts, 50050 / 3000)
  const ranks = new Set<number | undefined>()
  for (let i = 0; i < 80; i++) {
    const hit = successfulItem(swift, afterLife, i).mods.find((m) => m.tier?.family === cold.family)!
    ranks.add(hit.rank)
  }
  assert.deepEqual(ranks, new Set([1, 2, 3]))
  const lower = { ...swift, level: 70 }
  const lowResult = solve(lower, explicitTargets(lower), [wish]).rows.find(
    (r) => r.materials[0].label === 'Regal Orb',
  )!
  assert.equal(weightTotals(lowResult.steps[0].method).qualifying, 1000)
})

const matches = solve(swift, bootChoices, combined)
const sequence = matches.rows.find(
  (r) =>
    r.materials.map((m) => m.code).join('/') ===
    'CurrencyGreaterEssenceLife/CurrencyAddModToRare/CurrencyAddModToRare',
)!

test('a pinned base supplies its actual rolls, including implicits and runes but no chaos', () => {
  assert.equal(elemental(swift), 34)
  assert.equal(elemental(ring), 58)
  assert.equal(
    elemental(
      parseItem(swift.raw + '\n+5% to all Elemental Resistances (rune)\n+13% to Chaos Resistance (implicit)'),
    ),
    49,
  )
  assert.equal(resistanceLimits(swift, bootChoices).max, 124)
  const over = solve(swift, bootChoices, [{ family: totalRes, min: 130 }])
  assert.match(over.reason!, /124%/)
  assert.equal(over.rows.length, 0)
  const low = parseItem(swift.raw.replace('82', '78'))
  assert.equal(resistanceLimits(low, goalChoices(low)).max, 114)
  assert.equal(solve(swift, bootChoices, [res100, { family: 'ChaosResistance', min: 24 }]).rows.length, 0)
})

test('column widths adapt to smaller windows without changing the saved layout', () => {
  const preferred = { left: 500, right: 620 }
  assert.deepEqual(fitColumns(1600, preferred), preferred)
  for (const width of [800, 880, 1024, 1280, 1366, 1920]) {
    for (const layout of [undefined, preferred, { left: 224, right: 1000 }, { left: 1600, right: 232 }]) {
      const { left, right } = fitColumns(width, layout)
      assert(left >= 224 && right >= 232 && width - left - right >= 300)
    }
  }
  assert.deepEqual(fitColumns(1600, preferred), { left: 500, right: 620 })
})

test('the picker counts shared suffixes once and keeps locked modifier families out of the pool', () => {
  const slots = (...wishes: typeof combined) =>
    affixSets(swift, bootChoices, resolveGoals(bootChoices, wishes), true)
  assert(!bootChoices.some((t) => ['MovementVelocity', 'FireResistance'].includes(t.family)))
  const total = { family: totalRes, min: 120 }
  const cold = { family: 'ColdResistance', min: 41 }
  const chaos = { family: 'ChaosResistance', min: 24 }
  const group = { family: 'AnyT1Resistance', min: 24 }
  assert.equal(slots(total, life100).prefixes, 2)
  assert.equal(slots(total, life100).suffixes, 3)
  assert.equal(slots(total, cold, group).depth, 2)
  assert.equal(slots(group, cold).suffixes, 2)
  assert.equal(slots(total, chaos).max, 79)
  assert.equal(slots(total, chaos).sets.length, 0)
  assert.equal(
    slots(life100, { family: 'IncreasedMana', min: 10 }, { family: 'BaseLocalDefences', min: 16 }).sets
      .length,
    0,
  )
  assert.equal(slots().max, 124)
  assert.equal(solve(swift, bootChoices, [{ family: totalRes, min: 34 }]).rows.length, 0)
  const { rows } = solve(swift, bootChoices, [total])
  assert(rows.length > 0)
  for (const row of rows) {
    const result = successfulItem(swift, row)
    assert(elemental(result) >= 120)
    assert.deepEqual(
      result.mods
        .filter((m) => m.added)
        .map((m) => m.tier?.family)
        .sort(),
      ['ColdResistance', 'LightningResistance'],
    )
  }
})

test('the two resistance rolls enumerate both orders and partial tiers with correct early stopping', () => {
  // Independent brute force over all 40 x 40 integer pairs, in both orders.
  const prior = [...existing(swift), sequence.steps[0].method.fixed!]
  const before = eligible(swift.pool, prior, 82, false, 0)
  const total = (pool: typeof before) => pool.reduce((a, t) => a + spawnWeight(t), 0)
  let probability = 0,
    reachLast = 0
  for (const first of before.filter((t) => ['ColdResistance', 'LightningResistance'].includes(t.family))) {
    const after = eligible(swift.pool, [...prior, first], 82, false, 0)
    const second = after.filter((t) => ['ColdResistance', 'LightningResistance'].includes(t.family))
    const [lo, hi] = first.text.match(/\d+/g)!.map(Number)
    const p = spawnWeight(first) / total(before) / (hi - lo + 1)
    for (let i = lo; i <= hi; i++) {
      if (i + 45 >= 66) reachLast += p
      for (const other of second) {
        const [low, high] = other.text.match(/\d+/g)!.map(Number)
        for (let j = low; j <= high; j++)
          if (i + j >= 66) probability += (p * spawnWeight(other)) / total(after) / (high - low + 1)
      }
    }
  }
  near(sequence.success, probability, 1e-12)
  near(sequence.steps[1].method.success, reachLast, 1e-12)
  for (const { method } of sequence.steps) {
    const pool = method.conditional!()
    near(
      pool.reduce((n, r) => n + r.chance, 0),
      1,
    )
    near(
      pool.reduce((n, r) => n + r.chance * r.hit, 0),
      method.success,
    )
  }
  const amounts = {
    base: '20',
    [sequence.saleKey]: '10000',
    CurrencyGreaterEssenceLife: '4',
    CurrencyAddModToRare: '1',
  }
  const data = breakdown(sequence, amounts)
  near(data.inputs.at(-1)!.quantity, reachLast / probability)
  near(data.materials!, (4 + 1 + reachLast) / probability)
  near(data.spent!, (20 + 4 + 1 + reachLast) / probability)
  near(data.profit!, 10000 - data.spent!)
  assert.equal(breakdown(sequence, { ...amounts, CurrencyGreaterEssenceLife: '' }).profit, null)
})

test('every suggested sequence and reroll gives a legal result that satisfies both minimums', () => {
  assert(matches.rows.length > 100)
  assert.equal(matches.depth, 3)
  assert.equal(new Set(matches.rows.map((r) => r.id)).size, matches.rows.length)
  assert(matches.rows.some((r) => r.steps[0].method.fixed?.family === 'LightningResistance'))
  assert(matches.rows.some((r) => r.steps.some((s) => s.method.omen)))
  for (const row of matches.rows) {
    assert(row.success > 0 && row.success <= 1)
    assert.equal(row.saleKey, finalKey([...combined].reverse()))
    for (const seed of [0, 401]) {
      const result = successfulItem(swift, row, seed)
      assert(elemental(result) >= 100)
      assert.equal(result.mods.length, 5)
      assert.equal(new Set(existing(result).map((t) => t.family)).size, 5)
      assert(result.mods.find((m) => m.tier?.family === 'IncreasedLife')!.number! >= 100)
      assert.equal(result.mods[0].number, 35)
      assert.equal(result.mods[1].number, 34)
    }
  }
})

test('a numeric minimum inside a tier counts only qualifying values and a tier floor counts the full weight', () => {
  const essence = (min: number) =>
    solve(swift, bootChoices, [{ ...life100, min }]).rows.find(
      (r) => r.steps[0].method.fixed?.family === 'IncreasedLife',
    )!
  near(essence(100).success, 1)
  near(essence(115).success, 5 / 20)
  for (let seed = 0; seed < 25; seed++)
    assert(successfulItem(swift, essence(115), seed).mods.at(-1)!.number! >= 115)
  const choice = solve(swift, bootChoices, [{ family: totalRes, min: 124 }]).rows[0]
  assert.equal(elemental(successfulItem(swift, choice)), 124)
  const t1 = bootChoices.find((t) => t.family === 'AnyT1Resistance')!
  const group = solve(swift, bootChoices, [{ family: t1.family, min: t1.min }, life100])
  assert(group.rows.length)
  for (const row of group.rows)
    assert(successfulItem(swift, row).mods.some((m) => m.added && m.rank === 1 && m.side === 'Suffix'))
})

test('target prices migrate from older boards and stay separate by goal, league and base', () => {
  const old = fresh(swift.raw, false, 'Standard')
  old.amounts = { base: '2', win: '17', winUnit: 'div' }
  const p = withTarget(old)
  const key = finalKey([life100])
  assert.equal(p.amounts[key], '17')
  assert.equal(p.amounts[key + 'Unit'], 'div')
  const board = {
    ...p,
    target: undefined,
    finals: [p.target, combined],
    activeFinal: 1,
    amounts: { ...p.amounts, [finalKey(combined)]: '91' },
  }
  const other = changeLeague(board, 'Hardcore')
  assert.deepEqual(other.amounts, {})
  const restored = withTarget(changeLeague(JSON.parse(JSON.stringify(other)), 'Standard'))
  assert.deepEqual(restored.target, combined)
  assert.deepEqual(withTarget({ ...restored, target: [] }).target, [])
  assert.equal(restored.amounts[key], '17')
  assert.equal(restored.amounts[sequence.saleKey], '91')
  assert.equal(withTarget(fresh(swift.raw, false, 'Standard')).amounts[key], undefined)
})

test('select the smallest needed currency before rounding, keeping the requested unit at 0.1', () => {
  const rates = { [DIV]: '300', [CHAOS]: '5' }
  assert.equal(displayPrice(3.426, 'ex', rates).text, '3.43 ex')
  assert.equal(displayPrice(1027.8, 'div', rates).text, '3.43 div')
  assert.equal(displayPrice(17.13, 'chaos', rates).text, '3.43 chaos')
  assert.deepEqual(displayPrice(30, 'div', rates), { unit: 'div', text: '0.1 div' })
  assert.deepEqual(displayPrice(29.999, 'div', rates), { unit: 'chaos', text: '6 chaos' })
  assert.equal(displayPrice(3, 'div', rates).text, '0.6 chaos')
  for (const unit of ['div', 'chaos'] as const) {
    assert.equal(displayPrice(0.5, unit, rates).text, '0.1 chaos')
    assert.equal(displayPrice(0.4999, unit, rates).text, '0.5 ex')
    assert.equal(displayPrice(0.3, unit, { ...rates, [CHAOS]: '3' }).text, '0.1 chaos')
  }
  assert.equal(displayPrice(0.09, 'ex', rates).text, '0.09 ex')
  assert.equal(displayPrice(0.003426, 'div', rates).text, '0.0034 ex')
  assert.equal(displayPrice(0.000000123, 'ex', rates).text, '0.00000012 ex')
  assert.equal(currencyNumber(0.0099, 'div'), '<0.01')
})
test('small profits and losses use matching units, with zero and unknown rates kept distinct', () => {
  const rates = { [DIV]: '300', [CHAOS]: '5' }
  assert.deepEqual(displayPrice(-0.7, 'div', rates, true), { unit: 'chaos', text: '−0.14 chaos' })
  assert.equal(displayPrice(0.2, 'div', rates, true).text, '+0.2 ex')
  assert.equal(displayPrice(0, 'div', rates, true).text, '0 div')
  assert.equal(displayPrice(0.3, 'div', { [DIV]: '300' }).text, '0.3 ex')
  assert.equal(displayPrice(0.3, 'div', {}).text, '—')
  assert.equal(displayPrice(null, 'ex', rates).text, '—')
  assert.equal(displayPrice(3, 'div', { [DIV]: '20', [CHAOS]: '5' }).text, '0.15 div')
})

import { maximumLife, plannerTargets } from '../src/groups'
import type { Group } from '../src/routes'

const eitherResistance: Group = {
  family: 'count',
  min: 1,
  members: [
    { family: 'ColdResistance', min: 40 },
    { family: 'LightningResistance', min: 40 },
  ],
}
test('count takes the union of partial tiers and overlaps explicit requirements without using extra slots', () => {
  const choices = plannerTargets(swift)
  const { rows } = solve(swift, choices, [eitherResistance])
  const regal = rows.find((r) => r.materials.length === 1 && r.materials[0].label === 'Regal Orb')!
  near(regal.success, (2 * (1000 + 1000 / 5)) / 99550)
  assert(rows.every((r) => r.steps.length === 1))
  assert.equal(affixSets(swift, choices, resolveGoals(choices, [eitherResistance])).suffixes, 2)
  for (const row of rows) {
    for (let i = 0; i < 30; i++) {
      const hit = successfulItem(swift, row, i).mods.at(-1)!
      assert(eitherResistance.members.some((m) => m.family === hit.tier?.family && hit.number! >= m.min!))
    }
  }
  const both = { ...eitherResistance, min: 2 }
  const required = { family: 'ColdResistance', min: 31 }
  const result = solve(swift, choices, [both, required, life100])
  assert(result.rows.length)
  assert.equal(result.depth, 3)
  for (const row of result.rows.slice(0, 20)) {
    const mods = successfulItem(swift, row).mods
    for (const { family } of both.members)
      assert(mods.some((m) => m.tier?.family === family && m.number! >= 40))
    assert(mods.some((m) => m.tier?.family === life && m.number! >= 100))
  }
  const pinned: Group = {
    family: 'count',
    min: 1,
    members: [{ family: 'FireResistance' }, { family: 'ColdResistance' }],
  }
  assert.match(solve(swift, choices, [pinned]).reason!, /already meets/)
  assert.match(solve(swift, choices, [{ ...both, min: 3 }]).reason!, /Count/)
  assert.match(solve(swift, choices, [{ ...both, members: [] }]).reason!, /Choose modifiers/)
})

test('empty groups persist without changing other requirements, prices or routes', () => {
  const choices = plannerTargets(swift)
  const empty: Group = { family: 'weight', min: 40, members: [] }
  const wishes = [empty, eitherResistance]
  assert.deepEqual(tierWishes(choices, wishes), wishes)
  assert.deepEqual(resolveGoals(choices, wishes), resolveGoals(choices, [eitherResistance]))
  const { rows } = solve(swift, choices, wishes)
  assert(rows.length)
  assert.deepEqual(
    rows.map((r) => [r.id, r.success, r.saleKey]),
    solve(swift, choices, [eitherResistance]).rows.map((r) => [r.id, r.success, r.saleKey]),
  )
  assert.deepEqual(rows[0].goals, resolveGoals(choices, [eitherResistance]))
})

test('weight accepts one, two or three contributors and charges only for steps actually reached', () => {
  // Small equal-weight pool. One cold tier finishes alone, one works with
  // lightning, and one needs both lightning and fire.
  const roll = (element: string, n: number): Tier => ({
    ...plain.pool.find((t) => t.family === element + 'Resistance')!,
    level: n,
    weight: 1000,
    text: '+' + n + '% to ' + element + ' Resistance',
  })
  const item = {
    ...plain,
    rarity: 'Rare' as const,
    pool: [roll('Cold', 16), roll('Cold', 20), roll('Cold', 40), roll('Lightning', 20), roll('Fire', 4)],
  }
  const choices = plannerTargets(item)
  const weight: Group = {
    family: 'weight',
    min: 40,
    members: ['ColdResistance', 'LightningResistance', 'FireResistance'].map((family) => ({
      family,
      weight: 1,
    })),
  }
  const { rows } = solve(item, choices, [weight])
  const plainExalt = (n: number) =>
    rows.find((r) => r.materials.length === n && r.materials.every((m) => m.code === EX))!
  near(plainExalt(1).success, 1 / 5)
  // Cold 40, cold 20 then lightning, lightning then cold 20 or 40, fire then cold 40.
  near(plainExalt(2).success, 1 / 5 + ((1 / 5) * 1) / 2 + ((1 / 5) * 2) / 4 + ((1 / 5) * 1) / 4)
  const three = plainExalt(3)
  near(three.success, 1)
  near(three.steps[1].reach!, 4 / 5)
  near(three.steps[2].reach!, 1 - plainExalt(2).success)
  const amounts = { base: '10', [EX]: '2', [three.saleKey]: '15' }
  const data = breakdown(three, amounts)
  near(data.inputs[3].quantity, 0.55)
  near(data.spent!, 10 + 2 * (1 + 0.8 + 0.55))
  near(economics(three, amounts).ev!.loss, 0.55)
  const examples = new Set<string>()
  for (let i = 0; i < 300; i++) {
    const result = successfulItem(item, three, 100000 * i)
    assert(elemental(result) >= 40)
    examples.add(
      result.mods
        .filter((m) => m.added)
        .map((m) => m.number)
        .sort((a, b) => a! - b!)
        .join('/'),
    )
  }
  assert(examples.has('40') && examples.has('20/20') && examples.has('4/16/20'))
  for (const step of three.steps) {
    near(
      step.method.conditional!().reduce((s, r) => s + r.chance * r.hit, 0),
      step.method.success,
    )
  }
})

test('weighted groups, count and pseudos can share a roll, including explicit stats on the base', () => {
  const choices = plannerTargets(swift)
  const sum: Group = {
    family: 'weight',
    min: 94,
    members: [
      { family: 'ColdResistance', weight: 1.5 },
      { family: 'FireResistance', weight: 1 },
    ],
  }
  const goals = [sum, eitherResistance, { family: 'PseudoElementalResistance', min: 74 }]
  const result = solve(swift, choices, goals)
  const regal = result.rows.find((r) => r.materials.length === 1 && r.materials[0].label === 'Regal Orb')!
  near(regal.success, (1000 + 1000 / 5) / 99550)
  assert.equal(successfulItem(swift, regal).mods.at(-1)?.number, 40)
  assert.equal(
    finalKey(goals),
    finalKey([{ ...sum, members: [...sum.members].reverse() }, ...goals.slice(1)].reverse()),
  )
  assert.notEqual(finalKey(goals), finalKey([{ ...sum, min: 95 }, ...goals.slice(1)]))
  assert.notEqual(
    finalKey([sum]),
    finalKey([{ ...sum, members: sum.members.map((m) => ({ ...m, weight: 1 })) }]),
  )
  assert.deepEqual(tierWishes(choices, goals), goals)
  const [first, ...extra] = regal.goals!
  const url = new URL(tradeLink(swift, plannerSettings(), regal.rarity, first.target, first.min, extra))
  const stats = JSON.parse(url.searchParams.get('q')!).query.stats
  assert.equal(stats[0].filters.at(-1).id, 'pseudo.pseudo_total_elemental_resistance')
  assert.equal(stats[1].type, 'weight')
  assert.equal(stats[1].filters[0].value.weight, 1.5)
  assert.equal(stats[2].type, 'count')
  assert.equal(stats[2].filters[0].value.min, 40)
})

test('pseudo life uses flat life, hybrid life and twice Strength, including all attributes', () => {
  const base = parseItem(
    resistanceBoots.raw + '\n+4 to all Attributes (implicit)\n+10 to maximum Life (rune)',
  )
  assert.equal(maximumLife(base), 82)
  const choices = plannerTargets(base)
  const pseudo = { family: 'PseudoMaximumLife', min: 197 }
  const rows = solve(base, choices, [pseudo]).rows
  const essence = rows.find((r) => r.steps[0].method.fixed?.family === life)!
  near(essence.success, 5 / 20)
  assert.equal(maximumLife(successfulItem(base, essence)), 197)
  const option = plannerTargets(gloves).find((t) => t.family === pseudo.family)!
  const hybrid = solve(gloves, plannerTargets(gloves), [{ ...pseudo, min: option.max }], true)
  assert(hybrid.rows.length)
  assert.equal(hybrid.depth, 3)
  for (const row of hybrid.rows.slice(0, 5)) {
    const item = successfulItem(gloves, row, 4321)
    assert(item.mods.some((m) => m.tier?.family === 'BaseLocalDefencesAndLife'))
    assert.equal(maximumLife(item), option.max)
  }
})

import { magicOnly, rankOf, realize, type Mod, type Item } from '../src/item'
import { removals, outcomeOdds, rollChance, divineRolls, type Special } from '../src/special'
import { catalog, materials as allMaterials, actionsFor } from '../src/catalog'
import { craftingOmens, omens } from '../src/omens'
import { expectedCost, labels } from '../src/currencies'
import { ingredients, itemRecipes, otherCrafts } from '../src/recipes'
import { alchemyTier } from '../src/draws'
import instils from '../src/data/instils.json'
import specialData from '../src/data/special.json'

function action(item: Item, kind: Special['kind']) {
  const recipe = specialCrafts(item).find((a) => a.kind === kind)
  assert(recipe, kind + ' on ' + item.kind)
  return recipe
}

test('1.0 crafting catalog excludes retired Omens and resolves exchange IDs for every recipe', () => {
  const present = new Set([...Object.keys(art.currencies), ...Object.keys(exchangeArt)])
  const basic = new Set(Object.values(essences).flatMap(Object.keys))
  const advanced = new Set(
    Object.values(specialData).flatMap((p) => p.perfect_essence.map((m: { name: string }) => m.name)),
  )
  const liquids = new Set(
    Object.values(specialData).flatMap((p) => p.liquid.map((m: { name: string }) => m.name)),
  )
  assert.deepEqual([basic.size, advanced.size, liquids.size], [57, 40, 26])
  assert.equal(Object.keys(instils).length, 962)
  const omenCodes = Object.keys(labels).filter(
    (k) => k.startsWith('Omen') || k.startsWith('Expedition/Expedition2Logbook'),
  )
  assert.deepEqual(new Set(omenCodes), new Set(omens.map((o) => o.code)))
  assert.equal(craftingOmens.length, 23)
  assert.equal(omens.length, 36)
  assert.equal(catalog.length, 659)
  assert.equal(allMaterials.length, 646)
  assert(
    !omenCodes.some((k) =>
      /Coronation|Corruption|Alchemy|Greater Annulment|Homogenising|Chaotic |Recombination|Aldur/.test(
        labels[k],
      ),
    ),
  )
  const links = actionsFor(ring, specialCrafts(ring), itemRecipes(ring))
  assert.equal(links.get('OmenOnPerfectEssencePrefix')?.length, 3)
  for (const code of [...present, ...basic, ...advanced, ...liquids, ...omenCodes]) {
    assert(labels[code] && currencyArt(code), code)
    assert(!labels[code].includes('DNT'))
  }
})

test('all 646 materials link to a usable craft or recipe through the material browser', () => {
  const reachable = new Set<string>()
  function examine(item: Item) {
    const list = specialCrafts(item)
    const recipes = itemRecipes(item)
    for (const [code, links] of actionsFor(item, list, recipes)) {
      for (const { pick } of links) {
        if (pick.recipe) {
          if (pick.liquid) assert.equal(pick.liquid, code)
          else {
            const row = (recipes[pick.recipe] ?? otherCrafts[pick.recipe])[pick.index!]
            assert(
              row.materials.some((m) => m.code === code),
              labels[code],
            )
          }
        } else {
          const action = list.find((a) => a.kind === pick.craft)!
          const orb = pick.code!
          const omen = pick.omen ?? ''
          assert(accepts(item, action, orb, omen), labels[code])
          const removed = removals(item, action, orb, omen)[0]
          if (action.remove.length && omen !== putrefaction) assert(removed, action.kind)
          if (!action.previewOnly && action.kind !== 'Annulment' && omen !== putrefaction)
            assert(specialResults(item, action, orb, removed, omen).length, labels[code] + ' on ' + item.base)
        }
        reachable.add(code)
      }
    }
  }
  for (const unique of [
    'Ab Aeterno\nGrand Cuisses',
    'Aegis Aurora\nDeified Crest Shield',
    'Alkem Eira\nBlazon Crest Shield',
    'Amor Mandragora\nChangeling Talisman',
  ])
    examine(parseItem('Rarity: Unique\n' + unique + '\nItem Level: 82'))
  for (const pool of Object.keys(pools)) {
    const base = Object.entries(bases).find(([, k]) => k === pool)![0]
    const item = parseItem('Rarity: Normal\n' + base + '\nItem Level: 82')
    assert(item.pool.length, base)
    examine(item)
    for (const level of [34, 60, 82]) {
      const mods: Mod[] = []
      for (const side of ['Prefix', 'Suffix']) {
        for (const t of item.pool.filter((t) => t.side === side && t.level <= level)) {
          if (mods.filter((m) => m.side === side).length >= 2) break
          if (!mods.some((m) => m.tier!.family === t.family))
            mods.push({ tier: t, side, text: realize(t.text), rank: rankOf(t, item.pool) })
        }
      }
      const rare: Item = { ...item, level, rarity: 'Rare', mods }
      examine({ ...rare, rarity: 'Magic', mods: mods.slice(-1) })
      if (magicOnly(item.kind)) continue
      examine(rare)
      examine({ ...rare, mods: mods.slice(-1) })
      if (level === 82) {
        const corrupt = specialCrafts(rare).find((a) => a.kind === 'Corruption')
        if (corrupt)
          for (const enchant of specialResults(rare, corrupt, 'CurrencyCorrupt')) {
            examine({ ...rare, flags: ['Corrupted'], mods: mods.concat(enchant) })
          }
      }
    }
  }
  examine({ ...boots, flags: ['Unidentified'] })
  examine({ ...boots, rarity: 'Unique' })
  examine({ ...boots, rarity: 'Rare', raw: boots.raw + '\nGrants Skill: Level 8 Fireball' })
  examine({
    ...ring,
    raw: ring.raw + '\nQuality (Fire Modifiers): +20%',
    mods: ring.mods.map((m) => ({ ...m, origin: 'Desecrated' })),
  })
  examine(ring)
  assert.deepEqual(reachable, new Set(allMaterials.map((m) => m.code)))
})

test('Alchemy and Greater Exaltation match an independent ordered-draw calculation and pay once', () => {
  const normal = parseItem('Rarity: Normal\nVaal Greaves\nItem Level: 82')
  const pool = [
    'IncreasedLife',
    'IncreasedMana',
    'MovementVelocity',
    'FireResistance',
    'LightningResistance',
    'ColdResistance',
  ].map((f, i) => ({
    ...normal.pool.find((t) => t.family === f)!,
    weight: 50 + 100 * i,
  }))
  for (const rarity of ['Normal', 'Rare'] as const) {
    const item = { ...normal, pool, rarity }
    const choices = targets(item)
    const draws = rarity === 'Normal' ? 4 : 2
    const goal = choices.find((t) => t.family === life)!
    const row = solve(item, choices, [{ family: life, min: goal.min }]).rows.find(
      (r) => r.steps[0].method.draws === draws,
    )!
    assert(row)
    const odds = (prior: Tier[]): number => {
      if (prior.length === draws) return Number(prior.includes(pool[0]))
      const remaining = pool.filter(
        (t) => !prior.includes(t) && prior.filter((p) => p.side === t.side).length < 3,
      )
      const total = remaining.reduce((s, t) => s + t.weight, 0)
      return remaining.reduce((s, t) => s + (t.weight / total) * odds(prior.concat(t)), 0)
    }
    near(row.success, odds([]))
    if (draws === 4) near(alchemyTier(item, pool[0])!, row.success)
    for (let seed = 0; seed < 36; seed++) {
      const rolled = existing(successfulItem(item, row, seed))
      assert.equal(rolled.length, draws)
      assert.equal(new Set(rolled.map((t) => t.family)).size, draws)
      assert(rolled.includes(pool[0]))
    }
    const paid = breakdown(row, {
      base: '10',
      CurrencyUpgradeToRare: '2',
      [EX]: '1',
      OmenOnExaltAddTwoMods: '4',
    })
    near(paid.perAttempt.materials!, draws === 4 ? 2 : 5)
    near(paid.spent!, (draws === 4 ? 12 : 15) / row.success)
    if (draws === 2) assert.equal(breakdown(row, { [EX]: '1' }).spent, null)
  }
})

test('chaos, erasure, whittling and annulment apply removal odds before the replacement', () => {
  const start = { ...boots, rarity: 'Rare' as const }
  const chaos = action(start, 'Chaos Orb')
  const [prefix, suffix] = start.mods
  assert.equal(prefix.side, 'Prefix')
  assert.equal(chaos.materials.length, 3)
  const code = chaos.materials[1].code
  const options = specialResults(start, chaos, code, prefix)
  const target = options.find((m) => m.side === 'Suffix')!
  assert(target)
  assert(!options.some((m) => m.tier?.family === suffix.tier?.family))
  const pool = eligible(start.pool, [suffix.tier!], start.level, false, 35)
  const p = target.tier!.weight / pool.reduce((a, t) => a + t.weight, 0)
  near(outcomeOdds(start, chaos, code, prefix, target)!, p / 2)
  near(outcomeOdds(start, chaos, code, prefix, target, 'OmenOnChaosPrefix')!, p)
  assert.deepEqual(specialResults(start, chaos, code, suffix, 'OmenOnChaosPrefix'), [])
  assert.deepEqual(removals(start, chaos, code, 'OmenOnChaosLowestLevelMod'), [suffix])
  const annul = action(start, 'Annulment')
  near(outcomeOdds(start, annul, 'CurrencyRemoveMod', suffix)!, 0.5)
  near(outcomeOdds(start, annul, 'CurrencyRemoveMod', suffix, undefined, 'OmenOnAnnulRemoveSuffixes')!, 1)
  const locked = {
    ...start,
    mods: [
      { ...prefix, origin: 'Fractured' },
      { ...suffix, origin: 'Desecrated' },
    ],
  }
  assert.equal(action(locked, 'Annulment').remove.length, 1)
  assert(action(locked, 'Annulment').omens.some((m) => m.code === 'OmenOnAnnulRemoveAbyssMod'))
  assert(!specialCrafts(locked).some((a) => a.kind === 'Bloodmark' || a.kind === 'Forgemark'))
})

test('level boundaries, fracture candidates, Crystallisation, and crafted-slot protection', () => {
  const start = { ...boots, rarity: 'Rare' as const }
  const marks = (level: number) => action({ ...start, level }, 'Forgemark').materials.map((m) => m.code)
  assert.equal(marks(34).length, 1)
  assert.equal(marks(35).length, 2)
  assert.equal(marks(64).length, 3)
  assert(!marks(65).some((k) => k.endsWith('Low')))
  assert.equal(action({ ...start, level: 49 }, 'Chaos Orb').materials.length, 2)
  const four = examples(
    '30% increased Movement Speed\n+110 to maximum Life\n+60 to maximum Mana\n+34% to Fire Resistance',
  )
  const fracture = action(four, 'Fracture')
  near(outcomeOdds(four, fracture, 'CurrencyFractureRare', four.mods[0])!, 0.25)
  assert(
    !specialCrafts({ ...four, mods: four.mods.map((m, i) => (i ? m : { ...m, origin: 'Desecrated' })) }).some(
      (a) => a.kind === 'Fracture',
    ),
  )
  const alloy = action(start, 'Alloy')
  const first = alloy.materials[0].code
  const selected = specialResults(start, alloy, first, start.mods[0], 'OmenOnPerfectEssencePrefix')[0]
  near(outcomeOdds(start, alloy, first, start.mods[0], selected, 'OmenOnPerfectEssencePrefix')!, 1)
  assert(!specialResults(start, alloy, first, start.mods[1], 'OmenOnPerfectEssencePrefix').length)
  const row = solve(boots, targets(boots), [{ family: life, min: 100 }]).rows.find(
    (r) => r.steps[0].method.fixed,
  )!
  assert(
    !specialCrafts(successfulItem(boots, row)).some((a) =>
      ['Alloy', 'Perfect Essence', 'Corrupted Essence'].includes(a.kind),
    ),
  )
})
test('repeatable Divine and Chance costs, multi-input recipes and unavailable quotes', () => {
  const range = divineRolls(boots, '').find((r) => r.low === 31)!
  assert(range)
  near(rollChance(range, range.high)!, 1 / (range.high - range.low + 1))
  near(expectedCost(10, 4, 0.1, true)!, 50)
  near(expectedCost(10, 4, 0.1)!, 140)
  assert.equal(expectedCost(null, 4, 0.1), null)
  assert.equal(expectedCost(0, 4, null), null)
  const repeated = ingredients(['DistilledEmotion1', 'DistilledEmotion1', 'DistilledEmotion2'])
  assert.equal(specialCost(repeated, { DistilledEmotion1: '1', DistilledEmotion2: '4' }), 6)
  assert.equal(specialCost(repeated, { DistilledEmotion1: '1' }), null)
  const recipe = itemRecipes(parseItem('Rarity: Normal\nRusted Cuirass\nItem Level: 82')).Runeforging[0]
  assert(!recipe.allInputs && !recipe.independent, 'Runeforging consumes the selected item')
  assert.equal(specialCost(recipe.materials, { CurrencyVerisiumMetal1: '0.3' }), 6)
  const amulet = parseItem('Rarity: Normal\nGold Amulet\nItem Level: 82')
  assert(itemRecipes(amulet).Instilling.every((r) => r.materials.reduce((s, m) => s + m.quantity!, 0) === 3))
})

test('stacked Greater and Sinistral Exaltation pay one orb and two Omens for two prefixes', () => {
  const start = { ...boots, rarity: 'Rare' as const }
  const result = solve(start, targets(start), [{ family: 'IncreasedLife', min: 100 }])
  const row = result.rows.find((r) => r.steps[0].method.extraOmen && r.steps[0].method.code === EX)!
  assert(row)
  assert.deepEqual(
    row.materials.map((m) => m.code),
    ['OmenOnExaltAddTwoMods', 'OmenOnExaltAddPrefixes', EX],
  )
  const data = breakdown(row, {
    base: '10',
    [EX]: '1',
    OmenOnExaltAddTwoMods: '4',
    OmenOnExaltAddPrefixes: '7',
  })
  near(data.perAttempt.materials!, 12)
  assert(data.inputs.every((i) => i.quantity === data.attempts))
  for (let i = 0; i < 30; i++) {
    const added = successfulItem(start, row, i).mods.filter((m) => m.added)
    assert.equal(added.length, 2)
    assert(added.every((m) => m.side === 'Prefix'))
  }
})
test('Void Flux maps the elemental ladder to six Chaos tiers and splits multiple donors', () => {
  const start = examples('+34% to Fire Resistance\n+12% to Cold Resistance')
  const a = action(start, 'Resistance Flux')
  const code = 'CurrencyArcaneFluxChaos'
  for (const [i, rank] of [2, 5].entries()) {
    const m = specialResults(start, a, code, start.mods[i])[0]
    assert.equal(m.rank, rank)
    near(outcomeOdds(start, a, code, start.mods[i], m)!, 0.5)
  }
})

import { revealEstimate } from '../src/currencies'
import socketables from '../src/data/socketables.json'
import { retiredCraft } from '../src/market'
import { sideLimit } from '../src/item'

test('retired runes and Omens cannot surface from old prices or the recipe list', () => {
  const sockets = new Set(Object.values(socketables).flatMap(Object.keys))
  assert.equal(sockets.size, 314)
  for (const code of sockets) assert(!/Vision Rune|Legacy of Kingsguard/.test(labels[code]))
  assert(sockets.has('SoulCores/AugmentAnoint'))
  for (const id of [
    'OmenOnRegalPrefix',
    'Currency/OmenOnRegalSuffix',
    'OmenOnVaalRemoveDoNothingOutcome',
    'SoulCores/RuneAccuracyPerfect',
  ])
    assert(retiredCraft(id))
  assert(!retiredCraft('Currency/OmenOnExaltAddTwoMods'))
  const jewel = parseItem(
    'Rarity: Rare\nRed Light\nRuby\nItem Level: 80\n+1 Prefix Modifier allowed (fractured)',
  )
  assert.equal(jewel.blocked, '')
  assert.equal(sideLimit(jewel.pool, 'Prefix'), 3)
  assert.equal(sideLimit(jewel.pool, 'Suffix'), 2)
  assert(!specialCrafts(jewel).some((a) => a.kind === 'Forgemark'))
  const magic = parseItem('Rarity: Magic\nRuby\nItem Level: 80\n4% increased Area of Effect')
  assert(!specialCrafts(magic).some((a) => a.kind === 'Forgemark'))
})

test('exclusive affixes count as occupied without entering random pools, and Echoes only costs on a miss', () => {
  const item = parseItem(
    'Rarity: Rare\nAsh Veil\nVaal Greaves\nItem Level: 82\n+15% to Fire and Chaos Resistances (desecrated)\n+110 to maximum Life',
  )
  assert.equal(item.blocked, '')
  const mod = item.mods[0]
  assert.equal(mod.tier?.family, 'FireAndChaosDamageResistance')
  assert(!item.pool.some((t) => t.family === mod.tier?.family))
  assert(!specialCrafts(item).some((a) => a.kind === 'Desecration'))
  const annul = action(item, 'Annulment')
  assert.deepEqual(removals(item, annul, 'CurrencyRemoveMod', 'OmenOnAnnulRemoveAbyssMod'), [mod])
  const result = revealEstimate(0.1, 3, 7)
  near(result.chance, 0.19)
  near(result.materials!, 9.3)
  assert.equal(revealEstimate(1, 3, null).materials, 3)
  assert.equal(revealEstimate(0.5, 3, null).materials, null)
})

import { currentSnapshot } from '../src/market'
test('cached exchange hours resolve new material IDs and retire old Omens without a refresh', () => {
  const snapshot = {
    hour: 1234,
    league: 'Standard',
    prices: { 'Currency/OmenOnExaltAddTwoMods': '6', OmenOnRegalPrefix: '3' },
    volume: { 'Currency/OmenOnExaltAddTwoMods': 5, OmenOnRegalPrefix: 1 },
    via: {},
  }
  const fresh = currentSnapshot(snapshot)
  assert.equal(fresh.hour, snapshot.hour)
  assert.deepEqual(fresh.prices, { OmenOnExaltAddTwoMods: '6' })
  assert.deepEqual(fresh.volume, { OmenOnExaltAddTwoMods: 5 })
  assert.deepEqual(currentSnapshot(fresh), fresh)
})

import { accepts, sanctifiedRolls } from '../src/special'
import { compareMethods, combinations, pricedMethods } from '../src/comparison'
import { material } from '../src/currencies'
import { estimateStep, priorCrafts } from '../src/sequence'
import {
  greater,
  light,
  whittling,
  echoes,
  lordPrefix,
  catalysing,
  catalysts,
  catalystMatches,
  supplies,
  putrefaction,
  blessed,
  sanctify,
  protection,
  ancients,
} from '../src/omens'
import socketsData from '../src/data/socketables.json'

const fullRare = examples(
  '30% increased Movement Speed\n+110 to maximum Life\n+60 to maximum Mana\n+34% to Fire Resistance\n+33% to Cold Resistance\n+31% to Lightning Resistance',
)

test('each of the 23 gear Omens opens an applicable material, with no retired or utility Omen activations', () => {
  const marked = parseItem(ring.raw + '\n{prefix}Unrevealed Prefix')
  const opened = new Set<string>()
  for (const item of [boots, plain, ring, marked, fullRare]) {
    const list = specialCrafts(item)
    const entries = actionsFor(item, list, itemRecipes(item))
    for (const o of omens) {
      for (const { pick } of entries.get(o.code) ?? []) {
        assert(!o.utility)
        const a = list.find((a) => a.kind === pick.craft)!
        assert(accepts(item, a, pick.code!, pick.omen ?? ''))
        const removed = removals(item, a, pick.code!, pick.omen)[0]
        if (!a.previewOnly && a.kind !== 'Annulment' && o.code !== putrefaction)
          assert(specialResults(item, a, pick.code!, removed, pick.omen).length, labels[o.code])
        opened.add(o.code)
      }
    }
  }
  assert.deepEqual(opened, new Set(craftingOmens.map((o) => o.code)))
  for (const flag of ['Mirrored', 'Sanctified', 'Corrupted', 'Unidentified']) {
    assert(!specialCrafts({ ...ring, flags: [flag] }).some((a) => a.omens.length))
  }
  const expected = new Set([
    ...Object.keys(art.currencies),
    ...Object.keys(exchangeArt),
    ...Object.values(socketsData).flatMap(Object.keys),
    ...Object.keys(labels).filter((k) => k.startsWith('Wombgift/')),
  ])
  assert.deepEqual(new Set(catalog.map((o) => o.code)), expected)
})

test('Whittling first filters by side, protects fractures and splits only tied modifier levels', () => {
  const a = action(fullRare, 'Chaos Orb')
  const suffix = [whittling, 'OmenOnChaosSuffix']
  const allowed = removals(fullRare, a, CHAOS, suffix)
  assert.equal(allowed.length, 3)
  assert.deepEqual(allowed, fullRare.mods.slice(-3))
  assert.deepEqual(removals(fullRare, a, CHAOS, whittling), [fullRare.mods[2]])
  const pool = specialResults(fullRare, a, CHAOS, allowed[0], suffix)
  assert(pool.every((m) => m.side === 'Suffix'))
  const hit = pool[0]
  near(
    outcomeOdds(fullRare, a, CHAOS, allowed[0], hit, suffix)!,
    hit.tier!.weight / pool.reduce((n, m) => n + m.tier!.weight, 0) / 3,
  )
  assert.equal(outcomeOdds(fullRare, a, CHAOS, fullRare.mods[2], hit, suffix), null)
  for (const group of [
    [whittling, whittling],
    ['OmenOnChaosPrefix', 'OmenOnChaosSuffix'],
    [light],
    [greater],
    ['OmenOnRegalPrefix'],
  ]) {
    assert(!accepts(fullRare, a, CHAOS, group))
    assert.deepEqual(specialResults(fullRare, a, CHAOS, allowed[0], group), [])
  }
  const lock = {
    ...fullRare,
    mods: fullRare.mods.map((m, i) => (i === 2 ? { ...m, origin: 'Fractured' } : m)),
  }
  assert.deepEqual(removals(lock, action(lock, 'Chaos Orb'), CHAOS, whittling), [lock.mods[1]])
})

test('Catalysing, Greater and directional Exaltation use independent legal draws and one paid orb', () => {
  const a = action(ring, 'Exalted Orb')
  const chosen = [greater, 'OmenOnExaltAddPrefixes', catalysing]
  const code = EX + '3'
  assert(!accepts(ring, a, code, [greater, 'OmenOnExaltAddSuffixes']))
  assert(accepts(ring, a, code, chosen))
  const pool = specialResults(ring, a, code, undefined, chosen).map((m) => m.tier!)
  assert(pool.every((t) => t.side === 'Prefix'))
  const added = specialResults(ring, a, code, undefined, chosen).find((m) => m.tier?.family === life)!
  const matches = catalystMatches(ring, 'life')
  const weight = (t: Tier) => t.weight * (matches.has(t) ? 4 : 1)
  const total = pool.reduce((n, t) => n + weight(t), 0)
  const expected = pool.reduce((p, t) => {
    if (t === added.tier) return p + weight(t) / total
    if (t.family === life) return p
    const next = pool.filter((x) => x.family !== t.family).reduce((s, x) => s + weight(x), 0)
    return p + ((weight(t) / total) * weight(added.tier!)) / next
  }, 0)
  assert.equal(outcomeOdds(ring, a, code, undefined, added, chosen), null)
  near(outcomeOdds(ring, a, code, undefined, added, chosen, { bias: { matches, multiplier: 4 } })!, expected)
  const cat = catalysts({ ...ring, raw: ring.raw + '\nQuality (Life Modifiers): +8%' }).find(
    (c) => c.type === 'life',
  )!
  assert.equal(cat.remaining, 12)
  const uses = supplies(material(code), chosen, { ...material(cat.code), quantity: cat.remaining })
  const prices = { [greater]: '2', [chosen[1]]: '3', [catalysing]: '4', [code]: '5', [cat.code]: '1.5' }
  assert.equal(specialCost(uses, prices), 32)
  assert.equal(specialCost(uses, { ...prices, [greater]: '' }), null)
  assert.equal(
    catalysts({
      ...ring,
      base: 'Breach Ring',
      mods: [...ring.mods, { text: '+20% to Maximum Quality', side: 'Prefix' }],
    })[0].limit,
    50,
  )
})

test('full rares, Mark of the Abyssal Lord, unrevealed affixes and Light follow different removal rules', () => {
  const bone = action(fullRare, 'Desecration')
  const suffix = 'OmenOnAbyssAddSuffixes'
  const code = bone.materials[0].code
  assert(bone.random)
  assert.equal(removals(fullRare, bone, code).length, 6)
  assert.deepEqual(removals(fullRare, bone, code, suffix), fullRare.mods.slice(3))
  const pool = specialResults(fullRare, bone, code, fullRare.mods[3], suffix)
  assert(pool.length && pool.every((m) => m.side === 'Suffix'))
  assert(!accepts(fullRare, bone, code, [putrefaction, suffix]))
  assert(accepts(fullRare, bone, code, putrefaction))
  const marked = examples('{ Crafted Prefix Modifier }\nMark of the Abyssal Lord\n+33% to Cold Resistance')
  const forced = action(marked, 'Desecration')
  assert.deepEqual(forced.remove, [marked.mods[0]])
  assert(!forced.omens.find((m) => m.code === suffix))
  const hidden = examples('Unrevealed Suffix\n+110 to maximum Life')
  assert.equal(hidden.blocked, '')
  const reveal = action(hidden, 'Reveal')
  assert.equal(reveal.materials[0].code, echoes)
  assert(!specialCrafts(hidden).some((a) => a.kind === 'Desecration'))
  assert.deepEqual(removals(hidden, action(hidden, 'Chaos Orb'), CHAOS, whittling), [hidden.mods[0]])
  const annul = action(hidden, 'Annulment')
  assert.deepEqual(removals(hidden, annul, 'CurrencyRemoveMod', light), [hidden.mods[0]])
  assert.equal(outcomeOdds(hidden, annul, 'CurrencyRemoveMod', hidden.mods[0], undefined, light), 1)
})

test('stacked Necromancy, a single lord and Echoes keep valid families and pay conditionally', () => {
  const a = action(ring, 'Desecration')
  const orb = a.materials[0]
  const side = 'OmenOnAbyssAddPrefixes'
  const lord = lordPrefix + '2'
  const stack = [lord, echoes, side]
  const results = specialResults(ring, a, orb.code, undefined, stack)
  assert(results.length && results.every((m) => m.side === 'Prefix' && /Amanamu/.test(m.affix!)))
  assert(!accepts(ring, a, orb.code, [lord, lordPrefix + '1']))
  assert(!accepts(ring, a, orb.code, [...stack, 'OmenOnAbyssAddSuffixes']))
  const preview = previewSpecial(ring, a.kind, undefined, results[0])
  assert.equal(preview.mods.filter((m) => m.tier).length, 4)
  assert(!specialCrafts(preview).some((a) => a.kind === 'Desecration'))
  const after = previewSpecial(preview, 'Annulment', results[0])
  assert(action(after, 'Desecration'))
  const amounts = {
    [orb.code]: '5',
    [side]: '2',
    [lord]: '7',
    [echoes]: '10',
    [light]: '11',
    CurrencyRemoveMod: '4',
    [CHAOS]: '1',
  }
  const materials = supplies(orb, stack)
  const step = {
    materials,
    probability: null,
    entered: 0.2,
    removalChance: 1,
    keep: true,
    cleanup: [material(light), material('CurrencyRemoveMod')],
  }
  const cost = estimateStep(step, amounts)
  near(cost.chance, 0.36)
  near(cost.materials!, 14 + 0.8 * 10 + 0.64 * 15)
  const first = priorCrafts([step], amounts, 25)
  near(first.cost!, 25 + 31.6 / 0.36)
  assert.equal(first.attempts, 1)
  const full = estimateStep({ ...step, cleanup: [], removalChance: 1 / 3, keep: false }, amounts)
  near(full.chance, 0.12)
  near(full.materials!, 14 + 8 / 3)
  const next = priorCrafts(
    [step, { ...step, cleanup: [], materials: [material(CHAOS)], probability: 0.25, keep: false }],
    amounts,
    25,
  )
  near(next.cost!, (first.cost! + 1) * 4)
  assert.equal(next.attempts, 4)
  assert.equal(estimateStep({ ...step, entered: 1 }, { ...amounts, [echoes]: '', [light]: '' }).materials, 14)
  assert.equal(estimateStep(step, { ...amounts, [light]: '' }).materials, null)
  assert.equal(estimateStep({ ...step, materials: [material(echoes)], cleanup: [] }, amounts).materials, 8)
})

test('the comparison uses the same tier threshold with different grades, omens and deliberate losses', () => {
  const tier = ring.pool.find((t) => t.family === life && rankOf(t, ring.pool) === 2)!
  const strict = compareMethods(ring, specialCrafts(ring), tier, true)
  assert(strict.some((m) => m.missing && m.probability === null))
  const rows = compareMethods(ring, specialCrafts(ring), tier, true, true)
  const methods = pricedMethods(
    rows,
    { [EX]: '1', [CHAOS]: '1', [whittling]: '2', OmenOnChaosSuffix: '5' },
    20,
  )
  const row = methods.find(
    (m) =>
      m.pick.code === CHAOS &&
      m.pick.stack?.includes(whittling) &&
      m.pick.stack.includes('OmenOnChaosSuffix'),
  )!
  assert.match(row.loss, /Cold Resistance/)
  assert.equal(row.cost, 8)
  const legal = eligible(
    ring.pool,
    ring.mods.filter((m) => !m.text.includes('Cold')).flatMap((m) => (m.tier ? [m.tier] : [])),
    82,
    false,
    0,
  )
  const mass = (tiers: Tier[]) => tiers.reduce((s, t) => s + spawnWeight(t), 0)
  const p = mass(legal.filter((t) => t.family === life && rankOf(t, ring.pool)! <= 2)) / mass(legal)
  near(row.probability!, p)
  near(row.average!, 28 / p)
  assert(methods.some((row) => row.pick.craft === 'Forgemark'))
  assert(methods.some((row) => row.pick.craft === 'Desecration' && row.probability === null))
  assert(methods.some((row) => row.materials.some((m) => m.code === catalysing) && row.average === null))
  assert.equal(combinations(ring, action(ring, 'Chaos Orb'), CHAOS).length, 6)
  const double = methods.find(
    (m) => m.pick.code === EX && m.pick.stack?.includes(greater) && m.pick.stack.length === 1,
  )!
  const auto = solve(ring, targets(ring), [{ family: life, min: 100 }], true)
  near(
    double.probability!,
    auto.rows.find(
      (r) => r.materials.length === 2 && r.materials[0].code === greater && r.materials[1].code === EX,
    )!.success,
  )
})

test('chain upgrades, explicit rolls, chance and divine variants respect item state', () => {
  const transmute = action(plain, 'Transmutation')
  const mod = specialResults(plain, transmute, transmute.materials[0].code)[0]
  const magic = previewSpecial(plain, transmute.kind, undefined, mod)
  assert.equal(magic.rarity, 'Magic')
  const regal = action(magic, 'Regal Orb')
  const added = specialResults(magic, regal, regal.materials[0].code)[0]
  const rare = previewSpecial(magic, regal.kind, undefined, added)
  assert.equal(rare.rarity, 'Rare')
  assert(action(rare, 'Exalted Orb'))
  assert(!specialCrafts(rare).find((a) => a.kind === 'Chance'))
  const chance = action(plain, 'Chance')
  assert(accepts(plain, chance, chance.materials[0].code, protection))
  assert(accepts(plain, chance, chance.materials[0].code, ancients))
  assert(!accepts(plain, chance, chance.materials[0].code, [ancients, protection]))
  assert.equal(divineRolls(ring, sanctify).length, 0)
  const [scaled] = sanctifiedRolls(ring)
  assert.deepEqual([scaled.low, scaled.high], [72, 113])
  near(rollChance(scaled, 113)!, 1 / 45)
  const fractured = { ...ring, mods: ring.mods.map((m) => (m.tier ? { ...m, origin: 'Fractured' } : m)) }
  assert.deepEqual(divineRolls(fractured, ''), divineRolls(ring, blessed))
  assert.equal(sanctifiedRolls(fractured).length, 0)
  const [range] = divineRolls(ring, blessed)
  near(rollChance(range, 30)!, 1 / 11)
  assert(!action(boots, 'Divine Orb').omens.some((m) => m.code === sanctify))
})

test('verified 1.0 Forgemaster upgrades and random reforge recipes consume real input quantities', () => {
  const fixed = otherCrafts['Forgemaster’s Bench']
  assert.equal(fixed.length, 91)
  assert(!fixed.some((r) => r.name.includes('Vision Rune')))
  assert(fixed.every((r) => r.certain && r.materials[0].quantity === 3 && r.allInputs))
  const row = fixed.find((r) => r.name.startsWith('3 × Lesser Essence of the Body'))!
  assert.equal(row.output, 'CurrencyEssenceLife')
  near(specialCost(row.materials, { CurrencyLesserEssenceLife: '0.3' })!, 0.9)
  const uncertain = otherCrafts['Three-to-one rerolls']
  assert.equal(uncertain.length, 84)
  assert(uncertain.every((r) => !r.certain && r.materials[0].quantity === 3))
  assert.equal(otherCrafts['Genesis Tree'].length, 5)
  assert.equal(otherCrafts['Gemcutting'].length, 42)
  assert.equal(otherCrafts['Currency shards'].length, 4)
  assert(otherCrafts['Currency shards'].every((row) => row.materials[0].quantity === 10))
})

test('targeting both Greater Exaltation rolls partitions the single-target probability and counts both orders', () => {
  const ex = action(ring, 'Exalted Orb')
  const combination = [greater, 'OmenOnExaltAddPrefixes']
  const all = specialResults(ring, ex, EX, undefined, combination)
  const first = all.find((m) => m.tier?.family === life)!
  const single = outcomeOdds(ring, ex, EX, undefined, first, combination)!
  assert(single > 0)
  assert.equal(outcomeOdds(ring, ex, EX, undefined, first, combination, { second: first }), null)
  const pairs = all.filter((m) => m.tier?.family !== first.tier?.family)
  const total = pairs.reduce((n, second) => {
    const hit = outcomeOdds(ring, ex, EX, undefined, first, combination, { second })!
    assert(hit > 0)
    near(hit, outcomeOdds(ring, ex, EX, undefined, second, combination, { second: first })!)
    return n + hit
  }, 0)
  near(total, single)
  const result = previewSpecial(ring, 'Exalted Orb', undefined, first, pairs[0])
  assert.equal(existing(result).length, 5)
  assert.equal(existing(result).filter((m) => m.side === 'Prefix').length, 3)
  assert(!action(result, 'Exalted Orb').omens.some((m) => m.code === greater))
  const breach = parseItem(
    'Rarity: Rare\nRed Light\nBreach Ring\nItem Level: 80\n+20% to Maximum Quality (implicit)',
  )
  assert.equal(catalysts(breach)[0].limit, 40)
})

import { cleanBase, destination, startOptions, canSearch, defaultGoals } from '../src/searchBases'
import { bit, chaosLoop, defaults as pathDefaults, moves, removalLottery } from '../src/searchMoves'
import { graph, finish as completeSearch, report, page as routePage } from '../src/pathSearch'
import { equipmentOnly as keepEquipment } from '../src/market'
const bootBase = cleanBase(boots)
const trio = [
  { family: 'MovementVelocity', min: 30 },
  { family: 'IncreasedLife', min: 100 },
  { family: 'IncreasedMana', min: 90 },
]
const bootGoal = destination(bootBase, trio)
const deepSettings = { ...pathDefaults, approximate: true }
const pricesForSearch = Object.fromEntries(Object.keys(labels).map((id, i) => [id, String(1 + (i % 9))]))

test('white, every legal magic and rare subset, and separately priced fractured purchases reach the same target', () => {
  const starts = startOptions(boots, bootBase, bootGoal, true, false)
  assert.equal(starts.length, 12)
  const generated = starts.filter((s) => s.source === 'generated')
  const normal = generated.find((s) => s.item.rarity === 'Normal')!
  assert.equal(existing(normal.item).length, 0)
  assert(!normal.item.raw.includes('Sockets:'))
  assert.equal(generated.filter((s) => s.item.rarity === 'Magic').length, 3)
  assert.equal(generated.filter((s) => s.item.rarity === 'Rare').length, 7)
  const subsets = new Set(
    generated.map((s) =>
      existing(s.item)
        .map((t) => t.family)
        .sort()
        .join(','),
    ),
  )
  for (let mask = 0; mask < 8; mask++)
    assert(
      subsets.has(
        trio
          .filter((_, i) => mask & (1 << i))
          .map((w) => w.family)
          .sort()
          .join(','),
      ),
    )
  assert(!generated.some((s) => s.item.rarity === 'Magic' && existing(s.item).length > 1))
  assert.equal(generated.filter((s) => bootGoal.complete(s.item.mods)).length, 1)
  const all = startOptions(boots, bootBase, bootGoal, true, true)
  assert.equal(all.length, 24)
  assert.equal(new Set(all.map((s) => s.key)).size, all.length)
  const [a, b] = all.filter((s) => s.item.flags.includes('Fractured Item'))
  assert.deepEqual(keepEquipment({ [a.key]: '12', [b.key]: '23', [EX]: '50' }), {
    [a.key]: '12',
    [b.key]: '23',
  })
  const seeded = defaultGoals(boots, plannerTargets(bootBase), [trio[1]])
  assert.deepEqual(
    seeded.map((s) => s.family),
    ['MovementVelocity', 'FireResistance', life],
  )
  assert.equal(startOptions(boots, bootBase, bootGoal, false, true).length, 1)
  assert(canSearch(fullRare))
  assert(!canSearch(parseItem(boots.raw + '\nMirrored')))
})

test('Whittling charges only for eligible rolled levels and shares ties after side filtering', () => {
  const victim: Mod = {
    ...boots.mods.find((m) => m.side === 'Prefix')!,
    levels: [
      [1, 0.25],
      [10, 0.25],
      [50, 0.5],
    ],
  }
  const other: Mod = {
    ...boots.mods.find((m) => m.side === 'Suffix')!,
    levels: [
      [10, 0.5],
      [20, 0.5],
    ],
  }
  const r = removalLottery(victim, [other], [whittling])
  near(
    r.reduce((n, t) => n + t.spend, 0),
    0.5,
  )
  near(
    r.reduce((n, t) => n + t.remove, 0),
    0.4375,
  )
  near(removalLottery(victim, [other], [whittling, 'OmenOnChaosPrefix'])[0].remove, 1)
  assert.deepEqual(removalLottery(victim, [other], ['OmenOnChaosSuffix']), [])
})

test('Chaos spam accounts for an exposed modifier, side changes, Whittling ties and infinite safe retries', () => {
  const goal = bootGoal.targets.find((t) => t.family === life)!
  const yes = { ...goal.tier, weight: 100 }
  const bad = { ...bootBase.pool.find((t) => t.family === 'FireResistance')!, weight: 300, level: 1 }
  const pool = [yes, bad]
  const safe = chaosLoop(pool, goal, [], [], 1)
  near(safe.chance, 1)
  near(safe.uses, 4)
  const keep = [{ tier: bad, side: 'Suffix', text: 'red' }]
  const risk = chaosLoop(pool, goal, keep, [], 0.5)
  near(risk.chance, 0.2)
  near(risk.uses, 1.6)
  const flip = chaosLoop(pool, goal, keep, ['OmenOnChaosPrefix'], 1)
  near(flip.chance, 0.25)
  near(flip.uses, 1)
  const tie = chaosLoop(pool, goal, keep, [whittling], 0.5)
  near(tie.chance, 0.2)
  near(tie.uses, 1.6)
  const lucky = chaosLoop(pool, goal, [{ ...keep[0], tier: { ...bad, level: 5 } }], [whittling], 1)
  near(lucky.chance, 1)
  near(lucky.uses, 4)
})

test('a full item can fracture a required stat and spam Chaos without risking that fracture', () => {
  const first = moves(fullRare, bootGoal, deepSettings).filter((e) => e.move.flags & bit('Fracture'))
  assert.equal(first.length, 2)
  assert(first.every((e) => e.move.chance === 1 / 6))
  const next = first[0].item
  const locked = next.mods.find((m) => m.origin === 'Fractured')!
  const rerolls = moves(next, bootGoal, deepSettings).filter((e) => e.move.flags & bit('Chaos spam'))
  assert(rerolls.length > 0)
  for (const path of rerolls) {
    assert(path.item.mods.includes(locked))
    assert(!path.item.mods.includes(fullRare.mods[2]))
    assert(bootGoal.complete(path.item.mods))
    assert(path.move.supplies.every((m) => m.uses! > 1))
  }
  const low = examples('+60 to maximum Mana (fractured)\n+18% to Fire Resistance')
  assert.equal(completeSearch(graph(bootGoal, deepSettings).explore(low, 1, {}, 'cost')).count, 0n)
})

test('searching the boots example can require a fracture, a desecration, an Omen and Chaos spam together', () => {
  const base = examples(
    '30% increased Movement Speed\n+110 to maximum Life\n+34% to Fire Resistance\n+33% to Cold Resistance',
  )
  const solver = graph(bootGoal, {
    ...deepSettings,
    depth: 3,
    required: ['Fracture', 'Desecration', 'Chaos spam', 'Omens'],
  })
  const paths = completeSearch(solver.explore(base, 25, pricesForSearch, 'cost', true))
  assert(paths.count > 10n)
  const rows = routePage(paths, 25, 0, 10)
  for (const row of rows) {
    assert.equal(row.steps.length, 3)
    const flags = row.steps.reduce((n, s) => n | s.flags, 0)
    assert(flags & bit('Fracture'))
    assert(flags & bit('Desecration'))
    assert(flags & bit('Chaos spam'))
    assert(flags & bit('Omens'))
    assert(bootGoal.complete(row.steps.at(-1)!.mods))
    let reach = 1,
      spend = 0
    for (const step of row.steps) {
      for (const input of step.supplies) spend += reach * input.uses! * +pricesForSearch[input.code]
      reach *= step.chance!
    }
    near(row.chance!, reach)
    near(row.cost!, (25 + spend) / reach, 1e-6)
    near(row.materials!, spend / reach, 1e-6)
    near(row.bases!, 1 / reach, 1e-6)
  }
  const short = graph(bootGoal, {
    ...deepSettings,
    depth: 2,
    required: ['Fracture', 'Desecration', 'Chaos spam'],
  })
  assert.equal(completeSearch(short.explore(base, 25, {}, 'cost')).count, 0n)
})

test('lazy ranked pages match every independently enumerated two-stage sequence and recalculate at new prices', () => {
  const goal = destination(bootBase, [trio[1], trio[2]])
  const start = examples('30% increased Movement Speed')
  const config = { ...deepSettings, depth: 2, extras: 0, reveal: 0.1 }
  const solver = graph(goal, config)
  const paths = completeSearch(solver.explore(start, 20, pricesForSearch, 'cost', true))
  const costs: number[] = []
  function enumerate(item: Item, depth: number, prior: number) {
    for (const e of moves(item, goal, config)) {
      const m = e.move
      const cost =
        (prior + m.supplies.reduce((n, v) => n + v.uses! * +pricesForSearch[v.code], 0)) / m.chance!
      if (e.terminal || goal.complete(e.item.mods)) costs.push(cost)
      else if (depth < 2) enumerate(e.item, depth + 1, cost)
    }
  }
  enumerate(start, 1, 20)
  costs.sort((a, b) => a - b)
  assert(costs.length > 100)
  assert.equal(paths.count, BigInt(costs.length))
  const first = routePage(paths, 20, 0, 20)
  const rest = routePage(paths, 20, 20, costs.length)
  const all = first.concat(rest)
  assert.equal(all.length, costs.length)
  for (const [i, row] of all.entries()) near(row.cost!, costs[i], 1e-5)
  assert.deepEqual(routePage(paths, 20, 0, 20), first)
  const more = completeSearch(solver.explore(start, 200, pricesForSearch, 'cost'))
  assert(report(more, 200)!.cost! > costs[0])
  const missing = completeSearch(solver.explore(start, null, {}, 'cost'))
  assert.equal(report(missing, null)!.cost, null)
  assert.equal(report(missing, null)!.materials, null)
  assert.equal(missing.count, paths.count)
})

test('repeat desecration prices the retry only on a miss and never silently guesses a hidden weight', () => {
  const start = examples('30% increased Movement Speed\n+110 to maximum Life')
  const choose = (r: number | null) =>
    moves(start, bootGoal, { ...deepSettings, reveal: r }).find(
      (e) => e.move.name === 'Repeat desecration' && e.move.supplies.some((m) => m.code === echoes),
    )!.move
  assert.equal(choose(null).chance, null)
  const row = choose(0.2)
  near(row.chance!, 1)
  const n = (code: string) => row.supplies.find((m) => m.code === code)!.uses!
  near(n(echoes), 0.8 / 0.36)
  near(n(light), 0.64 / 0.36)
  near(n('CurrencyRemoveMod'), 0.64 / 0.36)
  const complete = completeSearch(
    graph(bootGoal, deepSettings).explore(
      examples('30% increased Movement Speed\n+110 to maximum Life\n+92 to maximum Mana'),
      9,
      {},
      'cost',
    ),
  )
  assert.equal(complete.count, 1n)
  assert.equal(report(complete, 9)!.cost, 9)
})

test('combined requirements respect count, weighted contributions, implicit resistance and available slots', () => {
  const target = destination(bootBase, [{ family: 'count', min: 2, members: trio }])
  assert(!target.complete(boots.mods))
  assert(target.complete(fullRare.mods))
  const weighted = destination(bootBase, [
    {
      family: 'weight',
      min: 250,
      members: [
        { family: life, weight: 2 },
        { family: 'IncreasedMana', weight: 1 },
      ],
    },
  ])
  assert(weighted.complete(fullRare.mods))
  const implicit = destination(cleanBase(ring), [{ family: 'PseudoElementalResistance', min: 58 }])
  assert(implicit.complete(ring.mods))
  assert(!implicit.complete(cleanBase(ring).mods))
})

import { prepareJob } from '../src/searchJob'
test('a purchased unrevealed prefix can finish at the Well without a second bone or an unconditional Omen', () => {
  const base = examples('30% increased Movement Speed\n+110 to maximum Life\nUnrevealed Prefix')
  const cfg = { ...deepSettings, depth: 1, reveal: 0.25 }
  const run = completeSearch(graph(bootGoal, cfg).explore(base, 20, { [echoes]: '3' }, 'chance', true))
  const rows = routePage(run, 20, 0, Number(run.count)).filter((x) => x.steps[0].name === 'Reveal')
  assert.equal(rows.length, 2)
  near(rows[0].chance!, 0.4375)
  near(rows[0].cost!, (20 + 0.75 * 3) / 0.4375)
  near(rows[1].chance!, 0.25)
  near(rows[1].cost!, 80)
  assert.deepEqual(rows[1].steps[0].supplies, [])
  assert(bootGoal.complete(rows[1].steps[0].mods))
  assert(
    !moves(
      examples('30% increased Movement Speed\n+110 to maximum Life\nUnrevealed Suffix'),
      bootGoal,
      cfg,
    ).some((e) => e.move.name === 'Reveal'),
  )
})

test('optional detours can sacrifice and recover a wanted stat while preserving a fracture', () => {
  const start = examples('30% increased Movement Speed (fractured)\n+110 to maximum Life')
  const cfg = { ...deepSettings, depth: 2, extras: 0, detours: true }
  assert(!moves(start, bootGoal, deepSettings).some((e) => e.move.name === 'Annulment'))
  const branch = moves(start, bootGoal, cfg).find((e) => e.move.name === 'Chaos spam')!
  assert(branch)
  assert.equal(branch.item.mods[0].origin?.toLowerCase(), 'fractured')
  assert.deepEqual(
    bootGoal.pending(branch.item.mods).map((t) => t.family),
    [life],
  )
  const into = completeSearch(graph(bootGoal, cfg).explore(branch.item, 1, {}, 'chance'))
  assert(into.count > 0n)
  assert(bootGoal.complete(report(into, 1)!.steps.at(-1)!.mods))
  const g = graph(bootGoal, cfg)
  const first = completeSearch(g.explore(start, 20, {}, 'chance'))
  assert(first.count > 0n)
  assert.equal(completeSearch(g.explore(start, 1, {}, 'steps')).count, first.count)
})

test('saved starts keep their own implicit rolls in the shared comparison', () => {
  const job = prepareJob({
    raw: ring.raw,
    others: [{ raw: ring.raw.replace('+25%', '+20%'), board: 3 }],
    wishes: [{ family: 'PseudoElementalResistance', min: 58 }],
    compare: true,
    fractured: false,
    config: deepSettings,
  })
  const other = job.starts.find((s) => s.board === 3)!
  assert(job.goal.complete(ring.mods))
  assert(!job.variations.get(other.key)!.complete(other.item.mods))
})

test('a last-step shortcut and a previously explored state give the same one-step finishes', () => {
  const start = examples('30% increased Movement Speed\n+110 to maximum Life\n+33% to Cold Resistance')
  const cfg = { ...deepSettings, depth: 1, reveal: 0.3 }
  const finals = moves(start, bootGoal, cfg).filter((e) => e.terminal || bootGoal.complete(e.item.mods))
  const search = completeSearch(graph(bootGoal, cfg).explore(start, 1, pricesForSearch, 'cost', true))
  assert.equal(search.count, BigInt(finals.length))
  const row = routePage(search, 1, 0, finals.length)
  assert(row.length > 12)
  assert(row.every((r) => bootGoal.complete(r.steps[0].mods)))
})
