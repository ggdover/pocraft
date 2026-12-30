import { useState } from 'react'
import type { Route, Step } from './routes'
import { Dices, ArrowUpRight } from 'lucide-react'
import { Dialog, pct } from './controls'
import { Material } from './inventory'
import { simulate, type Strategy, type Target } from './engine'
import { bounds, rankOf, type Item } from './item'
import { searchGoal } from './market'
import { weightTotals } from './breakdown'

export function Odds({
  plan,
  openWeights,
  sequence,
  onStep,
  target,
  close,
  item,
  min,
}: {
  plan: Strategy
  openWeights: () => void
  sequence?: Route
  onStep: (s: Step) => void
  target: Target
  close: () => void
  item: Item
  min: number
}) {
  const [sim, set] = useState<ReturnType<typeof simulate>>()
  const [all, setAll] = useState(false)
  if (plan.draws)
    return (
      <Dialog title="Why these odds?" close={close}>
        <div className="row method">
          <Material method={plan} />
          <b>{plan.label}</b>
          <b className="push goldText">{pct(plan.success)}</b>
        </div>
        <p>{sequence?.goals?.map(searchGoal).join(' · ') ?? searchGoal({ target, min })}</p>
        <p>
          One use rolls {plan.draws} modifiers. Each roll excludes occupied families and filled sides. The
          calculation sums the probabilities of all orders that meet every minimum, including rolls unrelated
          to your targets.
        </p>
        {plan.omen && (
          <p>
            Pay for {plan.extraOmen ? plan.extraOmen.label + ', ' : ''}
            {plan.omen.label} and one orb each time you reach this step.{' '}
            {plan.restrict && 'Both rolls are restricted to ' + plan.restrict.toLowerCase() + 'es.'}
          </p>
        )}
        {plan.floor > 0 && (
          <p>
            Minimum modifier level {plan.floor}. Families entirely below this level keep their highest
            eligible tier.
          </p>
        )}
        {plan.placeholder && <p>Exploratory calculation using 1,000 for missing weights.</p>}
        <button className="text" onClick={openWeights}>
          PoE2DB weights <ArrowUpRight />
        </button>
      </Dialog>
    )
  const pool = plan.conditional?.() ?? plan.rolls
  const relevant = all
    ? pool
    : pool.filter((r) =>
        plan.conditional || target.alternatives ? r.hit > 0 : r.tier.family === target.family,
      )
  const weights = weightTotals(plan)
  const base = pool.reduce((s, r) => s + r.chance * r.hit, 0)
  return (
    <Dialog title="Why these odds?" close={close} wide>
      {sequence && sequence.steps.length > 1 && (
        <div className="routeOdds">
          <b>
            {sequence.steps[0].finish !== undefined
              ? 'Finish by step · ' + sequence.steps.map((s) => pct(s.finish!)).join(' + ')
              : sequence.steps.map((s) => pct(s.method.success)).join(' × ')}{' '}
            ≈ {pct(sequence.success)} per base
          </b>
          <div className="row">
            {sequence.steps.map((s, i) => (
              <button
                type="button"
                aria-pressed={s.method === plan}
                className="text"
                key={i}
                onClick={() => onStep(s)}
              >
                <Material method={s.method} size={24} />
                Step {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="row method">
        <Material method={plan} size={46} />
        <div>
          <b>{plan.label}</b>
          <small>
            {sequence?.goals?.map(searchGoal).join(' · ') ?? searchGoal({ target, min })} · Item level{' '}
            {item.level}
          </small>
        </div>
        <b className="push goldText">{pct(plan.success)}</b>
      </div>
      <p>
        {plan.choices ? (
          'This Essence can roll multiple attributes. The model splits their chances equally among eligible outcomes.'
        ) : plan.conditional ? (
          <>
            {plan.fixed
              ? 'The essence fixes the tier. '
              : 'Each roll uses the eligible modifier weights after previous hits. '}
            {plan.omen &&
              plan.omen.label +
                ' restricts the roll to ' +
                (plan.restrict === 'Prefix' ? 'prefixes. ' : 'suffixes. ')}
            {plan.floor > 0 && 'Minimum modifier level ' + plan.floor + '. '}
            Only rolls that can still reach every minimum count. The table averages over the items that reach
            this step. A partial tier counts only its qualifying values.
          </>
        ) : plan.fixed ? (
          'This essence guarantees a qualifying tier. Every roll in its range succeeds.'
        ) : plan.omen ? (
          plan.omen.label +
          ' limits this roll to eligible ' +
          (plan.restrict === 'Prefix' ? 'prefixes' : 'suffixes') +
          '. Any retry uses its normal pool.'
        ) : (
          'Each qualifying tier contributes its entire weight. The pool includes all eligible prefixes and suffixes.'
        )}
      </p>
      {!plan.fixed && !plan.choices && !plan.conditional && (
        <p>
          {plan.rolls.length} eligible tiers after existing modifiers and slot limits.{' '}
          {plan.floor > 0
            ? 'Minimum modifier level ' +
              plan.floor +
              '. The highest available tier stays eligible when the entire family falls below the floor.'
            : ''}
        </p>
      )}
      {plan.beforeFloor && (
        <div className="floorComparison">
          <span>
            Without minimum
            <b>{plan.beforeFloor.chance === null ? 'Unknown' : pct(plan.beforeFloor.chance)}</b>
            <small>{plan.beforeFloor.tiers} tiers</small>
          </span>
          <span>
            Level {plan.floor}+<b>{pct(base)}</b>
            <small>{plan.rolls.length} tiers</small>
          </span>
          <span>
            Removed<b>{plan.beforeFloor.tiers - plan.rolls.length}</b>
            <small>lower tiers</small>
          </span>
        </div>
      )}
      {plan.placeholder && (
        <p className="goldText">
          Exploratory calculation. Missing weights use 1,000. Multiple eligible Essence outcomes use equal
          odds.
        </p>
      )}
      <div className="row poolTools">
        {!plan.fixed && (
          <label className="check">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            Show all eligible tiers
          </label>
        )}
        <button className="text push" onClick={openWeights}>
          PoE2DB weights <ArrowUpRight />
        </button>
      </div>
      <div className="scroll poolTable" key={String(all)}>
        <table className="odds">
          <thead>
            <tr>
              <th>Affix</th>
              <th>Level</th>
              <th>Range</th>
              <th>Weight</th>
              <th>Tier chance</th>
              <th>{plan.conditional ? 'Qualifies' : 'Counts'}</th>
            </tr>
          </thead>
          <tbody>
            {relevant.map((r, i) => {
              const range = bounds(r.tier.text)
              return (
                <tr key={i}>
                  <td>
                    {all || plan.conditional
                      ? r.tier.side + ' · ' + r.tier.name
                      : target.alternatives
                        ? r.tier.family.replace('Resistance', '') + ' T1'
                        : 'T' + rankOf(r.tier, item.pool) + ' · ' + r.tier.name}
                  </td>
                  <td>{r.tier.level}</td>
                  <td>
                    {all || plan.conditional || !range
                      ? r.tier.text
                      : range.low === range.high
                        ? range.low
                        : range.low + '–' + range.high}
                  </td>
                  <td>
                    {plan.fixed
                      ? 'Fixed'
                      : plan.choices
                        ? 'Equal'
                        : r.tier.weight <= 1
                          ? '1,000*'
                          : r.tier.weight}
                  </td>
                  <td>{pct(r.chance)}</td>
                  <td className={r.hit ? 'positive' : ''}>
                    {r.hit > 0 && r.hit < 1 - 1e-10 ? pct(r.hit) : r.hit ? 'Yes' : 'No'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!plan.fixed && !plan.choices && !plan.conditional && (
        <p>
          Qualifying weight{' '}
          <b>
            {weights.qualifying.toLocaleString('en-US')} / {weights.total.toLocaleString('en-US')} ={' '}
            {pct(base)}
          </b>{' '}
          on the first roll.
          {target.alternatives &&
            ' Only available T1 suffixes in the group count. The same resale price applies to any one of them.'}
        </p>
      )}
      {plan.conditional && (
        <p>
          Step chance <b>{pct(plan.success)}</b> · Sum each tier’s chance multiplied by its qualifying share.
          Each value within a tier is treated as equally likely.
        </p>
      )}
      {plan.follow && (
        <p>
          Spend one {plan.follow.label} after {pct(plan.second)} of attempts. Its average hit chance is{' '}
          {pct((plan.success - base) / plan.second)} across the remaining pools. This adds{' '}
          {pct(plan.success - base)} to the overall chance.{' '}
          {target.alternatives
            ? 'A lower tier blocks that family. Other members can still hit if there is a free suffix.'
            : 'A weaker tier of the same family blocks a retry.'}
        </p>
      )}
      <div className="row actions">
        <button onClick={() => set(simulate(plan))}>
          <Dices />
          Simulate 100,000
        </button>
        {sim && (
          <span role="status">
            {sim.hits.toLocaleString('en-US')} hits · {pct(sim.hits / sim.attempts)}
          </span>
        )}
      </div>
      <p className="note">
        Snapshot 2026-12-30 · PoE2DB community weights and Path of Building data. Simulations sample this
        model and cannot verify game mechanics.
      </p>
    </Dialog>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Dialog title="Using PoCraft" close={close}>
      <h3>Trade searches</h3>
      <p>
        Use <b>Options</b> to set the trade league and trade type for every item. The default is Instant
        Buyout in Conquerors of Wraeclast. Prices are saved separately for each league. Open{' '}
        <b>Saved plans</b> from Options to load a copy in the current league.
      </p>
      <h3>Add a base</h3>
      <p>
        Copy English item text from PoE 2, Path of Building or a trade listing. Press Ctrl+V here to review it
        and add it to the list. Include the item level to calculate odds.
      </p>
      <p>
        Select a base on the left and set your target on the right. The middle column shows crafting steps in
        order from left to right. Hover over an icon to inspect it. II marks Greater orbs and III marks
        Perfect orbs. Click a row for prices and odds.
      </p>
      <p>
        Drag either divider to resize the columns. PoCraft remembers your widths. Double-click a divider to
        restore the defaults. With a divider focused, use the left and right arrow keys to adjust it.
      </p>
      <h3>Read an item</h3>
      <p>
        <b>P</b> marks a prefix and <b>S</b> marks a suffix. The right edge shows the tier.
        <b> T1</b> is strongest. <b>T?</b> means the tier is unknown. Hover over a modifier to see its range,
        affix name and tier source. Hover over the artwork to see all ranges and socket information together.
        A dotted underline marks base values supplied by the catalog.
      </p>
      <p>
        Click a crafting route to see one successful example. Teal rows with a diamond beside the tier show
        what the craft added. The game decides the actual rolls and new rare names. Choose{' '}
        <b>Roll another success</b> to see a different possible result when several rolls qualify. This leaves
        your prices, odds and starting item unchanged.
      </p>
      <h3>Choose final modifiers</h3>
      <p>
        <b>Static</b> is selected by default. Every modifier you add there is required. Gray rows with locks
        show the base’s fixed modifiers and their actual rolls. They already count toward your prefix and
        suffix limits. Click an available explicit modifier to see its tiers.
      </p>
      <p>
        Choose <b>T3</b> on cold resistance to accept any roll in T3, T2 or T1. Checkmarks show which tiers
        count. The gold edge marks the minimum you picked. Click that tier again to remove the modifier. A
        lock beside a tier means the base’s item level is too low. Each crafting step applies its own
        restrictions to the weights shown here.
      </p>
      <h3>Count, weight and pseudo modifiers</h3>
      <p>
        Click <b>+ Count</b> or <b>+ Weight</b> to create and select a separate group. Click any group title,
        including <b>Static</b>, to choose where new modifiers go. Both <b>Explicit</b> and <b>Pseudo</b> add
        to the highlighted group.
      </p>
      <p>
        Use <b>Count</b> for alternatives. Set the count to 1, add cold and lightning resistance, and enter 40
        for each. Either resistance at 40% or higher qualifies. A blank minimum accepts any roll.
      </p>
      <p>
        Use <b>Weight</b> for a combined minimum. With weights of 1, a sum of 40 can come from 20 cold and 20
        lightning. Missing modifiers contribute zero.
      </p>
      <p>
        Edits save immediately. Switching views keeps the same group active. The item must satisfy every
        populated group and every requirement in <b>Static</b>. Empty groups have no effect.
      </p>
      <p>
        <b>Pseudo</b> lists totals separately. Total elemental resistance adds fire, cold and lightning. Total
        maximum life includes flat life and 2 life per point of Strength. Known rolls on the base count toward
        these totals. You can also add a pseudo modifier to a group.
      </p>
      <h3>Compare costs</h3>
      <p>
        Crafting routes update as you select, change or remove tiers. The cheapest priced route appears first.
        Without a base price, the list compares materials per success. Use <b>Clear</b> to start again with
        just the base modifiers.
      </p>
      <p>
        Click the success percentage to see which tiers can roll and how a material’s minimum modifier level
        changes the odds. <b>PoE2DB weights</b> opens the pool for this base. Use <b>Trade</b> beside
        <b> Sell</b> to check the sale price.
      </p>
      <p>
        Enter <b>0.5d</b> for half a Divine Orb, <b>17e</b> for 17 Exalted Orbs or <b>51.5c</b> for 51.5 Chaos
        Orbs. A plain number uses the selected unit.
        <b> Sell</b> on a finished item applies to every route for that target. Use the lowest resale estimate
        across qualifying outcomes.
      </p>
      <h3>Read the profit</h3>
      <p>
        Costs, profit and average attempts are rounded for display only. Amounts below 0.1 div appear in
        chaos. Below 0.1 chaos, or if its rate is missing, they appear in exalts. Very small exalt amounts
        keep extra digits.
      </p>
      <p>
        <b>Per attempt</b> includes one item base and the average cost of materials used on it. A retry on
        that base counts as part of the same attempt. <b>Per success</b> multiplies each cost by{' '}
        <b>Avg. attempts</b>. At 10% success per base, a 25 ex attempt costs 250 ex per success on average.
      </p>
      <p>
        Choose <b>Expand costs</b> to see the quantities and the chance of finishing at least one item. Change
        the number of tries to match your supply of bases. This only changes the odds for that many tries.
      </p>
      <p>
        Hover over an info icon for an example using your craft. Click to pin it, then click again or press
        Esc to close. Click a step’s odds to inspect the weights, or hover over a quantity to see how often
        you reach that step.
      </p>
      <p>
        A successful craft must meet every selected tier or better. All viable orders within each material
        sequence count. Rolls outside the target end the attempt, except when the route explicitly allows a
        retry.
      </p>
      <p>
        Total profit is one finished sale minus the average cost of all bases and materials used to get it. A
        dash means a price or exchange rate is missing. Failed items contribute nothing unless you enable
        their resale in craft details. A positive estimate can still lose currency.
      </p>
      <p>
        <b>Refresh prices</b> checks the latest completed hour for the selected league. The chart opens all
        exchange quotes. To update only when you click, turn off <b>Refresh on startup and each hour</b> in{' '}
        <b>Options → Currency Exchange</b>. Trade searches open in your browser. PoCraft never reads the
        listings.
      </p>
      <h3>Search for a sequence</h3>
      <p>
        <b>Deep search</b> starts from your selected item. On the right, keep the tiers you want on the
        finished item and remove any that can be lost. <b>Compare bases</b> uses the same target to compare
        your saved items of this type with a white base and different subsets of the desired rolls. Enter
        their buy prices separately. Click a base to browse its routes.
      </p>
      <p>
        In <b>Search settings</b>, check techniques to require them together. Increase the step limit and the
        number of spare modifier families to explore more setups. Each sequence stops when the target is met.
        Chaos spam can use many orbs in one step. Open a sequence for the retry rules and average material
        use. The estimate assumes a fresh base after a failed sequence and no resale of misses.
      </p>
      <h3>Special crafts</h3>
      <p>
        Open <b>Omens</b> above the results to see every 1.0 Omen, its effect and its requirements. Choose a
        highlighted craft, then use <b>Combine with</b> for compatible Omens. A magic base can use a Regal Orb
        first. The <b>Exalt Omens</b> checkbox filters the additive routes only.
      </p>
      <p>
        <b>Compare methods</b> looks for one tier at a time. Filter for replacement methods or methods using
        Omens. Each row says which modifier you must lose. Alchemy rerolls a magic item from scratch. Use{' '}
        <b>All materials</b> to find bench ingredients and special outcomes.
      </p>
      <p>
        Open <b>Special crafts</b> on a result to continue from that exact example. The starting cost includes
        the average spend on earlier steps. <b>Continue crafting</b> adds a selected outcome to the chain.
        Keep the dialog open to retain your steps. <b>Recipes</b> prices Runeforging, three-to-one
        conversions, instilling, augments, gems and other items. Enter temporary per-unit prices for missing
        exchange quotes.
      </p>
      <h3>Data and limitations</h3>
      <p>
        Special crafts preview selected outcomes. Unverified chances stay unknown. Special bases, non-English
        items, hybrid stats and patch changes can affect results. Check estimates before spending currency.
        Use separate resale quotes when comparing different resulting rarities.
      </p>
      <p className="note">
        PoCraft 0.19.0 · Offline snapshot 2026-12-30. PoE2DB / Krakenbul community weights (CC BY-NC-SA 3.0).
        Path of Building Community. Inventory art © Grinding Gear Games. Frames via Sidekick. Fontin by Jos
        Buivenga (exljbris). See DATA_SOURCES.md for credits and limitations.
      </p>
      <p className="note">
        This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
      </p>
    </Dialog>
  )
}
