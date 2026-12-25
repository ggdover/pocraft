# PoCraft

A local desktop planner for Path of Exile 2. Compare the expected returns of several crafting methods on the same item. Runs without the game, a game account or a network connection.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

## Try it without PoE 2

1. Select one of the four bases on the left. Vaal Greaves starts with movement speed and fire resistance. The first target is T3 maximum life (+100–119) or better. The sample prices, including exchange rates, are illustrative.
2. Follow the material icons from left to right. Hover over a material for its name. II and III identify Greater and Perfect orbs that share artwork with the regular orb. Each row shows a complete example of a successful craft. Click a row to try another roll, compare trade listings or change its resale quote. Click a step’s probability to inspect the roll table and simulate 100,000 trials.
3. Press **Ctrl+V** to review copied English item text, then **Add to list**. You can also use **Add base** to paste or restore a sample. Hover an item in PoE 2 and press Ctrl+C, select an item in Path of Building's Items tab and [press Ctrl+C](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/ItemListControl.lua#L337-L340), or use a trade listing’s item copy control where available. PoCraft only reads the clipboard on request. The menu beside the base name lets you inspect, edit or remove it.
4. Open **Prices** to enter the base price, target tier resale price and material costs. Click a multi-step result or a result with a stronger guaranteed tier for its own sale price. Equipment quotes can use Exalted, Chaos or Divine Orbs. Enter the value of one Chaos or Divine in Exalted Orbs. Use the orb menu to change the bottom-right profit display. Missing quotes stay blank until entered.
5. The base list, selection and edits save automatically. **Save plan** keeps a separate snapshot. Opening a saved plan adds a working copy to the list. Both are stored in SQLite under `$XDG_DATA_HOME/pocraft` (normally `~/.local/share/pocraft`) on Linux and Electron's user data folder in `%APPDATA%` on Windows.

## Reading the item cards

The left column shows the full item name, base, item level, properties, requirements, implicit and explicit modifiers. Scroll it independently to browse more items. The gold border marks the selected item. Select a card to compare its crafts.

- Red **P2** means tier 2 prefix. Blue **S1** means tier 1 suffix. The right edge repeats each tier for quick comparison. **T1** is strongest and **T?** means unknown. A hybrid modifier has one tier across its stat lines. Advanced copy text takes precedence. Ordinary copies use the local pool when the roll matches a single tier.
- Hover over **+34% to Fire Resistance** to see **+34(31–35)%** and the source of the tier. Hover over the artwork to see all known ranges and socket information. Tabbing to a card also reveals its ranges. Fixed values show only the roll.
- A dotted underline marks reference properties, requirements or implicit ranges when the item text lacks them. Base values exclude adjustments to the item. Missing implicit rolls stay unknown. A copied listing price appears only on the starting item.

Open **Base details** beside the item name for the full listing. To compare it with the [trade reference](https://unstoppablepoe.com/img/trade/en/trade-resists.jpg), paste the [example boots](tests/fixtures/trade-boots.txt). These boots already have six affixes, so they open for inspection only.

![PoCraft item details for the example boots](docs/item-cards.png)

The right column uses the same item cards. **Teal rows with a diamond beside the tier** show what the craft added. For instance, the sample boots keep their movement speed and fire resistance. The first craft initially highlights +100 life and +36% cold resistance, the lowest rolls for its qualifying tiers.

- **Roll another success** in the craft details explores other qualifying outcomes. The example stays in sync across the list, hover preview, details and saved plan. A fixed outcome has no reroll button. Trade searches use the target minimums and profit still includes all attempts.
- New rare names are illustrative. Existing rares keep their names. Magic items use their rolled affix names. For an eligible retry, the first preview shows both the earlier miss and the successful second roll. Other examples can succeed on the first roll.
- The preview updates requirements and supported local properties such as armour, physical damage and attack speed. Rounded clipboard values, omitted stats, special quality effects and unrecognized interactions can affect these estimates.

## Choosing and pricing tiers

Try **Add base → T1 Strength boots** for level 82 magic boots with movement speed and +32 Strength. The example targets **Any T1 resistance**. Each Regal Orb grade has its own odds. The preview shows one successful roll. Hover over the group name to see every eligible minimum.

- Pick **Any T1 resistance** or **Any T1 attribute** under **Craft options → First modifier** to target the group directly. One qualifying suffix is enough. The tool sums the eligible weights for fire, cold, lightning and chaos resistance, or for Strength, Dexterity and Intelligence. Each must reach its own T1. The item level, occupied slots and existing families determine which members are available.
- To get maximum life first, select it under **First modifier** and choose **Any T1 resistance** under **Final modifier**. The planner compares two-step crafts, including eligible essence upgrades followed by Exalted Orbs. Only the first hit advances to the second step.
- Each group uses one resale estimate per set of required modifiers. Use the lowest plausible sale price across the qualifying outcomes. **Search finished item** requires the retained modifiers and at least one group member at its own minimum. For the sample boots, the elemental minimums are 41% and the chaos minimum is 24%.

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

For the sample Ironmail Gauntlets, 61.1 average attempts at 9 ex each cost 549.9 ex per finished item. If 100 players each have 62 bases, about 64 players will get at least one success. About 36 will use every base without a hit. The probability counts each successful player once, even if they make several items. Assuming independent attempts, the probability of at least one hit in `n` tries is `1 − (1 − p)ⁿ`, where `p` is the success probability on a fresh base.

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

To see the sample’s actual odds, expand **Any T1 resistance** on Vaal Greaves. Greater Essence of the Body guarantees +100–119 life. The boots already have fire resistance, so a Greater Exalted Orb can hit T1 cold, lightning or chaos resistance. Their weights total 2,250 out of 50,050. An average of 22.24 sets of inputs costs 600.60 ex. One sale at 420 ex gives **−180.60 ex**. All three outcomes share the same quote, so use a conservative price that also fits the least valuable one.

Displayed figures are rounded. Calculations use full precision. A dash means a required quote or rate is missing. Actual costs and sale prices vary, so a positive estimate can still end in a loss.

## Prices and assumptions

- For multi-step results, stop after the first miss. The cost of the next material is weighted by the chance of reaching it. Misses share a recovery quote. Successful crafts that share a rarity and set of target thresholds can use the same quote. When comparing Magic and Rare single-roll results, you can enter separate resale quotes.
- **Craft options** lets you change the first target, minimum tier and sort order. The planner suggests up to two further modifiers after a hit, prioritizing movement speed and resistances when available. The list is a selection of possible sequences. Choosing **Retry on a miss** instead models at most one follow-up when the first roll leaves room for the original target.
- Each base has its own league and quotes. Changing the selected base’s league clears its prices. Use the arrows in craft details to review prefilled official searches and enter conservative resale values. Verify filters before relying on listings. Miss searches are broad and can include successes.
- The league menu accepts an optional GGG Currency Exchange JSON digest including `markets` and `next_change_id`. Direct market volume ratios against Exalted Orbs update matching quotes for bases in that league. Fetching a digest requires your registered public client ID and contact. Do not supply a client secret or account cookie. PoCraft only requests a digest when you click **Refresh prices**. It never submits background searches, reads the trade site, controls the game or buys items.

## Model limits

The inventory pictures, rarity frames and Fontin typefaces are bundled for offline use. The artwork index covers all 1,258 bases in the local catalog, 39 crafting and currency entries and 298 named uniques. An unrecognized item displays a question mark. The planner uses its own window, controls and tier indicators. See [visual sources and credits](DATA_SOURCES.md#inventory-art-and-fonts).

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

