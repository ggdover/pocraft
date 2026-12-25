# PoCraft · PoE 2 crafting profit planner

The planner should answer one question for a pasted item. **Should I sell it as it is, or does a particular craft make enough extra money to justify the risk?** For a prospective purchase, it should also show what I can afford to pay.

This brief summarizes the December 24 phone conversation “Research PoE 2 Trade APIs”, including the v1.1 weighting update and the Linux handoff. The earlier ideas about watching individual listings and catching mispriced uniques were exploratory. The user switched to a local crafting planner.

## Subsequent desktop requirements

As of v0.7.0 the planner counts every value in the selected tier or better. Finished item searches start at the weakest qualifying rolls. The displayed profit is the value of one finished sale less all expected base and material costs until that success. Failed item resale is optional and defaults to zero. See the [current calculations](README.md#cost-per-successful-craft). The phone examples below describe the earlier model.

## What the user asked for

1. Copy an item in PoE 2 with Ctrl+C and paste the game's clipboard text into the planner. Start from the actual item, including valuable existing modifiers. Support a broad range of bases and explain any unsupported cases.
2. Provide a button that opens a matching search on the official trade site. A blank base and the item being evaluated can have very different prices. Use the purchase cost or the value forgone by crafting an owned item, as appropriate.
3. Analyze eligible crafting options locally. For each option, show the steps, materials, quantities and resulting item previews. Highlight what changes and which modifiers survive.
4. Provide separate trade searches for the original item and each meaningful outcome, including lower-value results. The desired experience is to capture comparable equipment prices automatically after the user opens a search.
5. Price crafting materials automatically through GGG's Currency Exchange API. Convert prices into the same unit before comparing strategies.
6. Calculate modifier odds for each currency automatically. Show what a hit, a partial success or a miss means for profit. Rank strategies and show losses plainly, including when every option loses money.

## What the v1.1 plan adds

- **Modifier pool.** Use patch-specific weights from PoE2DB or another permitted source. Filter by base, item level, available tiers, existing modifiers, blocked groups, open prefix and suffix slots, and the currency's rules. Apply any weight adjustments before calculating odds.
- **Target rolls.** Distinguish hitting the modifier from hitting an eligible tier and rolling a high enough value within it. Sum all qualifying outcomes. For supported crafts the user should never have to guess a success percentage.
- **Multiple steps.** Recalculate the eligible pool after each outcome. A miss can block a later roll. Charge a later material only on paths that use it. Account for failed items' recovery value. Use exact calculations where tractable and Monte Carlo simulation for complex strategies.
- **Explainability.** Include a “Why these odds?” view with data source, patch, confidence and assumptions. Flag estimates and missing data. Keep an unknown probability or price distinct from zero.
- **Comparison and history.** Show expected profit, ROI, failure probability and maximum purchase price. Save analyses and prices locally. Show when prices were observed and distinguish asking prices from realized sales.

## Economics

For each outcome, subtract the starting item's cost and materials actually spent from its resale value. Weight those profits by their probabilities to get expected profit per attempt.

```text
expected profit = expected resale − starting item cost − expected material cost
maximum base bid = expected resale − expected material cost − desired profit
```

In the phone example, boots cost 20 ex, a roll of at least +110 life sells for 100 ex and a miss recovers 18 ex. These are illustrative inputs.

| Currency | Cost | Hit chance | Expected resale | Expected profit | Break-even base bid |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 1 ex | 5.00% | 22.10 ex | +1.10 ex | 21.10 ex |
| B | 7 ex | 10.53% | 26.63 ex | −0.37 ex | 19.63 ex |

A ranks first despite losing 3 ex on 95% of attempts. B more than doubles the chance of success, but the improvement fails to cover its extra cost. Both the average and the risk matter.

## Trade integration and open decisions

The user wants as much automation as possible within GGG's rules. The phone discussion left permission for live equipment price extraction unresolved. It proposed keeping that operation behind a replaceable pricing component. Manual quotes and a simulated provider let the full workflow run until a permitted live source is available.

Generate filters locally and open the official site on a user click. Verify support for prefilled links separately from permission to collect results. The proposed design avoids background trade polling, account cookies, undocumented trade requests and automated game actions. Check current policies before enabling live integrations.

Development targets Linux in the existing project root. A local browser UI using TypeScript, React, Node.js and SQLite was suggested. The stack remains flexible.

## Verification still to reconcile

The conversation describes a Linux archive named `PoE2-Craft-Planner-Linux.zip` with `poe2-handoff/REQUIREMENTS.md`, `START-HERE.md` and `fixtures/`. This brief was reconstructed from the conversation. The archive and its 24 acceptance tests have yet to be checked locally.

Checks specifically mentioned include clipboard parsing, craft suggestions, currency conversion, missing prices, late quotes arriving after switching items, synthetic weighted pools, conditional material costs, blocked follow-up rolls, the boots comparison above and a 100,000-attempt simulation against known odds. Reconcile these with the original fixtures and section 3 trade restrictions when available.
