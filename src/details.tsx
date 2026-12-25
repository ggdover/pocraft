import { useState, useRef, useEffect } from 'react'
import { Dices, FileUp, RefreshCw } from 'lucide-react'
import { Dialog, pct } from './controls'
import { Material } from './inventory'
import { simulate, type Strategy, type Target } from './engine'
import { bounds, rankOf, type Item } from './item'
import { exchange, searchGoal, type Settings, type Snapshot } from './market'
import { desktop } from './bridge'
import { weightTotals } from './breakdown'

export function Odds({
  plan,
  target,
  close,
  item,
  min,
}: {
  plan: Strategy
  target: Target
  close: () => void
  item: Item
  min: number
}) {
  const [sim, set] = useState<ReturnType<typeof simulate>>()
  const relevant = plan.rolls.filter((r) =>
    target.alternatives ? r.hit > 0 : r.tier.family === target.family,
  )
  const weights = weightTotals(plan)
  const base = relevant.reduce((s, r) => s + r.chance * r.hit, 0)
  return (
    <Dialog title="Why these odds?" close={close} wide>
      <div className="row method">
        <Material method={plan} size={46} />
        <div>
          <b>{plan.label}</b>
          <small>
            {searchGoal({ target, min })} · Item level {item.level}
          </small>
        </div>
        <b className="push goldText">{pct(plan.success)}</b>
      </div>
      <p>
        {plan.fixed
          ? 'This essence guarantees a qualifying tier. Every roll in its range succeeds.'
          : 'Each qualifying tier contributes its entire weight. The pool includes all eligible prefixes and suffixes.'}
      </p>
      {!plan.fixed && (
        <p>
          {plan.rolls.length} eligible tiers after existing modifiers and slot limits.{' '}
          {plan.floor > 0
            ? 'Minimum modifier level ' +
              plan.floor +
              '. The highest available tier stays eligible when the entire family falls below the floor.'
            : ''}
        </p>
      )}
      {plan.placeholder && (
        <p className="goldText">
          Exploratory calculation. At least one missing weight uses 1,000 as an assumption.
        </p>
      )}
      <div className="scroll">
        <table className="odds">
          <thead>
            <tr>
              <th>Affix</th>
              <th>Range</th>
              <th>Weight</th>
              <th>Tier chance</th>
              <th>Counts</th>
            </tr>
          </thead>
          <tbody>
            {relevant.map((r, i) => {
              const range = bounds(r.tier.text)!
              return (
                <tr key={i}>
                  <td>
                    {target.alternatives
                      ? r.tier.family.replace('Resistance', '') + ' T1'
                      : 'T' + rankOf(r.tier, item.pool) + ' · ' + r.tier.name}
                  </td>
                  <td>{range.low === range.high ? range.low : range.low + '–' + range.high}</td>
                  <td>{plan.fixed ? 'Fixed' : r.tier.weight === 1 ? '1,000*' : r.tier.weight}</td>
                  <td>{pct(r.chance)}</td>
                  <td className={r.hit ? 'positive' : ''}>{r.hit ? 'Yes' : 'No'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!plan.fixed && (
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
        Snapshot 2026-12-25 · PoE2DB community weights and Path of Building data. Simulations sample this
        model and cannot verify game mechanics.
      </p>
    </Dialog>
  )
}

export function Market({
  settings,
  snapshot,
  close,
  apply,
}: {
  settings: Settings
  snapshot?: Snapshot
  close: () => void
  apply: (s: Settings, sp?: Snapshot) => void
}) {
  const active = useRef(true)
  useEffect(
    () => () => {
      active.current = false
    },
    [],
  )
  const [form, set] = useState(settings)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const update = (k: keyof Settings, v: string) => set({ ...form, [k]: v })
  const current = { ...form, league: form.league.trim() }
  async function load(file?: File) {
    wait(true)
    warn('')
    try {
      const hour = Math.floor(Date.now() / 3600000)
      if (!file && localStorage.getItem('lastRequest') === String(hour))
        throw Error('A digest was already requested this hour. Try again after the next hour or import JSON.')
      if (!file) localStorage.setItem('lastRequest', String(hour))
      const raw = file
        ? await file.text()
        : await desktop('market', { client: form.client, contact: form.contact })
      const snap = exchange(JSON.parse(raw), current.league)
      if (active.current) apply(current, snap)
    } catch (e) {
      warn((e as Error).message)
      wait(false)
    }
  }
  return (
    <Dialog title="Market settings" close={close}>
      <label className="field">
        Trade league
        <input
          disabled={busy}
          maxLength={70}
          value={form.league}
          onChange={(e) => update('league', e.target.value)}
        />
      </label>
      {current.league !== settings.league && (
        <p className="goldText">
          Changing leagues clears prices for the selected base. Saved plans stay intact.
        </p>
      )}
      <h3 className="ruled">Currency Exchange</h3>
      <p>
        Import an hourly GGG market digest, or use your registered public app details to fetch the previous
        hour. Quotes use direct trade volume in Exalted Orbs. Only matching material prices are replaced.
      </p>
      {snapshot && (
        <p>
          Last digest · {snapshot.league} · {new Date(snapshot.hour).toLocaleString()}
        </p>
      )}
      <label className="button">
        <FileUp />
        Import market JSON
        <input
          hidden
          disabled={busy || !current.league}
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
      </label>
      <div className="fields">
        <label className="field">
          Public client ID
          <input
            value={form.client}
            onChange={(e) => update('client', e.target.value)}
            placeholder="Optional"
          />
        </label>
        <label className="field">
          Developer contact
          <input
            value={form.contact}
            onChange={(e) => update('contact', e.target.value)}
            placeholder="Email or handle"
          />
        </label>
      </div>
      <p className="note">
        The ID and contact go in the request header. Never enter a secret or session cookie. One request per
        hour. Equipment prices stay manual.
      </p>
      {error && (
        <p className="negative" role="alert">
          {error}
        </p>
      )}
      <div className="row actions">
        <button disabled={busy || !current.league || !form.contact || !form.client} onClick={() => load()}>
          <RefreshCw />
          {busy ? 'Loading…' : 'Refresh prices'}
        </button>
        <button className="gold" disabled={busy || !current.league} onClick={() => apply(current)}>
          Save settings
        </button>
      </div>
    </Dialog>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Dialog title="Using PoCraft" close={close}>
      <h3>Add a base</h3>
      <p>
        Copy English item text from PoE 2, Path of Building or a trade listing. Press Ctrl+V here to review it
        and add it to the list. Include the item level to calculate odds.
      </p>
      <p>
        Select a base and read the materials from left to right. Hover over an icon to inspect it. II marks
        Greater orbs and III marks Perfect orbs. Click a row for prices and odds.
      </p>
      <h3>Read an item</h3>
      <p>
        <b>P</b> marks a prefix and <b>S</b> marks a suffix. The right edge shows the tier.
        <b> T1</b> is strongest. <b>T?</b> means the tier is unknown. Hover over a modifier to see its range,
        affix name and tier source. Hover over the artwork to see all ranges and socket information together.
        A dotted underline marks base values supplied by the catalog.
      </p>
      <p>
        Each result shows one successful example. Teal rows with a diamond beside the tier show what the craft
        added. The game decides the actual rolls and new rare names. Click a row and choose{' '}
        <b>Roll another success</b> to see a different possible result when several rolls qualify. This leaves
        your prices, odds and starting item unchanged.
      </p>
      <h3>Read the profit</h3>
      <p>
        <b>Avg. attempts</b> is the average number of fresh bases for one success. Retrying on the same base
        still counts as one attempt. <b>Avg. cost</b> is the average spend per finished item. Choose{' '}
        <b>Expand costs</b> to see the quantities and the chance of finishing at least one item. Change the
        number of tries to match your supply of bases. This only changes the odds for that many tries.
      </p>
      <p>
        Hover over an info icon for an example using your craft. Click to pin it, then click again or press
        Esc to close. Click a step’s odds to inspect the weights, or hover over a quantity to see how often
        you reach that step.
      </p>
      <p>
        Choose a minimum tier in Craft options. Every roll in that tier or better counts. Finished item
        searches start at each tier’s lowest roll. Roll another success changes the preview only.
      </p>
      <p>
        Total profit is one finished sale minus the average cost of all bases and materials used to get it.
        Failed items contribute nothing unless you enable their resale in Prices. Sample prices are
        illustrative. A positive estimate can still lose currency.
      </p>
      <p>Set prices and exchange rates in Prices. Use the orb menu to switch currencies.</p>
      <h3>Target any T1 suffix in a group</h3>
      <p>
        Under <b>Craft options</b>, choose <b>Any T1 resistance</b> or <b>Any T1 attribute</b> as the first
        modifier. To land a specific modifier first, pick that modifier and choose the group under
        <b> Final modifier</b>. One eligible suffix is enough. Use the lowest resale estimate among those
        outcomes.
      </p>
      <h3>Data and limitations</h3>
      <p>
        Standard modifier pools only. Special bases, non-English items, hybrid stats and patch changes can
        affect results. Check estimates before spending currency. Use separate resale quotes when comparing
        different resulting rarities.
      </p>
      <p className="note">
        PoCraft 0.10.0 · Offline snapshot 2026-12-25. PoE2DB / Krakenbul community weights (CC BY-NC-SA 3.0).
        Path of Building Community. Inventory art © Grinding Gear Games. Frames via Sidekick. Fontin by Jos
        Buivenga (exljbris). See DATA_SOURCES.md for credits and limitations.
      </p>
      <p className="note">
        This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
      </p>
    </Dialog>
  )
}
