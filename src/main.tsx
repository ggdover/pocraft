import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  CircleHelp,
  ChartCandlestick,
  Earth,
  Hammer,
  Ellipsis,
  LockKeyhole,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { parseItem } from './item'
import { targets, quote } from './engine'
import { EX, inEx, equipmentOnly, rate, units, type Unit, type Settings } from './market'
import { Dialog, Import, SearchDialog, type SearchProps } from './controls'
import { Art, ItemDetails, Orb } from './inventory'
import { Help, Odds } from './details'
import { Choice, Configure, Info, PriceDialog } from './options'
import { MetricHelp } from './MetricInfo'
import { economics, fresh, routes, tierPlan, type Plan, type Saved, type Step } from './routes'
import { successfulItem } from './outcome'
import { samples } from './samples'
import { desktop } from './bridge'
import './fontin.css'
import { SpecialDialog } from './Special'
import { breakdown } from './breakdown'
import './style.css'
import { Market, Exchange, useExchange } from './Exchange'

type Board = { bases: Plan[]; index: number }
type Panel =
  | 'special'
  | 'exchange'
  | 'add'
  | 'edit'
  | 'saved'
  | 'settings'
  | 'help'
  | 'prices'
  | 'configure'
  | 'item'
  | 'remove'
  | ''
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
function start(league: string): Board {
  const bases = samples.map((s) => fresh(s.raw, true, league))
  const draft = read<Plan | undefined>('draft', undefined)
  if (draft) {
    const sample = bases.findIndex((b) => b.raw === draft.raw && draft.sample)
    if (sample < 0) bases.unshift(draft)
    else bases[sample] = { ...draft, approx: true }
    return { bases, index: Math.max(0, sample) }
  }
  return { bases, index: 0 }
}

// A change to a sale quote should not have to parse every other item again.
const SidebarItem = memo(function SidebarItem({ raw }: { raw: string }) {
  const item = useMemo(() => parseItem(raw), [raw])
  return <ItemDetails item={item} />
})

function Planner() {
  const [settings, setSettings] = useState<Settings>(() =>
    read('settings', { league: 'Standard', client: '', contact: '' }),
  )
  const feed = useExchange(settings)
  const [unit, setUnit] = useState<Unit>(() => read('displayUnit', 'ex'))
  const [board, setBoard] = useState<Board>()
  const [library, setLibrary] = useState<Saved[]>([])
  const [sort, setSort] = useState('Crafting steps')
  const [panel, show] = useState<Panel>('')
  const [pasted, setPasted] = useState('')
  const [search, showSearch] = useState<SearchProps>()
  const [message, setMessage] = useState('')
  const [deleting, remove] = useState<number>()
  const [detail, inspect] = useState('')
  const [startAtPrices, setStartAtPrices] = useState(false)
  const [odds, showOdds] = useState<Step>()
  const [failure, setFailure] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const [initial] = useState(() => start(settings.league))
  const { bases, index } = board ?? initial
  const active = bases[index]
  const plan = active ?? initial.bases[0]
  const item = useMemo(() => parseItem(plan.raw), [plan.raw])
  const options = useMemo(() => targets(item), [item])
  const target = options.find((t) => t.family === plan.family)
  const separate = plan.amounts.separate === 'yes'
  const { rows, missing } = useMemo(
    () =>
      routes(
        item,
        target,
        plan.min === '' ? NaN : +plan.min,
        plan.retry,
        plan.approx,
        separate,
        plan.finish,
        plan.omens,
      ),
    [item, target, plan.min, plan.retry, plan.approx, separate, plan.finish, plan.omens],
  )
  const results = useMemo(
    () => new Map(rows.map((row) => [row, successfulItem(item, row, plan.previewSeeds?.[row.id])])),
    [item, rows, plan.previewSeeds],
  )
  const amounts = useMemo(
    () => ({ ...plan.amounts, [EX]: '1', ...feed.snapshot?.prices }),
    [plan.amounts, feed.snapshot],
  )
  const ranked =
    sort === 'Crafting steps'
      ? rows
      : [...rows].sort((a, b) => {
          if (sort === 'Hit chance') return b.success - a.success
          const l = economics(a, amounts),
            r = economics(b, amounts)
          if (sort === 'Total material cost')
            return (l.cost ?? Infinity) / a.success - (r.cost ?? Infinity) / b.success
          return (r.ev?.profit ?? -Infinity) - (l.ev?.profit ?? -Infinity)
        })
  const chosen = rows.find(
    (r) => r.id === detail || (r.steps.length === 1 && r.steps[0].method.code === detail),
  )
  const update = (change: Partial<Plan>) =>
    setBoard({
      index,
      bases: bases.map((b, i) =>
        i === index
          ? { ...b, ...change, amounts: change.amounts ? equipmentOnly(change.amounts) : b.amounts }
          : b,
      ),
    })
  function select(index: number) {
    setBoard({ index, bases })
    inspect('')
    show('')
    list.current?.scrollTo(0, 0)
    setSettings({ ...settings, league: bases[index].league })
  }
  function dialog(name: Panel = '') {
    setPasted('')
    show(name)
  }
  function add(next: Plan) {
    setBoard({ index: 0, bases: [next, ...bases] })
    setSettings({ ...settings, league: next.league })
    list.current?.scrollTo(0, 0)
    dialog()
  }
  function accept(raw: string, sample: boolean) {
    if (sample) {
      const index = bases.findIndex((p) => p.raw === raw && p.sample)
      if (index !== -1) {
        select(index)
        return
      }
    }
    const next = fresh(raw, sample, settings.league)
    if (panel === 'edit' && !sample) {
      if (raw !== item.raw) update(next)
      dialog()
    } else add(next)
  }
  function applyMarket(s: Settings) {
    if (active && s.league !== settings.league) update({ league: s.league, amounts: {}, sample: false })
    setSettings(s)
    dialog('exchange')
  }
  useEffect(() => {
    Promise.all([desktop('loadBases'), desktop('load')])
      .then(([raw, saved]) => {
        const state: Board = JSON.parse(raw) ?? initial
        if (state.bases[state.index]) setSettings((s) => ({ ...s, league: state.bases[state.index].league }))
        setLibrary(JSON.parse(saved))
        setBoard({ ...state, bases: state.bases.map(tierPlan) })
      })
      .catch(() => setFailure(true))
  }, [initial])
  useEffect(() => {
    if (board)
      desktop('saveBases', JSON.stringify(board)).catch(() => setMessage('Could not save your base list'))
  }, [board])
  useEffect(() => {
    localStorage.setItem('settings', JSON.stringify(settings))
    localStorage.setItem('displayUnit', JSON.stringify(unit))
  }, [settings, unit])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(''), 3000)
      return () => clearTimeout(id)
    }
  }, [message])
  useEffect(() => {
    document.querySelector('.base.selected')?.scrollIntoView({ block: 'nearest' })
  }, [index, bases.length])
  useEffect(() => {
    if (!board || panel || chosen || search || odds) return
    let active = true
    const editing = (e: Event) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    function review(value: string) {
      if (!active) return
      setPasted(value.slice(0, 32001))
      show('add')
    }
    function paste(e: ClipboardEvent) {
      const value = e.clipboardData?.getData('text')
      if (editing(e) || !value) return
      e.preventDefault()
      review(value)
    }
    // Some desktop webviews only dispatch paste events inside editable controls.
    function shortcut(e: KeyboardEvent) {
      if (!e.ctrlKey || e.key.toLowerCase() !== 'v' || editing(e) || e.repeat) return
      if (!(window.pocraft || window.webkit?.messageHandlers?.pocraft)) return
      e.preventDefault()
      desktop('paste').then(review, () => review(''))
    }
    window.addEventListener('paste', paste)
    window.addEventListener('keydown', shortcut)
    return () => {
      active = false
      window.removeEventListener('paste', paste)
      window.removeEventListener('keydown', shortcut)
    }
  }, [board, panel, chosen, search, odds])
  async function save(next: Saved[], notice: string) {
    try {
      await desktop('save', JSON.stringify(next))
      setLibrary(next)
      setMessage(notice)
    } catch {
      setMessage('Could not update your saved plans')
    } finally {
      remove(undefined)
    }
  }
  function openSearch(mode: 'base' | 'win' | 'miss') {
    const goals = mode === 'win' ? chosen?.steps : undefined
    showSearch({
      item,
      settings,
      rarity: mode === 'base' ? item.rarity : chosen?.rarity || item.rarity,
      target: goals?.[0].target,
      min: goals?.[0].min,
      extra: goals?.slice(1),
      miss: mode === 'miss',
    })
  }
  const editing = {
    plan,
    amounts,
    update,
    exchangeLabel: feed.label,
    openExchange: () => dialog('exchange'),
    close: () => dialog(),
  }
  if (!board)
    return (
      <div className="empty">
        {failure ? 'Unable to read the base list. No data has been changed.' : 'Opening PoCraft…'}
      </div>
    )
  return (
    <div className="app">
      <nav>
        <div className="brand">
          <img width={34} height={34} src="./brand.svg" alt="" />
          PoCraft
        </div>
        <button className="push" title="Saved plans" onClick={() => dialog('saved')}>
          <Bookmark />
          Saved plans
        </button>
        <button
          className="league"
          aria-label="Market settings"
          title="Market settings"
          onClick={() => dialog('settings')}
        >
          <Earth />
          {settings.league}
          <ChevronDown />
        </button>
        <button className="icon" aria-label="Help" onClick={() => dialog('help')}>
          <CircleHelp />
        </button>
      </nav>
      <aside aria-label="Item bases">
        <div className="shelfTitle row">
          <h2>Item bases</h2>
          <span className="count">{bases.length}</span>
        </div>
        <div className="shelf">
          {bases.map((b, i) => (
            <button
              key={i}
              className={'base ' + (i === index ? 'selected' : '')}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              <SidebarItem raw={b.raw} />
            </button>
          ))}
        </div>
        <button className="gold add" onClick={() => dialog('add')}>
          <Plus />
          Add base<kbd>Ctrl V</kbd>
        </button>
      </aside>
      <main>
        {active ? (
          <>
            <header className="bar row">
              <h1 title={item.name}>{item.base}</h1>
              <button
                className="icon"
                title="View or edit base"
                aria-label="Base details"
                onClick={() => dialog('item')}
              >
                <Ellipsis />
              </button>
              <button
                className="push specialButton"
                title="Special crafts"
                aria-label="Special crafts"
                onClick={() => dialog('special')}
              >
                <Hammer />
                <span>Special crafts</span>
              </button>
              <button
                className="priceButton"
                aria-label="Prices"
                title="Edit prices"
                onClick={() => dialog('prices')}
              >
                <img alt="" width="22" height="22" src="./headers/gold.webp" />
                Prices
              </button>
              <label className="unit" title="Show total profit in">
                <Orb unit={unit} size={22} />
                <select
                  aria-label="Profit currency"
                  value={unit}
                  onChange={(e) => {
                    const next = e.target.value as Unit
                    setUnit(next)
                    if (!rate(amounts, next)) dialog('exchange')
                  }}
                >
                  {Object.entries(units).map(([v, u]) => (
                    <option key={v} value={v}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <button
                className={'exchangeButton ' + (!feed.snapshot || feed.stale || feed.status ? 'warning' : '')}
                title={feed.status || feed.label}
                aria-label="Currency Exchange"
                onClick={() => dialog('exchange')}
              >
                <ChartCandlestick />
              </button>
              <button
                className="filter"
                title="Craft options"
                aria-label="Craft options"
                onClick={() => dialog('configure')}
              >
                <SlidersHorizontal />
              </button>
            </header>
            <div className="labels">
              <h2>Crafting steps</h2>
              <h2 className="resultLabel">
                Resulting item · Example <span className="newLegend">New modifier</span>
              </h2>
            </div>
            <div className="choices" ref={list}>
              <MetricHelp>
                {ranked.map((row) => (
                  <Choice
                    key={index + ':' + row.id}
                    row={row}
                    amounts={amounts}
                    result={results.get(row)!}
                    item={item}
                    openOdds={showOdds}
                    unit={unit}
                    open={(prices = false) => {
                      setStartAtPrices(prices)
                      inspect(row.id)
                    }}
                  />
                ))}
              </MetricHelp>
              {!ranked.length && (
                <div className="empty">
                  <LockKeyhole />
                  <h2>{item.blocked ? 'Inspection only' : 'No matching crafts'}</h2>
                  <p>
                    {item.blocked ||
                      (missing
                        ? 'This pool has missing weights. Enable estimates in Craft options to explore it.'
                        : plan.finish
                          ? 'No selected T1 suffix can roll after this first modifier. Change the final modifier in Craft options.'
                          : 'Choose another modifier or a more common tier.')}
                  </p>
                  <button onClick={() => dialog(item.blocked ? 'edit' : 'configure')}>
                    {item.blocked ? 'Review item text' : 'Craft options'}
                  </button>
                </div>
              )}
              {ranked.length > 0 && missing && (
                <button className="text foot" onClick={() => dialog('configure')}>
                  Some options hidden · missing weights
                </button>
              )}
              {ranked.some((r) => r.steps.some((s) => s.method.placeholder)) && (
                <button className="text foot" onClick={() => dialog('configure')}>
                  Includes assumed weights
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="empty">
            <h2>No bases yet</h2>
            <p>Paste an item with Ctrl+V or pick a sample.</p>
            <button onClick={() => dialog('add')}>Choose an item</button>
          </div>
        )}
      </main>
      {(panel === 'add' || panel === 'edit') && (
        <Import
          edit={panel === 'edit'}
          initial={pasted || undefined}
          item={item}
          accept={accept}
          close={() => dialog()}
        />
      )}
      {panel === 'settings' && (
        <Market settings={settings} feed={feed} close={() => dialog()} apply={applyMarket} />
      )}
      {panel === 'exchange' && (
        <Exchange
          settings={settings}
          feed={feed}
          configure={() => dialog('settings')}
          close={() => dialog()}
        />
      )}
      {panel === 'help' && <Help close={() => dialog()} />}
      {panel === 'item' && (
        <Dialog title={item.base} close={() => dialog()}>
          <ItemDetails item={item} />
          <div className="row actions">
            <button
              className="icon"
              title="Remove base"
              aria-label="Remove base"
              onClick={() => dialog('remove')}
            >
              <Trash2 />
            </button>
            <button className="push" onClick={() => dialog('edit')}>
              <Pencil />
              Edit text
            </button>
            <button className="gold" onClick={() => openSearch('base')}>
              Find on trade
              <ArrowUpRight />
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'remove' && (
        <Dialog title={'Remove ' + item.base + '?'} close={() => dialog()}>
          <p>Saved plans will stay in your library.</p>
          <div className="row actions">
            <button onClick={() => dialog()}>Cancel</button>
            <button
              className="gold"
              onClick={() => {
                const remaining = bases.filter((_, i) => i !== index)
                const pos = Math.max(0, Math.min(index, remaining.length - 1))
                setBoard({ bases: remaining, index: pos })
                if (remaining.length) setSettings({ ...settings, league: remaining[pos].league })
                dialog()
              }}
            >
              Remove
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'configure' && (
        <Configure {...editing} item={item} options={options} rows={rows} sort={sort} changeSort={setSort} />
      )}
      {panel === 'prices' && <PriceDialog {...editing} rows={rows} baseTrade={() => openSearch('base')} />}
      {panel === 'saved' && (
        <Dialog title="Saved plans" wide close={() => dialog()}>
          {!library.length && <p>No saved plans yet. Open a craft to save a copy.</p>}
          {library.map(({ time, plan: p }) => {
            const i = parseItem(p.raw)
            const choices = targets(i)
            const goals = [p.family, p.finish]
              .map((f) => choices.find((t) => t.family === f)?.label)
              .filter(Boolean)
            return (
              <div key={time} className="row saved">
                <Art item={i} size={44} />
                <div>
                  <h3>{i.base}</h3>
                  <small>
                    {goals.join(' → ') || i.kind} · {p.league} · {new Date(time).toLocaleString()}
                  </small>
                </div>
                <button
                  className="push"
                  onClick={() => {
                    const copy = tierPlan(p)
                    add(copy)
                    setStartAtPrices(false)
                    inspect(copy.selected)
                  }}
                >
                  Open
                </button>
                <button className="icon" aria-label="Delete saved plan" onClick={() => remove(time)}>
                  <Trash2 />
                </button>
              </div>
            )
          })}
        </Dialog>
      )}
      {deleting && (
        <Dialog title="Delete saved plan?" close={() => remove(undefined)}>
          <div className="row actions">
            <button onClick={() => remove(undefined)}>Cancel</button>
            <button
              className="gold"
              onClick={() =>
                save(
                  library.filter((s) => s.time !== deleting),
                  'Plan deleted',
                )
              }
            >
              Delete plan
            </button>
          </div>
        </Dialog>
      )}
      {chosen && (
        <Info
          {...editing}
          item={item}
          row={chosen}
          startAtPrices={startAtPrices}
          special={() => dialog('special')}
          result={results.get(chosen)!}
          unit={unit}
          close={() => inspect('')}
          openOdds={showOdds}
          search={openSearch}
          save={() => {
            void save(
              [{ plan: { ...plan, selected: chosen.id }, time: Date.now() }, ...library],
              'Plan saved locally',
            )
            inspect('')
          }}
        />
      )}
      {panel === 'special' && (
        <SpecialDialog
          fromResult={!!chosen}
          item={chosen ? results.get(chosen)! : item}
          amounts={amounts}
          unit={unit}
          exchangeLabel={feed.label}
          startCost={chosen ? breakdown(chosen, amounts).spent : quote(inEx(amounts, 'base'))}
          attempts={chosen ? 1 / chosen.success : 1}
          close={() => dialog()}
        />
      )}
      {odds && (
        <Odds
          plan={odds.method}
          item={item}
          target={odds.target}
          min={odds.min}
          close={() => showOdds(undefined)}
        />
      )}
      {search && <SearchDialog data={search} close={() => showSearch(undefined)} />}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Planner />)
