import { ChartNoAxesColumn, Pencil } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { breakdown, weightTotals } from './breakdown'
import { pct } from './controls'
import type { PriceMap } from './engine'
import { Art, Material } from './inventory'
import type { Item } from './item'
import { currencyAmount, rate, type Unit } from './market'
import { resultLine, type Route, type Step } from './routes'

const amount = (n: number, precision = 2) => n.toLocaleString('en-US', { maximumFractionDigits: precision })

function oddsLine(row: Route) {
  const { method } = row.steps[0]
  if (method.follow) {
    const direct = method.rolls.reduce((sum, r) => sum + r.chance * r.hit, 0)
    return pct(direct) + ' + ' + pct(method.second) + ' × ' + pct((method.success - direct) / method.second)
  }
  return row.steps.length > 1 ? row.steps.map((s) => pct(s.method.success)).join(' × ') : ''
}

function oddsNote(step: Step) {
  const { qualifying, total } = weightTotals(step.method)
  if (step.method.fixed && qualifying === total) return 'Guaranteed'
  return amount(qualifying) + ' / ' + amount(total) + (step.method.fixed ? ' rolls' : ' weight')
}

export function CostPanel({
  id,
  row,
  amounts,
  unit,
  item,
  sample,
  openOdds,
  edit,
}: {
  id: string
  row: Route
  amounts: PriceMap
  unit: Unit
  item: Item
  sample: boolean
  openOdds: (step: Step) => void
  edit: () => void
}) {
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = panel.current!
    const list = el.closest('.choices')!
    el.scrollIntoView({ block: el.offsetHeight + 44 > list.clientHeight ? 'start' : 'nearest' })
  }, [])
  const data = breakdown(row, amounts)
  const exchange = rate(amounts, unit)
  const money = (value: number | null, signed = false) => {
    if (value === null || !exchange) return '—'
    return currencyAmount(value / exchange, unit, signed)
  }
  const tone = data.profit === null || data.profit === 0 ? '' : data.profit > 0 ? 'positive' : 'negative'
  const formula = oddsLine(row)
  const assumed = row.steps.some((s) => s.method.placeholder)
  const retry = row.steps[0].method.follow
  return (
    <section className="costPanel" aria-label="Cost breakdown" ref={panel} id={id}>
      <div className="chances">
        <div>
          <span>Success per attempt</span>
          <strong>
            {formula && (
              <small>
                {formula} <span className="approx">≈</span>{' '}
              </small>
            )}
            {pct(row.success)}
          </strong>
        </div>
        <div>
          <span>Avg. attempts per success</span>
          <strong>
            <small>
              1 ÷ {pct(row.success)} <span className="approx">≈</span>{' '}
            </small>
            {amount(data.attempts)}
          </strong>
        </div>
        <div>
          <span>
            At least one success in {amount(data.batch)} {data.batch === 1 ? 'try' : 'tries'}
          </span>
          <strong>{pct(data.batchChance)}</strong>
        </div>
      </div>
      <div className="scroll">
        <table aria-label="Inputs per successful craft">
          <thead>
            <tr>
              <th>Cost per success</th>
              <th>Step odds</th>
              <th>Avg. qty</th>
              <th>Each</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {data.inputs.map(({ step, method, reach, quantity, each, total, chance, retry }, i) => (
              <tr key={i}>
                <td>
                  <div className="costInput">
                    {method ? <Material method={method} size={29} /> : <Art item={item} size={29} />}
                    <div>
                      {method?.label || item.base}
                      <small>
                        {step
                          ? retry
                            ? 'Retry after ' + pct(reach) + ' of attempts'
                            : resultLine(step)
                          : item.rarity + ' base · iLvl ' + item.level}
                      </small>
                    </div>
                  </div>
                </td>
                <td>
                  {step && chance != null ? (
                    <>
                      <button
                        className="text chanceLink"
                        aria-label={'Inspect odds for ' + method!.label}
                        onClick={() => openOdds(step)}
                      >
                        {pct(chance)} <ChartNoAxesColumn />
                      </button>
                      <small>{retry ? 'On eligible misses' : oddsNote(step)}</small>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td
                  title={
                    amount(reach * 100, 5) +
                    '% of attempts × ' +
                    amount(data.attempts, 6) +
                    ' attempts = ' +
                    amount(quantity, 6)
                  }
                >
                  {amount(quantity)}
                </td>
                <td>{money(each)}</td>
                <td>{money(total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="costSummary">
        <div>
          <div>
            <span>Total spent</span>
            <b>{money(data.spent)}</b>
          </div>
          <div>
            <span>
              {data.misses === 0
                ? 'No misses'
                : 'Miss sales · ' + amount(data.misses) + ' × ' + money(data.recovery)}
            </span>
            <b>{money(data.recovered === null ? null : -data.recovered)}</b>
          </div>
          <div>
            <span>Net cost per success</span>
            <b>{money(data.netCost)}</b>
          </div>
        </div>
        <div>
          <div>
            <span>Finished item sale</span>
            <b>{money(data.sale)}</b>
          </div>
          <div>
            <span>Less net cost</span>
            <b>{money(data.netCost === null ? null : -data.netCost, true)}</b>
          </div>
          <div>
            <span>Profit per success</span>
            <b className={tone}>{money(data.profit, true)}</b>
          </div>
        </div>
      </div>
      <div className="costEquation">
        <button className="text" onClick={edit}>
          <Pencil />
          Edit prices
        </button>
        <span>Profit per attempt</span>
        {exchange && data.profit !== null && (
          <span className="math">
            {money(data.profit)} ÷ {amount(data.attempts)} <span className="approx">≈</span>
          </span>
        )}
        <strong className={tone}>{money(data.perAttempt, true)}</strong>
      </div>
      <small className="costSource">
        {sample && 'Sample prices · '}
        {row.steps.every((s) => s.method.fixed) ? 'Essence rolls' : 'PoE2DB weights'} · 25 Dec 2026
        {retry
          ? ' · Retry only after an eligible miss.'
          : row.steps.length > 1
            ? ' · Stop on the first miss.'
            : ''}
        {assumed && <span className="goldText"> Missing weights use 1,000.</span>}
        {!exchange ? (
          <span className="goldText"> Set the exchange rate.</span>
        ) : (
          data.profit === null && <span className="goldText"> Enter missing prices or rates.</span>
        )}
      </small>
    </section>
  )
}
