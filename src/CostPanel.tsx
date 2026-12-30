import { ChartNoAxesColumn, Pencil, RotateCcw } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { attemptOdds, weightTotals, type Breakdown } from './breakdown'
import { MetricInfo } from './MetricInfo'
import { pct } from './controls'
import type { PriceMap } from './engine'
import { Art, Material } from './inventory'
import type { Item } from './item'
import { currencyAmount, moneyFor, rate, type Unit } from './market'
import { resultLine, type Route, type Step } from './routes'

const preciseOdds = (p: number) => +(100 * p).toPrecision(6) + '%'
export const amount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

function oddsLine(row: Route) {
  if (row.steps[0].finish !== undefined) return row.steps.map((s) => pct(s.finish!)).join(' + ')
  const { method } = row.steps[0]
  if (method.follow) {
    const direct = method.rolls.reduce((sum, r) => sum + r.chance * r.hit, 0)
    return pct(direct) + ' + ' + pct(method.second) + ' × ' + pct((method.success - direct) / method.second)
  }
  return row.steps.length > 1 ? row.steps.map((s) => pct(s.method.success)).join(' × ') : ''
}

function oddsNote(step: Step) {
  if (step.method.draws) return step.method.draws + ' weighted rolls'
  if (step.method.choices) return 'Essence outcomes'
  if (step.method.conditional) return step.method.fixed ? 'Fixed tier' : 'Weighted rolls'
  if (step.method.fixed) return 'Guaranteed'
  const { qualifying, total } = weightTotals(step.method)
  return amount(qualifying) + ' / ' + amount(total) + ' weight'
}

type Metrics = { row: Route; data: Breakdown; amounts: PriceMap; unit: Unit }

export function AverageCost({ row, data, amounts, unit, compact }: Metrics & { compact?: boolean }) {
  const money = moneyFor(amounts, unit)
  const exchange = rate(amounts, unit)
  const cost = money(data.spent)
  const info = (
    <MetricInfo label="Average crafting cost">
      <p>Over many crafts, this is what you spend on bases and materials per finished item.</p>
      {row.success === 1 ? (
        <p>This craft always succeeds on the first base.</p>
      ) : (
        <p>
          Divide 1 by the chance of a successful craft per fresh item base to get{' '}
          <b>{amount(data.attempts)} tries on average</b>. You might finish on the first try or need more than
          the average.
        </p>
      )}
      {row.success < 1 && (
        <p>
          {row.materials.length > 1
            ? 'If a multi-step craft fails before the final step, you pay only for the base and the materials used up to that point. Skipped steps add no cost.'
            : 'If a craft fails, you still pay for the base and the materials you used.'}
        </p>
      )}
      {data.spent !== null && exchange ? (
        <div className="metricMath">
          {row.success < 1 && (
            <div>
              1 ÷ {preciseOdds(row.success)} <span className="approx">≈</span> {amount(data.attempts)} tries
            </div>
          )}
          <div>
            {money(data.perAttempt.materials)} in materials + {money(data.perAttempt.base)} for the base
          </div>
          <b>
            {money(data.perAttempt.total)} × {amount(data.attempts)} <span className="approx">≈</span> {cost}{' '}
            per success
          </b>
        </div>
      ) : (
        <p>
          {exchange
            ? 'Enter a starting price and check Currency Exchange for missing materials.'
            : 'Open Currency Exchange to check this rate.'}
        </p>
      )}
      {amounts.recover === 'yes' && data.misses > 0 && (
        <p>
          Failed item sales reduce the net cost used for profit. This figure shows spending before those
          sales.
        </p>
      )}
      {unit !== 'ex' && exchange && (
        <p>
          Selected rate · 1 {unit} = {currencyAmount(exchange, 'ex')}
        </p>
      )}
    </MetricInfo>
  )
  if (compact)
    return (
      <table className="averageGlance" aria-label="Average crafting cost">
        <thead>
          <tr>
            <th scope="col">Avg. cost {info}</th>
            <th scope="col">Materials</th>
            <th scope="col">Item base</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Per attempt</th>
            <td>{money(data.perAttempt.materials)}</td>
            <td>{money(data.perAttempt.base)}</td>
            <td>{money(data.perAttempt.total)}</td>
          </tr>
          <tr>
            <th scope="row">Per success</th>
            <td>{money(data.materials)}</td>
            <td>{money(data.inputs[0].total)}</td>
            <td>{cost}</td>
          </tr>
        </tbody>
      </table>
    )
  return (
    <div className="averageMetric">
      <div className="metricTitle">Average crafting cost {info}</div>
      <strong>{cost}</strong>
      <small>
        {amount(data.attempts)} {data.attempts === 1 ? 'base' : 'bases'} per finished item
      </small>
    </div>
  )
}

function SuccessChance({ row, data }: Pick<Metrics, 'row' | 'data'>) {
  const [custom, setCustom] = useState<string>()
  const value = custom ?? String(data.batch)
  const tries = Number(value)
  const odds = custom === undefined ? data.batchOdds : attemptOdds(row.success, tries)
  const guaranteed = row.success === 1
  const chance = !odds ? '—' : !guaranteed && odds.hit > 0.9999 ? '>99.99%' : pct(odds.hit)
  const miss = !odds ? '—' : !guaranteed && odds.miss < 0.0001 ? '<0.01%' : pct(odds.miss)
  const players = odds && Math.round(100 * odds.hit)
  const formula = oddsLine(row)
  const count = tries === 1 ? 'try' : 'tries'
  return (
    <div className="successMetric">
      <div className="metricTitle">
        Chance of at least one success
        <MetricInfo label="Chance of at least one success">
          {guaranteed ? (
            <p>This craft is guaranteed. One base is enough for a finished item.</p>
          ) : (
            odds && (
              <>
                {players && players < 100 ? (
                  <p>
                    Give 100 players{' '}
                    <b>
                      {amount(tries)} {tries === 1 ? 'base' : 'bases'} each
                    </b>
                    . About <b>{players}</b> finish at least one item. That leaves <b>{100 - players}</b>{' '}
                    without a hit.
                    {tries > 1 && ' A player with multiple hits still counts once.'}
                  </p>
                ) : (
                  <p>
                    With {amount(tries)} {tries === 1 ? 'base' : 'bases'}, the chance of finishing
                    empty-handed is <b>{miss}</b>.
                  </p>
                )}
                {tries === 1 ? (
                  <p>With one base your chance is simply the chance per try.</p>
                ) : (
                  <p>
                    Every fresh base has the same odds. Multiply the miss chances for all {amount(tries)}{' '}
                    tries to get <b>{miss}</b> for no hits. Subtract that from 100%.
                  </p>
                )}
                {(formula || tries > 1) && (
                  <div className="metricMath">
                    {formula && (
                      <div>
                        One try · {formula} <span className="approx">≈</span> {pct(row.success)}
                      </div>
                    )}
                    {tries > 1 && (
                      <div>
                        1 − (1 − {preciseOdds(row.success)})<sup>{amount(tries)}</sup>{' '}
                        <span className="approx">≈</span> <b>{chance}</b>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
          <p>
            The default uses the average number of tries, rounded up to a whole base. Edit the count to test
            your supply of bases. Average cost and profit stay the same.
          </p>
        </MetricInfo>
      </div>
      <div className="trialLine">
        <strong aria-live="polite">{chance}</strong>
        <span>in</span>
        <input
          type="number"
          min="1"
          step="1"
          value={value}
          aria-label="Number of attempts"
          aria-invalid={!odds}
          style={{ width: Math.min(14, Math.max(3, value.length)) + 'ch' }}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setCustom(e.target.value)}
          onBlur={() => {
            if (!value || tries === data.batch) setCustom(undefined)
          }}
        />
        <span>{count}</span>
        {custom !== undefined && tries !== data.batch && (
          <button
            className="text resetTries"
            aria-label="Reset to average attempts"
            title="Reset to average attempts"
            onClick={() => setCustom(undefined)}
          >
            <RotateCcw />
          </button>
        )}
      </div>
      <small>
        {odds
          ? pct(row.success) + ' per try · ' + miss + ' chance of no hits'
          : 'Use a whole number of tries above zero.'}
      </small>
    </div>
  )
}

export function CostPanel({
  id,
  data,
  row,
  amounts,
  unit,
  item,
  openOdds,
  edit,
}: Metrics & {
  id: string
  item: Item
  openOdds: (step: Step) => void
  edit: () => void
}) {
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = panel.current!
    const list = el.closest('.choices')!
    el.scrollIntoView({ block: el.offsetHeight + 44 > list.clientHeight ? 'start' : 'nearest' })
  }, [])
  const money = moneyFor(amounts, unit)
  const exchange = rate(amounts, unit)
  const tone = data.profit === null || data.profit === 0 ? '' : data.profit > 0 ? 'positive' : 'negative'
  const assumed = row.steps.some((s) => s.method.placeholder)
  const retry = row.steps[0].method.follow
  return (
    <section className="costPanel" aria-label="Cost breakdown" ref={panel} id={id}>
      <div className="chances">
        <AverageCost row={row} data={data} amounts={amounts} unit={unit} />
        <SuccessChance row={row} data={data} />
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
                        {step ? (
                          retry ? (
                            <>
                              Retry after {pct(reach)} of attempts
                              <br />
                              {resultLine(step, 'retry')}
                            </>
                          ) : (
                            resultLine(step, 'first')
                          )
                        ) : method ? (
                          'Activate before the next orb'
                        ) : (
                          item.rarity + ' base · iLvl ' + item.level
                        )}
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
                    pct(reach) + ' of attempts × ' + amount(data.attempts) + ' attempts ≈ ' + amount(quantity)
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
            <span>All bases</span>
            <b>{money(data.inputs[0].total)}</b>
          </div>
          <div>
            <span>All materials</span>
            <b>{money(data.materials)}</b>
          </div>
          <div>
            <span>Total spent</span>
            <b>{money(data.spent)}</b>
          </div>
        </div>
        <div>
          <div>
            <span>
              {data.misses === 0
                ? 'No failed items'
                : amounts.recover !== 'yes'
                  ? 'No resale on misses'
                  : 'Miss sales · ' + amount(data.misses) + ' × ' + money(data.recovery)}
            </span>
            <b>{money(data.recovered === null ? null : -data.recovered)}</b>
          </div>
          <div>
            <span>Net cost for one success</span>
            <b>{money(data.netCost)}</b>
          </div>
          <div>
            <span>One finished item</span>
            <b>{money(data.sale)}</b>
          </div>
        </div>
      </div>
      <div className="costEquation">
        <button className="text" onClick={edit}>
          <Pencil />
          Edit prices
        </button>
        <span>Total profit</span>
        {exchange && data.sale !== null && data.netCost !== null && (
          <span className="math">
            {money(data.sale)} {data.netCost < 0 ? '+' : '−'} {money(Math.abs(data.netCost))}{' '}
            <span className="approx">≈</span>
          </span>
        )}
        <strong className={tone}>{money(data.profit, true)}</strong>
      </div>
      <small className="costSource">
        {row.steps.every((s) => s.method.fixed) ? 'Essence rolls' : 'PoE2DB weights'} · 30 Dec 2026
        {retry
          ? ' · Retry only after an eligible miss.'
          : row.steps[0].finish !== undefined
            ? ' · Stop as soon as the target is met or out of reach.'
            : row.steps.length > 1
              ? ' · Stop on the first miss.'
              : ''}
        {assumed && (
          <span className="goldText">
            {' '}
            Missing weights use 1,000. Multiple Essence outcomes use equal odds.
          </span>
        )}
        {!exchange ? (
          <span className="goldText"> Check Currency Exchange for this rate.</span>
        ) : (
          data.profit === null && (
            <span className="goldText"> Check equipment prices and Currency Exchange.</span>
          )
        )}
      </small>
    </section>
  )
}
