import assert from 'node:assert/strict'
import test from 'node:test'
import { samples } from '../src/samples'
import { parseItem, type Tier } from '../src/item'
import { cutoff, eligible, price, rollFraction, simulate, strategies, targets, value } from '../src/engine'
import { exchange, tradeLink, EX, DIV, CHAOS, normalized, inEx, rate } from '../src/market'
import { economics, fresh, routes, withExamples, resultLine } from '../src/routes'
import pools from '../src/data/pools.json'
import tiers from '../src/data/tiers.json'
import { currencyArt, itemArt } from '../src/art'
import art from '../src/data/art.json'
import bases from '../src/data/bases.json'
import essences from '../src/data/essences.json'
import { existsSync } from 'node:fs'

const [boots, ring, gloves, plain] = samples.map((s) => parseItem(s.raw))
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
  assert.equal(resultLine(chain.steps[0]), '+110–119 to maximum Life')
  assert.equal(rows.filter((r) => r.steps.length === 1).length, options.length)
})

test('three-step profit charges each material only when reached and weights miss recovery', () => {
  const [a, b, c] = chain.steps.map((s) => s.method.success)
  const expectedCost = 4 + a * 3 + a * b * 7
  const p = a * b * c
  const { cost, ev } = economics(chain, costs)
  near(chain.success, p)
  near(cost!, expectedCost)
  near(ev!.profit, 2400 * p + 19 * (1 - p) - 20 - expectedCost)
  near(ev!.loss, 1 - p)
  // 25 covers the first miss (20 + 4), but not subsequent misses.
  near(economics(chain, { ...costs, miss: '25' }).ev!.loss, a - p)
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
  const url = new URL(tradeLink(boots, 'Standard', chain.rarity, first.target, first.min, extra))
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
  assert.deepEqual(weapon.baseStats, ['Attacks per Second: 1.2'])
  assert.equal(weapon.requires, 'Level 40, 80 Dex')
  assert.equal(weapon.baseRequires, false)
})
