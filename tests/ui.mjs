import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  chromiumSandbox: true,
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push('Expected an offline preview, requested ' + req.url())
  })
  page.on('pageerror', (err) => errors.push(err))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const edit = (name) => page.getByLabel(name, { exact: true })
  const select = (name) => page.getByRole('combobox', { name, exact: true })
  const click = (name) => button(name).click()
  const check = async (text) => {
    await page.getByText(text, { exact: true }).first().waitFor()
  }
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  const bases = page.locator('.base')
  const rows = page.locator('.choice')
  const escape = () => page.keyboard.press('Escape')
  const body = 'Greater Essence of the Body'
  const seasonal = 'Conquerors of Wraeclast'
  const changeMarket = async (view, league, status) => {
    const press = (name) => view.getByRole('button', { name, exact: true }).click()
    await press('Options')
    await view.getByRole('combobox', { name: 'Trade league', exact: true }).selectOption(league)
    if (status) await view.getByRole('combobox', { name: 'Trade type', exact: true }).selectOption(status)
    await press('Save settings')
    assert.equal(await view.locator('dialog').count(), 0)
  }
  const lastURL = async () => new URL(await page.evaluate(() => window.lastURL))
  const verifyLink = async (league, status) => {
    const u = await lastURL()
    assert.equal(u.pathname, '/trade2/search/poe2/' + encodeURIComponent(league))
    assert.equal(JSON.parse(u.searchParams.get('q')).query.status.option, status)
  }
  await check('Set prices')
  assert.equal(await page.locator('.profit').count(), 0)
  assert.doesNotMatch(await page.locator('body').innerText(), /Sample prices/i)
  await page.evaluate(() => {
    window.open = (url) => (window.lastURL = url)
  })
  await click('Trade base')
  await verifyLink(seasonal, 'securable')
  await page.locator('.tradeResult').first().click()
  await verifyLink(seasonal, 'securable')
  await click('Options')
  assert.equal(await select('Trade league').inputValue(), seasonal)
  assert.equal(await select('Trade type').inputValue(), 'securable')
  assert.equal(await select('Price source').count(), 0)
  await select('Trade type').selectOption('online')
  await escape()
  await click('Trade base 2')
  await verifyLink(seasonal, 'securable')
  await click('Currency Exchange')
  await check('No prices loaded')
  await click('Exchange settings')
  await select('Trade league').selectOption('Standard')
  await select('Trade type').selectOption('online')
  const prefix = 'Metadata/Items/Currency/Currency'
  const nextHour = Math.floor(Date.now() / 3600000) * 3600
  const fixture = (prices) => ({
    next_change_id: nextHour - 3600,
    markets: Object.entries(prices).map(([code, n]) => ({
      league: 'Standard',
      volume_traded: {
        [prefix + 'AddModToRare']: Math.round(10 * n),
        ['Metadata/Items/Currency/' + code]: 10,
      },
    })),
  })
  const rates = fixture({
    CurrencyRerollRare: 5,
    CurrencyModValues: 100,
    CurrencyGreaterEssenceLife: 4,
    CurrencyAddModToRare2: 3,
    CurrencyAddModToRare3: 7,
    CurrencyUpgradeMagicToRare: 0.3,
    CurrencyUpgradeMagicToRare2: 1.2,
    CurrencyUpgradeMagicToRare3: 5,
    OmenOnRegalPrefix: 6,
    ConquerorsReforgeEzomyte: 9,
    AbyssalBenchTicketArmour: 5,
    CurrencyCorrupt: 3,
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'quotes.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rates)),
  })
  await page.getByText(/Ready to import/).waitFor()
  await click('Save settings')
  await page.locator('.exchangeTable').getByText('Divine Orb', { exact: true }).waitFor()
  await edit('Search currencies').fill('regal orb')
  assert.equal(await page.locator('.exchangeTable tbody tr').count(), 3)
  await edit('Search currencies').fill('divine')
  assert.deepEqual(await page.locator('.exchangeTable tbody td').allTextContents(), [
    'Divine Orb',
    '100',
    '20',
    '1',
    '10',
  ])
  await page.evaluate(() => {
    window.open = (url) => (window.lastURL = url)
  })
  await page.locator('dialog').getByRole('button', { name: 'PoE2 Scout' }).click()
  assert.match(await page.evaluate(() => window.lastURL), /^https:\/\/poe2scout\.com\//)
  await page.locator('dialog').getByRole('button', { name: 'poe.ninja' }).click()
  assert.match(
    await page.evaluate(() => window.lastURL),
    /^https:\/\/poe\.ninja\/poe2\/economy\/standard\/currency$/,
  )
  await escape()
  // Primary verification links go straight to the reference without opening a dialog.
  await click('poe.ninja')
  assert.equal((await lastURL()).pathname, '/poe2/economy/standard/currency')
  await click('PoE2 Scout')
  assert.equal((await lastURL()).pathname, '/poe2/standard/economy/currencies/currency')
  await click('PoE2DB weights')
  assert.equal((await lastURL()).href, 'https://poe2db.tw/us/Boots_str#ModifiersCalc')
  await click('Trade base')
  await verifyLink('Standard', 'online')
  const baseSearch = JSON.parse((await lastURL()).searchParams.get('q')).query
  assert.equal(baseSearch.type, 'Vaal Greaves')
  assert.deepEqual(
    baseSearch.stats[0].filters.map((f) => f.value.min),
    [30, 34],
  )
  const grouped = page.locator('.craft').filter({ hasText: 'Any T1 resistance' }).first()
  await grouped.locator('.tradeResult').click()
  await verifyLink('Standard', 'online')
  const saleSearch = JSON.parse((await lastURL()).searchParams.get('q')).query
  assert.equal(saleSearch.filters.type_filters.filters.rarity.option, 'rare')
  assert.equal(saleSearch.stats[1].type, 'count')
  assert.deepEqual(
    saleSearch.stats[1].filters.map((f) => f.value.min),
    [41, 41, 24],
  )
  assert.equal(await page.locator('dialog').count(), 0)
  assert.match(await grouped.locator('.averageGlance').innerText(), /Materials/)
  // Each base and each result has a price field and a direct, user-opened search.
  assert.equal(await page.locator('.baseCard .priceStrip input').count(), await bases.count())
  assert.equal(await page.locator('.saleStrip input').count(), await rows.count())
  await click('Trade base 2')
  await verifyLink('Standard', 'online')
  assert.equal(JSON.parse((await lastURL()).searchParams.get('q')).query.type, 'Ruby Ring')
  assert.equal(await bases.first().getAttribute('aria-pressed'), 'true')
  await edit('Base cost 2').fill('0.5d')
  await edit('Base cost 2').press('Enter')
  assert.equal(await edit('Base cost 2 unit').inputValue(), 'div')
  assert.equal(await edit('Base cost').inputValue(), '')
  await edit('Base cost').fill('17e')
  await edit('Base cost').press('Enter')
  assert.equal(await edit('Base cost').inputValue(), '17')
  assert.equal(await edit('Base cost unit').inputValue(), 'ex')
  const ask = grouped.locator('.saleStrip input')
  await ask.fill('51.5c')
  await ask.press('Enter')
  assert.equal(await ask.inputValue(), '51.5')
  assert.equal(await grouped.locator('.saleStrip select').inputValue(), 'chaos')
  assert.equal(await grouped.locator('.profit').innerText(), '−276.37 ex')
  await ask.fill('9d')
  await ask.press('Tab')
  assert.equal(await grouped.locator('.profit').innerText(), '+366.13 ex')
  assert.match(await grouped.locator('.saleConversion').innerText(), /900 ex/)
  await ask.fill('bad')
  assert.equal(await ask.getAttribute('aria-invalid'), 'true')
  assert.equal(await grouped.locator('.profit').count(), 0)
  await ask.fill('9d')
  await ask.press('Enter')
  await changeMarket(page, 'Hardcore')
  assert.equal(await ask.inputValue(), '')
  await changeMarket(page, 'Standard')
  assert.equal(await ask.inputValue(), '9')
  assert.equal(await grouped.locator('.profit').innerText(), '+366.13 ex')
  await edit('Base cost').fill('20')
  assert.match(await grouped.locator('.averageGlance').innerText(), /600.6 ex/)
  await grouped.locator('.oddsGlance').click()
  assert.match(await page.locator('.floorComparison').innerText(), /2.48%/)
  assert.match(await page.locator('.floorComparison').innerText(), /4.5%/)
  await page.getByRole('checkbox', { name: 'Show all eligible tiers' }).check()
  assert.equal(await page.locator('dialog .odds tbody tr').count(), 61)
  await page.locator('dialog .routeOdds button').first().click()
  assert.match(await page.locator('dialog').innerText(), /guarantees/)
  await escape()
  await click('Compare costs')
  assert.equal(await rows.count(), 4)
  assert.equal(await rows.first().getAttribute('aria-label'), body)
  await select('Additional suffix').selectOption('AnyT1Resistance')
  assert.equal(await rows.count(), 12)
  await page.getByRole('checkbox', { name: 'Omens' }).check()
  assert.equal(await rows.count(), 42)
  await page.getByRole('checkbox', { name: 'Omens' }).uncheck()
  await select('Additional suffix').selectOption('')
  await click('‹ All crafts')
  await changeMarket(page, 'Hardcore')
  assert.equal(await edit('Base cost').inputValue(), '')
  await changeMarket(page, 'Standard')
  assert.equal(await edit('Base cost').inputValue(), '20')
  // Supply equipment quotes only in this isolated test board.
  await page.evaluate(() => {
    const board = JSON.parse(localStorage.bases)
    board.bases[0].amounts = {
      base: '20',
      win: '80',
      miss: '19',
      'sale_Rare_IncreasedLife-100_ColdResistance-36': '420',
      'sale_Rare_IncreasedLife-100_ColdResistance-36_LightningResistance-36': '2400',
      'sale_Rare_IncreasedLife-100_AnyT1Resistance-24': '420',
    }
    board.bases[2].amounts = {
      base: '4',
      win: '80',
      miss: '19',
      'sale_Rare_IncreasedLife-100_ColdResistance-31': '420',
    }
    localStorage.bases = JSON.stringify(board)
  })
  await page.reload()
  await check('+56 ex')
  await page.evaluate(() => {
    window.open = (url) => (window.lastURL = url)
  })
  await click('Craft options')
  await click('Special crafts')
  assert.equal(await select('Material').locator('option:checked').textContent(), 'Bloodvial of Eldra')
  assert.match(await page.locator('.specialGrid').innerText(), /29 ex/)
  await select('Craft').selectOption({ label: 'Corruption' })
  assert.equal(await page.locator('dialog .itemFlags').innerText(), 'Corrupted')
  await click('Trade special outcome')
  await verifyLink('Standard', 'online')
  const specialSearch = JSON.parse((await lastURL()).searchParams.get('q')).query
  assert.equal(specialSearch.filters.misc_filters.filters.corrupted.option, 'true')
  assert.equal(specialSearch.filters.misc_filters.filters.ilvl, undefined)
  await page.locator('dialog summary').click()
  await edit('Your success chance').fill('10')
  await edit('Finished item sale').fill('2.5d')
  assert.match(await page.locator('dialog .summary').innerText(), /20 ex/)
  await check('230 ex')
  await escape()
  await click(body)
  await page.locator('dialog').getByRole('button', { name: 'Special crafts' }).click()
  assert.equal(await select('Craft').inputValue(), '0')
  await select('Omen').selectOption('OmenOnAbyssAddSuffixes')
  assert.equal(
    await page
      .locator('.specialGrid .added .modTier')
      .textContent()
      .then((x) => x[0]),
    'S',
  )
  await escape()
  await escape()
  await click('Craft options')
  const omens = page.getByRole('checkbox', { name: /Compare prefix/ })
  await omens.check()
  await click('Done')
  const paired = page.locator('.craft').filter({ has: button('Omen of Sinistral Coronation → Regal Orb') })
  await paired.locator('.costToggle').click()
  assert.equal(await paired.locator('tbody tr').count(), 3)
  assert.match(await paired.innerText(), /6 ex/)
  await click('Craft options')
  await omens.uncheck()
  await click('Done')
  await check('+56 ex')
  const boots = bases.first()
  assert.equal(await boots.locator('.itemTitle').textContent(), "Cheetah's Vaal Greaves of the Volcano")
  assert.match(await boots.locator('.propertyList').textContent(), /Armour: 268/)
  assert.match(await boots.locator('.requires').textContent(), /Level 75, 101 Str/)
  assert.equal(await boots.locator('.itemLevel').innerText(), 'Item Level: 82')
  assert.equal(await boots.locator('.identityLine').innerText(), 'Boots')
  assert.deepEqual(await boots.locator('.modTier').allTextContents(), ['P2', 'S3'])
  assert.deepEqual(await boots.locator('.tierLabel').allTextContents(), ['T2', 'T3'])
  assert.equal(await boots.locator('.rollRange').textContent(), '(31–35)')
  assert.equal(await boots.locator('.rollRange').isVisible(), false)
  await boots.locator('.modLine').last().hover()
  assert.equal(await boots.locator('.rollRange').isVisible(), true)
  await page.mouse.move(0, 0)
  assert.equal(await boots.locator('.rollRange').isVisible(), false)
  assert.equal(await boots.locator('.modText').last().innerText(), '+34% to Fire Resistance')
  const ring = bases.nth(1)
  assert.equal(await ring.locator('.itemTitle.double.Rare span').textContent(), 'Ruby Ring')
  assert.equal(await ring.locator('.identityLine').innerText(), 'Ring')
  assert.equal(await ring.locator('.affixGroup[aria-label=Implicit]').innerText(), '+25% to Fire Resistance')
  assert.equal(await ring.locator('.affixGroup[aria-label=Implicit] .tierLabel').count(), 0)
  assert.match(await ring.locator('.affixGroup').first().textContent(), /\+25\(20–30\)% to Fire Resistance/)
  assert.deepEqual(await ring.locator('.modTier').allTextContents(), ['P5', 'S3', 'S2'])
  assert.equal(await bases.nth(2).locator('.listingNote').count(), 0)
  assert.equal(await bases.last().locator('.explicitLine').count(), 0)
  const files = ['headers', 'poe2'].flatMap((dir) =>
    readdirSync('dist/' + dir, { recursive: true })
      .map((f) => dir + '/' + f.replaceAll('\\', '/'))
      .filter((f) => /\.(webp|png)$/.test(f)),
  )
  const broken = await page.evaluate(async (files) => {
    const errors = []
    for (let i = 0; i < files.length; i += 20) {
      await Promise.all(
        files.slice(i, i + 20).map(async (path) => {
          const img = new Image()
          img.src = path
          try {
            await img.decode()
          } catch {
            errors.push(path)
          }
        }),
      )
    }
    return errors
  }, files)
  assert.deepEqual(broken, [])
  console.log('Decoded ' + files.length + ' offline inventory and UI images')
  assert.equal(
    await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].filter((font) => font.family.includes('Fontin') && font.status === 'loaded')
        .length
    }),
    3,
  )
  assert.equal(
    await rows
      .first()
      .locator('.itemTitle')
      .evaluate((el) => getComputedStyle(el).color),
    'rgb(235, 210, 146)',
  )
  assert.match(await rows.first().locator('.itemArt img').getAttribute('src'), /BootsStr05.webp/)
  const card = rows.first().locator('.inventoryDetails')
  assert.equal(await card.locator('.itemTitle.double.Rare span').textContent(), 'Vaal Greaves')
  for (const selector of ['.itemLevel', '.propertyList', '.requires', '.explicitLine:not(.added)']) {
    assert.deepEqual(
      await card.locator(selector).allTextContents(),
      await boots.locator(selector).allTextContents(),
    )
  }
  assert.deepEqual(await card.locator('.modTier').allTextContents(), ['P2', 'P3', 'S3', 'S2'])
  assert.deepEqual(await card.locator('.tierLabel').allTextContents(), ['T2', 'T3', 'T3', 'T2'])
  const highlighted = await card.locator('.explicitLine').evaluateAll((lines) =>
    lines.map((line) => {
      const text = line.querySelector('.modText')
      const tier = line.querySelector('.tierLabel')
      const color = getComputedStyle(text).color
      return {
        teal: color === getComputedStyle(document.querySelector('.newLegend')).color,
        shaded: getComputedStyle(line).backgroundImage !== 'none',
        tierMatches: getComputedStyle(tier).color === color,
        onRight: tier.getBoundingClientRect().left > text.getBoundingClientRect().right,
      }
    }),
  )
  assert.deepEqual(
    highlighted,
    [false, true, false, true].map((added) => ({
      teal: added,
      shaded: added,
      tierMatches: added,
      onRight: true,
    })),
  )
  assert.match(await card.locator('.added').first().textContent(), /\+100\(100–119\) to maximum Life/)
  assert.match(await card.locator('.added').last().textContent(), /\+36\(36–40\)% to Cold Resistance/)
  const last = rows.nth(1).locator('.token').last()
  await last.hover()
  await page.getByRole('tooltip').filter({ hasText: 'Perfect Exalted Orb' }).waitFor()
  await page.mouse.move(0, 0)
  await page.getByRole('tooltip').waitFor({ state: 'hidden' })
  await bases.nth(1).locator('.mini').hover()
  await page.getByRole('tooltip').locator('.itemTitle.double.Rare').filter({ hasText: 'Dusk Coil' }).waitFor()
  await rows.nth(1).locator('.itemArt').hover()
  const preview = page.getByRole('tooltip')
  assert.match(await preview.innerText(), /34\(31–35\)% to Fire Resistance/)
  assert.match(await preview.innerText(), /Sockets: S S/)
  assert.equal(await preview.locator('.added').count(), 3)
  assert.deepEqual(await preview.locator('.added .tierLabel').allTextContents(), ['T3', 'T2', 'T2'])
  await page.mouse.move(0, 0)
  assert.equal(await bases.count(), 4)
  assert.equal(await rows.count(), 8)
  assert.equal(await rows.nth(1).locator('.steps .token').count(), 3)
  assert.equal(await rows.nth(1).locator('.steps .arrow').count(), 2)
  assert.equal(await rows.nth(1).locator('.result .added').count(), 3)
  assert((await rows.locator('.profit.negative').count()) > 0)
  const crafts = page.locator('.craft')
  const report = page.getByRole('region', { name: 'Cost breakdown' })
  const toggle = crafts.first().locator('.costToggle')
  const effort = crafts.first().locator('.attemptsGlance b')
  assert.equal(await effort.textContent(), '45.28')
  assert.equal(await report.count(), 0)
  // The average spend and single-sale profit use long-run quantities, even
  // when the user changes the number of bases in the probability example.
  await bases.nth(2).click()
  const compact = crafts.first().locator('.averageGlance')
  const help = page.locator('.metricTip')
  const compactInfo = compact.getByRole('button')
  assert.equal(await compact.locator('b').textContent(), '549.9 ex')
  assert.equal(await effort.textContent(), '61.1')
  await compactInfo.hover()
  await help.waitFor()
  assert.match(await help.innerText(), /61.1 tries on average/)
  await page.mouse.move(0, 0)
  await help.waitFor({ state: 'hidden' })
  await compactInfo.click()
  await page.mouse.move(0, 0)
  assert.equal(await compactInfo.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('dialog').count(), 0)
  await escape()
  await help.waitFor({ state: 'hidden' })
  await toggle.click()
  const avg = report.locator('.averageMetric strong')
  const chance = report.locator('.trialLine strong')
  const tries = report.getByRole('spinbutton', { name: 'Number of attempts' })
  const explainChance = report.getByRole('button', { name: 'Explain chance of at least one success' })
  const explainCost = report.getByRole('button', { name: 'Explain average crafting cost' })
  assert.equal(await avg.textContent(), '549.9 ex')
  assert.equal(await tries.inputValue(), '62')
  assert.equal(await chance.textContent(), '64.05%')
  assert.match(await report.innerText(), /35.95% chance of no hits/)
  await explainCost.focus()
  await help.waitFor()
  await page.keyboard.press('Enter')
  assert.equal(await explainCost.getAttribute('aria-pressed'), 'true')
  assert.match(await help.innerText(), /244.4 ex in bases/)
  await explainChance.click()
  await page.mouse.move(0, 0)
  await page.waitForTimeout(170)
  assert.equal(await help.count(), 1)
  assert.equal(await explainChance.getAttribute('aria-pressed'), 'true')
  assert.match(await help.innerText(), /Give 100 players 62 bases each/)
  await tries.fill('20')
  assert.equal(await effort.textContent(), '61.1')
  assert.equal(await chance.textContent(), '28.11%')
  assert.match(await help.innerText(), /Give 100 players 20 bases each/)
  assert.equal(await avg.textContent(), '549.9 ex')
  assert.equal(await report.locator('.costEquation strong').textContent(), '−129.9 ex')
  await click('Reset to average attempts')
  assert.equal(await chance.textContent(), '64.05%')
  await explainChance.click()
  await help.waitFor({ state: 'hidden' })
  await tries.fill('0')
  assert.equal(await chance.textContent(), '—')
  assert.equal(await tries.getAttribute('aria-invalid'), 'true')
  await tries.fill('1')
  assert.equal(await chance.textContent(), '1.64%')
  await tries.fill('5000')
  assert.equal(await chance.textContent(), '>99.99%')
  await click('Reset to average attempts')
  await explainCost.click()
  await report.locator('.costEquation strong').click()
  await help.waitFor({ state: 'hidden' })
  await toggle.click()
  await boots.click()
  const guaranteed = crafts.filter({ has: button(body) })
  assert.equal(await guaranteed.locator('.attemptsGlance b').textContent(), '1')
  await guaranteed.locator('.costToggle').click()
  assert.equal(await chance.textContent(), '100%')
  assert.equal(await avg.textContent(), '24 ex')
  assert.equal(await tries.inputValue(), '1')
  await explainChance.hover()
  assert.match(await help.innerText(), /craft is guaranteed/)
  await escape()
  await guaranteed.locator('.costToggle').click()
  await toggle.focus()
  await page.keyboard.press('Enter')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  assert.equal(await page.locator('dialog').count(), 0)
  assert.equal(await report.locator('.costEquation strong').textContent(), '−711.88 ex')
  assert.deepEqual(await report.locator('tbody td:nth-child(3)').allTextContents(), [
    '45.28',
    '45.28',
    '45.28',
  ])
  assert.match(await report.innerText(), /Guaranteed/i)
  assert.match(await report.innerText(), /2,000 \/ 90,550 weight/i)
  await click('Inspect odds for Exalted Orb')
  await page.getByText('Why these odds?', { exact: true }).waitFor()
  await escape()
  await edit('Profit currency').selectOption('chaos')
  assert.equal(await effort.textContent(), '45.28')
  await check('+11.2 chaos')
  assert.equal(await avg.textContent(), '226.38 chaos')
  assert.equal(await report.locator('.costEquation strong').textContent(), '−142.38 chaos')
  await toggle.click()
  assert.equal(await report.count(), 0)
  assert.match(await rows.first().locator('.profit img').getAttribute('src'), /CurrencyRerollRare.webp/)
  await edit('Profit currency').selectOption('div')
  await check('+0.56 div')
  assert.match(await rows.first().locator('.profit img').getAttribute('src'), /CurrencyModValues.webp/)
  await edit('Profit currency').selectOption('ex')
  await click('Craft options')
  assert.equal(await select('Minimum tier').inputValue(), '100')
  await check('All rolls qualify')
  await select('Sort by').selectOption({ label: 'Total profit' })
  await click('Done')
  const profits = await rows
    .locator('.profit')
    .evaluateAll((nodes) =>
      nodes.map((el) => parseFloat(el.textContent.replace('−', '-').replaceAll(',', ''))),
    )
  assert.deepEqual(
    profits,
    [...profits].sort((a, b) => b - a),
  )
  await click('Craft options')
  await select('Sort by').selectOption({ label: 'Crafting steps' })
  await click('Done')
  const resistance = crafts.filter({ hasText: 'Any T1 resistance' }).first()
  await resistance.locator('.costToggle').click()
  assert.deepEqual(await report.locator('tbody td:nth-child(3)').allTextContents(), [
    '22.24',
    '22.24',
    '22.24',
  ])
  await check('Guaranteed')
  await check('2,250 / 50,050 weight')
  await click('Inspect odds for Greater Exalted Orb')
  assert.deepEqual(await page.locator('dialog .odds tbody td:first-child').allTextContents(), [
    'Cold T1',
    'Lightning T1',
    'Chaos T1',
  ])
  await escape()
  await click('Edit prices')
  await edit('Successful craft price').fill('80')
  await click('Done')
  assert.equal(await report.locator('.costEquation strong').textContent(), '−520.6 ex')
  assert.equal(await resistance.locator('.profit').innerText(), '−520.6 ex')
  await click('Edit prices')
  await edit('Successful craft price').fill('420')
  await click('Done')
  assert.equal(await report.locator('.costEquation strong').textContent(), '−180.6 ex')
  await click('Edit prices')
  const recovery = page.getByRole('checkbox', { name: /Include failed item sales/ })
  await recovery.check()
  await click('Done')
  assert.equal(await report.locator('.costEquation strong').textContent(), '+223.04 ex')
  await click('Edit prices')
  await recovery.uncheck()
  await click('Done')
  assert.equal(await resistance.locator('.profit').innerText(), '−180.6 ex')
  await click('Hide costs')
  await click('Craft options')
  await click('Prices')
  await edit('Starting item price unit').selectOption('div')
  await edit('Starting item price').fill('0.2')
  assert.equal(await edit('Exalted per Divine').count(), 0)
  await click('Done')
  await check('+56 ex')
  await click(body)
  const detail = page.locator('.finishedItem .inventoryDetails')
  const single = button(body).locator('.result .inventoryDetails')
  const original = await detail.textContent()
  assert.equal(original, await single.textContent())
  await click('Roll another success')
  const rerolled = await detail.textContent()
  assert.notEqual(rerolled, original)
  assert.equal(rerolled, await single.textContent())
  assert.equal(await button(body).locator('.profit').innerText(), '+56 ex')
  assert.equal(await boots.locator('.explicitLine').count(), 2)
  await click('Why these odds? Step 1')
  await click('Simulate 100,000')
  await page.getByText(/hits ·/).waitFor()
  await escape()
  await click('Search finished item')
  await check('Search successful crafts')
  await page.evaluate(() => {
    window.open = (url) => (window.lastURL = url)
  })
  await click('Open PoE 2 trade')
  await verifyLink('Standard', 'online')
  await click('Search finished item')
  const tradePreview = page.locator('dialog[open] .outcome').last()
  assert.match(await tradePreview.innerText(), /Maximum life · T3 ≥ 100/)
  assert.match(await tradePreview.innerText(), /\+31% to Fire Resistance/)
  await escape()
  await escape()
  await click('Craft options')
  await select('First modifier').selectOption('LightningResistance')
  await select('Minimum tier').selectOption('36')
  await click('Done')
  await click('Regal Orb')
  await click('Search finished item')
  assert.match(await tradePreview.innerText(), /Lightning resistance · T2 ≥ 36/)
  await escape()
  await escape()
  await click('Craft options')
  await select('First modifier').selectOption('IncreasedLife')
  await page.getByRole('checkbox', { name: /Retry on a miss/ }).check()
  await click('Done')
  await check('Retry if eligible')
  const retry = rows.filter({ hasText: 'Hit on retry' }).first()
  assert.equal(await retry.locator('.added').count(), 2)
  await crafts.filter({ hasText: 'Hit on retry' }).first().locator('.costToggle').click()
  await check('On eligible misses')
  assert.equal(await report.locator('tbody tr').count(), 3)
  await click('Hide costs')
  await click('Craft options')
  await page.getByRole('checkbox', { name: /Retry on a miss/ }).uncheck()
  await click('Done')
  await click(body)
  assert.equal(await edit(body + ' cost').count(), 0)
  await edit('Successful craft price').fill('11.5')
  await check('−12.5 ex')
  await click('Save plan')
  await check('Plan saved locally')
  await page.reload()
  await check('−12.5 ex')
  await click('Options')
  await click('Saved plans')
  await click('Open')
  assert.equal(await edit('Successful craft price').inputValue(), '11.5')
  assert.equal(await detail.textContent(), rerolled)
  await escape()
  assert.equal(await bases.count(), 5)
  await click('Base details')
  await click('Remove base')
  await click('Remove')
  assert.equal(await bases.count(), 4)
  for (const name of ['Ruby Ring', 'Gold Ring', 'Ironmail Gauntlets']) {
    await bases.filter({ hasText: name }).click()
    await rows.first().filter({ hasText: name }).waitFor()
    assert.equal(await rows.locator('.listingNote').count(), 0)
    assert((await rows.count()) >= 3)
    if (name === 'Ruby Ring') {
      assert.equal(
        await card.locator('.itemTitle').textContent(),
        await ring.locator('.itemTitle').textContent(),
      )
      assert.equal(
        await card.locator('.affixGroup').first().textContent(),
        await ring.locator('.affixGroup').first().textContent(),
      )
      assert.equal(await card.locator('.explicitLine:not(.added)').count(), 3)
    }
  }
  await click(/Add base/)
  await edit('Item text').fill('bad item')
  await click('Add to list')
  await page.getByRole('alert').waitFor()
  await escape()
  await page.evaluate(() => {
    window.pocraft = async (op) => {
      if (op !== 'paste') throw new Error('Unexpected request')
      return 'Clipboard test'
    }
  })
  await page.keyboard.press('Control+v')
  assert.equal(await edit('Item text').inputValue(), 'Clipboard test')
  await escape()
  await page.evaluate(() => delete window.pocraft)
  const raw =
    'Item Class: Boots\nRarity: Magic\nVaal Greaves of the Volcano\n--------\n+32% to Fire Resistance'
  await page.evaluate((raw) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', raw)
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData }))
  }, raw)
  assert.equal(await edit('Item text').inputValue(), raw)
  await page.getByPlaceholder('Enter the actual level to calculate odds').fill('78')
  await click('Add to list')
  assert.equal(await bases.count(), 5)
  await check('Set prices')
  assert(Number(await effort.textContent()) > 0)
  await toggle.click()
  assert.equal(await report.locator('.costEquation strong').textContent(), '—')
  await check('Check equipment prices and Currency Exchange.')
  assert.equal(await avg.textContent(), '—')
  assert.notEqual(await chance.textContent(), '—')
  await toggle.click()
  await click(body)
  assert.equal(await edit('Starting item price').inputValue(), '')
  await edit('Starting item price unit').selectOption('chaos')
  await edit('Starting item price').fill('4')
  await edit('Successful craft price').fill('80')
  assert.equal(await edit(body + ' cost').count(), 0)
  await escape()
  await check('+56 ex')
  await page.reload()
  await check('+56 ex')
  assert.equal(await bases.count(), 5)
  assert.match(await bases.first().locator('.modLine').textContent(), /\+32\(31–35\)% to Fire Resistance/)
  assert.equal(await bases.first().locator('.modTier').textContent(), 'S3')
  assert.equal(await bases.first().locator('.propertyList .baseReference').textContent(), 'Armour: 268')
  await click('Options')
  await page.locator('dialog .disclosure').click()
  const response = {
    next_change_id: nextHour,
    markets: [
      {
        league: 'Standard',
        volume_traded: { [prefix + 'AddModToRare']: 5, [prefix + 'RerollRare']: 1 },
      },
      {
        league: 'Standard',
        volume_traded: { [prefix + 'AddModToRare']: 3, [prefix + 'GreaterEssenceLife']: 2 },
      },
    ],
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'quotes.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(response)),
  })
  await page.getByText(/Ready to import/).waitFor()
  await click('Save settings')
  await escape()
  await check('+58.5 ex')
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.bases).bases[0].amounts.CurrencyGreaterEssenceLife),
    undefined,
  )
  await bases.filter({ hasText: 'Gold Ring' }).click()
  await changeMarket(page, 'Hardcore')
  await click('Craft options')
  await click('Prices')
  assert.equal(await edit('Starting item price').inputValue(), '')
  await click('Done')
  await bases.first().click()
  assert.equal(await edit('Base cost').inputValue(), '')
  await changeMarket(page, 'Standard')
  await check('+58.5 ex')
  await click('Options')
  await click('Saved plans')
  await click('Delete saved plan')
  await click('Delete plan')
  await page.getByText(/No saved plans yet/).waitFor()
  await escape()
  await page.setViewportSize({ width: 900, height: 700 })
  await toggle.click()
  await explainChance.click()
  const rect = await help.boundingBox()
  assert(rect && rect.x >= 0 && rect.x + rect.width <= 900 && rect.y >= 0 && rect.y + rect.height <= 700)
  await explainChance.click()
  await help.waitFor({ state: 'hidden' })
  assert(await report.locator('.scroll').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(await report.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 900))
  assert(await rows.evaluateAll((items) => items.every((row) => row.scrollWidth <= row.clientWidth)))
  assert(
    await bases.evaluateAll((items) =>
      items.every((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight),
    ),
  )
  // Standard result shown in the trade reference linked in DATA_SOURCES.md.
  await click(/Add base/)
  await edit('Item text').fill(readFileSync('tests/fixtures/trade-boots.txt', 'utf8'))
  await click('Add to list')
  await click('Base details')
  await page.mouse.move(0, 0)
  const listing = page.locator('dialog[open] .inventoryDetails')
  assert.equal(await listing.locator('.itemTitle').innerText(), 'Corpse Stride\nApostle Leggings')
  assert.equal(await listing.locator('.propertyList').innerText(), 'Boots\nArmour: 265\nEnergy Shield: 73')
  assert.equal(
    await listing.locator('.requirements').innerText(),
    'Item Level: 80\nRequires: Level 70, 51 Str, 51 Int',
  )
  assert.deepEqual(await listing.locator('.augmented').allTextContents(), ['265', '73'])
  assert.deepEqual(await listing.locator('.modTier').allTextContents(), ['P3', 'P1', 'P1', 'S4', 'S6', 'S2'])
  assert.equal(await listing.locator('.listingNote').innerText(), '~price 20 exalted')
  assert.equal(await listing.locator('.modText').last().innerText(), '+37% to Lightning Resistance')
  await listing.locator('.modLine').last().hover()
  assert.equal(await listing.locator('.modText').last().innerText(), '+37(36–40)% to Lightning Resistance')
  await escape()
  await click(/Add base/)
  await edit('Item text').fill(
    'Rarity: Magic\nVaal Greaves\nItem Level: 82\n8% increased Armour\n+11 to Stun Threshold',
  )
  await click('Add to list')
  await page.mouse.move(0, 0)
  assert.equal(await bases.first().locator('.modTier').count(), 1)
  assert.equal(await bases.first().locator('.tierLabel').count(), 1)
  assert.deepEqual(await bases.first().locator('.modText > span').allInnerTexts(), [
    '8% increased Armour',
    '+11 to Stun Threshold',
  ])
  await click(/Add base/)
  await click(/T1 Strength boots/)
  assert.deepEqual(await boots.locator('.tierLabel').allTextContents(), ['T2', 'T1'])
  assert.deepEqual(await rows.locator('.attemptsGlance b').allTextContents(), ['30.63', '16.94', '9.68'])
  await click('Craft options')
  assert.equal(await select('First modifier').inputValue(), 'AnyT1Resistance')
  assert(await select('Minimum tier').isDisabled())
  assert.deepEqual(await page.locator('.groupMembers > span').allTextContents(), [
    'Fire 41–45%',
    'Cold 41–45%',
    'Lightning 41–45%',
    'Chaos 24–27%',
  ])
  await click('Done')
  await toggle.click()
  await check('3,250 / 99,550 weight')
  await click('Inspect odds for Regal Orb')
  assert.deepEqual(await page.locator('dialog .odds tbody td:first-child').allTextContents(), [
    'Fire T1',
    'Cold T1',
    'Lightning T1',
    'Chaos T1',
  ])
  await escape()
  await toggle.click()
  await click('Regal Orb · Any T1 resistance')
  await click('Search finished item')
  assert.match(await tradePreview.innerText(), /Fire ≥ 41% \/ Cold ≥ 41% \/ Lightning ≥ 41% \/ Chaos ≥ 24%/)
  await escape()
  await escape()
  await click('Craft options')
  await page.getByRole('checkbox', { name: /Retry once/ }).check()
  await click('Done')
  assert.equal(await effort.textContent(), '15.52')
  await click('Craft options')
  await select('First modifier').selectOption('IncreasedLife')
  await select('Final modifier').selectOption('AnyT1Resistance')
  await click('Done')
  await page.reload()
  await page.locator('.steps small').first().waitFor()
  assert.equal(await rows.count(), 12)
  assert.equal(await rows.locator('.steps .token').count(), 24)
  assert.equal(await rows.locator('.added .tierLabel').filter({ hasText: 'T1' }).count(), 12)
  for (const width of [800, 1024, 1366]) {
    await page.setViewportSize({ width, height: 750 })
    assert(
      await crafts.evaluateAll((cards) =>
        cards.every((c) => {
          const box = (selector) => c.querySelector(selector).getBoundingClientRect()
          const middle = box('.attemptsGlance')
          return (
            box('.costToggle').right < middle.left &&
            middle.right < box('.pending').left &&
            box('.pending').right <= box('.result').right &&
            middle.width > 0
          )
        }),
      ),
    )
  }
  await click('Craft options')
  await click('Prices')
  const groupedPrice = edit('Maximum life · T3 ≥ 100 resale price')
  assert.equal(await groupedPrice.inputValue(), '')
  await groupedPrice.fill('600')
  await click('Done')
  await rows.first().click()
  assert.equal(await edit('Successful craft price').inputValue(), '600')
  await click('Save plan')
  await check('Plan saved locally')
  await click('Options')
  await click('Saved plans')
  assert.match(await page.locator('dialog .saved small').innerText(), /Maximum life → Any T1 resistance/)
  await click('Open')
  assert.equal(await edit('Successful craft price').inputValue(), '600')
  await escape()
  await click('Craft options')
  assert.equal(await select('Final modifier').inputValue(), 'AnyT1Resistance')
  await select('First modifier').selectOption('FireResistance')
  await select('Final modifier').selectOption('AnyT1Resistance')
  assert.doesNotMatch(await page.locator('.groupMembers').innerText(), /Fire/)
  await click('Done')
  // Drive the real scheduler with a fake clock and a stubbed native bridge.
  const instant = (nextHour + 90) * 1000
  await page.clock.install({ time: instant })
  await page.evaluate(() => {
    localStorage.removeItem('exchangeDigest')
  })
  await page.reload()
  await page.locator('.choice').first().waitFor()
  await page.evaluate(() => {
    window.calls = []
    window.pocraft = async (op, arg) => {
      if (op === 'saveBases') {
        localStorage.setItem('bases', arg)
        return ''
      }
      if (op !== 'market') throw Error('Unexpected request')
      window.calls.push(arg)
      if (window.calls.length === 1)
        return new Promise((resolve) => {
          window.finishMarket = resolve
        })
      if (window.calls.length === 2)
        return JSON.stringify({
          next_change_id: Math.floor(Date.now() / 3600000) * 3600,
          markets: [
            {
              league: 'Standard',
              volume_traded: {
                'Metadata/Items/Currency/CurrencyAddModToRare': 100,
                'Metadata/Items/Currency/CurrencyModValues': 1,
              },
            },
          ],
        })
      throw Error('Exchange responded 403')
    }
  })
  await click('Options')
  await page.locator('dialog .disclosure').click()
  await select('Price source').selectOption('api')
  assert(await button('Save settings').isDisabled())
  await edit('Public client ID').fill('offline-test')
  await edit('Developer contact').fill('test@example.invalid')
  await click('Save settings')
  await check('Updating from GGG…')
  await escape()
  await bases.filter({ hasText: 'Ruby Ring' }).first().click()
  await page.evaluate((data) => window.finishMarket(JSON.stringify(data)), response)
  await page.getByRole('heading', { name: 'Ruby Ring' }).waitFor()
  await page.waitForFunction(() => !!localStorage.getItem('exchangeDigest'))
  await page.clock.fastForward(20000)
  assert.equal(await page.evaluate(() => window.calls.length), 1)
  await page.clock.fastForward(3600000)
  await page.waitForFunction(() => window.calls.length === 2)
  await click('Currency Exchange')
  await page.locator('.exchangeTable').getByText('Divine Orb', { exact: true }).waitFor()
  assert.equal(await page.locator('.exchangeTable tbody tr').count(), 2)
  await page.clock.fastForward(3600000)
  await page
    .locator('dialog')
    .getByText(/GGG rejected/)
    .waitFor()
  await page.clock.fastForward(3600000)
  assert.equal(await page.evaluate(() => window.calls.length), 3)
  await page
    .locator('dialog')
    .getByText(/Out of date/)
    .waitFor()
  // On first launch the desktop bridge should be enough to price the board.
  // Change leagues while the first request is in flight, then reuse the cache.
  const auto = await browser.newPage()
  auto.setDefaultTimeout(5000)
  auto.on('pageerror', (err) => errors.push(err))
  await auto.clock.install({ time: new Date('2026-01-03T08:03:00Z') })
  await auto.addInitScript(() => {
    window.requests = []
    window.pocraft = async (op, args) => {
      if (op === 'loadBases') return 'null'
      if (op === 'load') return '[]'
      if (op === 'saveBases') return ''
      if (op !== 'market') throw Error('Unexpected request')
      window.requests.push(args)
      // Simulate a delayed publication on the next scheduled check.
      const current = Math.floor(Date.now() / 3600000) * 3600 - (window.requests.length === 3 ? 7200 : 3600)
      const qty = args.league === 'Standard' ? 90 : 40
      const currency = (code) => ({ BaseItemTypeId: 'Metadata/Items/Currency/' + code, Text: code })
      const reply = JSON.stringify({
        summary: { Epoch: current, Volume: 5 },
        pairs: [
          {
            CurrencyExchangeSnapshotId: current,
            Volume: 5,
            CurrencyOne: currency('CurrencyAddModToRare'),
            CurrencyTwo: currency('CurrencyGreaterEssenceLife'),
            CurrencyOneData: { VolumeTraded: qty },
            CurrencyTwoData: { VolumeTraded: 10 },
          },
        ],
      })
      if (window.requests.length === 1)
        return new Promise((resolve) => {
          window.publish = () => resolve(reply)
        })
      return reply
    }
  })
  await auto.goto(pathToFileURL(resolve('dist/index.html')).href)
  await auto.waitForFunction(() => !!window.publish)

  assert.deepEqual(await auto.evaluate(() => window.requests), [{ source: 'scout', league: seasonal }])
  await changeMarket(auto, 'Standard')
  const essencePrice = auto.locator('.stepCost').first()
  await auto.waitForFunction(() => document.querySelector('.stepCost')?.textContent === '9 ex')
  await auto.evaluate(() => window.publish())
  await auto.waitForFunction(() => localStorage.getItem('exchangeDigest:Conquerors of Wraeclast') !== null)
  assert.equal(await essencePrice.textContent(), '9 ex')
  await changeMarket(auto, seasonal)
  assert.equal(await essencePrice.textContent(), '4 ex')
  await auto.getByLabel('Base cost', { exact: true }).fill('0.5d')
  await auto.locator('.saleStrip input').first().fill('17e')
  assert.equal(await auto.locator('.choice .pending').first().innerText(), 'No rate')
  await auto.getByLabel('Base cost', { exact: true }).fill('3e')
  // The suggested two-step craft can fail its exalt. The single essence cannot.
  assert.equal(await auto.locator('.choice .profit').first().innerText(), '−345.2 ex')
  const manualEssence = auto
    .locator('.craft')
    .filter({ has: auto.getByRole('button', { name: body, exact: true }) })
  await manualEssence.locator('.saleStrip input').fill('17e')
  assert.equal(await manualEssence.locator('.profit').innerText(), '+10 ex')
  await auto.clock.fastForward(600000)
  assert.equal(await auto.evaluate(() => window.requests.length), 2)
  await auto.clock.fastForward(50 * 60000) // 09:03, before publication
  assert.equal(await auto.evaluate(() => window.requests.length), 2)
  await auto.clock.fastForward(3 * 60000)
  await auto.waitForFunction(() => window.requests.length === 3)
  await auto.locator('.feedTime').filter({ hasText: 'Out of date' }).waitFor()
  await auto.clock.fastForward(6 * 60000)
  await auto.waitForFunction(() => window.requests.length === 4)
  await auto.waitForFunction(
    () =>
      document.querySelector('.feedTime')?.textContent.includes('PoE2 Scout') &&
      !document.querySelector('.feedTime')?.textContent.includes('Out of date'),
  )
  assert.deepEqual(await auto.evaluate(() => window.requests.map((r) => r.league)), [
    seasonal,
    'Standard',
    seasonal,
    seasonal,
  ])
  // Manual mode never polls for new prices until the refresh control is used.
  const refresh = auto.getByRole('button', { name: 'Refresh exchange prices', exact: true })
  await refresh.click()
  await auto.getByText('Latest completed hour already loaded.').waitFor()
  assert.equal(await auto.evaluate(() => window.requests.length), 4)
  await auto.getByRole('button', { name: 'Options', exact: true }).click()
  await auto.locator('dialog .disclosure').click()
  await auto.getByRole('checkbox', { name: 'Refresh on startup and each hour' }).uncheck()
  await auto.getByRole('button', { name: 'Save settings' }).click()
  await auto.keyboard.press('Escape')
  await auto.clock.fastForward(3600000)
  assert.equal(await auto.evaluate(() => window.requests.length), 4)
  await refresh.click()
  await auto.waitForFunction(() => window.requests.length === 5)
  await auto.getByText(/Exchange updated/).waitFor()
  await refresh.click()
  assert.equal(await auto.evaluate(() => window.requests.length), 5)
  await auto.close()
  // Upgrades should open the new default everywhere, without mutating saved plans
  // or attributing a previous Standard quote to a Conquerors search.
  const legacy = await browser.newPage()
  legacy.setDefaultTimeout(4800)
  legacy.on('pageerror', (err) => errors.push(err))
  await legacy.addInitScript(() => {
    window.open = (url) => (window.lastURL = url)
  })
  await legacy.goto(pathToFileURL(resolve('dist/index.html')).href)
  await legacy.waitForFunction(() => !!localStorage.bases)
  await legacy.evaluate(() => {
    const board = JSON.parse(localStorage.bases)
    for (const base of board.bases) base.league = 'Standard'
    board.bases[0].amounts = { base: '38', baseUnit: 'ex' }
    localStorage.bases = JSON.stringify(board)
    localStorage.settings = JSON.stringify({ league: 'Standard', client: '', contact: '' })
    localStorage.plans = JSON.stringify([{ time: 1, plan: board.bases[0] }])
  })
  const pressLegacy = (name) => legacy.getByRole('button', { name, exact: true }).click()
  const buy = legacy.getByLabel('Base cost', { exact: true })
  await legacy.reload()
  assert.equal(await buy.inputValue(), '')
  await pressLegacy('Trade base')
  const readLink = async () => new URL(await legacy.evaluate(() => window.lastURL))
  assert.equal((await readLink()).pathname, '/trade2/search/poe2/Conquerors%20of%20Wraeclast')
  assert.equal(JSON.parse((await readLink()).searchParams.get('q')).query.status.option, 'securable')
  await pressLegacy('Options')
  await pressLegacy('Saved plans')
  await pressLegacy('Open')
  assert.equal(await buy.inputValue(), '')
  await pressLegacy('Trade base')
  assert.equal((await readLink()).pathname, '/trade2/search/poe2/Conquerors%20of%20Wraeclast')
  await changeMarket(legacy, 'Standard', 'online')
  assert.equal(await buy.inputValue(), '38')
  await legacy.reload()
  assert.equal(await buy.inputValue(), '38')
  await pressLegacy('Trade base 2')
  assert.equal((await readLink()).pathname, '/trade2/search/poe2/Standard')
  assert.equal(JSON.parse((await readLink()).searchParams.get('q')).query.status.option, 'online')
  assert.equal(await legacy.evaluate(() => JSON.parse(localStorage.plans)[0].plan.league), 'Standard')
  await legacy.close()
  assert.deepEqual(errors, [])
  console.log(
    'Production UI paste, library, steps, pinned explanations, custom odds, quotes, currency and storage passed',
  )
} finally {
  await browser.close()
}
