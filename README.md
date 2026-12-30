# PoCraft

A desktop crafting calculator for Path of Exile 2. Choose a base and a target tier to compare the average spend per finished item. The desktop app automatically retrieves hourly exchange prices through [PoE2 Scout](https://github.com/poe2scout/poe2scout#api). Odds and cached prices work offline without the game.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

![PoCraft planner](docs/planner.png)

Drag a vertical divider to resize the columns on either side. PoCraft remembers the widths on this device. Double-click either divider to restore the default layout. You can also focus a divider with Tab and use the left and right arrow keys. Hold Shift for one-pixel adjustments or press Enter to reset both dividers.

The screenshot uses illustrative equipment prices of 20 ex per base and 5 div per finished item. With the recorded exchange hour, the first route averages 72.83 bases and 1,997.38 ex in spending. That gives an expected loss of 265.66 ex per finished item. Use current quotes before spending currency.

## Try it without PoE 2

1. Choose **Add base → 35% speed boots** on the left. The editor keeps the base’s 35% movement speed and 34% fire resistance. **Trade** opens a search in your browser. Enter the cost of one fresh base in **Buy**.
2. On the right, click **Maximum life** under **Prefixes**, then choose **T3**. Under **Suffixes**, choose **T3** for **Lightning resistance** and **Cold resistance**. The middle column updates after each selection. Each successful item needs at least 100 life, 31% lightning resistance and 31% cold resistance.
3. Enter the estimated value of one success in **Sell**. Every matching route in the middle column uses that sale price. Click **Refresh prices** to update material costs. Choose **Expand costs** to check the arithmetic.
4. Click the × beside maximum life. Click each selected resistance and change its tier to **T1**. The resulting boots need at least 41% cold and 41% lightning resistance.

![Boots with T1 cold and lightning resistance selected](docs/elemental-target.png)

### Choose final modifiers

Search by name or browse **Prefixes** and **Suffixes**. Click a modifier to reveal its tiers. Each row gives the roll range, required item level and base spawn weight. Click a tier to select it. Checkmarks and teal shading show all tiers that count. The gold edge marks the minimum you selected. Click that tier again to remove the modifier from the final craft. Click the modifier name again or press Esc to collapse the list.

Gray rows with locks show the base’s explicit modifiers in **Static** and in the prefix and suffix lists. They show the actual roll, such as 34% fire resistance. You can search for them, but their values are fixed. Locks beside individual tiers mark rolls above the base’s item level. The counters include existing and selected affixes. When all three slots on one side are full, you can still edit your selected tiers. **Clear** removes your selections and groups and keeps the base intact.

![Fixed fire resistance alongside available suffixes](docs/locked-modifiers.png)

PoCraft saves one target per base. Choosing a tier, changing it or removing a modifier immediately updates the routes, odds, costs and finished-item trade filters. A sale quote belongs to its exact combination of requirements and league. Recreate that combination to reuse its quote.

### Modifier groups

**Static** is selected by default. Each modifier you add there is required. Browse **Explicit** for available tiers or **Pseudo** for calculated totals.

Click **+ Count** or **+ Weight** to create and select a separate group. Click any group title, including **Static**, to choose where new modifiers go. Both views add to the highlighted group. Switching groups leaves your existing selections in place.

Edits save immediately. Empty groups have no effect on crafts or trade searches. The item must satisfy each populated group and every individual requirement. One roll can help several groups at once.

- **Count** requires at least the number of matches you enter. Set it to 1, select cold resistance and lightning resistance, and enter 40 for each. A 40% roll of either kind qualifies, even when 40 falls inside a tier. Leave a member’s minimum blank to accept any roll of that modifier.
- **Weight** adds each selected value multiplied by its weight. Missing modifiers contribute zero. Set the minimum to 40 and leave cold, fire and lightning at weight 1 to accept a single 40% roll or a split such as 20% cold and 20% fire. A weight of 1.5 makes 20% contribute 30 points. Fixed explicit rolls count when selected.
- **Pseudo** lists calculated totals separately. Choose a total and edit its minimum, or add it to a group. **Total elemental resistance** adds fire, cold and lightning, so +5% to all elemental resistances adds 15. **Total maximum life** includes flat life, hybrid life and [2 life per Strength](https://poe2db.tw/us/Strength), including Strength from all attributes. Known base rolls, copied implicits and runes count. A total does not use a slot of its own.

The planner saves groups, minimums and weights with each base and uses them for finished-item trade filters. Older plans with retired groups or custom standalone roll minimums still open for review. The original saved copy and its prices remain in the library.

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

For a single **T3 cold resistance** target on these boots, a Regal Orb can roll eight cold resistance tiers. T3, T2 and T1 each contribute 1,000 weight. The chance is 3,000 divided by 99,550, or **3.01%**. The denominator includes all eligible modifiers on this roll.

![Regal Orb odds for T3 cold resistance or better](docs/level-odds.png)

In a multi-step craft the eligible pool changes after each roll. A cold resistance suffix, for example, occupies one suffix slot and prevents another cold resistance suffix from rolling. The planner recalculates the odds for the remaining affixes.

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

Try **Add base → T1 Strength boots** for an example with T1 cold resistance selected. Click **Cold resistance** in the top summary and choose **T3** to broaden the target. The middle column immediately shows the new odds and costs.

![The three accepted cold resistance tiers on level 82 boots](docs/resistance-target.png)

The picker offers explicit modifiers. A real **All elemental resistances** affix is available on eligible items. Selecting cold and lightning separately requires both affixes. The planner counts every value in each accepted tier.

**Trade** beside **Sell** uses the lowest roll in each selected tier. For example, T3 cold resistance on these boots gives a 31% minimum. Known tiers on retained modifiers also use their lowest rolls for resale comparisons. Base searches keep the original rolls. Check the filters on the site, especially if a modifier lacks a trade ID. PoCraft never reads the listings.

## Cost per successful craft

**Avg. attempts** beside the profit shows how many fresh bases one finished item takes on average. At a 1% success chance, expect 100 bases per success over many crafts. An individual craft may finish earlier or later. A retry on the same base stays within the same attempt. The percentage below the icons is the chance per fresh base.

Each route shows **Materials**, **Item base** and **Total** side by side. **Per attempt** includes one fresh base and the average cost of materials used on it. **Per success** multiplies each amount by the unrounded average number of attempts, before any resale of failed items. At 10% success per base, 5 ex in materials and a 20 ex base cost 25 ex per attempt. Over 10 attempts on average, that comes to 50 ex in materials and 200 ex in bases, or 250 ex per success.

Choose **Expand costs** to see both figures. Hover over either info icon or focus it with the keyboard for the calculation using that craft's numbers. Click or press Enter to pin the explanation. Click the icon again, click outside or press Esc to dismiss it.

- **Average crafting cost** uses the full average number of attempts, including the fractional part. Each material costs its unit price times its average quantity.
- **Chance of at least one success** answers “Will I finish at least one item with the bases I have?” The default number of tries is the average rounded up. Edit it to compare supplies of bases or use the reset arrow to return to the default. You can change the count while the explanation is pinned. Each panel starts at its default when reopened. Changing this count leaves the average cost and total profit unchanged.

Consider a route that takes 61.1 attempts on average. If 100 players each have 62 bases, about 64 players will get at least one success. About 36 will use every base without a hit. The probability counts each successful player once, even if they make several items. Assuming independent attempts, the probability of at least one hit in `n` tries is `1 − (1 − p)ⁿ`, where `p` is the success probability on a fresh base.

The table lists the average quantities, unit prices and totals for a single success. Each new attempt uses a new base. Materials used only on some attempts have lower counts. Hover over a quantity to see the calculation. Click the step odds to inspect the eligible weights or guaranteed tiers. **Edit prices** updates the open breakdown.

**Total profit** shows a dash until the base, finished item and required materials have prices and any needed conversion rates are available. Hover over the dash to see what's missing. The figure updates automatically and shows the expected profit for one finished item. Green indicates profit and red indicates loss. Failed items contribute zero by default. To include a resale estimate for each miss, enable **Include failed item sales for this base** in craft details and enter a failed item price.

| Calculation | Formula |
|---|---|
| Average attempts | 1 ÷ success chance |
| Average quantity | Average attempts × chance of reaching the step |
| Total spent | Sum of average quantities × unit prices, including bases |
| Optional recovery | (Average attempts − 1) × failed item sale price |
| Total profit | One finished item sale − total spent + optional recovery |

For example, with a guaranteed essence and a 5% chance on the orb, expect to use 20 bases, 20 essences and 20 orbs. At 20, 4 and 3 ex respectively, the total cost is 540 ex. Selling the finished item for 420 ex gives **−120 ex** with no recovery.

For the starter Vaal Greaves, choose **T3 maximum life** and **T3 cold resistance**. Greater Essence of the Body guarantees +100–119 life. The Greater Exalted Orb can then hit T3, T2 or T1 cold resistance. Their weights total 3,000 out of 50,050. This sequence needs about 16.68 sets of inputs per success.

Costs, profits and average attempts display up to two decimal places. For example, an average of 3.426 attempts displays as 3.43. PoCraft checks each amount before rounding. Amounts below 0.1 div display in chaos. Anything below 0.1 chaos displays in exalts, even when chaos is the selected currency. A value of exactly 0.1 keeps its unit. If the chaos rate is missing, small divine amounts go straight to exalts. Small exalt amounts retain extra digits. Zero keeps your chosen unit. Calculations and entered quotes keep their full precision.

![Divine display with smaller costs in chaos and exalts](docs/currency-display.png)

The Currency Exchange table keeps its fixed column units. It displays amounts below 0.01 chaos or divine as `<0.01`. A dash means a required quote or rate is missing. Actual costs and sale prices vary, so a positive estimate can still end in a loss.

## Prices and assumptions

- For multi-step results, stop when the remaining materials cannot reach the target. Each step’s cost is weighted by the chance of reaching it. The model accepts any qualifying roll order for the selected sequence.
- Searches can compare routes of different lengths when several rolls can contribute to a group. Stop as soon as the target is met. Only steps you reach cost materials. For four or more new affixes, the search repeats the same Exalted Orb and Omen combination on successive Exalted steps. Very broad combinations can produce a partial route list, which the planner flags. Single tier goals also include routes with one retry on an eligible miss. Multi-modifier orbs always finish their full set of draws. Other crafting actions have a separate calculator.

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

## Searching sequences and comparing starts

Choose **Deep search** to plan from the selected item, even a rare with no free slots. The right side starts with the existing selectable tiers and your Quick goals. Remove any you are willing to lose and add the tiers you want on the finished item. Deep search and **Compare bases** share this target. Editing the Quick target seeds a new one.

### Try the boots example

1. Select the sample **Vaal Greaves**, then **Deep search**. Remove Fire resistance from the right. Keep **Movement speed T2+** and **Maximum life T3+**. Add **Maximum mana T2+**. These minimums are 30%, 100 and 90.
2. Open **Search settings**. Leave the technique boxes clear to see all modeled methods. Check **Desecration**, **Fracture** and **Chaos spam** together to require all three in each recipe. A requirement can make some starts impossible within the step limit.
3. Choose **Best odds**, **Lowest cost** or **Fewest steps**. Open a sequence to see which roll to keep or lose, the item after each step, the conditions for retrying and the cost per base and per success.

![A six-step search from the selected boots](docs/deep-search.png)

4. Switch to **Compare bases**. The first two columns merge. The list includes the selected item, other eligible saved items of the same base type, and purchases at the selected item level with different combinations of the target modifiers. The white base has no explicit affixes. A magic item can have one prefix and one suffix. These three boots modifiers are prefixes, so the pairs appear on rares. This example has 12 starts including the selected boots, or 24 if you include pre-fractured purchases. A zero-step result means the item already meets the target.
5. Filter by a starting stat or rarity. Enter a separate buy price for each start. The **Trade** link searches the base, rarity, item level and supported minimums. Check actual free slots, fractures, intrinsic rolls and other affixes on the listing. Click **View routes** to page through that base's recipes.

![Starting items and the best sequence for each](docs/compare-bases.png)

### What the search counts

- A route is a sequence of instructions up to the first success. Changing the order, currency grade, Omen combination or required intermediate result can create a different route. Several routes can accept the same outcome. Their probabilities should never be added.
- The background worker shares calculations between equivalent items and ranks pages on demand. **Pause** and **Resume** control the search. Changing the target or search settings starts a new calculation. Large searches can take substantial time and memory.
- The default is six steps and one common spare family per side. These extra rolls can set up a fracture or a replacement. Raise **Max steps** up to 32 and select **All** spare families to broaden the search. By default the planner protects qualifying rolls during targeted removals. The option to lose wanted rolls also explores rerolling spares and postponing a reveal. Alchemy can replace the whole magic item.
- **Chaos spam** counts as one step with repeated charges. A miss can be retried if the same strategy can remove the new roll. Losing another modifier or being unable to target the miss ends that attempt. The **Repeat desecration** strategy can restore a free slot after an unsuccessful reveal. Other failed steps start over with another base. Failed bases have zero resale value in these modes.
- A step that accepts multiple tiers shows an example of a qualifying roll. Grouped targets use sufficient individual contributions and can miss other ways of splitting a total. Use **Chance per reveal** to test a specific assumption including the desired side and tier. It applies to all reveals in the search. Missing rates or prices show a dash. Missing material prices can be entered temporarily in a sequence. The sale price is shared by starts for the same final target.
- The search enumerates the modeled actions and intermediate outcomes within your settings. It cannot cover arbitrary recovery policies, every possible off-target roll or every bench outcome. Use **Special crafts** for manual actions such as catalyst bias, lord-specific reveals and unique or corruption outcomes. See the [calculation notes](DATA_SOURCES.md#multi-step-search).

## Path of Exile 2 1.0 crafting

Open **Omens** above the crafting results. Search by name, effect or currency. **Crafting Omens** lists 23 gear Omens. **Usable only** narrows the list to your current item. For example, 20 are available on the sample rare Ruby Ring. The browser explains what the others require. Nine utility Omens and four Expedition Sagas have their own groups.

![Searchable Omen browser for a rare Ruby Ring](docs/omens.png)

Choose a highlighted craft to select its material and Omen. **Combine with** lists compatible additions. **More crafting methods** jumps directly to a craft. You can also open **Special crafts** on a sample finished item. It starts with the average spend on the earlier steps. Give the new outcome a separate sale price.

- **Compare methods** compares a single application against one desired tier. It starts with the first selected tier when available. Change **Desired tier**, turn **Or better** on or off, or filter by **With Omens only** and **Replace modifiers**. Each row identifies the required loss, if any. Select a row to inspect the outcome and enter missing prices or estimates.
- **Exalt Omens** filters the additive routes on the main screen. Those routes keep the starting modifiers. Regal Orbs have no side-targeting Omen. Alchemy rolls four modifiers on a normal base. Using Alchemy on a magic item replaces its existing modifiers, so it appears in the separate comparison.
- **All materials** searches 646 entries, including the crafting Omens, 314 socketable augments, four shards, 42 uncut gem levels and five Wombgifts. **Recipes & other items** covers Runeforging, instilling, sockets, gem cutting, Waystones, Tablets and three-to-one bench recipes. The cost includes repeated ingredients. An independent recipe uses its own starting item price.

### Combining Omens

Sinistral targets prefixes and Dextral targets suffixes. The browser lists the following 23 crafting Omens by their full names.

| Trigger | Omens |
| --- | --- |
| Exalted Orb | Sinistral Exaltation, Dextral Exaltation, Greater Exaltation, Catalysing Exaltation |
| Chaos Orb | Sinistral Erasure, Dextral Erasure, Whittling |
| Orb of Annulment | Sinistral Annulment, Dextral Annulment, Light |
| Alloy, Perfect Essence or Corrupted Essence | Sinistral Crystallisation, Dextral Crystallisation |
| Desecration and reveal | Sinistral Necromancy, Dextral Necromancy, the Sovereign, the Liege, the Blackblooded, Putrefaction, Abyssal Echoes |
| Divine Orb | the Blessed, Sanctification |
| Orb of Chance | Chance, the Ancients |

- **Exaltation** can combine a side restriction with Greater Exaltation. Choose a second tier to target both rolls, or leave it open to count a hit in either position. Each draw excludes occupied families and filled sides. Catalysing Exaltation uses catalyst tags and consumes the quality. Enter a weight multiplier to test an estimate.
- **Removal and replacement** takes account of the modifier you want to lose. Erasure restricts the side removed by a Chaos Orb. The added affix can fill either open side. Whittling targets the lowest eligible modifier level, with equal odds for ties. Crystallisation works with Perfect and Corrupted Essences and Alloys.
- **Desecration** can combine Necromancy, one lord and Abyssal Echoes. On a full item the calculation includes the risk of losing a modifier. Enter the chance per reveal. The estimate assumes independent reveals and charges Echoes only on a first miss. When the base can be restored, you can pay for Light and Annulment after unsuccessful attempts.
- **Divine and Chance** account for retries on a retained base. A Divine Orb can target an individual numeric roll. Sanctification ends ordinary crafting and uses an estimated distribution. Omen of Chance saves the base on failure. An unwanted unique still consumes it. The Ancients guarantees a unique of the same class, with unknown odds for a specific unique.

![Abyssal Echoes, Sinistral Necromancy and the Liege on a Ruby Ring](docs/omen-combinations.png)

### Costs and follow-up crafts

For Forgemarks, Bloodmarks and Fracturing Orbs, select the affected modifier. The bench preview covers one mark at a time. Forgemark estimates use ordinary weights on the same side. A fracture protects a modifier from removal. Other actions include resistance conversion, Vaal enchantments, follow-up crafts on compatible corrupted items and quality costs by application count.

A guaranteed tier can still roll any value in its range. A dash means a required quote or probability is missing. **Test your own estimate** accepts a percentage when the outcome weights are unknown. For a random replacement with known removal odds, enter the probability conditional on the specified removal. The comparison labels probabilities that use estimated weights. A failed attempt starts over without resale unless the panel says the base is retained.

In this example, a 25 ex base and 5 ex of materials give an estimated 1,051.5 ex per success for the first row. Adding Whittling to Dextral Erasure changes which modifier you lose. The table uses the unrounded probabilities, illustrative prices and the optional estimate for missing weights.

![Comparison of Chaos Orb and Omen options with example prices](docs/omen-costs.png)

When a preview defines the next item, **Continue crafting** carries that outcome and its average cost into the next step. **Undo last step** restores the previous item. Keep the dialog open to retain your chain, estimates and temporary material quotes. Check any trade filters that cannot represent a special modifier.

## Model limits

The inventory pictures, rarity frames and Fontin typefaces are bundled for offline use. The artwork index covers all 1,320 bases in the local catalog, 340 crafting and currency entries and 298 named uniques. An unrecognized item displays a question mark. The planner uses its own window, controls and tier indicators. See [visual sources and credits](DATA_SOURCES.md#inventory-art-and-fonts).

PoCraft models regular affixes on recognized English equipment. The Quick search covers additive routes with Transmutation, Augmentation, Regal and Exalted orbs, basic Essences and Alchemy on normal bases. Deep search also considers replacement and setup steps. The separate material planner includes actions outside the tier picker. It uses pooled weights, level and slot limits and family exclusion. The picker supports regular explicit modifiers with a single numeric range and identifiable tiers. The minimum-level fallback keeps the highest available tier in otherwise excluded families. Modifier tiers with weight 0 or 1 are treated as missing. For an Essence with multiple eligible attributes, the exploratory model uses equal weights. Samples allow estimates with an assumed weight of 1,000. For imported items this requires opting in above the route list. Simulations exercise these assumptions. Unidentified affixes, special bases, aggregated hybrid lines, omitted item levels, unique or locked equipment and unmodeled mechanics can limit analysis. See [data sources](DATA_SOURCES.md).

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

