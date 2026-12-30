/// <reference types="vite/client" />
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  GitBranch,
  Layers,
  List,
  Pause,
  Play,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react'
import PathWorker from './path.worker.ts?worker&inline'
import { Dialog, pct, PriceInput } from './controls'
import { amount } from './CostPanel'
import { Art, ItemDetails, Material } from './inventory'
import { labels, material } from './currencies'
import { quote, type PriceMap } from './engine'
import { plannerTargets } from './groups'
import { finalKey, hasModifiers, tierWishes } from './finals'
import { inEx, moneyFor, tradeLink, type Settings, type Unit } from './market'
import type { Item } from './item'
import type { Plan } from './routes'
import { ModifierPicker } from './ModifierPicker'
import { cleanBase, defaultGoals, modLabel, type Start } from './searchBases'
import { defaults, techniques, type SearchConfig } from './searchMoves'
import {
  pageSize,
  prepareJob,
  type Pricing,
  type SearchJob,
  type SearchRequest,
  type SearchResponse,
} from './searchJob'
import type { Order, Report, Summary } from './pathSearch'

export type Mode = 'quick' | 'deep' | 'compare'
export function Modes({ mode, change }: { mode: Mode; change: (m: Mode) => void }) {
  return (
    <div className="searchModes" role="group" aria-label="Craft search">
      <button aria-pressed={mode === 'quick'} onClick={() => change('quick')}>
        <List />
        Quick
      </button>
      <button aria-pressed={mode === 'deep'} onClick={() => change('deep')}>
        <GitBranch />
        Deep search
      </button>
      <button aria-pressed={mode === 'compare'} onClick={() => change('compare')}>
        <Layers />
        Compare bases
      </button>
    </div>
  )
}

type Props = {
  mode: Mode
  change: (m: Mode) => void
  plan: Plan
  item: Item
  index: number
  bases: Plan[]
  amounts: PriceMap
  unit: Unit
  settings: Settings
  header: ReactNode
  update: (p: Partial<Plan>) => void
  launch: (url: string) => void
  priceBase: (index: number, key: string, value: string, unit: Unit) => void
}
type Selection = { key: string; offset: number }
const quantity = (n: number) => (n > 0 && n < 0.01 ? n.toPrecision(2) : amount(n))
const format = (s: string) => BigInt(s).toLocaleString('en-US')
function usePaths(job: SearchJob, price: Pricing, enabled: boolean) {
  const thread = useRef<Worker | null>(null)
  const version = useRef(0)
  const [summaries, set] = useState<Record<string, Summary>>({})
  const [active, progress] = useState({ index: 0, expanded: 0, key: '', done: false })
  const [paused, pause] = useState(false)
  const [issue, fail] = useState('')
  const [page, show] = useState<Selection & { rows: Report[] }>()
  const [selection, choose] = useState<Selection>()
  const [nonce, reset] = useState(0)
  const send = (m: SearchRequest) => thread.current?.postMessage(m)
  useEffect(() => {
    fail('')
    choose(undefined)
    pause(false)
    if (!enabled) return
    try {
      const w = (thread.current = new PathWorker())
      w.onmessage = (e: MessageEvent<SearchResponse>) => {
        const r = e.data
        if (r.kind === 'error') {
          fail(r.message)
          return
        }
        if (r.version !== version.current) return
        if (r.kind === 'results') show(r)
        else {
          set((prev) => ({ ...prev, [r.summary.key]: r.summary }))
          progress({ index: r.index, expanded: r.expanded, key: r.summary.key, done: r.done })
        }
      }
      w.onerror = (e) => fail(e.message || 'The background search could not run in this window.')
      send({ kind: 'start', job })
      return () => {
        w.terminate()
        thread.current = null
      }
    } catch (e) {
      fail(String(e))
    }
  }, [job, enabled, nonce])
  useEffect(() => {
    const current = ++version.current
    set({})
    show(undefined)
    choose(undefined)
    progress({ index: 0, expanded: 0, key: '', done: false })
    if (!enabled) return
    const handle = setTimeout(() => send({ kind: 'price', pricing: price, version: current }), 180)
    return () => clearTimeout(handle)
  }, [price, job, enabled, nonce])
  function open(next?: Selection) {
    choose(next)
    if (next && (next.key !== page?.key || next.offset !== page.offset)) {
      show(undefined)
      send({ kind: 'browse', ...next })
    }
  }
  return {
    summaries,
    active,
    issue,
    paused,
    page,
    selection,
    open,
    toggle() {
      send({ kind: 'pause', paused: !paused })
      pause(!paused)
    },
    restart() {
      reset((n) => n + 1)
    },
  }
}

type Money = ReturnType<typeof moneyFor>
function Waypoints({ row }: { row: Report }) {
  return (
    <div className="waypoints">
      {!row.steps.length
        ? 'Already meets the target'
        : row.steps.map((s, i) => (
            <span key={i}>
              {i > 0 && <ArrowRight size={13} />}
              {s.supplies.map((m) => (
                <Material key={m.code} method={material(m.code)} size={25} />
              ))}
              <span>{s.name}</span>
            </span>
          ))}
    </div>
  )
}
function Totals({ row, money, sale }: { row: Report; money: Money; sale: number | null }) {
  const profit = sale !== null && row.cost !== null ? sale - row.cost : null
  return (
    <div className="runTotals">
      <span>
        {row.estimated ? 'Est. chance' : 'Per base'}
        <b>{row.chance === null ? '—' : pct(row.chance)}</b>
      </span>
      <span>
        Avg. bases<b>{row.bases === null ? '—' : amount(row.bases)}</b>
      </span>
      <span>
        Materials<b>{money(row.materials)}</b>
      </span>
      <span>
        Avg. total<b>{money(row.cost)}</b>
      </span>
      <span>
        Profit
        <b className={profit === null ? '' : profit >= 0 ? 'profitUp' : 'profitDown'}>
          {money(profit, true)}
        </b>
      </span>
    </div>
  )
}
function RouteView({
  row,
  start,
  money,
  base,
  sale,
  close,
  prices,
  manual,
  edit,
}: {
  row: Report
  start: Start
  money: Money
  base: number | null
  sale: number | null
  close: () => void
  prices: PriceMap
  manual: PriceMap
  edit: (m: PriceMap) => void
}) {
  const codes = [...new Set(row.steps.flatMap((s) => s.supplies.map((m) => m.code)))]
  let reach = 1 as number | null
  const costs = row.steps.map((step) => {
    const current = reach
    reach = reach === null || step.chance === null ? null : reach * step.chance
    return current
  })
  const usage = (code: string) => {
    let n = 0
    for (let i = 0; i < row.steps.length; i++) {
      const s = row.steps[i].supplies.find((m) => m.code === code)
      if (!s) continue
      if (s.uses === null || costs[i] === null) return null
      n += s.uses * costs[i]!
    }
    return n
  }
  const materials = codes.map((c) => ({ code: c, uses: usage(c), price: quote(manual[c] ?? prices[c]) }))
  const perBase = materials.every((m) => m.price !== null && m.uses !== null)
    ? materials.reduce((n, m) => n + m.price! * m.uses!, 0)
    : null
  const total = perBase !== null && base !== null && row.bases !== null ? (perBase + base) * row.bases : null
  return (
    <Dialog wide title="Crafting sequence" close={close}>
      <div className="searchDetail">
        <div className="searchStart">
          <ItemDetails item={start.item} />
        </div>
        <div className="row">
          <strong>{start.title}</strong>
          <span className="push">{money(base)} per base</span>
        </div>
        <Totals
          row={{
            ...row,
            cost: total,
            materials: perBase !== null && row.bases !== null ? perBase * row.bases : null,
          }}
          money={money}
          sale={sale}
        />
        <p>
          Follow the steps in order. Restart with a fresh base on any other result unless the step describes a
          retry. Costs include the chance of reaching each step.
        </p>
        {row.steps.map((s, i) => (
          <div className="deepStep" key={i}>
            <div className="row">
              <b>
                {i + 1}. {s.name}
              </b>
              <span className="push">
                {s.estimated ? 'Estimated · ' : ''}
                {s.chance === null ? 'Odds unknown' : pct(s.chance)}
              </span>
            </div>
            <div className="runSpend">
              {s.supplies.map((m) => (
                <span key={m.code}>
                  <Material method={material(m.code)} size={29} />
                  {m.uses === null ? '? × ' : m.uses !== 1 ? quantity(m.uses) + ' × ' : ''}
                  {labels[m.code]}
                </span>
              ))}
            </div>
            <div className="deepEffect">{s.effect}</div>
            {s.note && <small>{s.note}</small>}
            <details>
              <summary>
                After step {i + 1} · {s.rarity} · {s.mods.length} modifiers
              </summary>
              {s.mods.map((m, j) => (
                <small key={j}>
                  {m.side} · {modLabel(m)}
                </small>
              ))}
            </details>
          </div>
        ))}
        <h3>Average spend</h3>
        <div className="runBreakdown">
          <small>Input</small>
          <small>Per base</small>
          <small>Per success</small>
          <small>Cost per success</small>
          <span>{start.item.base}</span>
          <span>1</span>
          <span>{row.bases === null ? '—' : amount(row.bases)}</span>
          <b>{money(row.bases === null || base === null ? null : base * row.bases)}</b>
        </div>
        {materials.map(({ code, price, uses }) => {
          const n = row.bases !== null && uses !== null ? row.bases * uses : null
          return (
            <div className="runBreakdown" key={code}>
              <span>{labels[code]}</span>
              <span>{uses === null ? '—' : quantity(uses)}</span>
              <span>{n === null ? '—' : quantity(n)}</span>
              <b>{money(n === null || price === null ? null : n * price)}</b>
            </div>
          )
        })}
        <div className="row">
          <small>Materials per base · {money(perBase)}</small>
          <b className="push">
            Total per base · {money(perBase !== null && base !== null ? base + perBase : null)}
          </b>
        </div>
        {materials
          .filter((m) => quote(prices[m.code]) === null)
          .map(({ code }) => (
            <label className="row manualQuote" key={code}>
              {labels[code]} · ex each
              <input
                className="push"
                aria-label={labels[code] + ' price in ex'}
                min="0"
                type="number"
                step="any"
                placeholder="—"
                value={manual[code] ?? ''}
                onChange={(e) => edit({ ...manual, [code]: e.target.value })}
              />
            </label>
          ))}
        <small>
          Temporary material prices apply to this search. The sale price is shared by all starts meeting the
          target. Where a step accepts multiple tiers, its example shows a minimum qualifying roll. Whittling
          weighs the possible levels of earlier rolls. Repeated decisions assume independent levels.
        </small>
      </div>
    </Dialog>
  )
}

export function DeepPlanner({
  mode,
  change,
  plan,
  item,
  index,
  bases,
  amounts,
  unit,
  settings,
  header,
  update,
  launch,
  priceBase,
}: Props) {
  const compare = mode === 'compare'
  const [config, configure] = useState<SearchConfig>({ ...defaults, approximate: plan.approx })
  const [fractured, includeFractures] = useState(false)
  const [order, sort] = useState<Order>(() => (amounts.CurrencyRerollRare ? 'cost' : 'chance'))
  const [filter, find] = useState('')
  const [manual, edit] = useState<PriceMap>({})
  const [detail, inspect] = useState<{ row: Report; start: Start }>()
  const [limit, more] = useState(40)
  const cleaned = useMemo(() => cleanBase(item), [item])
  const choices = useMemo(() => plannerTargets(cleaned), [cleaned])
  const wishes = useMemo(
    () => plan.searchTarget ?? defaultGoals(item, choices, tierWishes(choices, plan.target ?? [])),
    [plan.searchTarget, plan.target, item, choices],
  )
  const saleKey = 'sale_search_' + finalKey(wishes.filter(hasModifiers))
  const sale = quote(inEx(amounts, saleKey))
  const rawOthers = JSON.stringify(
    compare ? bases.flatMap((b, i) => (i === index ? [] : [{ raw: b.raw, board: i }])) : [],
  )
  const job = useMemo<SearchJob>(
    () => ({ raw: plan.raw, others: JSON.parse(rawOthers), wishes, config, compare, fractured }),
    [plan.raw, rawOthers, wishes, config, compare, fractured],
  )
  const { goal, starts, base } = useMemo(() => prepareJob(job), [job])
  const quoteFor = (start: Start) => ({
    id: start.board ?? index,
    key: start.board !== undefined ? 'base' : start.key,
  })
  const baseValues = Object.fromEntries(
    starts.map((s) => {
      const { id, key } = quoteFor(s)
      const b = bases[id].amounts
      return [
        s.key,
        quote(
          inEx(
            {
              [key]: b[key],
              [key + 'Unit']: b[key + 'Unit'],
              CurrencyModValues: amounts.CurrencyModValues,
              CurrencyRerollRare: amounts.CurrencyRerollRare,
            },
            key,
          ),
        ),
      ]
    }),
  )
  const pricingKey = JSON.stringify({
    order,
    bases: baseValues,
    prices: {
      ...Object.fromEntries(Object.entries(amounts).filter(([k]) => k in labels)),
      ...manual,
    },
  })
  const pricing = useMemo<Pricing>(() => JSON.parse(pricingKey), [pricingKey])
  const { summaries, active, issue, paused, page, selection, open, toggle, restart } = usePaths(
    job,
    pricing,
    !goal.error,
  )
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const scroller = list.current
    if (!scroller) return
    if (compare && selection) scroller.querySelector('.startRow.opened')?.scrollIntoView({ block: 'start' })
    else if (!compare || !selection) scroller.scrollTop = 0
  }, [job, compare, selection?.key, selection?.offset])
  const money = moneyFor(amounts, unit)
  const done = active.index + Number(active.done)
  const complete = done === starts.length
  const total = Object.values(summaries).reduce((n, s) => n + BigInt(s.count), 0n)
  const matching = starts.filter(
    (s) =>
      !filter ||
      [s.item.rarity, s.title, s.item.name, ...s.item.mods.map(modLabel)]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  )
  function score(s: Start) {
    const row = summaries[s.key]?.best
    if (!row) return Infinity
    if (order === 'chance') return -(row.chance ?? -1)
    if (order === 'steps') return row.steps.length
    return row.cost ?? Infinity
  }
  if (complete && compare)
    matching.sort((a, b) => {
      const byRank = score(a) - score(b)
      if (byRank || order !== 'cost') return byRank
      return (summaries[a.key]?.best?.materials ?? Infinity) - (summaries[b.key]?.best?.materials ?? Infinity)
    })
  const options = (next: Partial<SearchConfig>) => configure({ ...config, ...next })
  const [first, ...extra] = goal.goals
  function saleSearch() {
    if (first) launch(tradeLink(base, settings, '', first.target, first.min, extra, true, true))
  }
  const startingQuote = (s: Start) => {
    const { id, key } = quoteFor(s)
    const b = bases[id].amounts
    return (
      <PriceInput
        label={'Buy ' + s.item.rarity + ' ' + s.title}
        value={b[key]}
        unit={b[key + 'Unit']}
        onQuote={(v, u) => priceBase(id, key, v, u)}
      />
    )
  }
  function showRows(start: Start, summary: Summary) {
    const selected = compare ? selection?.key === start.key : true
    if (!selected) return null
    const offset = selection?.offset ?? 0
    const rows =
      page?.key === start.key && page.offset === offset
        ? page.rows
        : !offset && summary.best
          ? [summary.best]
          : []
    return (
      <div className="runList">
        {rows.map((row, i) => (
          <button className="runCard" key={i} onClick={() => inspect({ row, start })}>
            <div className="row">
              <small>
                #{offset + i + 1} · {row.steps.length} {row.steps.length === 1 ? 'step' : 'steps'}
              </small>
              <span className="push">{row.steps.at(-1)?.rarity ?? start.item.rarity}</span>
              <ChevronRight size={16} />
            </div>
            <Waypoints row={row} />
            {row.steps.length > 0 && (
              <small className="runInstruction">{row.steps.map((s) => s.effect).join(' → ')}</small>
            )}
            <Totals row={row} money={money} sale={sale} />
          </button>
        ))}
        {!page && <small>{paused ? 'Resume to load routes.' : 'Finding ranked routes…'}</small>}
        {page?.key === start.key && BigInt(summary.count) > BigInt(pageSize) && (
          <div className="row pageNav">
            <button
              disabled={!offset}
              onClick={() => open({ key: start.key, offset: Math.max(0, offset - pageSize) })}
            >
              Previous
            </button>
            <small>
              {offset + 1}–{offset + rows.length} of {format(summary.count)}
            </small>
            <button
              disabled={BigInt(offset + rows.length) >= BigInt(summary.count)}
              onClick={() => open({ key: start.key, offset: offset + pageSize })}
            >
              Next
            </button>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="lanes">
      <section className="methods deep" aria-label="Sequence search">
        <Modes mode={mode} change={change} />
        <div className="deepToolbar">
          <div className="row">
            <h2>{compare ? 'Starting bases' : 'Crafting sequences'}</h2>
            <span className="count">{compare ? matching.length : total.toLocaleString('en-US')}</span>
            <select
              className="push"
              aria-label="Rank sequences by"
              value={order}
              onChange={(e) => sort(e.target.value as Order)}
            >
              <option value="cost">Lowest cost</option>
              <option value="chance">Best odds</option>
              <option value="steps">Fewest steps</option>
            </select>
          </div>
          <details className="deepControls">
            <summary>
              <SlidersHorizontal size={15} /> Up to {config.depth} steps ·{' '}
              {config.required.length ? config.required.join(' + ') : 'All methods'}{' '}
              <span className="push">Search settings</span>
            </summary>
            <div className="searchSettings">
              <label>
                Max steps
                <select value={config.depth} onChange={(e) => options({ depth: +e.target.value })}>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20, 24, 32].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Spare families per side
                <select value={config.extras} onChange={(e) => options({ extras: +e.target.value })}>
                  <option value={0}>No setup</option>
                  <option value={1}>Most common</option>
                  <option value={2}>Top two</option>
                  <option value={3}>Top three</option>
                  <option value={999}>All · very slow</option>
                </select>
              </label>
              <label>
                Chance per reveal (%)
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  placeholder="Unknown"
                  value={config.reveal === null ? '' : +(config.reveal * 100).toFixed(5)}
                  onChange={(e) => {
                    const n = +e.target.value
                    options({ reveal: n > 0 && n <= 100 ? n / 100 : null })
                  }}
                />
              </label>
            </div>
            <small>Require every checked technique in the same sequence</small>
            <div className="methodFilters">
              {techniques.map((t) => (
                <label className="check" key={t}>
                  <input
                    type="checkbox"
                    checked={config.required.includes(t)}
                    onChange={(e) =>
                      options({
                        required: e.target.checked
                          ? [...config.required, t]
                          : config.required.filter((x) => x !== t),
                      })
                    }
                  />
                  {t}
                </label>
              ))}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={config.approximate}
                onChange={(e) => options({ approximate: e.target.checked })}
              />
              Estimate missing weights at 1,000
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={config.detours}
                onChange={(e) => options({ detours: e.target.checked })}
              />
              Explore losing wanted rolls, rerolling spares and delaying reveals
            </label>
            {compare && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={fractured}
                  onChange={(e) => includeFractures(e.target.checked)}
                />
                Include pre-fractured starting items
              </label>
            )}
            <small>
              Each step targets a specific outcome. Spare modifiers prepare slots for replacement or fracture.
              Chaos spam counts as one step with repeated charges. A reveal estimate applies to each chosen
              tier and side. Unknown odds and missing prices show a dash. Wider searches can use considerable
              time and memory.
            </small>
            {goal.grouped && (
              <small>
                Group routes use sufficient individual contributions. Different splits of the same total can
                also succeed.
              </small>
            )}
          </details>
          {compare && (
            <input
              type="search"
              aria-label="Filter starting bases"
              placeholder="Filter by rarity or starting modifier"
              value={filter}
              onChange={(e) => {
                find(e.target.value)
                more(40)
              }}
            />
          )}
          {!goal.error && (
            <div className="row searchStatus" role="status">
              <span className={complete ? 'done' : ''}>
                {issue
                  ? 'Search stopped'
                  : paused
                    ? 'Paused'
                    : complete
                      ? 'Complete'
                      : active.key
                        ? 'Searching'
                        : 'Preparing search'}
                {compare &&
                  ' · ' +
                    done +
                    ' / ' +
                    starts.length +
                    ' bases · ' +
                    total.toLocaleString('en-US') +
                    ' routes'}
                {!complete && !compare && summaries.base?.depth
                  ? ' · Step ' + summaries.base.depth + ' / ' + config.depth
                  : ''}
                {!compare && ' · ' + active.expanded.toLocaleString('en-US') + ' states'}
              </span>
              {issue ? (
                <button className="text push" onClick={restart}>
                  <RotateCw />
                  Retry
                </button>
              ) : (
                !complete && (
                  <button className="text push" onClick={toggle}>
                    {paused ? (
                      <>
                        <Play />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause />
                        Pause
                      </>
                    )}
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <div className="runScroll" ref={list}>
          {issue ? (
            <p>{issue}</p>
          ) : goal.error ? (
            <p>{goal.error}</p>
          ) : (
            <>
              <small className="runHelp">
                {compare
                  ? 'Same base type and target, different starting rolls. Check free slots and fractures on trade. Enter each buy price separately.'
                  : 'The right side starts with your existing tiers. Remove any you are willing to lose. Open a sequence for the steps and costs.'}{' '}
                Totals cover one success. {order === 'cost' ? 'Unpriced starts rank by material cost.' : ''}
              </small>
              {matching.slice(0, limit).map((s) => {
                const summary = summaries[s.key]
                const best = summary?.best
                const expanded = selection?.key === s.key
                if (!compare)
                  return (
                    <div key={s.key}>
                      {best && showRows(s, summary)}
                      {complete && !best && (
                        <p>
                          No sequence found. Check the target, required techniques, step limit and spare
                          families.
                        </p>
                      )}
                    </div>
                  )
                return (
                  <div key={s.key} className={'startRow' + (expanded ? ' opened' : '')}>
                    <div className="row startHeader">
                      <Art item={s.item} size={38} />
                      <div>
                        <small className={'startRarity ' + s.item.rarity}>
                          {s.item.rarity}
                          {s.source === 'current' ? ' · Current' : ''} ·{' '}
                          {summary
                            ? format(summary.count) + (summary.depth ? ' found' : ' routes')
                            : 'Queued'}
                        </small>
                        <strong>
                          {s.source === 'generated'
                            ? s.title
                            : s.title +
                              ' · ' +
                              (s.item.mods
                                .filter((m) => m.tier)
                                .map(modLabel)
                                .join(' · ') || s.item.base)}
                        </strong>
                      </div>
                      <button
                        className="text jump push"
                        title="Check matching items and open slots"
                        onClick={() => launch(tradeLink(s.item, settings, s.item.rarity))}
                      >
                        Trade
                        <ArrowUpRight />
                      </button>
                      {startingQuote(s)}
                    </div>
                    {best && (
                      <button
                        className="bestRun"
                        aria-expanded={expanded}
                        disabled={!!summary.depth}
                        onClick={() => open(expanded ? undefined : { key: s.key, offset: 0 })}
                      >
                        {!expanded && (
                          <>
                            <Waypoints row={best} />
                            <Totals row={best} money={money} sale={sale} />
                          </>
                        )}
                        <span className="openRoutes">
                          {summary.depth ? 'Searching…' : expanded ? 'Collapse routes' : 'View routes'}{' '}
                          <ChevronRight size={15} />
                        </span>
                      </button>
                    )}
                    {expanded && summary && showRows(s, summary)}
                    {summary && !best && !summary.depth && <small>No route within these settings.</small>}
                  </div>
                )
              })}
              {matching.length > limit && (
                <button className="more text" onClick={() => more(limit + 40)}>
                  More bases
                </button>
              )}
              {!matching.length && <p>No starting items match this filter.</p>}
            </>
          )}
        </div>
      </section>
      <section id="final-modifiers" className="finals" aria-label="Final item modifiers">
        {header}
        <ModifierPicker
          item={base}
          choices={choices}
          wishes={wishes}
          plan={plan}
          edit={(searchTarget) => update({ searchTarget })}
          trade={saleSearch}
          searchSale={goal.error ? undefined : { key: saleKey, trade: saleSearch }}
          quote={(key, v, u) => priceBase(index, key, v, u)}
        />
      </section>
      {detail && (
        <RouteView
          {...detail}
          prices={amounts}
          base={baseValues[detail.start.key]}
          money={money}
          sale={sale}
          manual={manual}
          edit={edit}
          close={() => inspect(undefined)}
        />
      )}
    </div>
  )
}
