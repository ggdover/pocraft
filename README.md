# PoCraft

A desktop crafting calculator for Path of Exile 2. Choose a base and a target tier to compare the average spend per finished item. The desktop app automatically retrieves hourly exchange prices through [PoE2 Scout](https://github.com/poe2scout/poe2scout#api). Odds and cached prices work offline without the game.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

![PoCraft planner](docs/planner.png)

The equipment prices in this screenshot are illustrative. With a 20 ex base, a 3 div sale and the exchange hour shown, the first route costs 965.67 ex on average and returns 73.36 ex profit per finished item.

## Try it without PoE 2

1. Choose **Vaal Greaves** and check the league at the top. Searches default to **Conquerors of Wraeclast** and **Instant Buyout**. Click **Refresh prices** to check the latest completed exchange hour for that league. The starting boots have movement speed and fire resistance.
2. Select **Compare costs**. Try **Maximum life**, T3 or better, and **Any T1 resistance** as the additional suffix. Toggle **Omens** to compare prefix and suffix restrictions. The list compares routes to the same target, cheapest first. Choose **All crafts** to return to the full list.
3. Press **Ctrl+V** to review copied English item text, then **Add to list**. You can also use **Add base** to paste or restore a sample. Hover an item in PoE 2 and press Ctrl+C, select an item in Path of Building's Items tab and [press Ctrl+C](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/ItemListControl.lua#L337-L340), or use a trade listing’s item copy control where available. PoCraft only reads the clipboard on request. Click the selected base name above the crafting steps to inspect, edit or remove it.
4. Click **Trade** on a base to open a matching search in your browser. Type the price of one base into **Buy**. Each route now includes all the bases required on average. Use the **Trade** button above a finished item to review similar listings, then enter the value of one success into **Sell**. These buttons only open searches. PoCraft never reads your browser.
5. The base list, selection and edits save automatically. **Save plan** keeps a separate snapshot. Opening a saved plan adds a working copy to the list. Both are stored in SQLite under `$XDG_DATA_HOME/pocraft` (normally `~/.local/share/pocraft`) on Linux and Electron's user data folder in `%APPDATA%` on Windows.

## Trade preferences

Open **Options** in the top right, choose **Trade league** and **Trade type**, then select **Save settings**. The header shows your choices. They apply to every **Trade** button, including those in reopened plans, and persist when you restart PoCraft.

The league also determines which currency exchange prices you see. If your previous version opened in Standard, the first upgrade switches to Conquerors of Wraeclast. Select Standard again to restore your Standard equipment prices.

![Trade preferences in Options](docs/options.png)

**Options** also contains **Saved plans** and **Help**. Use the bottom bar to change the display currency, open the exchange table or refresh prices.

## Enter prices

| Input | Meaning |
|---|---|
| `0.5d` | 0.5 Divine Orbs |
| `17e` | 17 Exalted Orbs |
| `51.5c` | 51.5 Chaos Orbs |
| `17` | 17 in the field’s selected currency |

A suffix changes the field's unit. Decimal commas, spaces and longer forms such as `0,5 div` also work. Zero is a price. A blank or invalid entry leaves the price unknown. The display currency in the bottom bar is independent of every price field. Exchange updates convert the original amounts using the new hour's rates. If an input currency or a required material is missing, PoCraft withholds the profit estimate.

**Buy** is specific to the base and league. **Sell** applies only to the route you edited. Use **Craft options → Prices** to set shared defaults for matching outcomes. Open a row and choose **Use default resale price** to remove an individual override. Each row represents a target tier or better. For grouped targets, use the lowest price you'd accept for any qualifying result.

## Compare materials and odds

The comparison below uses example quotes of 20 ex per base and 1.7 div per finished item, with one completed hour of exchange data. Until you enter a base price, the list ranks material cost per success and shows how many fresh bases to add. Incomplete material quotes sort last. A dash means a price is missing.

![Average cost for the same target with and without Omens](docs/compare-costs.png)

Read the icons from left to right. II and III identify Greater and Perfect orbs. Click the percentage per base to inspect each step. The odds table shows the eligible weight, the weight of the qualifying tiers and the effect of minimum modifier level. **Show all eligible tiers** includes competing rolls. **PoE2DB weights** opens the selected base’s modifier pool. The calculation uses a bundled snapshot of community weights. Unverified estimates are marked.

For the starting Vaal Greaves, after Greater Essence of the Body, the ordinary Exalted Orb has 106 eligible tiers. The Greater Exalted Orb’s level 35 minimum removes 45 of them. The modeled chance of an eligible T1 resistance increases from 2.48% to 4.50%. The more expensive orb can save enough bases to cost less overall. Change the base quote to see the ranking update.

![How a Greater Exalted Orb changes the pool](docs/level-odds.png)

## Reading the item cards

The left column shows the full item name, base, item level, properties, requirements, implicit and explicit modifiers. Scroll it independently to browse more items. The gold border marks the selected item. Select a card to compare its crafts.

- Red **P2** means tier 2 prefix. Blue **S1** means tier 1 suffix. The right edge repeats each tier for quick comparison. **T1** is strongest and **T?** means unknown. A hybrid modifier has one tier across its stat lines. Advanced copy text takes precedence. Ordinary copies use the local pool when the roll matches a single tier.
- Hover over **+34% to Fire Resistance** to see **+34(31–35)%** and the source of the tier. Hover over the artwork to see all known ranges and socket information. Tabbing to a card also reveals its ranges. Fixed values show only the roll.
- A dotted underline marks reference properties, requirements or implicit ranges when the item text lacks them. Base values exclude adjustments to the item. Missing implicit rolls stay unknown. A copied listing price appears only on the starting item.

Click the selected base name to open **Base details** for the full listing. To compare it with the [trade reference](https://unstoppablepoe.com/img/trade/en/trade-resists.jpg), paste the [example boots](tests/fixtures/trade-boots.txt). These boots already have six affixes. Special crafts can still preview compatible replacements.

![PoCraft item details for the example boots](docs/item-cards.png)

The right column uses the same item cards. **Teal rows with a diamond beside the tier** show what the craft added. For instance, the sample boots keep their movement speed and fire resistance. The first craft initially highlights +100 life and +36% cold resistance, the lowest rolls for its qualifying tiers.

- **Roll another success** in the craft details explores other qualifying outcomes. The example stays in sync across the list, hover preview, details and saved plan. A fixed outcome has no reroll button. Trade searches use the target minimums and profit still includes all attempts.
- New rare names are illustrative. Existing rares keep their names. Magic items use their rolled affix names. For an eligible retry, the first preview shows both the earlier miss and the successful second roll. Other examples can succeed on the first roll.
- The preview updates requirements and supported local properties such as armour, physical damage and attack speed. Rounded clipboard values, omitted stats, special quality effects and unrecognized interactions can affect these estimates.

## Choosing and pricing tiers

Try **Add base → T1 Strength boots** for level 82 magic boots with movement speed and +32 Strength. The example targets **Any T1 resistance**. Each Regal Orb grade has its own odds. The preview shows one successful roll. Hover over the group name to see every eligible minimum.

- Pick **Any T1 resistance** or **Any T1 attribute** under **Craft options → First modifier** to target the group directly. One qualifying suffix is enough. The tool sums the eligible weights for fire, cold, lightning and chaos resistance, or for Strength, Dexterity and Intelligence. Each must reach its own T1. The item level, occupied slots and existing families determine which members are available.
- To get maximum life first, select it under **First modifier** and choose **Any T1 resistance** under **Final modifier**. The planner compares two-step crafts, including eligible essence upgrades followed by Exalted Orbs. Only the first hit advances to the second step.
- Each route uses one resale estimate for the whole group. Use the lowest plausible sale price across the qualifying outcomes. **Search finished item** requires the retained modifiers and at least one group member at its own minimum. For the sample boots, the elemental minimums are 41% and the chaos minimum is 24%.

![Any T1 resistance in Craft options](docs/resistance-target.png)

In **Craft options**, choose the first modifier and its minimum tier. Every roll in the selected tier or a stronger one counts. For T2 lightning resistance on the sample boots, 36% and 40% have identical odds of qualifying and use the same sale price. T1 also qualifies. A currency that guarantees a qualifying tier shows 100%.

**Search finished item** uses the lowest roll of the weakest qualifying tier the craft can produce, including eligible retries. For T2 lightning resistance the search starts at 36%. Known tiers on retained modifiers also use their lower bounds. The sample boots’ +34% fire resistance becomes a minimum of 31% for resale, while **Search starting item** keeps the original 34%. Changing the preview has no effect on these filters. Verify the filters on the official site, compare similar low-priced listings and enter your estimate. Equipment prices are entered manually.

Earlier saved minimums are mapped to whole tiers. If expanding a tier would admit weaker rolls, recheck the previous single-modifier quote shown in the price editor. Changing the first target clears that quote. Multi-modifier quotes are specific to their set of goals.

## Cost per successful craft

**Avg. attempts** beside the profit shows how many fresh bases one finished item takes on average. At a 1% success chance, expect 100 bases per success over many crafts. An individual craft may finish earlier or later. A retry on the same base stays within the same attempt. Hover over the count for the chance per fresh base.

**Avg. cost** below each row of materials is the average spend on all bases and materials for one finished item. It includes the cost of unsuccessful attempts, before any resale of failed items. Compare it with the price of one sale to judge long-term profitability. A single item can take more or fewer attempts.

Choose **Expand costs** to see two figures side by side. Hover over either info icon or focus it with the keyboard for the calculation using that craft's numbers. Click or press Enter to pin the explanation. Click the icon again, click outside or press Esc to dismiss it.

- **Average crafting cost** uses the full average number of attempts, including the fractional part. Each material costs its unit price times its average quantity.
- **Chance of at least one success** answers “Will I finish at least one item with the bases I have?” The default number of tries is the average rounded up. Edit it to compare supplies of bases or use the reset arrow to return to the default. You can change the count while the explanation is pinned. Each panel starts at its default when reopened. Changing this count leaves the average cost and total profit unchanged.

For Ironmail Gauntlets the first route takes 61.1 attempts on average. If 100 players each have 62 bases, about 64 players will get at least one success. About 36 will use every base without a hit. The probability counts each successful player once, even if they make several items. Assuming independent attempts, the probability of at least one hit in `n` tries is `1 − (1 − p)ⁿ`, where `p` is the success probability on a fresh base.

The table lists the average quantities, unit prices and totals for a single success. Each new attempt uses a new base. Materials used only on some attempts have lower counts. Hover over a quantity to see the calculation. Click the step odds to inspect the eligible weights or guaranteed tiers. **Edit prices** updates the open breakdown.

The bottom-right number is **total expected profit for one finished item**. Green indicates profit and red indicates loss. Failed items contribute zero by default. To include a resale estimate for each miss, enable **Include failed item sales for this base** in Prices.

| Calculation | Formula |
|---|---|
| Average attempts | 1 ÷ success chance |
| Average quantity | Average attempts × chance of reaching the step |
| Total spent | Sum of average quantities × unit prices, including bases |
| Optional recovery | (Average attempts − 1) × failed item sale price |
| Total profit | One finished item sale − total spent + optional recovery |

For example, with a guaranteed essence and a 5% chance on the orb, expect to use 20 bases, 20 essences and 20 orbs. At 20, 4 and 3 ex respectively, the total cost is 540 ex. Selling the finished item for 420 ex gives **−120 ex** with no recovery.

To see the sample’s actual odds, expand **Any T1 resistance** on Vaal Greaves. Greater Essence of the Body guarantees +100–119 life. The boots already have fire resistance, so a Greater Exalted Orb can hit T1 cold, lightning or chaos resistance. Their weights total 2,250 out of 50,050. Multiply the current total price of a set of inputs by 22.24 for an approximate average cost. All three outcomes share the same quote, so use a conservative price that also fits the least valuable one.

Displayed figures are rounded. Calculations use full precision. A dash means a required quote or rate is missing. Actual costs and sale prices vary, so a positive estimate can still end in a loss.

## Prices and assumptions

- For multi-step results, stop after the first miss. The cost of the next material is weighted by the chance of reaching it. Misses share a recovery quote. Successful crafts that share a rarity and set of target thresholds can use the same quote. When comparing Magic and Rare single-roll results, you can enter separate resale quotes.
- **Craft options** lets you change the first target, minimum tier and sort order. The planner suggests up to two further modifiers after a hit, prioritizing movement speed and resistances when available. The list is a selection of possible sequences. Choosing **Retry on a miss** instead models at most one follow-up when the first roll leaves room for the original target.
- Changing league switches all bases at once. Each base keeps separate equipment quotes for each league. Use the arrows in craft details to review prefilled official searches and enter conservative resale values. Verify filters before relying on listings. Miss searches are broad and can include successes.

## Currency Exchange

The **poe.ninja** and **PoE2 Scout** buttons open the selected league’s currency pages directly. Use the chart next to the currency menu to search or sort all traded items in PoCraft. Check the hour and league when comparing prices. Other sites may use different windows or conversions.

- **Refresh prices** checks for the latest available completed hour and respects the same cache, cooldowns and server limits as scheduled updates. If this hour is already loaded, the app confirms that immediately. To fetch only on demand, uncheck **Refresh on startup and each hour** in **Options → Currency Exchange**. In offline mode, the **Offline** button opens settings so you can choose a source.
- **PoE2 Scout · hourly exchange** is the desktop default. PoCraft requests the selected league’s latest completed hour immediately on first launch. With a recent cache, it checks shortly after the [Scout worker’s five-minute publication delay](https://github.com/poe2scout/poe2scout/blob/main/net/Poe2scout.CurrencyExchange.Worker/CurrencyExchangeWorker.cs) each hour. The exchange table shows the next scheduled check. If publication is delayed or a request fails, it retries up to three times at five-minute intervals. The desktop client identifies itself and sends the league. Items, quotes and GGG client details stay local. The supported leagues are Conquerors of Wraeclast, Standard and their Hardcore equivalents.
- **GGG · registered client** requires a public client registered specifically for PoCraft under [GGG's developer policy](https://www.pathofexile.com/developer/docs). Enter only the public ID and developer contact. Never supply a secret, cookie or access token. A SQLite guard limits this source to one request per UTC hour across restarts.
- **GGG JSON · offline** uses an imported digest. Select this source in **Options → Currency Exchange**. Choose **Open GGG JSON**, save the official response, then choose **Import market JSON** and **Save settings**. Check the hour and exact league. The app validates the structure but cannot authenticate a file. Importing disables automatic updates.
- The app preserves an existing explicit choice of offline or registered updates. You can switch to automatic Scout pricing in **Options → Currency Exchange**. Each automatic source honors server delays and marks old quotes as out of date. [GGG's historical feed](https://www.pathofexile.com/developer/docs/reference#currencyexchange) excludes the hour in progress. Display times are local.
- For each item, PoCraft divides the Exalted Orbs traded by the units of the item traded in that pair. For example, 634 ex exchanged for 2 div gives 317 ex per div. When that pair is absent it can use a direct Divine or Chaos pair and the corresponding direct rate to ex in the same league and hour. The table labels those conversions. Volume counts units across all pairs. A dash means no supported conversion.
- All exchange prices in a calculation come from one league and hour. Each Scout league has a separate cache. Only equipment quotes and their original units stay with a plan. The exchange has no equipment listings. The app never submits automatic trade searches, controls the game or buys items.
- On upgrade, old currency overrides and recognized starter defaults are excluded from calculations. A manually entered price identical to an old starter default on a starter item may need re-entry. Check equipment quotes after upgrading.

## Special crafts and Omens

**Craft options → Compare prefix and suffix Omens** adds Sinistral and Dextral variants for eligible Regal and Exalted Orb rolls, including grouped T1 targets. Activate the Omen before its orb. The odds use only eligible tiers on the chosen side. Both inputs are charged whenever the step is reached. A retry uses its normal pool.

Choose **Craft options → Special crafts** for the selected base or open **Special crafts** from a finished item’s details. Try the Ruby Ring for Desecration, or select a successful rare boot craft to continue from it. Choose the material, optional Omen and desired result. The preview leaves the original item unchanged.

- Desecration uses Ribs, Jawbones or Collarbones and supports Necromancy or Abyssal Echoes. Inspect regular and exclusive reveal options on a rare item with a free slot.
- Conquerors of Wraeclast materials let you replace a chosen modifier with a Forgemark or a suffix with a compatible Bloodmark and preview the bench result. The preview covers one mark at a time.
- Vaal Orbs preview the corruption enchantment outcome, optionally with an Omen of Corruption. Chaos Orbs and Orbs of Annulment preview a desired random removal.
- Special previews show cost per attempt and leave unverified odds unknown. **Trade** searches the preview with the available filters. Check special modifiers and fractured properties manually when filters are incomplete. **Test your own estimate** combines a percentage you provide and a finished sale quote with the starting cost and material quotes. On a craft result, each final attempt includes the average gross spend for its previous steps. This scenario assumes the displayed starting outcome, a fresh start after each miss, and no recovery. These temporary estimates are separate from saved plan odds and price sorting.

![Desecration on a Ruby Ring](docs/special-crafts.png)

## Model limits

The inventory pictures, rarity frames and Fontin typefaces are bundled for offline use. The artwork index covers all 1,258 bases in the local catalog, 71 crafting and currency entries and 298 named uniques. An unrecognized item displays a question mark. The planner uses its own window, controls and tier indicators. See [visual sources and credits](DATA_SOURCES.md#inventory-art-and-fonts).

PoCraft models regular affixes on recognized English equipment. It compares eligible Transmutation, Augmentation, Regal and Exalted orbs and matched non-perfect essences. It uses pooled weights, level and slot limits and family exclusion. Only alternate previews sample individual values within a tier. The minimum-level fallback keeps the highest available tier in otherwise excluded families. Modifier tiers marked with weight 1 are treated as missing. Samples allow estimates with an assumed weight of 1,000. For imported items this requires opting in through **Craft options**. Simulations exercise these assumptions. Unidentified affixes, special bases, aggregated hybrid lines, omitted item levels, unique or locked equipment and unmodeled mechanics can limit analysis. See [data sources](DATA_SOURCES.md).

## Develop

Use Node.js 22.12+ and npm. The compiled UI and reference snapshot are shared across both platforms. Windows uses a sandboxed Electron shell. Linux uses WebKitGTK.

```sh
npm ci
npm test
npm start
```

- `npm run build` type-checks and writes `dist/`.
- `npm run dev` serves the React development preview locally. The browser preview uses local storage for plans.
- `npm run test:ui` exercises the production UI using Chrome. Set `CHROME_PATH` for another Chromium executable.
- `python3 tests/linux.py` runs the built desktop application with temporary storage on a Linux graphical session.
- `npm run package:linux` builds the small Linux archive on Linux. `npm run package:win` builds the x64 Windows ZIP. The outputs in `release/` can be regenerated and are ignored by Git.

