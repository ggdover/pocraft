# PoCraft

A local desktop planner for Path of Exile 2. Compare the expected returns of several crafting methods on the same item. Runs without the game, a game account or a network connection.

## Run an archive

**Linux** — Extract the tarball and run `./run-linux.sh` from the extracted PoCraft folder. The small Linux host uses system Python 3, GTK 3 and WebKitGTK 4.1 via PyGObject. On Ubuntu or Debian with missing libraries, install `python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1`. No Node installation is needed for the archive.

**Windows x64** — Extract the entire ZIP into its own folder and run `PoCraft.exe`. Keep the neighboring runtime files in place. This development build is unsigned.

## Try it without PoE 2

1. Open the planner. The built-in Vaal Greaves sample has movement speed and fire resistance. The default target is at least +110 maximum life. The equipment prices and material costs are examples.
2. Select a row to inspect the outcome. **Why these odds?** explains the weighted rolls and can run 100,000 trials. **Follow up on a miss** adds at most one extra roll when the first leaves a way to hit the target.
3. **Import item** offers four example texts. Open the code icon on the starting item to inspect or edit the raw text. In-game, hover an item and press Ctrl+C. In Path of Building, select an item in the Items tab and press Ctrl+C. See the [copy handler](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/ItemListControl.lua#L337-L340). On trade listings use an item copy control where available. Paste with Ctrl+V or use the clipboard button. The app does not monitor the clipboard.
4. For a real comparison, enter starting value and realistic resale quotes in Exalted Orbs. For Divine Orb listings, click the ex unit beside the quote, select div and enter the exchange rate if absent. Enter material costs in Exalted Orbs in the table. Use the arrow icons to review prefilled official searches. Filter support varies. Verify comparable listings and enter your own prices. Miss searches are broad and can include successes.
5. The current draft is kept locally. **Save plan** records a snapshot including all entered costs in a local SQLite database. Linux uses `$XDG_DATA_HOME/pocraft` (normally `~/.local/share/pocraft`). Windows uses Electron's user data folder in `%APPDATA%`. Keep copies of valuable plans before removing app data.

## Prices and assumptions

The league menu accepts a league name and an optional GGG Currency Exchange JSON digest. Import the original hourly JSON, including `markets` and `next_change_id`. Direct market volume ratios against Exalted Orbs are used. The optional fetch requires your registered public client ID and contact. Do not supply a client secret or account cookie. The app only requests a digest when you click Refresh prices. It never submits background searches, reads the trade site, controls the game or buys items.

Expected profit equals probability-weighted resale minus starting value and expected materials. ROI divides that profit by total expected cost. Break-even base is the maximum starting value for zero expected profit. Misses share the recovery quote. If both Augmentation and Regal are offered, enable separate Magic resale values when appropriate. Review the resale quotes for different thresholds and strategies. Unknown prices remain blank and prevent profit ranking until entered.

This version models regular affixes on recognized English equipment, one numeric target at a time. It compares eligible Transmutation, Augmentation, Regal and Exalted orbs and matched non-perfect essences. It uses pooled weights, level and slot limits, family exclusion and uniform within-tier rolls. The minimum-level fallback keeps the highest available tier in otherwise excluded families. Modifier tiers marked with weight 1 are treated as missing. Optional exploratory mode substitutes 1,000. The simulation tests the model, not the live game. Unidentified affixes, special bases, aggregated hybrid lines, omitted item levels, unique or locked equipment and unmodeled mechanics can limit analysis. See [data sources](DATA_SOURCES.md).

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

