import { useState, useRef, useEffect } from 'react'
import { Dices, FileUp, RefreshCw } from 'lucide-react'
import { Dialog, pct } from './controls'
import { Material } from './inventory'
import { simulate, type Strategy, type Target } from './engine'
import { bounds, type Item } from './item'
import { exchange, type Settings, type Snapshot } from './market'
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
            {target.label}
            {!target.alternatives && ' ≥ ' + min} · Item level {item.level}
          </small>
        </div>
        <b className="push goldText">{pct(plan.success)}</b>
      </div>
      <p>
        {plan.fixed
          ? 'The essence guarantees a modifier. Each value inside its range is modeled as equally likely.'
          : 'Each eligible tier gets a share of the total spawn weight. This model combines available prefixes and suffixes in one pool and assumes uniform rolls within each tier.'}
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
              <th>Value hits</th>
            </tr>
          </thead>
          <tbody>
            {relevant.map((r, i) => {
              const range = bounds(r.tier.text)!
              return (
                <tr key={i}>
                  <td>
                    {target.alternatives ? r.tier.family.replace('Resistance', '') + ' T1' : r.tier.name}
                  </td>
                  <td>
                    {range.low}–{range.high}
                  </td>
                  <td>{plan.fixed ? 'Fixed' : r.tier.weight === 1 ? '1,000*' : r.tier.weight}</td>
                  <td>{pct(r.chance)}</td>
                  <td className={r.hit ? 'positive' : ''}>{pct(r.hit)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p>
        {plan.fixed ? 'Qualifying rolls' : 'Qualifying weight'}{' '}
        <b>
          {weights.qualifying.toLocaleString('en-US')} / {weights.total.toLocaleString('en-US')} = {pct(base)}
        </b>
        .
        {!plan.fixed && !target.alternatives && (
          <>
            {' '}
            The first roll has a {pct(relevant.reduce((s, r) => s + r.chance, 0))} chance to hit the family
            before applying your minimum.
          </>
        )}
        {target.alternatives &&
          ' Only unblocked T1 resistances at this item level count. The resale price applies to any one of them.'}
      </p>
      {plan.follow && (
        <p>
          Spend one {plan.follow.label} after {pct(plan.second)} of attempts. Its average hit chance is{' '}
          {pct((plan.success - base) / plan.second)} across the remaining pools. This adds{' '}
          {pct(plan.success - base)} to the overall chance. A low roll of the same family blocks a retry.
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
        Values in parentheses show roll ranges. T1 is the highest tier. Hover over an explicit modifier to see
        its affix name and tier source. T? means the tier is unknown. Stats labeled Base come from the
        reference catalog when the item text omits them.
      </p>
      <p>
        Each result shows one successful example. Teal diamonds mark the new modifiers. The game decides the
        actual rolls and new rare names. Click a row and choose <b>Roll another success</b> to see a different
        possible result when several rolls qualify. This leaves your prices, odds and starting item unchanged.
      </p>
      <h3>Read the profit</h3>
      <p>
        Choose <b>Expand costs</b> for the average quantities and total cost to get one successful craft.
        Click a step’s odds to inspect the weights. Hover over a quantity to see how often you reach that
        step. These averages assume independent attempts. A run can take more or fewer bases.
      </p>
      <p>
        An essence guarantees a modifier. Your minimum still decides which rolls qualify. In Craft options,
        choose <b>Accept all rolls</b> to use the lowest Greater Essence roll as your minimum.
        <b> Any T1 resistance</b> counts each eligible fire, cold, lightning or chaos suffix once.
      </p>
      <p>
        Green is an expected gain per attempt. Red is a loss. The estimate includes the value recovered on
        misses and subtracts the starting item and average material cost. Sample prices are illustrative.
      </p>
      <p>
        Set prices and exchange rates in Prices. Use the orb menu to switch currencies and Craft options to
        change the first modifier or sort the list.
      </p>
      <h3>Data and limitations</h3>
      <p>
        Standard modifier pools only. Special bases, non-English items, hybrid stats and patch changes can
        affect results. Check estimates before spending currency. Use separate resale quotes when comparing
        different resulting rarities.
      </p>
      <p className="note">
        PoCraft 0.6.0 · Offline snapshot 2026-12-25. PoE2DB / Krakenbul community weights (CC BY-NC-SA 3.0).
        Path of Building Community. Inventory art © Grinding Gear Games. Frames via Sidekick. Fontin by Jos
        Buivenga (exljbris). See DATA_SOURCES.md for credits and limitations.
      </p>
      <p className="note">
        This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
      </p>
    </Dialog>
  )
}
