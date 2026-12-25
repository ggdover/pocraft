# PoCraft

A local desktop planner for Path of Exile 2. Compare the expected returns of several crafting methods on the same item. Runs without the game, a game account or a network connection.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

## Try it without PoE 2

1. Select one of the four bases on the left. Vaal Greaves starts with movement speed and fire resistance. The first target is +110 maximum life or better. The sample prices, including exchange rates, are illustrative.
2. Follow the material icons from left to right. Hover over a material for its name. II and III identify Greater and Perfect orbs that share artwork with the regular orb. Each row shows a complete example of a successful craft. Click a row to try another roll, compare trade listings or change its resale quote. Click a step’s probability to inspect the roll table and simulate 100,000 trials.
3. Press **Ctrl+V** to review copied English item text, then **Add to list**. You can also use **Add base** to paste or restore a sample. Hover an item in PoE 2 and press Ctrl+C, select an item in Path of Building's Items tab and [press Ctrl+C](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/ItemListControl.lua#L337-L340), or use a trade listing’s item copy control where available. PoCraft only reads the clipboard on request. The menu beside the base name lets you inspect, edit or remove it.
4. Open **Prices** to enter the starting value, single-modifier resale value, miss recovery and materials. Click a multi-step row for its own successful sale price. Equipment quotes can use Exalted, Chaos or Divine Orbs. Enter the value of one Chaos or Divine in Exalted Orbs. Use the orb menu to change the bottom-right profit display. Missing quotes stay blank until entered.
5. The base list, selection and edits save automatically. **Save plan** keeps a separate snapshot. Opening a saved plan adds a working copy to the list. Both are stored in SQLite under `$XDG_DATA_HOME/pocraft` (normally `~/.local/share/pocraft`) on Linux and Electron's user data folder in `%APPDATA%` on Windows.

## Reading the item cards

The left column shows the full item name, base, item level, properties, requirements, implicit and explicit modifiers. Scroll it independently to browse more items. The gold border marks the selected item. Select a card to compare its crafts.

- A roll such as **+34(31–35)% to Fire Resistance** means the item has +34% and that tier rolls from +31% to +35%. Fixed values show only the roll. A hybrid modifier shares one tier across both values.
- **T1** is strongest. Hover over an explicit modifier for its affix name and the source of its tier. Advanced copy text takes precedence. Ordinary copies use the local pool when the roll matches a single tier. **T?** marks an unresolved tier. Unique effects do not automatically get ordinary affix tiers.
- **Base** marks reference properties, requirements or implicit ranges when the item text lacks them. Base values exclude adjustments to the item. Missing implicit rolls stay unknown. These references only affect the display.

The right column uses the same item cards. **Teal diamonds** mark new modifiers. For instance, the sample boots keep their movement speed and fire resistance. The first craft adds +115 life and +38% cold resistance in the initial preview. Each value shows its tier’s full range even when only part of that range meets the goal.

- **Roll another success** in the craft details explores other qualifying outcomes. The example stays in sync across the list, hover preview, details and saved plan. A fixed outcome has no reroll button. Trade searches use the target minimums and profit still includes all attempts.
- New rare names are illustrative. Existing rares keep their names. Magic items use their rolled affix names. For an eligible retry, the first preview shows both the earlier miss and the successful second roll. Other examples can succeed on the first roll.
- The preview updates requirements and supported local properties such as armour, physical damage and attack speed. Rounded clipboard values, omitted stats, special quality effects and unrecognized interactions can affect these estimates.

## Cost per successful craft

Choose **Expand costs** beneath a result. The first row shows your success chance, the average number of attempts to get one success, and the chance of at least one success in that many attempts rounded up. For a 5% chance, the average is 20 attempts. In 20 independent tries the chance of at least one success is about 64.15%.

The table lists the average quantities, unit prices and totals for a single success. Each new attempt uses a new base. Materials used only on some attempts have lower counts. Hover over a quantity to see the calculation. Click the step odds to inspect the eligible weights or qualifying rolls. **Edit prices** updates the open breakdown.

Try **Vaal Greaves → Craft options → Accept all rolls → Done**. Expand the **Any T1 resistance** row with Greater Essence of the Body and Greater Exalted Orb. The essence guarantees +100–119 life on these boots. The default +110 minimum accepts 10 of 20 rolls. Lowering it to +100 lets every pair continue to the orb. The boots already have fire resistance, so the eligible T1 weights are 1,000 cold, 1,000 lightning and 250 chaos out of 50,050 total. This works out to 22.24 bases, essences and orbs per success on average. The preview shows one qualifying resistance. All qualifying outcomes share the successful resale price.

| Calculation | Formula |
|---|---|
| Average attempts | 1 ÷ success chance |
| Average quantity | Average attempts × chance of reaching the step |
| Net cost per success | Total base and material costs − (average attempts − 1) × miss resale |
| Profit per success | Finished item sale − net cost per success |
| Profit per attempt | Profit per success ÷ average attempts |

Displayed figures are rounded. The calculations use full precision. A dash means a required quote or rate is missing. Enter 0 for misses you discard.

## Prices and assumptions

The bottom-right number is **expected profit per attempt**. It equals the probability-weighted resale value minus the starting value and average material cost. Green indicates profit and red indicates loss. A positive estimate can still lose currency on an individual attempt.

- For multi-step results, stop after the first miss. The cost of the next material is weighted by the chance of reaching it. Misses share a recovery quote. Successful crafts that share a rarity and set of target thresholds can use the same quote. When comparing Magic and Rare single-roll results, you can enter separate resale quotes.
- **Craft options** lets you change the first target, minimum and sort order. The planner suggests up to two further modifiers after a hit, prioritizing movement speed and resistances when available. The list is a selection of possible sequences. Choosing **Retry on a miss** instead models at most one follow-up when the first roll leaves room for the original target.
- Each base has its own league and quotes. Changing the selected base’s league clears its prices. Use the arrows in craft details to review prefilled official searches and enter conservative resale values. Verify filters before relying on listings. Miss searches are broad and can include successes.
- The league menu accepts an optional GGG Currency Exchange JSON digest including `markets` and `next_change_id`. Direct market volume ratios against Exalted Orbs update matching quotes for bases in that league. Fetching a digest requires your registered public client ID and contact. Do not supply a client secret or account cookie. PoCraft only requests a digest when you click **Refresh prices**. It never submits background searches, reads the trade site, controls the game or buys items.

## Model limits

The inventory pictures, rarity frames and Fontin typefaces are bundled for offline use. The artwork index covers all 1,258 bases in the local catalog, 39 crafting and currency entries and 298 named uniques. An unrecognized item displays a question mark. The planner uses its own window, controls and tier indicators. See [visual sources and credits](DATA_SOURCES.md#inventory-art-and-fonts).

PoCraft models regular affixes on recognized English equipment. It compares eligible Transmutation, Augmentation, Regal and Exalted orbs and matched non-perfect essences. It uses pooled weights, level and slot limits, family exclusion and uniform within-tier rolls. The minimum-level fallback keeps the highest available tier in otherwise excluded families. Modifier tiers marked with weight 1 are treated as missing. Samples allow estimates with an assumed weight of 1,000. For imported items this requires opting in through **Craft options**. Simulations exercise these assumptions. Unidentified affixes, special bases, aggregated hybrid lines, omitted item levels, unique or locked equipment and unmodeled mechanics can limit analysis. See [data sources](DATA_SOURCES.md).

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

