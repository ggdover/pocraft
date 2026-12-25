import { Fragment, useId, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Hammer,
  Coins,
  Bookmark,
  ChartNoAxesColumn,
  ChevronDown,
  Dices,
} from 'lucide-react'
import { Dialog, PriceInput, pct, decimal } from './controls'
import { ItemDetails, Orb, Material } from './inventory'
import { type PriceMap, type Target, cutoff, suffixTargets } from './engine'
import { bounds, type Item } from './item'
import { canReroll, successfulItem } from './outcome'
import { currencyAmount, rate, searchGoal, units, type Unit } from './market'
import {
  changeGoal,
  rowQuote,
  saleSource,
  economics,
  resultLine,
  type Plan,
  type Route,
  type Step,
} from './routes'
import { amount, AverageCost, CostPanel } from './CostPanel'
import { breakdown } from './breakdown'

type Update = (delta: Partial<Plan>) => void
type Prices = {
  exchangeLabel: string
  openExchange: () => void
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
    const sale = saleSource(row, amounts)
    const keys = ['base', sale]
    if (row.success < 1 && amounts.recover === 'yes') keys.push(row.missKey)
    const noRate =
      !exchange || keys.some((k) => amounts[k] && !rate(amounts, (amounts[k + 'Unit'] || 'ex') as Unit))
    const material = row.materials.find((m) => !amounts[m.code])
    const missing = keys.some((k) => !amounts[k])
    const reason = noRate
      ? 'A currency conversion is missing for this league and hour.'
      : missing
        ? 'Enter the base and sale prices. If recovery is enabled, include a price for misses.'
        : 'No exchange quote for ' + (material?.label ?? 'a required material') + '.'
    return (
      <span className="pending" title={reason}>
        <img alt="" width="20" height="20" src="./headers/gold.webp" />
        {noRate ? 'No rate' : missing ? 'Set prices' : 'No quote'}
      </span>
    )
  }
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
  update,
  trade,
  openOdds,
  open,
}: {
  row: Route
  amounts: PriceMap
  unit: Unit
  item: Item
  result: Item
  update: Update
  trade: () => void
  openOdds: (s: Step, row?: Route) => void
  open: (prices?: boolean) => void
}) {
  const [expanded, expand] = useState(false)
  const id = useId()
  const data = breakdown(row, amounts)
  const attempts = amount(data.attempts)
  const saleUnit = amounts[saleSource(row, amounts) + 'Unit'] || 'ex'
  const factor = rate(amounts, unit)
  const unknown = row.steps.some((s) => s.method.placeholder)
  const inspect = row.steps.find((s) => !s.method.fixed) ?? row.steps[0]
  const oddsTitle = row.steps
    .map(
      ({ method: m }) =>
        m.label +
        ' · ' +
        pct(m.success) +
        (m.floor ? ' · minimum modifier level ' + m.floor : '') +
        (m.restrict ? ' · ' + m.restrict + ' only' : ''),
    )
    .join(' → ')
  const pendingBase = data.spent === null && data.materials !== null && factor
  const stepsPrice = (code: string) =>
    amounts[code] && factor ? currencyAmount(+amounts[code] / factor, unit) : '—'

  const effort =
    row.success === 1
      ? 'One fresh base guarantees a success.'
      : `${pct(row.success)} chance per fresh base. Expect ${attempts} bases per finished item on average.` +
        (row.steps[0].method.follow
          ? ' A retry on the same base is part of that attempt.'
          : ' You may need fewer or more.')
  const last = row.steps.at(-1)!
  const group = last.target.alternatives && last.target.label
  const description = [
    exampleLabel(row, result),
    effort,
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
          aria-label={row.materials.map((m) => m.label).join(' → ') + (group ? ' · ' + group : '')}
        >
          <span className={row.materials.length > 3 ? 'steps longSteps' : 'steps'}>
            {(group || row.steps[0].method.follow) && (
              <small title={group ? searchGoal(last) : undefined}>
                {group}
                {group && row.steps[0].method.follow && <br />}
                {row.steps[0].method.follow && (
                  <>
                    <span>Retry if eligible</span> ·{' '}
                    {result.mods.filter((m) => m.added).length === 2 ? 'Hit on retry' : 'First roll hit'}
                  </>
                )}
              </small>
            )}
            {row.materials.map((method, i) => (
              <Fragment key={i}>
                {i > 0 && <ArrowRight className="arrow" />}
                <span className="stepCost" title={method.label + ' · ' + stepsPrice(method.code)}>
                  {method.floor > 0 && !row.steps[0].method.follow && (
                    <span className="modLevel" title={'Minimum modifier level ' + method.floor}>
                      Lv {method.floor}+
                    </span>
                  )}
                  <Material method={method} />
                  <span>{stepsPrice(method.code)}</span>
                </span>
              </Fragment>
            ))}
          </span>
          <span className="result">
            <ItemDetails item={result} />
            <span className="resultFooter">
              <span className="attemptsGlance" title={effort}>
                <span>Avg. attempts</span> <b>{attempts}</b>
              </span>
              <span className="profitGlance">
                <span className="totalLabel">Total profit</span>
                <Profit row={row} net={data.profit ?? undefined} amounts={amounts} unit={unit} />
              </span>
            </span>
          </span>
        </button>
        <div className="priceStrip saleStrip">
          <button
            className="text tradeResult"
            aria-label={'Trade finished item · ' + row.materials.map((m) => m.label).join(' → ')}
            title="Open this result on PoE 2 trade in your browser"
            onClick={trade}
          >
            Trade <ArrowUpRight />
          </button>
          <span className="push">
            {saleUnit !== unit && data.sale !== null && factor && (
              <span className="saleConversion">≈ {currencyAmount(data.sale / factor, unit)}</span>
            )}
            Sell
          </span>
          {field(
            row.saleKey,
            'Sale price · ' + row.materials.map((m) => m.label).join(' → ') + ' · ' + last.target.label,
            amounts,
            update,
            row,
          )}
        </div>
        <button
          className="text oddsGlance"
          onClick={() => openOdds(inspect, row)}
          title={oddsTitle}
          aria-label={'Inspect roll chance · ' + row.materials.map((m) => m.label).join(' → ')}
        >
          <b>
            {unknown ? '≈ ' : ''}
            {pct(row.success)}
          </b>{' '}
          {row.success === 1 ? 'guaranteed' : 'per base'}
          <ChartNoAxesColumn />
        </button>
        {!expanded && pendingBase && (
          <div className="baseHint">
            + {attempts} {data.attempts === 1 ? 'base' : 'bases'}
          </div>
        )}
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
          openOdds={openOdds}
          edit={() => open(true)}
        />
      )}
    </article>
  )
}

export function CostTargets({
  item,
  plan,
  options,
  update,
  back,
}: {
  item: Item
  plan: Plan
  options: Target[]
  update: Update
  back: () => void
}) {
  const target = options.find((t) => t.family === plan.family)
  const finishes = target && !target.alternatives ? suffixTargets(item, target.tier) : []
  return (
    <div className="costTargets">
      <button className="text" onClick={back}>
        ‹ All crafts
      </button>
      <select
        aria-label="Cost target"
        value={plan.family}
        onChange={(e) => {
          const t = options.find((t) => t.family === e.target.value)!
          update(changeGoal(plan, t.family, String(cutoff(t))))
        }}
      >
        {options.map((t) => (
          <option key={t.family} value={t.family}>
            {t.label}
          </option>
        ))}
      </select>
      {target && !target.alternatives && (
        <select
          aria-label="Target tier or better"
          value={plan.min}
          onChange={(e) => update(changeGoal(plan, plan.family, e.target.value))}
        >
          {target.tiers
            .slice()
            .reverse()
            .map((t) => (
              <option key={t.rank} value={t.low}>
                T{t.rank} · {t.low}
                {t.high !== t.low ? '–' + t.high : ''}
              </option>
            ))}
        </select>
      )}
      {finishes.length > 0 && (
        <select
          aria-label="Additional suffix"
          value={plan.finish || ''}
          onChange={(e) => update({ finish: e.target.value || undefined, retry: false })}
        >
          <option value="">No extra target</option>
          {finishes.map((t) => (
            <option key={t.family} value={t.family}>
              + {t.label}
            </option>
          ))}
        </select>
      )}
      {item.rarity !== 'Normal' && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!plan.omens}
            onChange={(e) => update({ omens: e.target.checked })}
          />
          Omens
        </label>
      )}
    </div>
  )
}

export function Configure({
  plan,
  item,
  update,
  options,
  rows,
  close,
  sort,
  changeSort,
  special,
  prices,
}: {
  special: () => void
  prices: () => void
  plan: Plan
  item: Item
  update: Update
  options: Target[]
  rows: Route[]
  close: () => void
  sort: string
  changeSort: (s: string) => void
}) {
  const target = options.find((t) => t.family === plan.family)
  const groups = options.filter((t) => t.alternatives)
  const finishes = target && !target.alternatives ? suffixTargets(item, target.tier) : []
  const finish = finishes.find((t) => t.family === plan.finish)
  const group = target?.alternatives ? target : finish
  const accepted = group?.alternatives
  const essence = rows.find((r) => r.steps[0].method.code.startsWith('CurrencyGreaterEssence'))?.steps[0]
    .method
  const range = essence?.fixed && bounds(essence.fixed.text)
  const setGoal = (family: string, min: string) => update(changeGoal(plan, family, min))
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
            {groups.length > 0 && (
              <optgroup label="Any one suffix">
                {groups.map((t) => (
                  <option key={t.family} value={t.family}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            )}
            {options
              .filter((t) => !t.alternatives)
              .map((t) => (
                <option key={t.family} value={t.family}>
                  {t.label} · {t.tier.side}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          Minimum tier
          <select
            disabled={!target || !!target.alternatives}
            value={plan.min}
            onChange={(e) => setGoal(plan.family, e.target.value)}
          >
            {target?.alternatives && <option value={target.min}>T1 only</option>}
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
      {finishes.length > 0 && (
        <label className="field">
          Final modifier
          <select
            value={plan.finish || ''}
            onChange={(e) => update({ finish: e.target.value || undefined, retry: false })}
          >
            <option value="">Suggested crafts</option>
            {finishes.map((t) => (
              <option key={t.family} value={t.family}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {accepted ? (
        <div className="groupGoal">
          <span>
            {finish
              ? 'After the first hit, land any one of these suffixes.'
              : 'Land any one of these suffixes.'}
          </span>
          <div className="groupMembers">
            {accepted.map((t) => {
              const { low, high } = bounds(t.text)!
              return (
                <span key={t.family}>
                  {t.family.replace('Resistance', '')}{' '}
                  <b>
                    {low}–{high}
                    {t.text.includes('%') && '%'}
                  </b>
                </span>
              )
            })}
          </div>
          <small>Each range counts in full. Use the lowest resale estimate across these outcomes.</small>
        </div>
      ) : (
        target && (
          <p className="note">
            Every roll in this tier or better counts. Searches use the lowest possible qualifying roll.
            Changing the target clears the single-modifier quote.
          </p>
        )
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
          {['Crafting steps', 'Average cost', 'Total profit', 'Hit chance', 'Total material cost'].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      </label>
      {item.rarity !== 'Normal' && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!plan.omens}
            onChange={(e) => update({ omens: e.target.checked })}
          />
          Compare prefix and suffix Omens
        </label>
      )}
      {!finish && (
        <label className="check">
          <input type="checkbox" checked={plan.retry} onChange={(e) => update({ retry: e.target.checked })} />
          {target?.alternatives
            ? 'Retry once if a qualifying suffix can still roll'
            : 'Retry on a miss instead of adding extra modifiers'}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={plan.approx} onChange={(e) => update({ approx: e.target.checked })} />
        Include incomplete pools with assumed weights
      </label>
      <small>Exploratory estimates use 1,000 for missing weights.</small>
      <div className="row actions optionActions">
        <button className="text" onClick={special}>
          <Hammer /> Special crafts
        </button>
        <button className="text" onClick={prices}>
          <Coins /> Prices
        </button>
        <button className="push gold" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
function field(key: string, label: string, amounts: PriceMap, update: Update, row?: Route) {
  const source = row ? saleSource(row, amounts) : key
  const target = row ? rowQuote(row) : key
  return (
    <PriceInput
      label={label}
      value={amounts[source]}
      unit={amounts[source + 'Unit']}
      hint={row ? 'Sets the sale price for this route only.' : undefined}
      onQuote={(value, unit) => update({ amounts: { ...amounts, [target]: value, [target + 'Unit']: unit } })}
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

export function PriceDialog({
  plan,
  amounts,
  update,
  close,
  rows,
  exchangeLabel,
  openExchange,
  baseTrade,
}: Prices & { rows: Route[]; baseTrade: () => void }) {
  const materials = [...new Map(rows.flatMap((r) => r.materials).map((m) => [m.code, m])).values()]
  const finishes = plan.finish ? [...new Map(rows.map((r) => [r.saleKey, r])).values()] : []
  return (
    <Dialog title="Prices" close={close}>
      <div className="row quote">
        Starting item
        <button className="icon" aria-label="Search starting item" onClick={baseTrade}>
          <ArrowUpRight />
        </button>
        {field('base', 'Starting item price', amounts, update)}
      </div>
      <small>Resale prices here apply to matching results unless you set a price on a specific row.</small>
      {plan.finish ? (
        finishes.map(({ saleKey, steps }) => {
          const label = searchGoal(steps[0])
          return (
            <div key={saleKey} className="row quote">
              <div>
                {label}
                <small>+ {steps[1].target.label}</small>
              </div>
              {field(saleKey, label + ' resale price', amounts, update)}
            </div>
          )
        })
      ) : (
        <div className="row quote">
          Target tier resale{field('win', 'Successful craft price', amounts, update)}
        </div>
      )}
      {!plan.finish && !amounts.win && amounts.winBeforeTier && (
        <small>Recheck the full tier. Previous quote was {amounts.winBeforeTier}.</small>
      )}
      <Recovery amounts={amounts} update={update} />
      {amounts.recover === 'yes' && (
        <div className="row quote">Miss recovery{field('miss', 'Failed craft price', amounts, update)}</div>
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
                Magic hit{field('winMagic', 'Magic hit price', amounts, update)}
              </div>
              {amounts.recover === 'yes' && (
                <div className="row quote">
                  Magic miss{field('missMagic', 'Magic miss price', amounts, update)}
                </div>
              )}
            </>
          )}
        </>
      )}
      <small>
        {plan.finish
          ? 'Use the lowest resale estimate among the eligible suffixes.'
          : 'Open a result to price a multi-step craft or a stronger guaranteed tier.'}
      </small>
      <button onClick={openExchange}>
        Currency Exchange <ArrowUpRight />
      </button>
      <small>{exchangeLabel}</small>
      {materials.length > 0 && <div className="overline ruled">Materials</div>}
      {materials.map((m) => (
        <div className="row quote" key={m.code}>
          <Material method={m} size={28} />
          {m.label}
          <span className="push">
            {amounts[m.code] ? currencyAmount(+amounts[m.code], 'ex') : 'No quote'}
          </span>
        </div>
      ))}
      <div className="row actions">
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
          {row.steps.length > 1 && (
            <p className="note">Continue only after each target hits. Stop on the first miss.</p>
          )}
          {row.steps[0].method.follow && (
            <p className="note">Use {row.steps[0].method.follow.label} only after an eligible miss.</p>
          )}
          {row.steps.map((s, i) => (
            <div key={i} className="row stage">
              {s.method.omen && <Material method={s.method.omen} size={32} />}
              <Material method={s.method} size={36} />
              <div>
                {s.method.omen && <small>{s.method.omen.label}</small>}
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
          {mode === 'win' && saleSource(row, amounts) !== key && (
            <button
              className="text goldText"
              onClick={() => {
                const next = { ...amounts }
                delete next[rowQuote(row)]
                delete next[rowQuote(row) + 'Unit']
                update({ amounts: next })
              }}
            >
              Use default resale price
            </button>
          )}
          {mode === 'win' &&
            saleSource(row, amounts) === key &&
            !amounts[key] &&
            amounts[key + 'BeforeTier'] && (
              <small>Recheck the full tier. Previous quote was {amounts[key + 'BeforeTier']}.</small>
            )}
        </Fragment>
      ))}
      <div className="overline ruled">Currency Exchange</div>
      <small>{exchangeLabel}</small>
      {unique.map((m) => (
        <div key={m.code} className="row quote">
          <Material method={m} size={26} />
          {m.label}
          <span className="push">
            {amounts[m.code] ? currencyAmount(+amounts[m.code], 'ex') : 'No quote'}
          </span>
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
