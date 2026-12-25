# Reference data and credits

PoCraft is an independent, non-commercial planner. This product isn't affiliated with or endorsed by Grinding Gear Games in any way. Path of Exile game data © Grinding Gear Games. PoCraft retains its own app icon and wordmark. Inventory art and item frames belong to Grinding Gear Games.

## Offline catalog · 2026-12-25

The gameplay tables under `src/data` are normalized, combined and deduplicated extracts. The data adaptation is shared under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), subject to rights in the underlying game data. Keep the credits and share-alike terms with any redistributed data.

- [PoE2DB](https://poe2db.tw/us/Modifiers) supplies the regular modifier pools, affix names, levels, stat ranges and community weights. The page for each pool in `pools.json` is `https://poe2db.tw/us/<pool>#ModifiersCalc`, for example [strength boots](https://poe2db.tw/us/Boots_str#ModifiersCalc). We found no documented public modifier-weight API for PoE2DB. **Refresh prices** updates exchange data only. Odds use the dated local catalog rebuilt from the saved modifier tables. See [Krakenbul and the Prohibited Library's weighting work](https://poe2db.tw/us/weightings), [minimum modifier level](https://poe2db.tw/us/Minimum_Modifier_Level) and [Greater Essence of the Body](https://poe2db.tw/us/Greater_Essence_of_the_Body). Game patch compatibility must be checked after updates.
- [Path of Building Community for PoE 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Data) supplies base names, essence mappings and stat IDs. The importer was developed against the [item serialization logic](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/Item.lua), [Items tab documentation](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/help.txt), [in-game copy example](https://github.com/Kvan7/Exiled-Exchange-2/issues/432) and [trade clipboard variants](https://github.com/Ryziou/poe2-item-converter). Sample items are synthetic.
- The [PoE 2 Wiki](https://www.poe2wiki.net/wiki/Version_0.5.0) documents transmutation and augmentation minimum levels. Special rules outside the modeled pool may change the result.
- Equipment searches are experimental user-opened links to [the official trade site](https://www.pathofexile.com/trade2/search/poe2/Standard). Equipment prices require user input. The [GGG exchange feed](https://www.pathofexile.com/developer/docs/reference#currencyexchange) provides historical hourly aggregates. Follow [GGG's developer policies](https://www.pathofexile.com/developer/docs) before configuring access.

## Exchange and special crafting

PoCraft uses completed hours from [GGG's Currency Exchange](https://www.pathofexile.com/developer/docs/reference#currencyexchange). The default desktop source is [PoE2 Scout’s public API](https://github.com/poe2scout/poe2scout#api). Its [exchange worker](https://github.com/poe2scout/poe2scout/blob/main/net/Poe2scout.CurrencyExchange.Worker/PoeCurrencyExchangeClient.cs) reads the official feed. The app requests `ExchangeSnapshot` and `SnapshotPairs` under `https://api.poe2scout.com/poe2/Leagues/{league}/`. It checks that all pairs share one snapshot ID and their volume matches the summary, then calculates ratios from the two traded quantities. Direct registered GGG access and offline JSON imports use the same pricing logic. Prices on [PoE2 Scout](https://poe2scout.com/poe2/conquerors/economy/currencies/currency) and [poe.ninja](https://poe.ninja/poe2/economy/conquerorsofwraeclast/currency) are useful comparisons.

Compare [currency descriptions](https://poe2db.tw/us/Currency) and the [minimum modifier level rule](https://poe2db.tw/us/Minimum_Modifier_Level) with the selected pool, e.g. [Strength boots](https://poe2db.tw/us/Boots_str#ModifiersCalc). The minimum-level comparison keeps the base, occupied slots, existing affix families and any Omen restriction fixed. It compares the initial roll with and without the orb’s minimum.

Special action rules and images use PoE2DB's [Omens](https://poe2db.tw/us/Omen), [Abyss](https://poe2db.tw/us/Abyss), [Conquerors of Wraeclast](https://poe2db.tw/us/Conquerors_of_Wraeclast), [Forgemarks](https://poe2db.tw/us/Forgemarks), [Bloodmarks](https://poe2db.tw/us/Bloodmarks), [Vaal Orb](https://poe2db.tw/us/Vaal_Orb), [Chaos Orb](https://poe2db.tw/us/Chaos_Orb) and [Orb of Annulment](https://poe2db.tw/us/Orb_of_Annulment). Also see the wiki's [desecrated modifiers](https://www.poe2wiki.net/wiki/Desecrated_modifier) and [corruption](https://www.poe2wiki.net/wiki/Corrupted). The selected outcome previews do not infer probabilities from missing weights.

Run `python3 scripts/special.py /path/to/cache` with the saved pool pages, the PoB Community exchange ID mapping saved as `curnames.lua` and a `market11` subdirectory of English Omen pages named by slug and original PoE2DB inventory WebPs named by currency ID. The script indexes the desecrated, bloodmark and corrupted pools. The extra inventory images in `public/poe2/Exchange` are © Grinding Gear Games. Each item's English name in `exchangeNames.json` identifies the corresponding PoE2DB page.

## Rebuilding the regular pools

To rebuild the snapshot offline, place saved PoE2DB pages named after each pool (for example `Boots_str.html`) alongside the corresponding PoB `src/Data/Bases/*.lua` files, `ModItem.lua` and `Essence.lua` in a flat directory. Run `python3 scripts/catalog.py /path/to/reference-directory` and review the diff. Three all-attribute variants of gloves, helmets and boots lack matching public tables and are inspection-only. Test for changes before replacing data.

## Item details

The equipment reference in `src/data/equipment.json` comes from [Path of Building Community's PoE 2 base definitions](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Data/Bases). Rebuild it with `python3 scripts/equipment.py /path/to/reference-directory` after rebuilding the modifier catalog. For duplicate base names the script retains only matching property groups. Cross-checks include [Vaal Greaves](https://poe2db.tw/us/Vaal_Greaves) and [Ruby Ring](https://poe2db.tw/us/Ruby_Ring).

The finished target uses the [total elemental resistance trade filter](https://almost.trade/articles/poe2-trade-filters-explained). The planner sums fire, cold and lightning locally. It considers integer resistance rolls within each tier equally likely and uses the remaining shortfall to decide when to stop. Conditional step probabilities and cost estimates come from the local model in `src/solver.ts`. PoCraft does not retrieve listings.

For plain item text, PoCraft checks all numeric rolls against the local PoE2DB pool. It estimates the [modifier tier](https://www.poe2wiki.net/wiki/Tier) by ordering tiers with the same side, family and stat wording by descending level requirement across that base. Item level limits what can roll without changing a tier's number. Patch differences, special modifiers and combined stats can limit this estimate. Explicitly copied ranks and ranges take priority.

The completed item preview uses Path of Building's [affix names and level requirements](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/Item.lua#L2493-L2515), [local weapon and defence calculations](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/Item.lua#L2748-L2855) and [attribute requirements](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/cce19dded62c037ef570ebbcb7080dc18adb83cb/src/Classes/Item.lua#L3174-L3176) as references. Initial previews show the lowest roll of a qualifying tier. The success calculation counts each qualifying tier’s full weight. Finished item trade links use the minimum qualifying values even after a preview reroll. Alternate previews sample successful paths, including the conditional second roll for eligible retries. Newly generated [rare names](https://www.poe2wiki.net/wiki/Rarity) are random in game, so PoCraft uses illustrative names.

## Path of Building Community license

Copyright (c) 2016 David Gowor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Inventory art and fonts

- Inventory artwork © Grinding Gear Games. The unmodified images in `public/poe2/` use the paths published on [PoE2DB](https://poe2db.tw/us/), including [Vaal Greaves](https://poe2db.tw/us/Vaal_Greaves), [Currency](https://poe2db.tw/us/Currency) and [Essence](https://poe2db.tw/us/Essence). For each entry in `src/data/art.json`, the source is `https://cdn.poe2db.tw/image/Art/2DItems/` followed by the path and `.webp`. The price control uses [Gold](https://poe2db.tw/us/Gold) from `Currency/Ruthless/CoinPileTier2.webp`. The data license above does not cover the artwork.
- [Sidekick’s PoE 2 item headers](https://github.com/Sidekick-Poe/Sidekick/tree/7b9dce288bbfcb5138f752be57651735d9d3767f/src/Sidekick.Common.Ui/wwwroot/images/items/poe2) provide the PNG frame segments in `public/headers/`. The palette draws on [Sidekick's item styles](https://github.com/Sidekick-Poe/Sidekick/blob/7b9dce288bbfcb5138f752be57651735d9d3767f/src/Sidekick.Common.Ui/Styles/poe.css).
- The centered item layout, class labels, separators, tier markers and price note use the [rare boots](https://unstoppablepoe.com/img/trade/en/trade-resists.jpg) and [unique belt](https://unstoppablepoe.com/img/trade/en/price-fixing.jpg) screenshots in [Unstoppable PoE’s trade guide](https://unstoppablepoe.com/en/guides/trade/) as visual references. The UI test checks the first pair of boots against the displayed rolls and tiers. PoCraft shows the item itself and omits the site's search-specific totals and seller controls. PoCraft adds right-hand tier labels, teal highlights and diamonds for new modifiers, and dotted underlines for catalog values.
- [Craft of Exile](https://www.craftofexile.com/?game=poe2) and [PoE2DB](https://poe2db.tw/us/Perfect_Exalted_Orb) use the same underlying image for multiple orb grades. PoCraft overlays II and III to distinguish Greater and Perfect orbs. These labels and the desktop controls are specific to PoCraft.
- [Fontin](https://www.exljbris.com/fontin.html) © Jos Buivenga, exljbris Font Foundry. Regular, Bold and SmallCaps are embedded in the application stylesheet under the [free font license for direct downloads](https://www.exljbris.com/eula.html). See also [Sidekick's font declarations](https://github.com/Sidekick-Poe/Sidekick/blob/7b9dce288bbfcb5138f752be57651735d9d3767f/src/Sidekick.Common.Ui/Styles/fonts.css). Keep the attribution beside the font declarations. The font files may not be redistributed separately without the foundry's permission.

### Rebuilding visual references

The app and its normal build use the checked-in assets. No game installation, font installation, live image requests or downloaded reference pages are needed.

For a catalog refresh, add the English PoE2DB Currency and Essence pages, the Boots and Modifiers overview pages (`boots.html` and `mods.html`), any missing base pages named after their English slugs, and Path of Building's currency ID map (`curnames.lua`) to the reference directory. Run `python3 scripts/artwork.py --catalog /path/to/reference-directory`, review the diff, then run `python3 scripts/artwork.py --fetch` to fill missing images. The fetcher skips cached paths. Run `npm test` and `npm run test:ui` to verify catalog coverage and offline decoding.

To refresh Fontin, use the PC TrueType archive from the foundry page above and run `python3 scripts/fontin.py /path/to/archive.zip`. Only the embedded stylesheet belongs in this project.

## Sidekick license

MIT License

Copyright (c) 2020 Dominique Alexandre

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Lucide application controls

ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2023 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2025.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The MIT License (MIT) (for portions derived from Feather)

Copyright (c) 2013-2023 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
