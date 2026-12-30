import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  ChevronDown,
  ChartCandlestick,
  Settings2,
  LockKeyhole,
  Hammer,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { parseItem } from './item'
import { quote } from './engine'
import { plannerTargets } from './groups'
import {
  EX,
  compareLinks,
  plannerSettings,
  tradeTypes,
  weightsLink,
  tradeLink,
  missingTradeId,
  inEx,
  equipmentOnly,
  rate,
  units,
  type Unit,
  type Settings,
} from './market'
import { Dialog, PriceInput, Import, SearchDialog, type SearchProps } from './controls'
import { Art, ItemDetails, Orb } from './inventory'
import { Help, Odds } from './details'
import { Choice, Info } from './Craft'
import { ModifierPicker } from './ModifierPicker'
import { Workspace } from './Workspace'
import { DeepPlanner, Modes, type Mode } from './DeepPlanner'
import { canSearch } from './searchBases'
import { solve } from './solver'
import { finalKey, goalLabel, hasModifiers, resolveGoals, tierWishes, withTarget } from './finals'
import { MetricHelp } from './MetricInfo'
import { rankedRoutes, changeLeague, fresh, type Plan, type Saved, type Route, type Step } from './routes'
import { successfulItem } from './outcome'
import { samples, swiftBoots } from './samples'
import { desktop } from './bridge'
import './fontin.css'
import { specialCrafts } from './special'
import { SpecialDialog } from './Special'
import { LibraryLinks } from './Library'
import { itemActions } from './catalog'
import { breakdown } from './breakdown'
import './style.css'
import { Options, Exchange, RefreshPrices, useExchange } from './Exchange'

type Board = { bases: Plan[]; index: number }
type Panel =
  | 'special'
  | 'exchange'
  | 'add'
  | 'edit'
  | 'saved'
  | 'settings'
  | 'exchangeSettings'
  | 'help'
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
    plannerSettings(read<Partial<Settings>>('settings', {})),
  )
  const [unit, setUnit] = useState<Unit>(() => read('displayUnit', 'ex'))
  const [board, setBoard] = useState<Board>()
  const feed = useExchange(settings, !!board)
  const links = compareLinks(settings.league)
  const [library, setLibrary] = useState<Saved[]>([])
  const [sort, setSort] = useState('Average cost')
  const [mode, switchMode] = useState<Mode>('quick')
  const [limit, setLimit] = useState(32)
  const [craftMethod, setCraftMethod] = useState('')
  const [includeOmens, toggleOmens] = useState(true)
  const [panel, show] = useState<Panel>('')
  const [pasted, setPasted] = useState('')
  const [search, showSearch] = useState<SearchProps>()
  const [message, setMessage] = useState('')
  const [deleting, remove] = useState<number>()
  const [detail, inspect] = useState('')
  const [startAtPrices, setStartAtPrices] = useState(false)
  const [odds, setOdds] = useState<Step>()
  const [sequence, setSequence] = useState<Route>()
  function showOdds(step?: Step, row?: Route) {
    setSequence(row)
    setOdds(step)
  }
  const [failure, setFailure] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const [initial] = useState(() => start(settings.league))
  const { bases, index } = board ?? initial
  const active = bases[index]
  const plan = active ?? initial.bases[0]
  const item = useMemo(() => parseItem(plan.raw), [plan.raw])
  const deep = !!active && mode !== 'quick' && canSearch(item)
  const specialOptions = useMemo(() => specialCrafts(item), [item])
  const omenOptions = useMemo(() => itemActions(item, specialOptions), [item, specialOptions])
  const options = useMemo(() => plannerTargets(item), [item])
  const selected = plan.target
  const target = useMemo(() => tierWishes(options, selected ?? []), [options, selected])
  const needsReview = finalKey(target) !== finalKey(selected ?? [])
  const { rows, missing, reason, depth, limited } = useMemo(
    () => solve(item, options, needsReview || deep ? [] : target, plan.approx),
    [item, options, target, needsReview, plan.approx, deep],
  )
  const amounts = useMemo(
    () => ({ ...plan.amounts, [EX]: '1', ...feed.snapshot?.prices }),
    [plan.amounts, feed.snapshot],
  )
  const ranked = useMemo(
    () =>
      rankedRoutes(
        includeOmens ? rows : rows.filter((r) => !r.steps.some((s) => s.method.omen)),
        amounts,
        sort,
      ),
    [rows, amounts, sort, includeOmens],
  )
  useEffect(() => {
    list.current?.scrollTo(0, 0)
    setLimit(32)
  }, [rows, sort, includeOmens])
  const chosen = detail
    ? rows.find((r) => r.id === detail || (r.steps.length === 1 && r.steps[0].method.code === detail))
    : undefined
  const result = chosen ? successfulItem(item, chosen, plan.previewSeeds?.[chosen.id]) : undefined
  const update = (change: Partial<Plan>) =>
    setBoard({
      index,
      bases: bases.map((b, i) =>
        i === index
          ? { ...b, ...change, amounts: change.amounts ? equipmentOnly(change.amounts) : b.amounts }
          : b,
      ),
    })
  function select(nextIndex: number) {
    setBoard({ index: nextIndex, bases })
    inspect('')
    show('')
    list.current?.scrollTo(0, 0)
  }
  function priceBase(which: number, key: string, value: string, u: Unit) {
    setBoard({
      index,
      bases: bases.map((b, i) =>
        i === which ? { ...b, amounts: equipmentOnly({ ...b.amounts, [key]: value, [key + 'Unit']: u }) } : b,
      ),
    })
  }
  function dialog(name: Panel = '', method = '') {
    setCraftMethod(method)
    setPasted('')
    show(name)
  }
  function add(next: Plan) {
    setBoard({ index: 0, bases: [changeLeague(next, settings.league), ...bases] })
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
    const next = withTarget(fresh(raw, sample, settings.league))
    if (!sample || raw === swiftBoots.raw) next.target = []
    if (panel === 'edit' && !sample) {
      if (raw !== item.raw) {
        update({ ...next, searchTarget: undefined, leagueQuotes: undefined })
      }
      dialog()
    } else add(next)
  }
  function launch(url: string, trade = false) {
    desktop(trade ? 'trade' : 'external', url).catch(() =>
      setMessage('Could not open this page in your browser.'),
    )
  }
  function openTrade(row?: Route, base = plan) {
    const subject = base === plan ? item : parseItem(base.raw)
    const [goal, ...extra] = row?.goals ?? row?.steps ?? []
    const omitted =
      subject.mods.some((m) => m.side === 'Unknown' || (m.tier && !m.tier.stat)) ||
      (row?.goals ?? row?.steps)?.some(({ target }) => missingTradeId(target))
    if (omitted) setMessage('Some modifiers lack trade IDs. Check the filters on the trade site.')
    launch(
      tradeLink(
        subject,
        settings,
        row?.mixedRarity ? '' : (row?.rarity ?? subject.rarity),
        goal?.target,
        goal?.min,
        extra,
        !!goal,
        goal?.exact,
      ),
      true,
    )
  }
  function closeOptions() {
    dialog(panel === 'exchangeSettings' ? 'exchange' : '')
  }
  function applyOptions(s: Settings) {
    if (s.league !== settings.league) {
      setBoard({ index, bases: bases.map((b) => changeLeague(b, s.league)) })
    }
    setSettings(s)
    closeOptions()
  }
  useEffect(() => {
    Promise.all([desktop('loadBases'), desktop('load')])
      .then(([raw, saved]) => {
        const state: Board = JSON.parse(raw) ?? initial
        setLibrary(JSON.parse(saved))
        setBoard({ ...state, bases: state.bases.map((b) => changeLeague(withTarget(b), settings.league)) })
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
    document.querySelector('.base.selected')?.parentElement?.scrollIntoView({ block: 'nearest' })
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
    const goals = mode === 'win' ? (chosen?.goals ?? chosen?.steps) : undefined
    showSearch({
      item,
      settings,
      rarity:
        mode === 'base'
          ? item.rarity
          : mode === 'win' && chosen?.mixedRarity
            ? ''
            : chosen?.rarity || item.rarity,
      target: goals?.[0].target,
      min: goals?.[0].min,
      extra: goals?.slice(1),
      exact: goals?.[0]?.exact,
      miss: mode === 'miss',
    })
  }
  const editing = {
    plan,
    amounts,
    update,
    exchangeLabel: feed.label,
    close: () => dialog(),
  }
  const baseHeader = (
    <header className="bar row">
      <h1 aria-label={item.base}>
        <button
          className="baseTitle"
          title={'View or edit ' + item.name}
          aria-label="Base details"
          onClick={() => dialog('item')}
        >
          <span>{item.base}</span>
          <ChevronDown />
        </button>
      </h1>
      <button
        className="text jump"
        title="View this base’s modifier pool on PoE2DB"
        aria-label="PoE2DB weights"
        onClick={() => launch(weightsLink(item))}
      >
        PoE2DB <span>weights</span>
        <ArrowUpRight />
      </button>
      <button
        className="text specialLink"
        aria-label="Special crafts"
        title="Special crafts"
        onClick={() => dialog('special')}
      >
        <Hammer />
        <span>Special crafts</span>
      </button>
    </header>
  )
  if (!board)
    return (
      <div className="empty">
        {failure ? 'Unable to read the base list. No data has been changed.' : 'Opening PoCraft…'}
      </div>
    )
  return (
    <Workspace hasPicker={!!active && (!item.blocked || deep)} merged={deep && mode === 'compare'}>
      <nav>
        <div className="brand">
          <img width={34} height={34} src="./brand.svg" alt="" />
          PoCraft
        </div>
        <div className="row marketLinks">
          <button onClick={() => launch(links.ninja)} title="Compare currency prices on poe.ninja">
            poe.ninja <ArrowUpRight />
          </button>
          <button onClick={() => launch(links.scout)} title="Compare currency prices on PoE2 Scout">
            PoE2 Scout <ArrowUpRight />
          </button>
        </div>
        <div className="tradeSummary push">
          <span>{settings.league}</span>
          <span>{tradeTypes[settings.tradeStatus]}</span>
        </div>
        <button className="optionsButton" onClick={() => dialog('settings')}>
          <Settings2 /> Options
        </button>
      </nav>
      {!(deep && mode === 'compare') && (
        <aside id="item-bases" aria-label="Item bases">
          <div className="shelfTitle row">
            <h2>Item bases</h2>
            <span className="count">{bases.length}</span>
            <span className="priceHint push" title="d = Divine, e = Exalted, c = Chaos">
              0.5d · 17e · 51.5c
            </span>
          </div>
          <div className="shelf">
            {bases.map((b, i) => (
              <div className="baseCard" key={i + ':' + b.raw}>
                <button
                  className={'base ' + (i === index ? 'selected' : '')}
                  aria-pressed={i === index}
                  onClick={() => select(i)}
                >
                  <SidebarItem raw={b.raw} />
                </button>
                <div className="priceStrip">
                  <button
                    className="text jump"
                    title={'Open this base on PoE 2 trade · ' + b.league}
                    aria-label={i === index ? 'Trade base' : 'Trade base ' + (i + 1)}
                    onClick={() => openTrade(undefined, b)}
                  >
                    Trade <ArrowUpRight />
                  </button>
                  <span className="push" title={b.league}>
                    Buy
                  </span>
                  <PriceInput
                    key={b.league}
                    label={i === index ? 'Base cost' : 'Base cost ' + (i + 1)}
                    hint={'Cost per fresh base in ' + b.league + '.'}
                    value={b.amounts.base}
                    unit={b.amounts.baseUnit}
                    onQuote={(base, baseUnit) =>
                      setBoard({
                        index,
                        bases: bases.map((p, n) =>
                          n === i ? { ...p, amounts: { ...p.amounts, base, baseUnit } } : p,
                        ),
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </div>
          <button className="gold add" onClick={() => dialog('add')}>
            <Plus />
            Add base<kbd>Ctrl V</kbd>
          </button>
        </aside>
      )}
      <main>
        {active ? (
          deep ? (
            <DeepPlanner
              key={index + ':' + plan.raw + ':' + plan.league}
              mode={mode}
              change={switchMode}
              plan={plan}
              item={item}
              index={index}
              bases={bases}
              amounts={amounts}
              unit={unit}
              settings={settings}
              header={baseHeader}
              update={update}
              launch={(url) => launch(url, true)}
              priceBase={priceBase}
            />
          ) : item.blocked ? (
            <>
              {baseHeader}
              <div className="empty">
                <LockKeyhole />
                <h2>{specialOptions.length ? 'Available crafts' : 'Inspection only'}</h2>
                {canSearch(item) && <Modes mode="quick" change={switchMode} />}
                <LibraryLinks open={(method) => dialog('special', method)} />
                <p>{item.blocked}</p>
                {specialOptions.length > 0 && (
                  <button onClick={() => dialog('special', 'compare')}>Compare methods</button>
                )}
                <button onClick={() => dialog('edit')}>Review item text</button>
              </div>
            </>
          ) : (
            <div className="lanes">
              <section className="methods" aria-label="Crafting routes">
                <div className="laneHead row">
                  <h2>Crafting steps</h2>
                  <span className="count">{ranked.length}</span>
                  <label className="check push">
                    <input
                      type="checkbox"
                      checked={includeOmens}
                      onChange={(e) => toggleOmens(e.target.checked)}
                    />
                    Exalt Omens
                  </label>
                  <select
                    className="quickSort"
                    aria-label="Order crafts"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="Average cost">
                      {quote(inEx(amounts, 'base')) === null ? 'Lowest materials' : 'Lowest cost'}
                    </option>
                    <option value="Hit chance">Best odds</option>
                    <option value="Total profit">Highest profit</option>
                    <option value="Total material cost">Material cost</option>
                    <option>Crafting steps</option>
                  </select>
                </div>
                <div
                  className="choices"
                  ref={list}
                  onScroll={(e) => {
                    const el = e.currentTarget
                    if (limit < ranked.length && el.scrollHeight - el.scrollTop - el.clientHeight < 450)
                      setLimit((n) => n + 32)
                  }}
                >
                  <Modes mode="quick" change={switchMode} />
                  {(missing || rows.some((r) => r.steps.some((s) => s.method.placeholder))) && (
                    <label className="check estimation">
                      <input
                        type="checkbox"
                        checked={plan.approx}
                        onChange={(e) => update({ approx: e.target.checked })}
                      />
                      Estimate missing weights at 1,000
                    </label>
                  )}
                  {limited && rows.length > 0 && (
                    <small className="goldText">
                      Partial route list. Narrow the groups to compare more sequences.
                    </small>
                  )}
                  {depth && depth > 3 ? (
                    <small>Long crafts use one Exalted Orb variant throughout.</small>
                  ) : null}
                  <LibraryLinks open={(method) => dialog('special', method)} />
                  <div className="moreMethods row">
                    <Hammer />
                    <select
                      aria-label="More crafting methods"
                      value=""
                      onChange={(e) => dialog('special', e.target.value)}
                    >
                      <option value="" disabled>
                        More crafting methods
                      </option>
                      <optgroup label="Omens">
                        <option value="omens">Browse all Omens</option>
                        {omenOptions.map(({ omen, label, craft, code }) => (
                          <option key={craft + omen} value={[craft, code, omen].join('/')}>
                            {label} · {craft}
                          </option>
                        ))}
                      </optgroup>
                      {specialOptions.map((a) => (
                        <optgroup key={a.kind} label={a.kind}>
                          {a.materials.map((m) => (
                            <option key={m.code} value={a.kind + '/' + m.code}>
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      <option value="recipes">Recipes &amp; other items</option>
                    </select>
                    <button className="text" onClick={() => dialog('special', 'compare')}>
                      Compare methods
                    </button>
                  </div>
                  <MetricHelp>
                    {ranked.slice(0, limit).map((row) => (
                      <Choice
                        key={index + ':' + row.id}
                        row={row}
                        amounts={amounts}
                        item={item}
                        unit={unit}
                        openOdds={showOdds}
                        open={(prices = false) => {
                          setStartAtPrices(prices)
                          inspect(row.id)
                        }}
                      />
                    ))}
                  </MetricHelp>
                  {limit < ranked.length && (
                    <button className="text more" onClick={() => setLimit((n) => n + 32)}>
                      More routes
                    </button>
                  )}
                  {!ranked.length && (
                    <div className="empty">
                      <h2>
                        {needsReview
                          ? 'Review saved modifiers'
                          : target.some(hasModifiers)
                            ? 'No matching crafts'
                            : 'Choose modifiers'}
                      </h2>
                      <p>
                        {needsReview
                          ? 'This plan used a retired filter or custom minimum. Review the tiers on the right and select a tier to update the plan.'
                          : reason ||
                            (missing
                              ? 'This pool has missing weights. Enable estimates to explore it.'
                              : 'Review the modifier minimums and available affix slots.')}
                      </p>
                    </div>
                  )}
                </div>
              </section>
              <section id="final-modifiers" className="finals" aria-label="Final item modifiers">
                {baseHeader}
                <ModifierPicker
                  key={index + ':' + item.raw}
                  item={item}
                  choices={options}
                  wishes={target}
                  edit={(target) => update({ target, searchTarget: undefined })}
                  plan={plan}
                  result={rows[0]}
                  trade={openTrade}
                  quote={(key, price, u) =>
                    update({ amounts: { ...plan.amounts, [key]: price, [key + 'Unit']: u } })
                  }
                />
              </section>
            </div>
          )
        ) : (
          <div className="empty">
            <h2>No bases yet</h2>
            <p>Paste an item with Ctrl+V or pick a sample.</p>
            <button onClick={() => dialog('add')}>Choose an item</button>
          </div>
        )}
        <footer className="quotesBar">
          <label
            className="unit"
            title="Display costs and profit in this currency. Values below 0.1 use a smaller currency."
          >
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
            className={'text feedTime ' + (feed.stale || feed.status || !feed.snapshot ? 'goldText' : '')}
            aria-label="Currency Exchange"
            title={'Currency Exchange · ' + (feed.status || feed.label)}
            onClick={() => dialog('exchange')}
          >
            <ChartCandlestick />
            <span>{feed.notice || feed.status || feed.label}</span>
          </button>
          <RefreshPrices feed={feed} configure={() => dialog('exchangeSettings')} />
        </footer>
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
      {(panel === 'settings' || panel === 'exchangeSettings') && (
        <Options
          settings={settings}
          feed={feed}
          close={closeOptions}
          apply={applyOptions}
          showExchange={panel === 'exchangeSettings'}
          saved={() => dialog('saved')}
          help={() => dialog('help')}
        />
      )}
      {panel === 'exchange' && (
        <Exchange
          settings={settings}
          feed={feed}
          configure={() => dialog('exchangeSettings')}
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
                dialog()
              }}
            >
              Remove
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'saved' && (
        <Dialog title="Saved plans" wide close={() => dialog()}>
          {!library.length && <p>No saved plans yet. Open a craft to save a copy.</p>}
          {library.map(({ time, plan: p }) => {
            const i = parseItem(p.raw)
            const copy = withTarget(p)
            const choices = plannerTargets(i)
            const wishes = tierWishes(choices, copy.target)
            const goals = resolveGoals(choices, wishes).map(goalLabel)
            if (finalKey(wishes) !== finalKey(copy.target)) goals.push('Review tiers')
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
          result={result!}
          unit={unit}
          close={() => inspect('')}
          openOdds={(s) => showOdds(s, chosen)}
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
          initial={craftMethod}
          approximate={plan.approx}
          goal={
            !chosen
              ? target.find((w) => options.some((t) => t.family === w.family && t.tiers.length))
              : undefined
          }
          trade={(result) =>
            launch(tradeLink(result, settings, result.rarity, undefined, undefined, [], true), true)
          }
          fromResult={!!chosen}
          item={chosen ? result! : item}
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
          key={sequence?.steps.indexOf(odds) ?? odds.method.code}
          sequence={sequence}
          onStep={setOdds}
          plan={odds.method}
          openWeights={() => launch(weightsLink(item))}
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
    </Workspace>
  )
}
createRoot(document.getElementById('root')!).render(<Planner />)
