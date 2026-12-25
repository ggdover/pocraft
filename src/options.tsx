import { Fragment, useId, useState } from 'react'
import { ArrowRight, ArrowUpRight, Bookmark, ChartNoAxesColumn, ChevronDown, Dices } from 'lucide-react'
import { Dialog, Amount, pct, decimal } from './controls'
import { ItemDetails, Orb, Material } from './inventory'
import { type PriceMap, type Target, cutoff } from './engine'
import { bounds, type Item } from './item'
import { canReroll, successfulItem } from './outcome'
import { CHAOS, DIV, EX, currencyAmount, rate, units, type Unit } from './market'
import { economics, resultLine, type Plan, type Route, type Step } from './routes'
import { AverageCost, CostPanel } from './CostPanel'
import { breakdown } from './breakdown'

type Update = (delta: Partial<Plan>) => void
type Prices = { plan: Plan; amounts: PriceMap; update: Update; close: () => void }
export function Profit({ net, unit, amounts }: { net?: number; unit: Unit; amounts: PriceMap }) {
  const exchange = rate(amounts, unit)
  if (net === undefined || !exchange)
    return (
      <span className="pending">
        <img alt="" width="20" height="20" src="./headers/gold.webp" />
        {!exchange ? 'Set rate' : 'Set prices'}
      </span>
    )
  const n = net / exchange
  return (
    <strong
      className={'profit ' + (n > 0 ? 'positive' : n < 0 ? 'negative' : '')}
      title={'Expected total profit for one finished item in ' + units[unit].name + 's'}
    >
      {currencyAmount(n, unit, true)}
      <Orb unit={unit} size={24} />
    </strong>
  )
}

function exampleLabel(row: Route, result: Item) {
  if (!row.steps[0].method.follow) return 'Example success'
  return result.mods.filter((m) => m.added).length === 2
    ? 'Example · Hit on retry'
    : 'Example · First roll hit'
}

export function Choice({
  row,
  amounts,
  unit,
  item,
  result,
  sample,
  openOdds,
  open,
}: {
  row: Route
  amounts: PriceMap
  unit: Unit
  item: Item
  result: Item
  sample: boolean
  openOdds: (s: Step) => void
  open: (prices?: boolean) => void
}) {
  const [expanded, expand] = useState(false)
  const id = useId()
  const data = breakdown(row, amounts)
  const description = [
    exampleLabel(row, result),
    result.name,
    result.base,
    ...result.mods.map((m) => m.text),
  ].join(' · ')
  return (
    <article className={'craft' + (expanded ? ' expanded' : '')}>
      <div className="craftTop">
        <button
          className="choice"
          onClick={() => open()}
          aria-description={description}
          aria-label={
            row.materials.map((m) => m.label).join(' → ') +
            (row.steps.at(-1)?.target.alternatives ? ' · Any T1 resistance' : '')
          }
        >
          <span className="steps">
            {row.steps[0].method.follow && (
              <small>
                <span>Retry if eligible</span> ·{' '}
                {result.mods.filter((m) => m.added).length === 2 ? 'Hit on retry' : 'First roll hit'}
              </small>
            )}
            {row.steps.at(-1)?.target.alternatives && <small>Any T1 resistance</small>}
            {row.materials.map((method, i) => (
              <Fragment key={i}>
                {i > 0 && <ArrowRight className="arrow" />}
                <Material method={method} />
              </Fragment>
            ))}
          </span>
          <span className="result">
            <ItemDetails item={result} card />
            <span className="resultFooter">
              <span className="totalLabel">Total profit</span>
              <Profit net={data.profit ?? undefined} amounts={amounts} unit={unit} />
            </span>
          </span>
        </button>
        {!expanded && <AverageCost compact row={row} data={data} amounts={amounts} unit={unit} />}
        <button
          className="costToggle"
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          onClick={() => expand(!expanded)}
        >
          <ChevronDown />
          {expanded ? 'Hide costs' : 'Expand costs'}
        </button>
      </div>
      {expanded && (
        <CostPanel
          id={id}
          data={data}
          item={item}
          row={row}
          amounts={amounts}
          unit={unit}
          sample={sample}
          openOdds={openOdds}
          edit={() => open(true)}
        />
      )}
    </article>
  )
}

export function Configure({
  plan,
  update,
  options,
  rows,
  close,
  sort,
  changeSort,
}: {
  plan: Plan
  update: Update
  options: Target[]
  rows: Route[]
  close: () => void
  sort: string
  changeSort: (s: string) => void
}) {
  const target = options.find((t) => t.family === plan.family)
  const essence = rows.find((r) => r.steps[0].method.code.startsWith('CurrencyGreaterEssence'))?.steps[0]
    .method
  const range = essence?.fixed && bounds(essence.fixed.text)
  const setGoal = (family: string, min: string) => {
    const amounts = { ...plan.amounts }
    if (!plan.sample)
      for (const key of ['win', 'winMagic', 'winBeforeTier', 'winMagicBeforeTier']) amounts[key] = ''
    update({ family, min, amounts })
  }
  return (
    <Dialog title="Craft options" close={close}>
      <div className="selectTarget">
        <label className="field">
          First modifier
          <select
            value={plan.family}
            disabled={!options.length}
            onChange={(e) => {
              const t = options.find((t) => t.family === e.target.value)!
              setGoal(t.family, String(cutoff(t)))
            }}
          >
            {options.map((t) => (
              <option key={t.family} value={t.family}>
                {t.label} · {t.tier.side}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Minimum tier
          <select disabled={!target} value={plan.min} onChange={(e) => setGoal(plan.family, e.target.value)}>
            {target?.tiers
              .slice()
              .reverse()
              .map(({ rank, low, high }) => (
                <option key={rank} value={low}>
                  T{rank} · {low === high ? low : low + '–' + high}
                </option>
              ))}
          </select>
        </label>
      </div>
      {target && (
        <p className="note">
          Every roll in this tier or better counts. Searches use the lowest possible qualifying roll. Changing
          the target clears the single-modifier quote.
        </p>
      )}
      {essence && range && (
        <div className="row quote">
          <Material method={essence} size={28} />
          <div>
            {essence.label}
            <small>
              Guaranteed modifier · {range.low}–{range.high}
            </small>
          </div>
          <small className="positive push">All rolls qualify</small>
        </div>
      )}
      <label className="field">
        Sort by
        <select value={sort} onChange={(e) => changeSort(e.target.value)}>
          {['Crafting steps', 'Total profit', 'Hit chance', 'Total material cost'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={plan.retry} onChange={(e) => update({ retry: e.target.checked })} />
        Retry on a miss instead of adding extra modifiers
      </label>
      <label className="check">
        <input type="checkbox" checked={plan.approx} onChange={(e) => update({ approx: e.target.checked })} />
        Include incomplete pools with assumed weights
      </label>
      <small>Exploratory estimates use 1,000 for missing weights.</small>
      <div className="row actions">
        <button className="push gold" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
function field(key: string, label: string, amounts: PriceMap, update: Update, unitPicker = false) {
  const set = (k: string, s: string) => update({ amounts: { ...amounts, [k]: s } })
  return (
    <Amount
      label={label}
      value={amounts[key]}
      update={(v) => set(key, v)}
      unit={unitPicker ? amounts[key + 'Unit'] : 'ex'}
      setUnit={unitPicker ? (u) => set(key + 'Unit', u) : undefined}
    />
  )
}
function Rates({ amounts, update }: { amounts: PriceMap; update: Update }) {
  return (
    <div className="rates">
      {(
        [
          ['chaos', CHAOS],
          ['div', DIV],
        ] as const
      ).map(([unit, key]) => (
        <div className="row quote" key={key}>
          <Orb unit={unit} />1 {units[unit].name}
          {field(key, 'Exalted per ' + (unit === 'div' ? 'Divine' : 'Chaos'), amounts, update)}
        </div>
      ))}
    </div>
  )
}
function Recovery({ amounts, update }: Pick<Prices, 'amounts' | 'update'>) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={amounts.recover === 'yes'}
        onChange={(e) => update({ amounts: { ...amounts, recover: e.target.checked ? 'yes' : 'no' } })}
      />
      Include failed item sales for this base
    </label>
  )
}

export function PriceDialog({
  plan,
  amounts,
  update,
  close,
  rows,
  clear,
  baseTrade,
}: Prices & { rows: Route[]; clear: () => void; baseTrade: () => void }) {
  const materials = [...new Map(rows.flatMap((r) => r.materials).map((m) => [m.code, m])).values()]
  return (
    <Dialog title={plan.sample ? 'Sample prices' : 'Prices'} close={close}>
      <div className="row quote">
        Starting item
        <button className="icon" aria-label="Search starting item" onClick={baseTrade}>
          <ArrowUpRight />
        </button>
        {field('base', 'Starting item price', amounts, update, true)}
      </div>
      <div className="row quote">
        Target tier resale{field('win', 'Successful craft price', amounts, update, true)}
      </div>
      {!amounts.win && amounts.winBeforeTier && (
        <small>Recheck the full tier. Previous quote was {amounts.winBeforeTier}.</small>
      )}
      <Recovery amounts={amounts} update={update} />
      {amounts.recover === 'yes' && (
        <div className="row quote">
          Miss recovery{field('miss', 'Failed craft price', amounts, update, true)}
        </div>
      )}
      {rows.some((r) => r.rarity === 'Magic') && rows.some((r) => r.rarity === 'Rare') && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={amounts.separate === 'yes'}
              onChange={(e) => update({ amounts: { ...amounts, separate: e.target.checked ? 'yes' : 'no' } })}
            />
            Separate Magic single-roll resale values
          </label>
          {amounts.separate === 'yes' && (
            <>
              <div className="row quote">
                Magic hit{field('winMagic', 'Magic hit price', amounts, update, true)}
              </div>
              {amounts.recover === 'yes' && (
                <div className="row quote">
                  Magic miss{field('missMagic', 'Magic miss price', amounts, update, true)}
                </div>
              )}
            </>
          )}
        </>
      )}
      <small>Open a result to price a multi-step craft or a stronger guaranteed tier.</small>
      <div className="overline ruled">Exchange rates</div>
      <Rates amounts={amounts} update={update} />
      {materials.length > 0 && <div className="overline ruled">Materials</div>}
      {materials.map((m) => (
        <div className="row quote" key={m.code}>
          <Material method={m} size={28} />
          {m.label}
          {m.code === EX ? (
            <span className="push">1 ex</span>
          ) : (
            field(m.code, m.label + ' cost', amounts, update)
          )}
        </div>
      ))}
      {plan.asOf && <p className="note">Exchange digest · {new Date(plan.asOf).toLocaleString()}</p>}
      <div className="row actions">
        {plan.sample && <button onClick={clear}>Clear sample prices</button>}
        <button className="gold push" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}

export function Info({
  plan,
  amounts,
  update,
  close,
  item,
  result,
  row,
  unit,
  openOdds,
  startAtPrices,
  search,
  save,
}: Prices & {
  item: Item
  result: Item
  row: Route
  unit: Unit
  openOdds: (s: Step) => void
  startAtPrices: boolean
  search: (mode: 'base' | 'win' | 'miss') => void
  save: () => void
}) {
  const { ev, cost } = economics(row, amounts)
  function reroll() {
    const current = result.mods.map((m) => m.text).join('\n')
    for (let i = 0; i < 16; i++) {
      const seed = 1 + Math.floor(Math.random() * 0xffffffff)
      const next = successfulItem(item, row, seed)
      if (next.mods.map((m) => m.text).join('\n') !== current) {
        update({ previewSeeds: { ...plan.previewSeeds, [row.id]: seed } })
        return
      }
    }
  }
  const fields = [
    ['base', 'Starting item', 'base'],
    [row.saleKey, 'Successful craft', 'win'],
    [row.missKey, 'Failed craft', 'miss'],
  ] as const
  const unique = [...new Map(row.materials.map((m) => [m.code, m])).values()]
  return (
    <Dialog title={startAtPrices ? 'Edit craft prices' : 'Craft details'} close={close} wide>
      {startAtPrices ? (
        <p>
          {item.base} · {row.steps.map((s) => resultLine(s)).join(' → ')}
        </p>
      ) : (
        <>
          <section className="finishedItem">
            <div className="row">
              <span>{exampleLabel(row, result)}</span>
              {canReroll(row) && (
                <button className="text push" onClick={reroll}>
                  <Dices /> Roll another success
                </button>
              )}
              <button
                className="icon"
                title="Search finished item"
                aria-label="Search finished item"
                onClick={() => search('win')}
              >
                <ArrowUpRight />
              </button>
            </div>
            <div aria-live="polite">
              <ItemDetails item={result} card />
            </div>
          </section>
          {row.steps.length > 1 && (
            <p className="note">Continue only after each target hits. Stop on the first miss.</p>
          )}
          {row.steps[0].method.follow && (
            <p className="note">Use {row.materials[1].label} only after an eligible miss.</p>
          )}
          {row.steps.map((s, i) => (
            <div key={i} className="row stage">
              <Material method={s.method} size={36} />
              <div>
                {s.method.label}
                <small>{resultLine(s, 'first')}</small>
                {s.method.follow && <small>Retry · {resultLine(s, 'retry')}</small>}
              </div>
              <button
                className="text push"
                aria-label={'Why these odds? Step ' + (i + 1)}
                title="Why these odds?"
                onClick={() => openOdds(s)}
              >
                {pct(s.method.success)}
                <ChartNoAxesColumn />
              </button>
            </div>
          ))}
          {row.steps.some((s) => s.method.placeholder) && (
            <small className="goldText">Includes assumed weights.</small>
          )}
        </>
      )}
      <div className="overline ruled">{plan.sample ? 'Sample prices' : 'Market prices'}</div>
      {fields.map(([key, label, mode]) => (
        <Fragment key={key}>
          {mode === 'miss' && row.success < 1 && <Recovery amounts={amounts} update={update} />}
          {(mode !== 'miss' || (row.success < 1 && amounts.recover === 'yes')) && (
            <div className="row quote">
              {label}
              <button className="icon" aria-label={'Search ' + label} onClick={() => search(mode)}>
                <ArrowUpRight />
              </button>
              {field(key, label + ' price', amounts, update, true)}
            </div>
          )}
          {mode === 'win' && !amounts[key] && amounts[key + 'BeforeTier'] && (
            <small>Recheck the full tier. Previous quote was {amounts[key + 'BeforeTier']}.</small>
          )}
        </Fragment>
      ))}
      {(unit !== 'ex' || fields.some(([k]) => (amounts[k + 'Unit'] || 'ex') !== 'ex')) && (
        <Rates amounts={amounts} update={update} />
      )}
      {unique.map((m) => (
        <div key={m.code} className="row quote">
          <Material method={m} size={26} />
          {m.label}
          {m.code === EX ? (
            <span className="push">1 ex</span>
          ) : (
            field(m.code, m.label + ' cost', amounts, update)
          )}
        </div>
      ))}
      <details>
        <summary>
          More numbers
          <ChevronDown />
        </summary>
        <div className="summary">
          <div>
            Hit chance<b>{pct(row.success)}</b>
          </div>
          <div>
            Total material cost<b>{cost === null ? '—' : decimal(cost / row.success) + ' ex'}</b>
          </div>
          <div>
            Loss chance on one base<b>{ev ? pct(ev.loss) : '—'}</b>
          </div>
          <div>
            Break-even base<b>{ev ? decimal(ev.bid) + ' ex' : '—'}</b>
          </div>
          <div>
            ROI<b>{ev?.roi != null ? pct(ev.roi) : '—'}</b>
          </div>
        </div>
      </details>
      <div className="row actions">
        {startAtPrices ? (
          <button className="gold" onClick={close}>
            Done
          </button>
        ) : (
          <button onClick={save}>
            <Bookmark />
            Save plan
          </button>
        )}
        <span className="push">Total profit</span>
        <Profit net={ev?.profit} amounts={amounts} unit={unit} />
      </div>
    </Dialog>
  )
}
