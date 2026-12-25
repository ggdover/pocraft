import { useState, useRef, useEffect } from 'react'
import { Dices, FileUp, RefreshCw } from 'lucide-react'
import { Dialog, Sprite, pct } from './controls'
import { simulate, type Strategy, type Target } from './engine'
import { bounds, type Item } from './item'
import { exchange, type Settings, type Snapshot } from './market'
import { desktop } from './bridge'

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
  const relevant = plan.rolls.filter((r) => r.tier.family === target.family)
  const base = relevant.reduce((s, r) => s + r.chance * r.hit, 0)
  return (
    <Dialog title="Why these odds?" close={close} wide>
      <div className="row method">
        <Sprite index={plan.icon} size={46} />
        <div>
          <b>{plan.label}</b>
          <small>
            {target.label} ≥ {min} · Item level {item.level}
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
                  <td>{r.tier.name}</td>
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
        Chance to hit the family on the first roll <b>{pct(relevant.reduce((s, r) => s + r.chance, 0))}</b>.
        Chance to also meet the threshold <b>{pct(base)}</b>.
      </p>
      {plan.follow && (
        <p>
          Spend one {plan.follow.label} after {pct(plan.second)} of attempts. A second roll adds{' '}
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
        <p className="goldText">Changing leagues clears the current prices. Saved plans stay intact.</p>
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
      <h3>Import equipment</h3>
      <p>
        Hover an item in PoE 2 and press Ctrl+C, or copy an item's text in Path of Building. Use a trade
        listing’s item copy control where available. Pasting a whole webpage may omit required information.
      </p>
      <p>
        Press Ctrl+V here to review your text. Use the sample items in Import item to try the planner offline.
        If item level is missing, add the correct value under the base name, for example{' '}
        <code>Item Level: 82</code>.
      </p>
      <h3>Compare strategies</h3>
      <p>
        Choose the minimum roll you want. Enter the starting value, a realistic resale value for a hit and the
        average value of a miss. Use the item’s as-is sale value if you already own it. Use the price unit
        menu for Divine quotes. Set the exchange rate in Exalted Orbs per Divine.
      </p>
      <p>
        Change the cost of each currency directly in the table. Click a method to preview it. Expected profit
        weights each sale price by its probability, then subtracts the starting value and expected materials.
      </p>
      <h3>Data and limitations</h3>
      <p>
        Standard modifier pools only. Special bases, non-English items, hybrid stats and patch changes can
        affect results. Check estimates before spending currency. Use separate resale quotes when comparing
        different resulting rarities.
      </p>
      <p className="note">
        PoCraft 0.1.0 · Offline snapshot 2026-12-25. PoE2DB / Krakenbul community weights (CC BY-NC-SA 3.0).
        Path of Building Community. See DATA_SOURCES.md for credits and limitations.
      </p>
      <p className="note">
        This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
      </p>
    </Dialog>
  )
}
