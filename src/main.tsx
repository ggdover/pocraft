import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  ArrowUpRight,
  BadgeInfo,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardPaste,
  CodeXml,
  Crosshair,
  Earth,
  FlaskConical,
  Hammer,
  LockKeyhole,
  Settings2,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import { parseItem, bounds } from './item'
import { cutoff, demoCosts, price, strategies, targets, type PriceMap } from './engine'
import { EX, DIV, normalized, equipmentKeys, type Settings, type Snapshot } from './market'
import {
  Amount,
  Art,
  Dialog,
  Import,
  SearchDialog,
  Sprite,
  decimal,
  pct,
  sign,
  type SearchProps,
} from './controls'
import { Help, Market, Odds } from './details'
import { samples } from './samples'
import { desktop } from './bridge'
import '@fontsource/source-serif-4/latin-600.css'
import './style.css'

type Plan = {
  raw: string
  family: string
  min: string
  amounts: PriceMap
  retry: boolean
  approx: boolean
  selected: string
  sample: boolean
  league: string
  asOf?: number
}
type Saved = { plan: Plan; time: number }
function fresh(raw: string, sample: boolean, league: string, snapshot?: Snapshot): Plan {
  const item = parseItem(raw)
  const target = targets(item)[0]
  const amounts: PriceMap = sample
    ? { ...demoCosts, base: item.price || '20', win: '80', miss: '19' }
    : {
        ...(snapshot?.league === league ? snapshot.prices : {}),
        base: item.price || '',
        baseUnit: item.unit,
        [EX]: '1',
      }
  return {
    raw,
    family: target?.family || '',
    min: target ? String(cutoff(target)) : '',
    amounts,
    selected: '',
    retry: false,
    approx: false,
    sample,
    league,
    asOf: !sample && snapshot?.league === league ? snapshot.hour : undefined,
  }
}
const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
const methods = ['Expected profit', 'Hit chance', 'Material cost']
function Planner() {
  const [settings, setSettings] = useState<Settings>(() =>
    read('settings', { league: 'Standard', client: '', contact: '' }),
  )
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(() => read('snapshot', undefined))
  const [plan, setPlan] = useState<Plan>(() => read('draft', fresh(samples[0].raw, true, settings.league)))
  const [library, setLibrary] = useState<Saved[]>([])
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState('planner')
  const [sort, setSort] = useState(methods[0])
  const [modal, show] = useState('')
  const [pasted, setPasted] = useState('')
  const [search, showSearch] = useState<SearchProps>()
  const [message, setMessage] = useState('')
  const [deleting, remove] = useState<number>()
  const item = useMemo(() => parseItem(plan.raw), [plan.raw])
  const options = useMemo(() => targets(item), [item])
  const target = options.find((t) => t.family === plan.family)
  const valid = target && plan.min !== '' && +plan.min >= 0 && +plan.min <= target.max
  const { plans, missing } = useMemo(
    () => strategies(item, valid ? plan.family : '', +plan.min, plan.retry, plan.approx),
    [item, valid, plan.family, plan.min, plan.retry, plan.approx],
  )
  const amounts = { ...plan.amounts }
  if (plan.sample) for (const p of plans) amounts[p.code] ??= '4'
  const mixed = plans.some((p) => p.result === 'Magic') && plans.some((p) => p.result === 'Rare')
  const separate = plan.amounts.separate === 'yes'
  const separateMagic = separate && item.rarity === 'Magic'
  const ranked = plans
    .map((p) => ({ ...p, ...price(p, normalized(amounts, separateMagic && p.result === 'Magic')) }))
    .sort((a, b) => {
      if (sort === methods[1]) return b.success - a.success
      if (sort === methods[2]) return (a.cost ?? Infinity) - (b.cost ?? Infinity)
      return (b.ev?.profit ?? -Infinity) - (a.ev?.profit ?? -Infinity) || b.success - a.success
    })
  const chosen = ranked.find((p) => p.code === plan.selected) || ranked[0]
  const edit = (change: Partial<Plan>) => setPlan((prev) => ({ ...prev, ...change }))
  function changePrice(key: string, v: string) {
    edit({ amounts: { ...plan.amounts, [key]: v } })
  }
  function changeTarget(family: string) {
    const t = options.find((t) => t.family === family)!
    edit({
      family,
      min: String(cutoff(t)),
      selected: '',
      ...(!plan.sample
        ? { amounts: { ...plan.amounts, win: '', miss: '', winMagic: '', missMagic: '' } }
        : {}),
    })
  }
  function dialog(name = '') {
    setPasted('')
    show(name)
  }
  function accept(raw: string, sample: boolean) {
    if (raw !== item.raw || modal !== 'edit') setPlan(fresh(raw, sample, settings.league, snapshot))
    dialog()
    setTab('planner')
  }
  function applyMarket(s: Settings, sp?: Snapshot) {
    const changed = s.league !== settings.league
    const base = changed
      ? { ...plan, league: s.league, sample: false, amounts: { [EX]: '1' }, asOf: undefined }
      : plan
    if (sp) {
      setSnapshot(sp)
      localStorage.setItem('snapshot', JSON.stringify(sp))
      setMessage('Exchange quotes updated · ' + s.league)
    }
    setPlan(sp ? { ...base, amounts: { ...base.amounts, ...sp.prices }, asOf: sp.hour } : base)
    setSettings(s)
    dialog()
  }
  useEffect(() => {
    localStorage.setItem('settings', JSON.stringify(settings))
    localStorage.setItem('draft', JSON.stringify(plan))
  }, [settings, plan])
  useEffect(() => {
    desktop('load')
      .then((raw) => {
        setLibrary(JSON.parse(raw))
        setReady(true)
      })
      .catch(() => setMessage('Could not open the saved plan library.'))
  }, [])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(''), 3300)
      return () => clearTimeout(id)
    }
  }, [message])
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (
        modal ||
        search ||
        deleting ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      const value = e.clipboardData?.getData('text')
      if (value) {
        e.preventDefault()
        setPasted(value.slice(0, 32001))
        show('import')
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [modal, search, deleting])
  async function save(next: Saved[], notice: string) {
    setReady(false)
    try {
      await desktop('save', JSON.stringify(next))
      setLibrary(next)
      setMessage(notice)
    } catch {
      setMessage('Could not update your plan library.')
    } finally {
      setReady(true)
      remove(undefined)
    }
  }
  function openSearch(row: string) {
    showSearch({
      settings,
      item,
      rarity:
        row === 'base'
          ? item.rarity
          : row.endsWith('Magic')
            ? 'Magic'
            : separateMagic
              ? 'Rare'
              : chosen?.result || 'Rare',
      target: row.startsWith('win') ? target : undefined,
      min: +plan.min,
      miss: row.startsWith('miss'),
    })
  }
  const lines = [
    ['base', 'Starting item'],
    ['win', separateMagic ? 'Rare hit' : 'Successful craft'],
    ['miss', separateMagic ? 'Rare miss' : 'Failed craft'],
    ...(separateMagic
      ? [
          ['winMagic', 'Magic hit'],
          ['missMagic', 'Magic miss'],
        ]
      : []),
  ]
  const exact = chosen?.success === 1
  const sampleLabel = plan.sample ? 'Sample prices' : plan.asOf ? 'Exchange rates' : 'Manual prices'
  const winTiers = chosen?.rolls.filter((r) => r.hit).map((r) => bounds(r.tier.text)!.high) ?? []
  const max = Math.max(...winTiers)
  return (
    <>
      <nav>
        <div className="wrap">
          <div className="brand">
            <img width={35} height={35} src="./brand.svg" alt="" />
            PoCraft
          </div>
          <button className={tab === 'planner' ? 'current' : ''} onClick={() => setTab('planner')}>
            <Hammer />
            Planner
          </button>
          <button className={tab === 'saved' ? 'current' : ''} onClick={() => setTab('saved')}>
            <Bookmark />
            Saved plans{library.length > 0 && <em>{library.length}</em>}
          </button>
          <button className="push league" title="Market settings" onClick={() => dialog('market')}>
            <Earth />
            {settings.league}
            <ChevronDown size={14} />
          </button>
          <button className="icon" aria-label="Help" onClick={() => dialog('help')}>
            <CircleHelp size={20} />
          </button>
        </div>
      </nav>
      <main className="wrap">
        <div className="heading row">
          <h1>{tab === 'planner' ? 'Craft planner' : 'Saved plans'}</h1>
          {tab === 'planner' && (
            <button
              className="push"
              disabled={!ready}
              onClick={() => save([{ plan, time: Date.now() }, ...library], 'Plan saved locally')}
            >
              <Bookmark />
              Save plan
            </button>
          )}
          <button className={'gold ' + (tab === 'saved' ? 'push' : '')} onClick={() => dialog('import')}>
            <ClipboardPaste />
            Import item<kbd>Ctrl V</kbd>
          </button>
        </div>
        {tab === 'saved' ? (
          <section className="panel library">
            {!library.length && (
              <div className="empty">
                <Bookmark size={36} />
                <h2>No saved plans yet</h2>
                <p>Save a craft to compare it later, including its item, target and prices.</p>
                <button onClick={() => setTab('planner')}>Back to planner</button>
              </div>
            )}
            {library.map(({ time, plan: p }) => {
              const i = parseItem(p.raw),
                t = targets(i).find((x) => x.family === p.family)
              return (
                <div key={time} className="row saved">
                  <Art item={i} size={56} />
                  <div>
                    <h3>{i.name}</h3>
                    <small>
                      {t ? t.label + ' ≥ ' + p.min : i.kind} · {p.league} · {new Date(time).toLocaleString()}{' '}
                      {p.sample ? ' · Sample' : ''}
                    </small>
                  </div>
                  <button
                    className="push"
                    onClick={() => {
                      setSettings({ ...settings, league: p.league })
                      setPlan(p)
                      setTab('planner')
                    }}
                  >
                    Open
                    <ChevronRight />
                  </button>
                  <button className="icon" aria-label="Delete saved plan" onClick={() => remove(time)}>
                    <Trash2 />
                  </button>
                </div>
              )
            })}
          </section>
        ) : (
          <div className="columns">
            <aside>
              <section className="panel item">
                <div className="sectionTitle">
                  <h2>Starting item</h2>
                  <button
                    className="icon push"
                    aria-label="View original item text"
                    title="View or edit original text"
                    onClick={() => dialog('edit')}
                  >
                    <CodeXml size={19} />
                  </button>
                </div>
                <div className="inspect">
                  <div className="art">
                    <div className="orbit" />
                    <Art item={item} size={132} />
                  </div>
                  <div className={'itemName ' + item.rarity}>{item.name}</div>
                  <div className="identity">
                    {item.rarity}
                    <i /> {item.kind}
                    <i /> iLvl {item.level || '?'}
                  </div>
                </div>
                <div className="modlist">
                  {item.stats.length > 0 && (
                    <div className="stats">
                      {item.stats.slice(0, 3).map((s, i) => (
                        <span key={i}>{s}</span>
                      ))}
                    </div>
                  )}
                  {item.flags.length > 0 && <small className="goldText">{item.flags.join(' · ')}</small>}
                  {item.mods.length === 0 && <span>No modifiers</span>}
                  {item.mods.map((m, i) => (
                    <div className="mod" key={i} title={m.side + (m.tier ? ' · ' + m.tier.name : '')}>
                      <em className={m.side}>{m.side[0]}</em>
                      {m.text}
                    </div>
                  ))}
                </div>
                <button className="flat" onClick={() => openSearch('base')}>
                  Find on trade <ArrowUpRight />
                </button>
              </section>
              <section className="panel prices">
                <div className="sectionTitle">
                  <h2>Market prices</h2>
                  <button aria-label="Market settings" className="icon push" onClick={() => dialog('market')}>
                    <Settings2 size={18} />
                  </button>
                </div>
                <div className="priceBody">
                  {lines.map(([k, label]) => (
                    <div key={k} className="row price">
                      <span>{label}</span>
                      <Amount
                        label={label + ' price'}
                        update={(s) => changePrice(k, s)}
                        value={amounts[k]}
                        unit={amounts[k + 'Unit']}
                        setUnit={(u) => changePrice(k + 'Unit', u)}
                      />
                      <button
                        title={'Trade search · ' + label}
                        aria-label={'Search ' + label}
                        disabled={k !== 'base' && !chosen}
                        className="icon"
                        onClick={() => openSearch(k)}
                      >
                        <ArrowUpRight />
                      </button>
                    </div>
                  ))}
                  {equipmentKeys.some((k) => amounts[k + 'Unit'] === 'div') && (
                    <div className="row price">
                      <span>1 Divine Orb</span>
                      <Amount
                        label="Exalted per Divine"
                        value={amounts[DIV]}
                        update={(v) => changePrice(DIV, v)}
                      />
                    </div>
                  )}
                  {(mixed || separateMagic) && (
                    <label className="check split">
                      <input
                        type="checkbox"
                        checked={separate}
                        onChange={(e) => changePrice('separate', e.target.checked ? 'yes' : 'no')}
                      />
                      Separate Magic resale values
                    </label>
                  )}
                  <small className="source">
                    <span />
                    {sampleLabel}
                    {plan.asOf ? ' · ' + new Date(plan.asOf).toLocaleDateString() : ''}
                    {plan.sample && (
                      <button
                        className="text push"
                        onClick={() =>
                          edit({
                            sample: false,
                            amounts: {
                              [EX]: '1',
                              ...(snapshot?.league === settings.league ? snapshot?.prices : {}),
                            },
                            asOf: snapshot?.league === settings.league ? snapshot.hour : undefined,
                          })
                        }
                      >
                        Clear prices
                      </button>
                    )}
                  </small>
                </div>
              </section>
            </aside>
            <article>
              {item.blocked ? (
                <section className="panel empty">
                  <LockKeyhole />
                  <h2>Inspection only</h2>
                  <p>{item.blocked}</p>
                  <button onClick={() => dialog('edit')}>Review item text</button>
                </section>
              ) : (
                <>
                  <section className="target panel">
                    <div className="row">
                      <Crosshair size={19} className="goldText" />
                      <h2>Target modifier</h2>
                      <label className="check push">
                        <input
                          type="checkbox"
                          checked={plan.retry}
                          onChange={(e) => edit({ retry: e.target.checked })}
                        />
                        Follow up on a miss
                      </label>
                    </div>
                    <div className="row inputs">
                      <label className="select">
                        <select
                          aria-label="Target modifier"
                          value={plan.family}
                          onChange={(e) => changeTarget(e.target.value)}
                        >
                          {options.map((t) => (
                            <option key={t.family} value={t.family}>
                              {t.label} · {t.tier.side}
                            </option>
                          ))}
                        </select>
                        <ChevronDown />
                      </label>
                      <label className="minimum">
                        Min. roll{' '}
                        <input
                          aria-label="Minimum roll"
                          type="number"
                          min={0}
                          step={target?.step || 1}
                          max={target?.max}
                          value={plan.min}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => edit({ min: e.target.value })}
                        />
                      </label>
                    </div>
                    {plan.retry && (
                      <p className="note">
                        Try one additional basic Exalted Orb or Orb of Augmentation only if the target remains
                        possible. Material cost includes the chance of needing it.
                      </p>
                    )}
                    {!valid && (
                      <p className="goldText">
                        {target
                          ? 'Enter a minimum between 0 and ' + target.max + '.'
                          : 'No open single-stat targets on this item.'}
                      </p>
                    )}
                  </section>
                  <section className="panel compare">
                    <div className="sectionTitle">
                      <h2>Crafting options</h2>
                      <em>{ranked.length}</em>
                      <label className="select sort push">
                        <ArrowDownUp />
                        <select
                          value={sort}
                          aria-label="Sort strategies"
                          onChange={(e) => setSort(e.target.value)}
                        >
                          {methods.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                        <ChevronDown />
                      </label>
                    </div>
                    {!!ranked.length && (
                      <div className="scroll">
                        <table className="methods">
                          <thead>
                            <tr>
                              <th>Method</th>
                              <th>Hit chance</th>
                              <th>{plan.retry ? 'Avg. cost' : 'Cost'}</th>
                              <th>Exp. profit</th>
                              <th>ROI</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {ranked.map((p) => {
                              const active = chosen === p,
                                v = p.ev
                              return (
                                <tr
                                  key={p.code}
                                  onClick={() => edit({ selected: p.code })}
                                  className={active ? 'active' : ''}
                                >
                                  <td>
                                    <button className="method" aria-pressed={active}>
                                      <Sprite index={p.icon} size={39} />
                                      <span>
                                        {p.label}
                                        {p.placeholder ? ' *' : ''}
                                        {p.follow && (
                                          <small>
                                            + {pct(p.second)} × {p.follow.label}
                                          </small>
                                        )}
                                      </span>
                                    </button>
                                  </td>
                                  <td>
                                    <div className="probability">
                                      {pct(p.success)}
                                      <div>
                                        <div style={{ width: p.success * 100 + '%' }} />
                                      </div>
                                    </div>
                                  </td>
                                  <td onClick={(e) => e.stopPropagation()}>
                                    {plan.retry ? (
                                      <span>{p.cost === null ? '—' : decimal(p.cost) + ' ex'}</span>
                                    ) : (
                                      <Amount
                                        label={p.label + ' cost'}
                                        value={amounts[p.code]}
                                        update={(v) => changePrice(p.code, v)}
                                      />
                                    )}
                                  </td>
                                  <td className={v ? (v.profit >= 0 ? 'positive' : 'negative') : ''}>
                                    <b>{v ? sign(v.profit) + ' ex' : '—'}</b>
                                  </td>
                                  <td className={v ? (v.profit >= 0 ? 'positive' : 'negative') : ''}>
                                    {v?.roi != null ? (v.roi > 0 ? '+' : '') + pct(v.roi) : '—'}
                                  </td>
                                  <td>
                                    <ChevronRight size={16} />
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {plan.retry && chosen && (
                      <div className="row extra">
                        First currency{' '}
                        <Amount
                          label="First currency cost"
                          value={amounts[chosen.code]}
                          update={(v) => changePrice(chosen.code, v)}
                        />
                        {chosen.follow && (
                          <>
                            Follow-up{' '}
                            <Amount
                              label="Follow-up cost"
                              value={amounts[chosen.follow.code]}
                              update={(v) => changePrice(chosen.follow!.code, v)}
                            />
                          </>
                        )}
                      </div>
                    )}
                    {(missing || plan.approx) && (
                      <div className="warning">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={plan.approx}
                            onChange={(e) => edit({ approx: e.target.checked })}
                          />
                          Include incomplete pools with assumed weights
                        </label>
                        <small>
                          {plan.approx
                            ? '* Missing weights count as 1,000. Treat these numbers as exploratory.'
                            : 'Some methods are hidden because the reference has placeholder weights.'}
                        </small>
                      </div>
                    )}
                    {!ranked.length && !missing && (
                      <p className="pad">
                        No eligible method for this target. Check the roll threshold or choose another
                        modifier.
                      </p>
                    )}
                  </section>
                  {chosen && target && (
                    <section className="panel result">
                      <div className="sectionTitle">
                        <TrendingUp size={19} className="goldText" />
                        <h2>Outcome preview</h2>
                        <button className="text push" onClick={() => dialog('odds')}>
                          <BadgeInfo />
                          Why these odds?
                        </button>
                      </div>
                      <div className="preview">
                        <div className="outcome">
                          <div className="row">
                            <strong className={chosen.result}>
                              {chosen.result} {item.base}
                            </strong>
                            <button
                              className="icon push"
                              title="Search finished item"
                              aria-label="Search finished item"
                              onClick={() => openSearch(chosen.result === 'Magic' ? 'winMagic' : 'win')}
                            >
                              <ArrowUpRight />
                            </button>
                          </div>
                          {item.mods.map((m, i) => (
                            <div key={i}>{m.text}</div>
                          ))}
                          <div className="positive">
                            + {target.label} ≥ {plan.min}
                            {max > +plan.min ? ' (up to ' + max + ')' : ''}
                          </div>
                          {chosen.follow && <small>A second roll may retain another modifier.</small>}
                        </div>
                        <div className="summary">
                          <div>
                            Miss chance<b>{pct(exact ? 0 : 1 - chosen.success)}</b>
                          </div>
                          <div>
                            Chance of loss<b>{chosen.ev ? pct(chosen.ev.loss) : '—'}</b>
                          </div>
                          <div>
                            Break-even base<b>{chosen.ev ? decimal(chosen.ev.bid) + ' ex' : '—'}</b>
                          </div>
                          <div>
                            Expected profit
                            <b className={chosen.ev ? (chosen.ev.profit >= 0 ? 'positive' : 'negative') : ''}>
                              {chosen.ev ? sign(chosen.ev.profit) + ' ex' : '—'}
                            </b>
                          </div>
                        </div>
                      </div>
                      {!chosen.ev && (
                        <p className="note pad">
                          Enter the missing market prices and currency cost to calculate profit.
                        </p>
                      )}
                    </section>
                  )}
                </>
              )}
            </article>
          </div>
        )}
        <footer>
          <FlaskConical size={14} /> Community estimates · PoE2DB &amp; Path of Building{' '}
          <span className="push">PoCraft v0.1.0</span>
        </footer>
      </main>
      {(modal === 'import' || modal === 'edit') && (
        <Import
          edit={modal === 'edit'}
          initial={pasted || undefined}
          item={item}
          accept={accept}
          close={() => dialog()}
        />
      )}
      {modal === 'market' && (
        <Market settings={settings} snapshot={snapshot} close={() => dialog()} apply={applyMarket} />
      )}
      {modal === 'help' && <Help close={() => dialog()} />}
      {modal === 'odds' && chosen && target && (
        <Odds plan={chosen} item={item} target={target} min={+plan.min} close={() => dialog()} />
      )}
      {search && <SearchDialog data={search} close={() => showSearch(undefined)} />}
      {deleting && (
        <Dialog title="Delete saved plan?" close={() => remove(undefined)}>
          <p>This removes the saved copy from this computer.</p>
          <div className="row actions">
            <button onClick={() => remove(undefined)}>Cancel</button>
            <button
              className="gold"
              disabled={!ready}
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
      {message && (
        <div className="toast" role="status">
          <Check size={18} />
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Planner />)
