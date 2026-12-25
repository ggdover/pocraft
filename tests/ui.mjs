import assert from 'node:assert/strict'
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
  page.on('pageerror', (err) => errors.push(err))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const edit = (name) => page.getByLabel(name, { exact: true })
  const click = (name) => button(name).click()
  const check = async (text) => {
    await page.getByText(text, { exact: true }).first().waitFor()
  }
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await check('+25.50 ex')
  await edit('Starting item price unit').selectOption('div')
  await edit('Starting item price').fill('0.2')
  await edit('Exalted per Divine').fill('100')
  await check('+25.50 ex')
  await edit('Starting item price unit').selectOption('ex')
  await edit('Starting item price').fill('20')
  await click('Why these odds?')
  await click('Simulate 100,000')
  await page.getByText(/hits ·/).waitFor()
  await page.keyboard.press('Escape')
  await edit('Minimum roll').fill('119')
  await check('5%')
  await edit('Minimum roll').fill('110')
  await edit('Greater Essence of the Body cost').fill('42')
  await check('−12.50 ex')
  await click('Regal Orb')
  await edit('Follow up on a miss').check()
  await edit('First currency cost').waitFor()
  await edit('Follow up on a miss').uncheck()
  await click('Search finished item')
  await check('Search successful crafts')
  await click('Close')
  await click('Save plan')
  await page.reload()
  await click(/Saved plans/)
  await check("Cheetah's Vaal Greaves of the Volcano")
  await click('Open')
  assert.equal(await edit('Greater Essence of the Body cost').inputValue(), '42')
  await click(/Import item/)
  await edit('Item text').fill('bad item')
  await click('Analyze item')
  await page.getByRole('alert').waitFor()
  await click(/Ruby Ring/)
  await check('Dusk Coil')
  await page.getByRole('checkbox', { name: /Include incomplete/ }).check()
  await page.getByRole('table').waitFor()
  await click(/Import item/)
  await edit('Item text').fill(
    'Item Class: Boots\nRarity: Magic\nVaal Greaves of the Volcano\n--------\nItem Level: 78\n--------\n+32% to Fire Resistance',
  )
  await edit('Item text').fill((await edit('Item text').inputValue()).replace('Item Level: 78', ''))
  await page.getByPlaceholder('Enter the actual level to calculate odds').fill('78')
  await click('Analyze item')
  assert.equal(await edit('Starting item price').inputValue(), '')
  await edit('Starting item price').fill('20')
  await edit('Successful craft price').fill('80')
  await edit('Failed craft price').fill('19')
  await edit('Greater Essence of the Body cost').fill('4')
  await check('+25.50 ex')
  await click('Market settings')
  const prefix = 'Metadata/Items/Currency/Currency'
  const response = {
    next_change_id: 7200,
    markets: [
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
  await check('+28.00 ex')
  // A slow market response must not restore a previous item after closing settings.
  await page.evaluate(() => {
    window.pocraft = (op) => {
      if (op !== 'market') throw new Error('Unexpected bridge call')
      return new Promise((resolve) => {
        window.completeRequest = resolve
      })
    }
  })
  await click('Market settings')
  await edit('Public client ID').fill('offline-test')
  await edit('Developer contact').fill('test@example.invalid')
  await click('Refresh prices')
  await check('Loading…')
  await page.keyboard.press('Escape')
  await click(/Import item/)
  await click(/Gold Ring/)
  await page.evaluate(async (data) => {
    window.completeRequest(JSON.stringify(data))
    delete window.pocraft
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, response)
  await check('Gold Ring')
  await click('Market settings')
  await edit('Trade league').fill('Hardcore')
  await click('Save settings')
  assert.equal(await edit('Starting item price').inputValue(), '')
  await click(/Saved plans/)
  await click('Delete saved plan')
  await click('Delete plan')
  await check('No saved plans yet')
  await click('Back to planner')
  await page.setViewportSize({ width: 900, height: 700 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 900))
  assert.deepEqual(errors, [])
  console.log('Production UI import, comparison, odds, quotes, navigation and storage passed')
} finally {
  await browser.close()
}
