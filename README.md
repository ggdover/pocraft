# PoCraft

A desktop crafting calculator for Path of Exile 2. Choose a base and a target tier to compare the average spend per finished item. The desktop app automatically retrieves hourly exchange prices through [PoE2 Scout](https://github.com/poe2scout/poe2scout#api). Odds and cached prices work offline without the game.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

![PoCraft planner](docs/planner.png)

Drag a vertical divider to resize the columns on either side. PoCraft remembers the widths on this device. Double-click either divider to restore the default layout. You can also focus a divider with Tab and use the left and right arrow keys. Hold Shift for one-pixel adjustments or press Enter to reset both dividers.

The screenshot uses illustrative equipment prices of 20 ex per base and 5 div per finished item. With the recorded exchange hour, the first route averages 40.51 bases and 1,543.11 ex in total spending. Its expected profit is 188.60 ex for one finished item. Use current quotes before spending currency.

## Try it without PoE 2

1. Choose **Add base → 35% speed boots** on the left. The editor keeps the base’s 35% movement speed and 34% fire resistance. **Trade** opens a search in your browser. Enter the cost of one fresh base in **Buy**.
2. In the panel on the right, enter **100** in **Total elemental res.** and click **Maximum life** under **Prefixes**. Set the minimum to **100**, then choose **Find crafts**.
3. Enter the estimated value of one success in **Sell**. Every matching route in the middle column uses that sale price. Click **Refresh prices** to update material costs. Choose **Expand costs** to check the arithmetic.
4. Remove maximum life with its ×, set resistance to **120** and choose **Find crafts** again. The boots need another 86% from cold and lightning. Both +41% cold with +45% lightning and +43% of each qualify. The same target covers all of those outcomes.

![A single 120% resistance target on boots with fire resistance](docs/elemental-target.png)

### Choose final modifiers

The panel on the right has one target per base. Locks mark existing modifiers. The picker excludes occupied affix families and unavailable tiers. Search by name or browse **Prefixes** and **Suffixes**. Click a row to add it, or open **Tier** to pick a minimum tier directly. Edit the number beside ≥ for a specific roll.

The counters show how many of the three slots on each side the base and your requirements use together. With 34% fire resistance and a 120% elemental target, both remaining suffixes must add elemental resistance. Chaos resistance is unavailable, but you can still set a minimum on cold or lightning. **Clear** removes your requirements and keeps the base intact.

**Find crafts** applies your changes and saves the target. Editing the target hides the previous results until you apply the new requirements. A sale quote belongs to its exact combination of requirements and league. Recreate that combination to reuse its quote. On upgrade, the previously selected finished item supplies the initial target.

**Save plan** in craft details keeps a separate snapshot. Opening a saved plan adds a working copy. SQLite stores this data under `$XDG_DATA_HOME/pocraft` (normally `~/.local/share/pocraft`) on Linux and Electron's user data folder in `%APPDATA%` on Windows.

### Add your own base

Press **Ctrl+V** to review copied English item text, then **Add to list**. You can also use **Add base** to paste or restore a sample. Hover an item in PoE 2 and press Ctrl+C, select an item in Path of Building's Items tab and [press Ctrl+C](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/ItemListControl.lua#L337-L340), or use a trade listing’s item copy control where available. PoCraft only reads the clipboard on request. Click the selected base name above the editor to inspect, edit or remove it.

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

**Buy** applies to all targets on this base in this league. **Sell** belongs to a single target. Editing the successful craft price in a route also updates that target’s price. Use the lowest price you'd accept for any qualifying result, including different rarities if both Magic and Rare upgrades qualify.

## Compare materials and odds

The default order ranks total spending per success. Before you set a base price, the list ranks materials per success. Missing material prices sort last. Use the menu above the routes to sort by odds, total profit or material spend.

![Cost breakdown for a resistance and life target](docs/compare-costs.png)

Read the icons from left to right. II and III identify Greater and Perfect orbs. Click the percentage per base to inspect the roll pool for each step. **Show all eligible tiers** includes competing rolls. **PoE2DB weights** opens the selected base’s modifier pool. The calculation uses a bundled snapshot of community weights.

The 35% speed boots need 66 more resistance to reach 100%. With fire already present, either cold or lightning can roll first. After +21% cold, the other suffix must give +45% lightning. After +40% lightning, cold needs at least +26%. The planner tracks the actual remaining shortfall. In the odds table, **Qualifies** shows the share of a tier’s rolls that can still finish the target, averaged over the items reaching that step.

![Conditional odds for the last roll](docs/level-odds.png)

A 130% target is out of reach with these regular affixes. The existing 34% plus two rolls of at most 45% each give 124%. The picker shows the maximum, and **Find crafts** explains the limit in the empty route list.

## Reading the item cards

The left column shows the full item name, base, item level, properties, requirements, implicit and explicit modifiers. Scroll it independently to browse more items. The gold border marks the selected item. Select a card to compare its crafts.

- Red **P2** means tier 2 prefix. Blue **S1** means tier 1 suffix. The right edge repeats each tier for quick comparison. **T1** is strongest and **T?** means unknown. A hybrid modifier has one tier across its stat lines. Advanced copy text takes precedence. Ordinary copies use the local pool when the roll matches a single tier.
- Hover over **+34% to Fire Resistance** to see **+34(31–35)%** and the source of the tier. Hover over the artwork to see all known ranges and socket information. Tabbing to a card also reveals its ranges. Fixed values show only the roll.
- A dotted underline marks reference properties, requirements or implicit ranges when the item text lacks them. Base values exclude adjustments to the item. Missing implicit rolls stay unknown. A copied listing price appears only on the starting item.

Click the selected base name to open **Base details** for the full listing. To compare it with the [trade reference](https://unstoppablepoe.com/img/trade/en/trade-resists.jpg), paste the [example boots](tests/fixtures/trade-boots.txt). These boots already have six affixes. Special crafts can still preview compatible replacements.

![PoCraft item details for the example boots](docs/item-cards.png)

Click a sequence in the middle column to see a full example of a successful item for that route. **Teal rows with a diamond beside the tier** mark added modifiers. **Roll another success** in the details explores other qualifying rolls. This changes the route preview without changing your target, prices or odds.

- New rare names are illustrative. Existing rares keep their names. Magic items use their rolled affix names. For an eligible retry, the first preview shows both the earlier miss and the successful second roll. Other examples can succeed on the first roll.
- The preview updates requirements and supported local properties such as armour, physical damage and attack speed. Rounded clipboard values, omitted stats, special quality effects and unrecognized interactions can affect these estimates.

## Choosing and pricing tiers

Try **Add base → T1 Strength boots** to target **Any T1 resistance**. Pick this group or **Any T1 attribute** under **Suffixes** on other bases. A single eligible T1 suffix is enough. Combine the group with maximum life to compare essence and orb sequences.

![Maximum life and any T1 resistance in one target](docs/resistance-target.png)

Choose a tier floor in a modifier field to include its entire range and all stronger tiers. For example, enter 36 for T2 lightning resistance or better. If you type a minimum inside a tier, only values at or above the minimum count. The planner assumes values within a tier are equally likely. **Total elemental res.** sums fire, cold and lightning, including actual copied implicit and rune rolls. A roll to all elemental resistances counts three times. Chaos only qualifies for the separate resistance group.

**Trade** above **Find crafts** uses the requested minimums, including the total elemental resistance filter. Known tiers on retained modifiers use their lowest rolls for resale comparisons. Base searches keep the original rolls. Review the filters on the site, especially if a modifier lacks a trade ID. PoCraft never reads the listings.

## Cost per successful craft

**Avg. attempts** beside the profit shows how many fresh bases one finished item takes on average. At a 1% success chance, expect 100 bases per success over many crafts. An individual craft may finish earlier or later. A retry on the same base stays within the same attempt. The percentage below the icons is the chance per fresh base.

**Avg. cost** below each row of materials is the average spend on all bases and materials for one finished item. It includes the cost of unsuccessful attempts, before any resale of failed items. Compare it with the price of one sale to judge long-term profitability. A single item can take more or fewer attempts.

Choose **Expand costs** to see both figures. Hover over either info icon or focus it with the keyboard for the calculation using that craft's numbers. Click or press Enter to pin the explanation. Click the icon again, click outside or press Esc to dismiss it.

- **Average crafting cost** uses the full average number of attempts, including the fractional part. Each material costs its unit price times its average quantity.
- **Chance of at least one success** answers “Will I finish at least one item with the bases I have?” The default number of tries is the average rounded up. Edit it to compare supplies of bases or use the reset arrow to return to the default. You can change the count while the explanation is pinned. Each panel starts at its default when reopened. Changing this count leaves the average cost and total profit unchanged.

Consider a route that takes 61.1 attempts on average. If 100 players each have 62 bases, about 64 players will get at least one success. About 36 will use every base without a hit. The probability counts each successful player once, even if they make several items. Assuming independent attempts, the probability of at least one hit in `n` tries is `1 − (1 − p)ⁿ`, where `p` is the success probability on a fresh base.

The table lists the average quantities, unit prices and totals for a single success. Each new attempt uses a new base. Materials used only on some attempts have lower counts. Hover over a quantity to see the calculation. Click the step odds to inspect the eligible weights or guaranteed tiers. **Edit prices** updates the open breakdown.

The profit figure on each route is **total expected profit for one finished item**. Green indicates profit and red indicates loss. Failed items contribute zero by default. To include a resale estimate for each miss, enable **Include failed item sales for this base** in Prices.

| Calculation | Formula |
|---|---|
| Average attempts | 1 ÷ success chance |
| Average quantity | Average attempts × chance of reaching the step |
| Total spent | Sum of average quantities × unit prices, including bases |
| Optional recovery | (Average attempts − 1) × failed item sale price |
| Total profit | One finished item sale − total spent + optional recovery |

For example, with a guaranteed essence and a 5% chance on the orb, expect to use 20 bases, 20 essences and 20 orbs. At 20, 4 and 3 ex respectively, the total cost is 540 ex. Selling the finished item for 420 ex gives **−120 ex** with no recovery.

For the starter Vaal Greaves, select maximum life 100 and **Any T1 resistance**. Greater Essence of the Body guarantees +100–119 life. The boots already have fire resistance, so a Greater Exalted Orb can hit T1 cold, lightning or chaos resistance. Their weights total 2,250 out of 50,050. This sequence needs about 22.24 sets of inputs per success.

Costs, profits and average attempts display up to two decimal places. For example, an average of 3.426 attempts displays as 3.43. PoCraft checks each amount before rounding. Amounts below 0.1 div display in chaos. Anything below 0.1 chaos displays in exalts, even when chaos is the selected currency. A value of exactly 0.1 keeps its unit. If the chaos rate is missing, small divine amounts go straight to exalts. Small exalt amounts retain extra digits. Zero keeps your chosen unit. Calculations and entered quotes keep their full precision.

![Divine display with smaller costs in chaos and exalts](docs/currency-display.png)

The Currency Exchange table keeps its fixed column units. It displays amounts below 0.01 chaos or divine as `<0.01`. A dash means a required quote or rate is missing. Actual costs and sale prices vary, so a positive estimate can still end in a loss.

## Prices and assumptions

- For multi-step results, stop when the remaining materials cannot reach the target. Each step’s cost is weighted by the chance of reaching it. The model accepts any qualifying roll order for the selected sequence.
- Searches compare the fewest additional affixes needed to meet the target. For four or more new affixes, the search repeats the same Exalted Orb and Omen combination on successive Exalted steps to bound the number of sequences. Single tier goals also include routes with one retry on an eligible miss. Special crafts are separate previews.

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

**Omens** above the routes adds Sinistral and Dextral variants for eligible Regal and Exalted Orb rolls, including grouped T1 targets. Activate the Omen before its orb. The odds use only eligible tiers on the chosen side. Both inputs are charged whenever the step is reached. A retry uses its normal pool.

Choose **Special crafts** above the editor for the selected base or open **Special crafts** from a finished item’s details. Try the Ruby Ring for Desecration, or select a successful rare boot craft to continue from it. Choose the material, optional Omen and desired result. The preview leaves the original item unchanged.

- Desecration uses Ribs, Jawbones or Collarbones and supports Necromancy or Abyssal Echoes. Inspect regular and exclusive reveal options on a rare item with a free slot.
- Conquerors of Wraeclast materials let you replace a chosen modifier with a Forgemark or a suffix with a compatible Bloodmark and preview the bench result. The preview covers one mark at a time.
- Vaal Orbs preview the corruption enchantment outcome, optionally with an Omen of Corruption. Chaos Orbs and Orbs of Annulment preview a desired random removal.
- Special previews show cost per attempt and leave unverified odds unknown. **Trade** searches the preview with the available filters. Check special modifiers and fractured properties manually when filters are incomplete. **Test your own estimate** combines a percentage you provide and a finished sale quote with the starting cost and material quotes. On a craft result, each final attempt includes the average gross spend for its previous steps. This scenario assumes the displayed starting outcome, a fresh start after each miss, and no recovery. These temporary estimates are separate from saved plan odds and price sorting.

![Desecration on a Ruby Ring](docs/special-crafts.png)

## Model limits

The inventory pictures, rarity frames and Fontin typefaces are bundled for offline use. The artwork index covers all 1,258 bases in the local catalog, 71 crafting and currency entries and 298 named uniques. An unrecognized item displays a question mark. The planner uses its own window, controls and tier indicators. See [visual sources and credits](DATA_SOURCES.md#inventory-art-and-fonts).

PoCraft models regular affixes on recognized English equipment. It compares eligible Transmutation, Augmentation, Regal and Exalted orbs and matched non-perfect essences. It uses pooled weights, level and slot limits and family exclusion. It counts eligible numeric rolls when a threshold splits a tier. The minimum-level fallback keeps the highest available tier in otherwise excluded families. Modifier tiers marked with weight 1 are treated as missing. Samples allow estimates with an assumed weight of 1,000. For imported items this requires opting in above the route list. Simulations exercise these assumptions. Unidentified affixes, special bases, aggregated hybrid lines, omitted item levels, unique or locked equipment and unmodeled mechanics can limit analysis. See [data sources](DATA_SOURCES.md).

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

