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
  for (const { code } of essences) assert(currencyArt(code), code)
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
test('snapshot indices are valid and all weights positive', () => {
  assert.equal(Object.keys(pools).length, 51)
  for (const ids of Object.values(pools)) assert(ids.every((i) => tiers[i].weight > 0))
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
    const { inputs, attempts, misses } = report
    near(attempts, 1 / row.success)
    near(misses, attempts - 1)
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
  assert.equal(free.recovered, 0)
  assert.equal(free.netCost, 4)
  assert.equal(free.profit, 76)
  assert.equal(free.batchOdds.hit, 1)
  const noSale = breakdown(chain, { ...costs, [chain.saleKey]: '' })
  assert(noSale.netCost! > 0)
  assert.equal(noSale.profit, null)
  const gap = breakdown(chain, { ...costs, [chain.materials[1].code]: '' })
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
      pair(DIV, 1, 'OmenOnRegalSuffix', 10),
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
  near(+s.prices.OmenOnRegalSuffix, 31.7)
  assert.equal(s.via.OmenOnRegalSuffix, DIV)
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
test('coronation and exaltation constrain the paid roll, excluding other slots and charging at reach', () => {
  const base = parseItem(resistanceBoots.raw)
  const goal = targets(base).find((t) => t.family === 'AnyT1Resistance')!
  const direct = routes(base, goal, goal.min, false, true, false, undefined, true).rows
  const plain = direct[0]
  const paired = direct.find((r) => r.materials[0].code === 'OmenOnRegalSuffix')!
  assert(paired.success > plain.success)
  assert(paired.steps[0].method.rolls.every((r) => r.tier.side === 'Suffix'))
  assert.equal(
    weightTotals(paired.steps[0].method).qualifying,
    weightTotals(plain.steps[0].method).qualifying,
  )
  assert.equal(breakdown(paired, costs).profit, null)
  const first = targets(base)[0]
  const chain = routes(base, first, 100, false, true, false, goal.family, true).rows.find((r) =>
    r.steps.every((s) => s.method.omen),
  )!
  const q: PriceMap = { base: '10', [chain.saleKey]: '500' }
  for (const m of chain.materials) q[m.code] = '2'
  assert.deepEqual(
    chain.materials.map((m) => m.code).filter((c) => c.startsWith('Omen')),
    ['OmenOnRegalPrefix', 'OmenOnExaltAddSuffixes'],
  )
  const data = breakdown(chain, q)
  near(data.inputs[3].quantity, chain.steps[0].method.success / chain.success)
  near(data.inputs[3].quantity, data.inputs[4].quantity)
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
  assert(!specialCrafts({ ...boots, flags: ['Corrupted'] }).length)
  const ringActions = specialCrafts(ring)
  assert.equal(ringActions.find((a) => a.kind === 'Bloodmark')!.materials[0].label, 'Bloodvial of Rithva')
  const abyss = ringActions.find((a) => a.kind === 'Desecration')!
  assert.deepEqual(
    abyss.materials.map((m) => m.label),
    ['Preserved Collarbone', 'Ancient Collarbone'],
  )
  const suffix = specialResults(ring, abyss, abyss.materials[1].code, undefined, 'OmenOnAbyssAddSuffixes')
  assert(suffix.length > 0 && suffix.every((m) => m.side === 'Suffix' && (m.tier?.level ?? 40) >= 40))
  assert(!suffix.some((m) => m.tier?.family === 'ColdResistance'))
  const vaal = ringActions.find((a) => a.kind === 'Corruption')!
  const enchant = specialResults(ring, vaal, vaal.materials[0].code)[0]
  const corrupted = previewSpecial(ring, vaal.kind, undefined, enchant)
  assert(corrupted.mods.some((m) => m.origin === 'Corrupted' && m.side === 'Enchant'))
  assert(corrupted.flags.includes('Corrupted'))
  assert.equal(specialCost([...vaal.materials, ...vaal.omens], { CurrencyCorrupt: '2' }), null)
  assert.equal(
    specialCost([...vaal.materials, ...vaal.omens], {
      CurrencyCorrupt: '2',
      OmenOnVaalRemoveDoNothingOutcome: '7',
    }),
    9,
  )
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
    assert.equal(rows.length, 42)
    assert.equal(new Set(rows.map((r) => r.id)).size, 42)
    assert.equal(rows.filter((r) => r.materials.length === 4).length, 9)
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
