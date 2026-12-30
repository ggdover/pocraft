import { Fragment, useId, useState } from 'react'
import { ArrowRight, ArrowUpRight, Bookmark, ChartNoAxesColumn, ChevronDown, Dices } from 'lucide-react'
import { Dialog, PriceInput, pct } from './controls'
import { ItemDetails, Orb, Material } from './inventory'
import { type PriceMap } from './engine'
import { type Item } from './item'
import { canReroll, successfulItem } from './outcome'
import { displayPrice, moneyFor, rate, searchGoal, units, type Unit } from './market'
import { saleSource, economics, resultLine, type Plan, type Route, type Step } from './routes'
import { amount, AverageCost, CostPanel } from './CostPanel'
import { breakdown } from './breakdown'

type Update = (delta: Partial<Plan>) => void
const priceList = new Intl.ListFormat('en')
type Prices = {
  exchangeLabel: string
  plan: Plan
  amounts: PriceMap
  update: Update
  close: () => void
}
export function Profit({
  net,
  unit,
  amounts,
  row,
}: {
  net?: number
  unit: Unit
  amounts: PriceMap
  row: Route
}) {
  const exchange = rate(amounts, unit)
  if (net === undefined || !exchange) {
    const prices = [
      ['base', 'item base'],
      [saleSource(row, amounts), 'finished item'],
    ]
    if (row.success < 1 && amounts.recover === 'yes') prices.push([row.missKey, 'failed item'])
    const noRate =
      !exchange || prices.some(([k]) => amounts[k] && !rate(amounts, (amounts[k + 'Unit'] || 'ex') as Unit))
    const material = row.materials.find((m) => !amounts[m.code])
    const missing = prices.filter(([key]) => !amounts[key]).map(([, label]) => label)
    const reason = noRate
      ? 'A currency conversion is missing for this league and hour.'
      : missing.length
        ? 'Missing ' + priceList.format(missing) + (missing.length === 1 ? ' price.' : ' prices.')
        : 'No exchange quote for ' + (material?.label ?? 'a required material') + '.'
    return (
      <span className="pending" title={reason} role="img" aria-label={'Unavailable. ' + reason}>
        —
      </span>
    )
  }
  const price = displayPrice(net, unit, amounts, true)
  return (
    <strong
      className={'profit ' + (net > 0 ? 'positive' : net < 0 ? 'negative' : '')}
      title={'Expected total profit for one finished item in ' + units[price.unit].name + 's'}
    >
      {price.text}
      <Orb unit={price.unit} size={24} />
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
  openOdds,
  open,
}: {
  row: Route
  amounts: PriceMap
  unit: Unit
  item: Item
  openOdds: (s: Step, row?: Route) => void
  open: (prices?: boolean) => void
}) {
  const [expanded, expand] = useState(false)
  const id = useId()
  const data = breakdown(row, amounts)
  const money = moneyFor(amounts, unit)
  const unknown = row.steps.some((s) => s.method.placeholder)
  const inspect = row.steps.find((s) => !s.method.fixed) ?? row.steps[0]
  const stepsPrice = (code: string) => (amounts[code] ? money(+amounts[code]) : '—')
  const title = row.materials.map((m) => m.label).join(' → ')
  const retry = !!row.steps[0].method.follow
  return (
    <article className={'craft' + (expanded ? ' expanded' : '')}>
      <div className="craftTop">
        <button
          className="choice"
          onClick={() => open()}
          aria-label={title}
          aria-describedby={id + '-attempts ' + id + '-profit'}
          title={title + ' · Craft details'}
        >
          <span className={row.materials.length > 3 ? 'steps longSteps' : 'steps'}>
            {row.materials.map((method, i) => (
              <Fragment key={i}>
                {i > 0 && <ArrowRight className="arrow" />}
                <span className="stepCost" title={method.label + ' · ' + stepsPrice(method.code)}>
                  <Material method={method} />
                  <span>{stepsPrice(method.code)}</span>
                </span>
              </Fragment>
            ))}
          </span>
          {retry && <span className="retryMark">Retry on eligible misses</span>}
          <span
            className="attemptsGlance"
            id={id + '-attempts'}
            title="Fresh bases used per finished item, on average"
          >
            <span>Avg. attempts</span>
            <b>{amount(data.attempts)}</b>
          </span>
          <span className="profitGlance" id={id + '-profit'}>
            <span>Total profit</span>
            <Profit row={row} net={data.profit ?? undefined} amounts={amounts} unit={unit} />
          </span>
        </button>
        <div className="routeFooter">
          <AverageCost compact row={row} data={data} amounts={amounts} unit={unit} />
          <div className="routeControls">
            <button
              className="text oddsGlance"
              onClick={() => openOdds(inspect, row)}
              title={row.steps.map((s) => s.method.label + ' · ' + pct(s.method.success)).join(' → ')}
              aria-label={'Inspect roll chance · ' + title}
            >
              <ChartNoAxesColumn />
              <b>
                {unknown ? '≈ ' : ''}
                {pct(row.success)}
              </b>{' '}
              per base
            </button>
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
        </div>
      </div>
      {expanded && (
        <CostPanel
          id={id}
          data={data}
          item={item}
          row={row}
          amounts={amounts}
          unit={unit}
          openOdds={(s) => openOdds(s, row)}
          edit={() => open(true)}
        />
      )}
    </article>
  )
}

function field(key: string, label: string, amounts: PriceMap, update: Update, row?: Route) {
  const source = row ? saleSource(row, amounts) : key
  return (
    <PriceInput
      label={label}
      value={amounts[source]}
      unit={amounts[source + 'Unit']}
      hint={row ? 'Sets the sale price for this finished target.' : undefined}
      onQuote={(value, unit) => update({ amounts: { ...amounts, [source]: value, [source + 'Unit']: unit } })}
    />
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
  exchangeLabel,
  special,
  search,
  save,
}: Prices & {
  item: Item
  result: Item
  row: Route
  unit: Unit
  openOdds: (s: Step) => void
  special: () => void
  startAtPrices: boolean
  search: (mode: 'base' | 'win' | 'miss') => void
  save: () => void
}) {
  const money = moneyFor(amounts, unit)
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
              <ItemDetails item={result} />
            </div>
          </section>
          {row.goals && <p>{row.goals.map(searchGoal).join(' · ')}</p>}
          {row.steps.length > 1 && (
            <p className="note">
              Stop when all requirements are met. Continue only if the roll contributes and the remaining
              materials can still finish the craft.
            </p>
          )}
          {row.steps[0].method.follow && (
            <p className="note">Use {row.steps[0].method.follow.label} only after an eligible miss.</p>
          )}
          {row.steps.map((s, i) => (
            <div key={i} className="row stage">
              {s.method.extraOmen && <Material method={s.method.extraOmen} size={32} />}
              {s.method.omen && <Material method={s.method.omen} size={32} />}
              <Material method={s.method} size={36} />
              <div>
                {s.method.extraOmen && <small>{s.method.extraOmen.label}</small>}
                {s.method.omen && <small>{s.method.omen.label}</small>}
                {s.method.label}
                {s.finish !== undefined && (
                  <small>
                    {pct(s.reach!)} reach this step · {pct(s.finish)} finish here per base
                  </small>
                )}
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
      <div className="overline ruled">Equipment prices</div>
      {fields.map(([key, label, mode]) => (
        <Fragment key={key}>
          {mode === 'miss' && row.success < 1 && <Recovery amounts={amounts} update={update} />}
          {(mode !== 'miss' || (row.success < 1 && amounts.recover === 'yes')) && (
            <div className="row quote">
              {label}
              <button className="icon" aria-label={'Search ' + label} onClick={() => search(mode)}>
                <ArrowUpRight />
              </button>
              {field(key, label + ' price', amounts, update, mode === 'win' ? row : undefined)}
            </div>
          )}
        </Fragment>
      ))}
      <div className="overline ruled">Currency Exchange</div>
      <small>{exchangeLabel}</small>
      {unique.map((m) => (
        <div key={m.code} className="row quote">
          <Material method={m} size={26} />
          {m.label}
          <span className="push">{amounts[m.code] ? money(+amounts[m.code]) : 'No quote'}</span>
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
            Total material cost<b>{cost === null ? '—' : money(cost / row.success)}</b>
          </div>
          <div>
            Loss chance on one base<b>{ev ? pct(ev.loss) : '—'}</b>
          </div>
          <div>
            Break-even base<b>{ev ? money(ev.bid) : '—'}</b>
          </div>
          <div>
            ROI<b>{ev?.roi != null ? pct(ev.roi) : '—'}</b>
          </div>
        </div>
      </details>
      <div className="row actions">
        {!startAtPrices && <button onClick={special}>Special crafts</button>}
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
        <Profit row={row} net={ev?.profit} amounts={amounts} unit={unit} />
      </div>
    </Dialog>
  )
}
