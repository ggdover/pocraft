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
  const bases = page.locator('aside .base')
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

  const picker = page.getByRole('region', { name: 'Final item modifiers' })
  const saleTrade = button('Trade finished item')
  const activeSale = edit('Sale price')
  const option = (family) => picker.locator('button[data-family="' + family + '"]')
  const tier = (rank) => picker.locator('.tierChoice[data-rank="' + rank + '"]')
  const included = () =>
    picker.locator('.tierChoice.included').evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.rank)))
  const addGoal = async (family, rank = 3) => {
    if ((await option(family).getAttribute('aria-expanded')) !== 'true') await option(family).click()
    await tier(rank).click()
  }
  const life = button('Edit Maximum life tiers')

  const fixed = picker.locator('.lockedMod')
  const lockedOption = async (family, side, name, badge, value) => {
    const row = fixed.filter({ hasText: name })
    assert(await row.locator('.goalLine').isDisabled())
    assert.equal(await row.locator('.goalTier').textContent(), badge)
    assert.equal(await row.locator('.goalMin').textContent(), value)
    assert.equal(await row.locator('button.icon').count(), 0)
    const choice = option(family)
    assert(await choice.isDisabled())
    assert.equal(await choice.locator('.modName').textContent(), name)
    assert.equal(await choice.locator('.goalTier').textContent(), badge)
    assert.equal(await choice.locator('span').last().textContent(), value)
    assert.equal(
      await choice.evaluate((node) => node.closest('section').getAttribute('aria-label')),
      side + 'es',
    )
    assert.equal(await choice.getAttribute('aria-expanded'), null)
    assert.equal(
      await choice.evaluate((node) => getComputedStyle(node).backgroundColor),
      await row.evaluate((node) => getComputedStyle(node).backgroundColor),
    )
    assert.notEqual(
      await row.evaluate((node) => getComputedStyle(node.querySelector('.modName')).color),
      await life.locator('.modName').evaluate((node) => getComputedStyle(node).color),
    )
  }
  assert.equal(await button('Find crafts').count(), 0)
  const crafts = page.locator('.craft')
  const report = page.getByRole('region', { name: 'Cost breakdown' })
  const toggle = crafts.first().locator('.costToggle')
  const effort = crafts.first().locator('.attemptsGlance b')
  const help = page.locator('.metricTip')
  const avg = report.locator('.averageMetric strong')
  const chance = report.locator('.trialLine strong')
  assert.equal(await button('Craft options').count(), 0)
  assert.equal(await picker.count(), 1)
  assert.equal(await page.locator('.finalCard').count(), 0)
  assert.equal(await picker.locator('.lockedMod').count(), 2)
  await lockedOption('MovementVelocity', 'Prefix', 'Movement speed', 'T2', '30%')
  await lockedOption('FireResistance', 'Suffix', 'Fire resistance', 'T3', '34%')
  assert.equal(await picker.locator('.poolHeading.Prefix span').innerText(), '2 / 3')
  assert.equal(await picker.locator('.poolHeading.Suffix span').innerText(), '1 / 3')
  assert.equal(await picker.locator('.modifierFields select, .modPool select, input[type=number]').count(), 0)
  assert.equal(await option('AnyT1Resistance').count(), 0)
  assert.equal(await option('AnyT1Attribute').count(), 0)
  assert.doesNotMatch(await picker.innerText(), /total elemental|any t1/i)
  assert.match(await life.innerText(), /100/)
  assert.equal(await option('IncreasedLife').getAttribute('aria-expanded'), 'false')
  const filter = edit('Search modifiers')
  const startingRoutes = await page.locator('.methods .count').innerText()
  await filter.fill('fire resistance')
  assert.equal(await picker.locator('.modOption').count(), 1)
  await option('FireResistance').evaluate((button) => button.click())
  assert.equal(await picker.locator('.tierList').count(), 0)
  assert.equal(await page.locator('.methods .count').innerText(), startingRoutes)
  await filter.fill('lightning')
  assert.equal(await option('ColdResistance').count(), 0)
  assert.equal(await option('LightningResistance').count(), 1)
  await option('LightningResistance').click()
  assert.equal(await picker.locator('.tierChoice').count(), 8)
  assert.equal(await picker.locator('.wanted').count(), 1)
  assert((await rows.count()) > 0)
  assert.deepEqual(await included(), [])
  await tier(3).click()
  assert.equal(await tier(3).getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await included(), [1, 2, 3])
  assert.match(await button('Edit Lightning resistance tiers').innerText(), /31%/)
  assert((await rows.count()) > 0)
  assert.notEqual(await page.locator('.methods .count').innerText(), startingRoutes)
  const t3Odds = await crafts.locator('.oddsGlance').allTextContents()
  assert.equal(await saleTrade.count(), 1)
  await tier(2).click()
  assert.notDeepEqual(await crafts.locator('.oddsGlance').allTextContents(), t3Odds)
  await saleTrade.click()
  const t2Search = JSON.parse((await lastURL()).searchParams.get('q')).query.stats[0].filters
  assert.deepEqual(
    t2Search.map((f) => f.value.min),
    [30, 31, 100, 36],
  )
  assert.deepEqual(await included(), [1, 2])
  await tier(1).click()
  assert.deepEqual(await included(), [1])
  await tier(1).press('Escape')
  assert.equal(await picker.locator('.tierList').count(), 0)
  await filter.fill('life')
  await click('Edit Lightning resistance tiers')
  assert.equal(await filter.inputValue(), '')
  assert.deepEqual(await included(), [1])
  await tier(3).press('Enter')
  assert.deepEqual(await included(), [1, 2, 3])
  await option('LightningResistance').click()
  assert.equal(await picker.locator('.tierList').count(), 0)
  await saleTrade.click()
  await verifyLink('Standard', 'online')
  const saleSearch = JSON.parse((await lastURL()).searchParams.get('q')).query
  assert.equal(saleSearch.filters.type_filters.filters.rarity.option, 'rare')
  assert.equal(saleSearch.stats.length, 1)
  assert.equal(saleSearch.stats[0].type, 'and')
  assert.deepEqual(
    saleSearch.stats[0].filters.map((f) => f.value.min),
    [30, 31, 100, 31],
  )
  assert.equal(await page.locator('dialog').count(), 0)
  assert.equal(await page.locator('aside .baseCard .priceStrip input').count(), await bases.count())
  assert.equal(await activeSale.count(), 1)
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

  await activeSale.fill('51.5c')
  await activeSale.press('Enter')
  assert.equal(await activeSale.inputValue(), '51.5')
  assert.equal(await edit('Sale price unit').inputValue(), 'chaos')
  assert((await rows.locator('.profit').count()) > 1)
  await click('Remove Lightning resistance')
  assert.equal(await page.locator('.methods .count').innerText(), startingRoutes)
  assert.equal(await activeSale.inputValue(), '')
  await edit('Base cost').fill('20')
  await activeSale.fill('80e')
  await activeSale.press('Enter')
  await check('+56 ex')
  await changeMarket(page, 'Hardcore')
  assert.equal(await edit('Base cost').inputValue(), '')
  await changeMarket(page, 'Standard')
  assert.equal(await edit('Base cost').inputValue(), '20')
  await page.reload()
  await check('+56 ex')
  await page.evaluate(() => {
    window.open = (url) => (window.lastURL = url)
  })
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
  await click(body)
  const card = page.locator('dialog .finishedItem .inventoryDetails')
  assert.equal(
    await card.locator('.itemTitle').evaluate((el) => getComputedStyle(el).color),
    'rgb(235, 210, 146)',
  )
  assert.match(await page.locator('dialog .finishedItem .itemArt img').getAttribute('src'), /BootsStr05.webp/)
  assert.equal(await card.locator('.itemTitle.double.Rare span').textContent(), 'Vaal Greaves')
  for (const selector of ['.itemLevel', '.propertyList', '.requires', '.explicitLine:not(.added)']) {
    assert.deepEqual(
      await card.locator(selector).allTextContents(),
      await boots.locator(selector).allTextContents(),
    )
  }
  assert.deepEqual(await card.locator('.modTier').allTextContents(), ['P2', 'P3', 'S3'])
  assert.deepEqual(await card.locator('.tierLabel').allTextContents(), ['T2', 'T3', 'T3'])
  const highlighted = await card.locator('.explicitLine').evaluateAll((lines) =>
    lines.map((line) => {
      const text = line.querySelector('.modText')
      const tier = line.querySelector('.tierLabel')
      const color = getComputedStyle(text).color
      return {
        teal: color === getComputedStyle(document.querySelector('.wanted .modName')).color,
        shaded: getComputedStyle(line).backgroundImage !== 'none',
        tierMatches: getComputedStyle(tier).color === color,
        onRight: tier.getBoundingClientRect().left > text.getBoundingClientRect().right,
      }
    }),
  )
  assert.deepEqual(
    highlighted,
    [false, true, false].map((added) => ({
      teal: added,
      shaded: added,
      tierMatches: added,
      onRight: true,
    })),
  )
  assert.match(await card.locator('.added').first().textContent(), /\+100\(100–119\) to maximum Life/)

  await escape()
  const guaranteed = crafts.filter({ has: button(body) })
  assert.equal(await guaranteed.locator('.attemptsGlance b').textContent(), '1')
  await guaranteed.locator('.costToggle').click()
  assert.equal(await avg.textContent(), '24 ex')
  assert.equal(await chance.textContent(), '100%')
  await guaranteed.locator('.costToggle').click()
  const regal = crafts.filter({ has: button('Regal Orb') })
  const compactInfo = regal.locator('.averageGlance button')
  await compactInfo.hover()
  await help.waitFor()
  assert.match(await help.innerText(), /tries on average/)
  await page.mouse.move(0, 0)
  await help.waitFor({ state: 'hidden' })
  await compactInfo.click()
  await page.mouse.move(0, 0)
  assert.equal(await compactInfo.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('dialog').count(), 0)
  await escape()
  await help.waitFor({ state: 'hidden' })
  await regal.locator('.costToggle').click()
  const tries = report.getByRole('spinbutton', { name: 'Number of attempts' })
  const explainChance = report.getByRole('button', { name: 'Explain chance of at least one success' })
  const explainCost = report.getByRole('button', { name: 'Explain average crafting cost' })

  const originalCost = await avg.textContent()
  const originalChance = await chance.textContent()
  const originalTries = await tries.inputValue()
  await explainCost.focus()
  await help.waitFor()
  await page.keyboard.press('Enter')
  assert.equal(await explainCost.getAttribute('aria-pressed'), 'true')
  await explainChance.click()
  await page.mouse.move(0, 0)
  await page.waitForTimeout(170)
  assert.equal(await help.count(), 1)
  assert.equal(await explainChance.getAttribute('aria-pressed'), 'true')
  await tries.fill('20')

  assert.equal(await avg.textContent(), originalCost)
  assert.notEqual(await chance.textContent(), originalChance)
  await click('Reset to average attempts')
  assert.equal(await tries.inputValue(), originalTries)
  assert.equal(await chance.textContent(), originalChance)
  await explainChance.click()
  await help.waitFor({ state: 'hidden' })
  await tries.fill('0')
  assert.equal(await chance.textContent(), '—')
  assert.equal(await tries.getAttribute('aria-invalid'), 'true')
  await tries.fill('1')
  await tries.fill('5000')
  assert.equal(await chance.textContent(), '>99.99%')
  await click('Reset to average attempts')
  await explainCost.click()
  await report.locator('.costEquation strong').click()
  await help.waitFor({ state: 'hidden' })

  await regal.locator('.costToggle').click()
  await select('Profit currency').selectOption('chaos')
  await check('+11.2 chaos')
  assert.equal(await regal.locator('.stepCost').innerText(), '0.3 ex')
  await select('Profit currency').selectOption('div')
  await check('+0.56 div')
  // With 100 ex/div and 5 ex/chaos, the 4 ex essence uses chaos and
  // the 0.3 ex Regal falls below both thresholds. Totals stay in divines.
  assert.equal(await guaranteed.locator('.stepCost').innerText(), '0.8 chaos')
  assert.equal(await regal.locator('.stepCost').innerText(), '0.3 ex')
  await regal.locator('.costToggle').click()
  assert.equal(await report.locator('tbody tr').last().locator('td').nth(3).textContent(), '0.3 ex')
  assert.match(await avg.textContent(), /^\d+(?:\.\d{1,2})? div$/)
  const quantities = await report
    .locator('tbody td:nth-child(3)')
    .evaluateAll((cells) => cells.map((c) => c.title))
  assert(quantities.every((text) => !/\.\d{3,} attempts/.test(text)))
  await regal.locator('.costToggle').click()
  const icon = guaranteed.locator('.profit img')
  const divIcon = await icon.getAttribute('src')
  await activeSale.fill('27e')
  assert.equal(await guaranteed.locator('.profit').innerText(), '+0.6 chaos')
  const chaosIcon = await icon.getAttribute('src')
  assert.notEqual(chaosIcon, divIcon)
  await activeSale.fill('23.996574e')
  assert.equal(await guaranteed.locator('.profit').innerText(), '−0.0034 ex')
  const exIcon = await icon.getAttribute('src')
  assert.equal(new Set([divIcon, chaosIcon, exIcon]).size, 3)
  await activeSale.fill('80e')
  await activeSale.press('Enter')
  await select('Profit currency').selectOption('ex')
  await click(body)
  const detail = page.locator('dialog .finishedItem .inventoryDetails')
  const original = await detail.textContent()
  await click('Roll another success')
  assert.notEqual(await detail.textContent(), original)
  await click('Why these odds? Step 1')
  await click('Simulate 100,000')
  await page.getByText(/100,000 hits/).waitFor()
  await escape()
  await click('Search finished item')
  await click('Open PoE 2 trade')
  await verifyLink('Standard', 'online')
  await click('Save plan')
  await check('Plan saved locally')
  await click('Options')
  await click('Saved plans')
  await click('Open')
  await detail.waitFor()
  assert.notEqual(await detail.textContent(), original)
  await escape()
  await click('Base details')
  await click('Remove base')
  await click('Remove')
  assert.equal(await bases.count(), 4)
  for (const name of ['Ruby Ring', 'Gold Ring', 'Ironmail Gauntlets']) {
    await bases.filter({ hasText: name }).first().click()
    await picker.locator('.baseTitle').filter({ hasText: name }).waitFor()
    assert((await rows.count()) >= 3)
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

  assert.equal(await picker.locator('.wanted').count(), 0)
  assert.equal(await rows.count(), 0)
  await option('ColdResistance').click()
  assert(await tier(1).isDisabled())
  assert(await tier(2).isEnabled())
  await tier(3).click()
  assert.deepEqual(await included(), [2, 3])
  await click('Remove Cold resistance')
  await addGoal('IncreasedLife')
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
  assert.equal(await fixed.count(), 1)
  const hybrid = option('DefencesPercentAndStunThreshold')
  assert(await hybrid.isDisabled())
  for (const row of [fixed, hybrid]) {
    assert.equal(await row.locator('.modName').textContent(), '8% increased Armour +11 to Stun Threshold')
    assert.equal(await row.locator('.goalTier').textContent(), 'T6')
  }
  assert.equal(await picker.locator('.poolHeading.Prefix span').innerText(), '1 / 3')

  // One editable target per base. Revisiting a combination restores only its own sale quote.
  await click(/Add base/)
  await click(/35% speed boots/)
  assert.equal(await fixed.first().locator('.goalMin').textContent(), '35%')
  assert.equal(await fixed.first().locator('.modName').textContent(), 'Movement speed')
  assert.equal(await rows.count(), 0)
  await addGoal('ColdResistance')
  await addGoal('LightningResistance')
  await addGoal('IncreasedLife')
  await edit('Base cost').fill('20e')
  await activeSale.fill('2000e')
  await activeSale.press('Enter')
  assert.match(await life.innerText(), /100/)
  assert.equal(await picker.locator('.poolHeading.Suffix span').innerText(), '3 / 3')
  await rows.first().click()
  assert.equal(await card.locator('.added').count(), 3)
  assert.equal(await card.locator('.explicitLine').count(), 5)
  await escape()
  assert((await rows.count()) > 10)
  assert((await rows.locator('.profit').count()) > 0)
  const saleProfit = await rows.locator('.profit').first().textContent()
  assert((await page.locator('.methods .count').textContent()) > 32)
  const formTop = (await page.locator('.builder').boundingBox()).y
  await page.locator('.choices').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await rows.nth(32).waitFor({ state: 'attached' })
  assert.equal((await page.locator('.builder').boundingBox()).y, formTop)
  await page.getByRole('checkbox', { name: 'Omens', exact: true }).uncheck()
  assert.equal(await page.locator('.choices [aria-label^="Omen"]').count(), 0)
  await crafts.first().locator('.oddsGlance').click()
  await page.locator('.routeOdds button').last().click()
  assert.match(await page.locator('dialog').innerText(), /Step chance/)
  await click('Simulate 100,000')
  await page.locator('dialog [role=status]').waitFor()
  await escape()
  await toggle.click()
  assert.equal(await report.locator('tbody tr').count(), 4)
  await toggle.click()
  await page.evaluate(() => (window.open = (url) => (window.lastURL = url)))
  await saleTrade.click()
  const filters = JSON.parse((await lastURL()).searchParams.get('q')).query.stats[0].filters
  assert(filters.every((f) => f.id.startsWith('explicit.')))
  assert.deepEqual(
    filters.map((f) => f.value.min),
    [35, 31, 31, 31, 100],
  )
  await click('Remove Maximum life')
  await addGoal('ColdResistance', 1)
  assert(await option('ChaosResistance').isDisabled())
  assert(await option('ColdResistance').isEnabled())
  assert(await option('LightningResistance').isEnabled())
  assert.deepEqual(await included(), [1])
  assert.equal(await activeSale.inputValue(), '')
  await activeSale.fill('7d')
  await activeSale.press('Enter')
  await saleTrade.click()
  const updatedFilters = JSON.parse((await lastURL()).searchParams.get('q')).query.stats[0].filters
  assert.deepEqual(
    updatedFilters.map((f) => f.value.min),
    [35, 31, 41, 31],
  )
  await addGoal('ColdResistance', 3)
  assert.equal(await activeSale.inputValue(), '')
  assert((await rows.count()) > 0)
  await addGoal('IncreasedLife')
  assert.equal(await activeSale.inputValue(), '2000')
  await changeMarket(page, 'Hardcore')
  assert.equal(await activeSale.inputValue(), '')
  await changeMarket(page, 'Standard')
  assert.equal(await activeSale.inputValue(), '2000')
  await bases.filter({ hasText: 'Ruby Ring' }).first().click()
  assert.equal(await option('AllResistances').count(), 1)
  assert.equal(await picker.locator('.lockedMod').count(), 3)
  assert.equal(await picker.locator('.modOption.fromBase').count(), 3)
  assert(await option('ColdResistance').isDisabled())
  assert(await option('FireResistance').isEnabled())
  await bases.first().click()
  assert.equal(await picker.locator('.wanted').count(), 3)
  await page.reload()
  assert.equal(await activeSale.inputValue(), '2000')
  assert.equal(await rows.locator('.profit').first().textContent(), saleProfit)
  assert.match(await life.innerText(), /100/)
  await click('Edit Cold resistance tiers')
  assert.deepEqual(await included(), [1, 2, 3])
  const verifyLists = async (defaultLayout = true) => {
    const [left, center, editor, pool] = await Promise.all(
      ['aside .shelf', '.choices', '.finals .builder', '.finals .modPool'].map((sel) =>
        page.locator(sel).boundingBox(),
      ),
    )
    assert.equal(center.y, left.y)
    assert.equal(center.height, left.height)
    assert(left.x + left.width <= center.x && center.x + center.width <= editor.x)
    if (defaultLayout) assert(center.width > editor.width)
    assert(pool.y > editor.y && pool.height > 50)
    return center
  }
  const verifyFit = async () => {
    const overflow = await page
      .locator(
        '.choice,.priceStrip,.shelf,.lanes,.app,.builder,.modifierFields,.modPool,.poolRow,.modifierRow,.tierChoice,.tierColumns,.laneHead,.craftTop,.quotesBar,.costPanel',
      )
      .evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className))
    assert.deepEqual(overflow, [], String(page.viewportSize().width))
  }
  for (const width of [800, 880, 975, 976, 1024, 1210, 1366, 1550]) {
    await page.setViewportSize({ width, height: 750 })
    await verifyLists()
    await verifyFit()
  }
  await page.setViewportSize({ width: 880, height: 630 })
  await click('Edit Cold resistance tiers')
  await verifyFit()
  const pool = await picker.locator('.modPool').boundingBox()
  const open = await option('ColdResistance').boundingBox()
  const firstTier = await tier(1).boundingBox()
  const minimum = await tier(3).boundingBox()
  assert(open.y >= pool.y && open.y + open.height <= firstTier.y)
  assert(minimum.y + minimum.height <= pool.y + pool.height)
  await page.setViewportSize({ width: 1366, height: 900 })
  const leftEdge = page.getByRole('separator', { name: 'Item bases' })
  const rightEdge = page.getByRole('separator', { name: 'Final modifiers' })
  const widths = () =>
    page.locator('aside,.methods,.finals').evaluateAll((nodes) => nodes.map((n) => n.clientWidth))
  const drag = async (edge, dx, cancel = false) => {
    const box = await edge.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 3
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 4 })
    if (cancel) await escape()
    await page.mouse.up()
  }
  const originalWidths = await widths()
  const [baseWidth, stepsWidth, pickerWidth] = originalWidths
  await drag(leftEdge, 60)
  assert.deepEqual(await widths(), [baseWidth + 60, stepsWidth - 60, pickerWidth])
  await drag(rightEdge, -32)
  const resized = [baseWidth + 60, stepsWidth - 92, pickerWidth + 32]
  assert.deepEqual(await widths(), resized)
  await drag(leftEdge, -70, true)
  assert.deepEqual(await widths(), resized)
  await page.reload()
  await leftEdge.waitFor()
  assert.deepEqual(await widths(), resized)
  assert.equal(await activeSale.inputValue(), '2000')
  assert.equal(await rows.locator('.profit').first().textContent(), saleProfit)
  await page.setViewportSize({ width: 800, height: 700 })
  await page.waitForFunction(() => document.querySelector('.methods').clientWidth === 300)
  await verifyLists(false)
  await verifyFit()
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.waitForFunction((w) => document.querySelector('aside').clientWidth === w, resized[0])
  assert.deepEqual(await widths(), resized)
  await rightEdge.dblclick()
  assert.deepEqual(await widths(), originalWidths)
  await rightEdge.press('Shift+ArrowLeft')
  assert.deepEqual(await widths(), [baseWidth, stepsWidth - 1, pickerWidth + 1])
  await leftEdge.press('ArrowRight')
  assert.deepEqual(await widths(), [baseWidth + 10, stepsWidth - 11, pickerWidth + 1])
  await leftEdge.press('Home')
  await rightEdge.press('End')
  assert.deepEqual(await widths(), [224, 910, 232])
  await verifyFit()
  await toggle.click()
  await drag(rightEdge, -900)
  assert.deepEqual(await widths(), [224, 300, 842])
  assert.equal(await report.count(), 1)
  await verifyLists(false)
  await verifyFit()
  await toggle.click()
  await leftEdge.press('Enter')
  assert.deepEqual(await widths(), originalWidths)
  console.log('Both dividers resize adjacent columns, clamp, cancel, persist and reset')
  const originalList = await verifyLists()
  await addGoal('IncreasedMana')
  assert(await option('DefencesPercent').isDisabled())
  await addGoal('ColdResistance', 2)
  assert.deepEqual(await included(), [1, 2])
  assert.deepEqual(await verifyLists(), originalList)
  await click('Clear')
  assert.equal(await picker.locator('.lockedMod').count(), 2)
  assert(await option('FireResistance').isDisabled())
  assert(await option('MovementVelocity').isDisabled())
  assert.equal(await activeSale.count(), 0)
  assert.equal(await picker.locator('.wanted').count(), 0)
  assert.equal(await rows.count(), 0)
  assert(await option('ChaosResistance').isEnabled())
  await page.reload()
  await option('ColdResistance').waitFor()
  assert.equal(await picker.locator('.lockedMod').count(), 2)
  assert.equal(await rows.count(), 0)
  await click(/Add base/)
  await click(/T1 Strength boots/)
  await page.evaluate(() => (window.open = (url) => (window.lastURL = url)))
  await saleTrade.click()
  const coldSearch = JSON.parse((await lastURL()).searchParams.get('q')).query.stats
  assert.equal(coldSearch.length, 1)
  assert.deepEqual(
    coldSearch[0].filters.map((f) => f.value.min),
    [30, 31, 41],
  )
  await select('Order crafts').selectOption('Crafting steps')
  await click('Regal Orb')
  await click('Why these odds? Step 1')
  assert.match(await page.locator('dialog').last().innerText(), /1,000.*99,550/)
  await escape()
  await escape()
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
  await auto.getByLabel('Sale price', { exact: true }).fill('17e')
  assert.equal(await auto.locator('.choice .pending').first().innerText(), 'No rate')
  await auto.getByLabel('Base cost', { exact: true }).fill('3e')
  const manualEssence = auto
    .locator('.craft')
    .filter({ has: auto.getByRole('button', { name: body, exact: true }) })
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
    const first = board.bases[0]
    first.finals = [first.target, [{ family: 'TotalElementalResistance', min: 120 }]]
    first.activeFinal = 1
    delete first.target
    first.amounts = { base: '38', baseUnit: 'ex', 'sale_final_TotalElementalResistance-120': '73' }
    localStorage.bases = JSON.stringify(board)
    localStorage.settings = JSON.stringify({ league: 'Standard', client: '', contact: '' })
    localStorage.plans = JSON.stringify([{ time: 1, plan: board.bases[0] }])
  })
  const pressLegacy = (name) => legacy.getByRole('button', { name, exact: true }).click()
  const buy = legacy.getByLabel('Base cost', { exact: true })
  await legacy.reload()
  assert.equal(await buy.inputValue(), '')
  assert.equal(await legacy.getByLabel('Total elemental resistance', { exact: true }).count(), 0)
  assert.match(await legacy.locator('.methods .empty').innerText(), /Review the tiers/)
  assert.equal(await legacy.locator('.choice').count(), 0)
  assert.equal(await legacy.locator('.wanted').count(), 0)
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
  assert.equal(await legacy.getByLabel('Sale price', { exact: true }).count(), 0)
  assert.equal(
    await legacy.evaluate(
      () => JSON.parse(localStorage.bases).bases[0].amounts['sale_final_TotalElementalResistance-120'],
    ),
    '73',
  )
  await legacy.locator('.modOption[data-family="ColdResistance"]').click()
  await legacy.locator('.tierChoice[data-rank="3"]').click()
  assert.equal(await legacy.getByLabel('Sale price', { exact: true }).inputValue(), '')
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
