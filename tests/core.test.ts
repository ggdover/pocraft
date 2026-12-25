import assert from 'node:assert/strict'
import test from 'node:test'
import { samples } from '../src/samples'
import { parseItem, type Tier } from '../src/item'
import { cutoff, eligible, price, rollFraction, simulate, strategies, targets, value } from '../src/engine'
import { exchange, tradeLink, EX, DIV, normalized } from '../src/market'
import pools from '../src/data/pools.json'
import tiers from '../src/data/tiers.json'

const [boots, ring, gloves, plain] = samples.map((s) => parseItem(s.raw))
const life = 'IncreasedLife'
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
test('guaranteed essence family still has value roll odds', () => {
  assert.equal(essence.label, 'Greater Essence of the Body')
  assert.equal(essence.success, 0.5)
  near(rollFraction(essence.fixed!, 119), 0.05)
  assert.equal(rollFraction(essence.fixed!, 120), 0)
  assert.equal(rollFraction(essence.fixed!, 100), 1)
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
  near(p.success, 0.5)
  assert(!p.rolls[0].next)
  const econ = price(p, { base: '1', win: '10', miss: '0', [p.code]: '1', [p.follow!.code]: '4' })
  near(econ.cost!, 4)
  near(econ.ev!.profit, 0)
  near(econ.ev!.loss, 0.5)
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
  near(value(0.05, 20, 1, 100, 18).profit, 1.1)
  near(value(0.1053, 20, 7, 100, 18).profit, -0.3654)
  near(value(0.05, 20, 1, 100, 18).bid, 21.1)
})
test('missing quotes stay unknown, zero recovery is valid, negative costs invalid', () => {
  const q = { base: '20', win: '80', miss: '0', [essence.code]: '4' }
  assert.equal(price(essence, { ...q, miss: '' }).ev, null)
  assert.equal(price(essence, { ...q, [essence.code]: '-1' }).ev, null)
  near(price(essence, q).ev!.profit, 16)
})
test('trade URL includes encoded league, existing modifier filters and target', () => {
  const url = new URL(tradeLink(boots, 'Test / &', 'Rare', targets(boots)[0], 110))
  assert.equal(url.host, 'www.pathofexile.com')
  assert(url.pathname.includes('Test%20%2F%20%26'))
  const query = JSON.parse(url.searchParams.get('q')!).query
  assert.equal(query.type, 'Vaal Greaves')
  assert.equal(query.filters.type_filters.filters.rarity.option, 'rare')
  assert.equal(query.stats[0].filters.length, 3)
  assert.equal(query.stats[0].filters[2].value.min, 110)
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
test('decimal thresholds work without floating point bias', () => {
  const t = { ...regal.rolls[0].tier, text: '(1.1-1.5) Life Regeneration per second' }
  near(rollFraction(t, 1.3), 0.6)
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
