import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, FileUp, Settings2, RefreshCw, Bookmark, CircleHelp, ChevronRight } from 'lucide-react'
import { desktop } from './bridge'
import { Dialog } from './controls'
import { currencyArt } from './art'
import {
  CHAOS,
  DIV,
  EX,
  HOUR,
  compareLinks,
  currencyNumber,
  currentSnapshot,
  scoutDigest,
  scoutLeagues,
  tradeTypes,
  digest,
  latestHour,
  type Digest,
  type Settings,
} from './market'
import namesData from './data/exchangeNames.json'

const names: Record<string, string> = namesData
const valid = (s: Settings) => /^[\w.-]{1,80}$/.test(s.client) && /^[\w.+@-]{3,120}$/.test(s.contact)
const stamp = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const key = 'exchangeDigest'
// Scout’s exchange worker starts fetching five minutes after the hour.
const scoutDelay = 5 * 60 * 1000
const native = !!(window.pocraft || window.webkit?.messageHandlers?.pocraft)
export function provider(settings: Settings): Digest['source'] {
  return settings.source ?? (settings.auto ? 'api' : settings.auto === false || !native ? 'file' : 'scout')
}
function cached(storageKey: string): Digest | undefined {
  try {
    const data: Digest = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (
      Array.isArray(data?.snapshots) &&
      data.snapshots.every((s) => s.prices && s.volume && s.via && s.hour === data.hour)
    )
      return { ...data, snapshots: data.snapshots.map(currentSnapshot) }
  } catch {
    /* Ignore incomplete local storage. */
  }
}

export function useExchange(settings: Settings, ready: boolean) {
  const source = provider(settings)
  const league = settings.league
  const scout = source === 'scout'
  const scope = scout ? league : ''
  const storageKey = scout ? key + ':' + scope : key
  const [books, setBooks] = useState<Record<string, Digest | undefined>>(() =>
    Object.fromEntries([key, ...scoutLeagues.map((l) => key + ':' + l)].map((k) => [k, cached(k)])),
  )
  const book = books[storageKey]
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = useRef<() => void>(() => {})
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])
  const [hour, setHour] = useState(latestHour)
  const [nextCheck, setNextCheck] = useState(0)
  const attempts = useRef(new Map<string, { hour: number; next: number; count: number }>())
  const accept = useCallback((data: Digest) => {
    const storage = data.source === 'scout' ? key + ':' + data.snapshots[0].league : key
    try {
      localStorage.setItem(storage, JSON.stringify(data))
      setStatus('')
    } catch {
      setStatus('Storage full. Quotes available for this session only.')
    }
    setBooks((old) => ({ ...old, [storage]: data }))
  }, [])
  useEffect(() => {
    // Re-enable a rejected source after the user updates its settings.
    for (const [id, a] of attempts.current) if (a.next === Infinity) attempts.current.delete(id)
  }, [source, settings.client, settings.contact])
  useEffect(() => {
    if (!ready) return
    let alive = true
    const id = scout ? storageKey : 'api'
    const online = source !== 'file'
    const supported = !scout || scoutLeagues.includes(scope)
    setStatus(supported ? '' : 'Choose a supported league or import GGG JSON.')
    setBusy(false)
    setNextCheck(0)
    function tick(manual = false) {
      const now = Date.now(),
        target = latestHour(now)
      setHour(target)
      if (!online || !supported || (!scout && !valid(settings)) || (settings.manual && !manual)) return
      const last = attempts.current.get(id)
      if (last?.next === Infinity) {
        if (manual) setNotice('Updates paused. Check Options.')
        return
      }
      const count = last?.hour === target ? last.count : 0
      const opens = target + HOUR + 10000 + (scout ? scoutDelay : 0)
      // A cold start can use the previous hour immediately. With a recent
      // cache, wait for the provider's publication window before polling.
      const first = scout && (!book || book.hour < target - HOUR) ? now : opens
      const current = book?.hour === target
      const limit = count >= (scout ? 4 : 1)
      // Manual and scheduled requests share the same in-flight and retry
      // guards. No second request can improve a completed, current hour.
      const due = current || limit ? opens + HOUR : count && last ? last.next : first
      if (now < due) {
        setNextCheck(due)
        if (manual)
          setNotice(
            current ? 'Latest completed hour already loaded.' : 'Next check available at ' + stamp(due) + '.',
          )
        return
      }
      setBusy(true)
      setNotice('')
      const request = { hour: target, count: count + 1, next: now + scoutDelay }
      attempts.current.set(id, request)
      setStatus(scout ? 'Updating from PoE2 Scout…' : 'Updating from GGG…')
      const args = scout ? { source, league: scope } : { client: settings.client, contact: settings.contact }
      desktop('market', args)
        .then((raw) => {
          const data = scout ? scoutDigest(JSON.parse(raw), scope) : digest(JSON.parse(raw), 'api', target)
          if (!alive) {
            // A league switch must not discard a valid response, overwrite the
            // selected league or change the item currently being edited.
            if (scout && data.hour >= (book?.hour ?? 0)) {
              localStorage.setItem(storageKey, JSON.stringify(data))
              setBooks((old) =>
                (old[storageKey]?.hour ?? 0) > data.hour ? old : { ...old, [storageKey]: data },
              )
            }
            return
          }
          if (data.hour < (book?.hour ?? 0)) throw Error('Keeping the newer cached exchange hour.')
          accept(data)
          if (manual)
            setNotice(
              data.hour === target
                ? 'Exchange updated · ' + stamp(data.hour)
                : 'New hour pending. Showing the latest available prices.',
            )
        })
        .catch((e) => {
          if (!alive) return
          if (/Exchange responded (400|401|403)\b/.test(e.message)) {
            request.next = Infinity
            setStatus(
              scout
                ? 'Scout rejected the request. Updates paused.'
                : 'GGG rejected the request. Updates paused. Check the client registration before re-enabling.',
            )
          } else setStatus(e.message || 'Exchange unavailable.')
        })
        .finally(() => {
          if (alive) setBusy(false)
        })
    }
    refresh.current = () => tick(true)
    tick()
    const timer = setInterval(tick, 10000)
    return () => {
      alive = false
      refresh.current = () => {}
      clearInterval(timer)
    }
  }, [
    ready,
    scope,
    source,
    settings.manual,
    settings.client,
    settings.contact,
    book,
    accept,
    storageKey,
    scout,
  ])
  const snapshot = book?.snapshots.find((s) => s.league === league)
  const stale = !!book && book.hour < hour
  const name =
    book?.source === 'scout' ? 'PoE2 Scout' : book?.source === 'file' ? 'Imported GGG JSON' : 'GGG Exchange'
  const label =
    book && !snapshot
      ? 'No trades for ' + league
      : book
        ? name +
          ' · ' +
          stamp(book.hour) +
          ' – ' +
          new Date(book.hour + HOUR).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
          (stale ? ' · Out of date' : '')
        : 'No exchange data'
  useEffect(() => setNotice(''), [source, league])
  return {
    book,
    snapshot,
    label,
    stale,
    status,
    accept,
    source,
    nextCheck,
    notice,
    busy,
    refresh: () => refresh.current(),
  }
}
type Feed = ReturnType<typeof useExchange>

export function RefreshPrices({ feed, configure }: { feed: Feed; configure: () => void }) {
  const offline = feed.source === 'file'
  return (
    <button
      className="refreshPrices"
      title={
        offline
          ? 'Offline prices. Open settings to select an online source.'
          : 'Check the latest completed exchange hour for this league. No items are sent.'
      }
      aria-label="Refresh exchange prices"
      disabled={feed.busy}
      onClick={offline ? configure : feed.refresh}
    >
      <RefreshCw size={15} />
      {feed.busy ? 'Updating…' : offline ? 'Offline' : 'Refresh prices'}
    </button>
  )
}

export function Options({
  settings,
  feed,
  close,
  apply,
  saved,
  help,
  showExchange,
}: {
  saved: () => void
  help: () => void
  showExchange: boolean
  settings: Settings
  feed: Feed
  close: () => void
  apply: (s: Settings) => void
}) {
  const [form, set] = useState(settings)
  const [expanded, expand] = useState(showExchange)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [pending, stage] = useState<Digest>()
  const current = {
    ...form,
    league: form.league.trim(),
    client: form.client.trim(),
    contact: form.contact.trim(),
  }
  const book = pending ?? feed.book
  const leagues = Array.from(
    new Set([...scoutLeagues, settings.league, ...(book?.snapshots.map((s) => s.league) ?? [])]),
  )
  const selected = provider(form)
  const update = (k: keyof Settings, v: string | boolean) => set((previous) => ({ ...previous, [k]: v }))
  async function load(file: File) {
    wait(true)
    warn('')
    stage(undefined)
    try {
      if (file.size > 48000000) throw Error('Digest exceeds 48 MB.')
      const data = digest(JSON.parse(await file.text()))
      if (feed.book && data.hour < feed.book.hour) throw Error('This file is older than the current digest.')
      update('source', 'file')
      stage(data)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog title="Options" close={close}>
      <div className="tradePreferences">
        <label className="field">
          Trade league
          <select
            aria-label="Trade league"
            value={form.league}
            onChange={(e) => update('league', e.target.value)}
          >
            {leagues.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Trade type
          <select
            aria-label="Trade type"
            value={form.tradeStatus}
            onChange={(e) => update('tradeStatus', e.target.value)}
          >
            {Object.entries(tradeTypes).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small className="tradeHint">
        {current.league !== settings.league
          ? 'All items will switch leagues. Switch back to restore your prices.'
          : 'Applies to all bases and finished items.'}
      </small>
      <section className="exchangeOptions">
        <button className="disclosure" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <ChevronRight /> Currency Exchange
          <span className="push">
            {selected === 'scout' ? 'PoE2 Scout' : selected === 'api' ? 'GGG' : 'Offline'}
          </span>
        </button>
        {expanded && (
          <div className="sourceSettings">
            <label className="field">
              Price source
              <select
                value={selected}
                onChange={(e) => {
                  warn('')
                  stage(undefined)
                  update('source', e.target.value)
                }}
              >
                <option value="scout">PoE2 Scout · hourly exchange</option>
                <option value="api">GGG · registered client</option>
                <option value="file">GGG JSON · offline</option>
              </select>
            </label>
            {selected !== 'file' && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={!form.manual}
                  onChange={(e) => update('manual', !e.target.checked)}
                />
                Refresh on startup and each hour
              </label>
            )}
            {selected === 'scout' && (
              <p>
                Uses hourly GGG trade volumes supplied by PoE2 Scout. The desktop app sends only the selected
                league and app version. Item and account details stay local.
              </p>
            )}
            {selected === 'scout' && !scoutLeagues.includes(current.league) && (
              <p className="goldText">Choose one of {scoutLeagues.join(', ')}.</p>
            )}
            {selected === 'file' && (
              <>
                <p className="note">Use the GGG file for a completed exchange hour.</p>
                <div className="row">
                  <button
                    onClick={() =>
                      desktop(
                        'external',
                        'https://web.poecdn.com/api/currency-exchange/poe2/' + latestHour() / 1000,
                      ).catch((e) => warn(e.message))
                    }
                  >
                    Open GGG JSON <ArrowUpRight />
                  </button>
                  <label className="button">
                    <FileUp /> Import market JSON
                    <input
                      hidden
                      disabled={busy}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void load(f)
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
                {pending && (
                  <p className="positive">
                    Ready to import · {stamp(pending.hour)} · {pending.snapshots.length} leagues
                  </p>
                )}
                {selected === 'file' && book && !book.snapshots.some((s) => s.league === current.league) && (
                  <p className="goldText">No trades for this league in the file.</p>
                )}
              </>
            )}
            {selected === 'api' && (
              <>
                <div className="fields">
                  <label className="field">
                    Public client ID
                    <input value={form.client} onChange={(e) => update('client', e.target.value)} />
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
                  Use only a GGG public client registered for PoCraft. The ID and contact go in the request
                  header. Never enter a secret or session cookie.
                </p>
              </>
            )}
          </div>
        )}
      </section>
      {error && (
        <p role="alert" className="negative">
          {error}
        </p>
      )}
      <div className="row actions optionActions">
        <button className="text" onClick={saved}>
          <Bookmark /> Saved plans
        </button>
        <button className="text" onClick={help}>
          <CircleHelp /> Help
        </button>
        <button
          className="push gold"
          disabled={
            busy ||
            !current.league ||
            (!!pending && !!feed.book && pending.hour < feed.book.hour) ||
            (selected === 'api' && !valid(current)) ||
            (selected === 'scout' && !scoutLeagues.includes(current.league))
          }
          onClick={() => {
            if (pending) feed.accept(pending)
            apply({ ...current, source: selected, auto: undefined })
          }}
        >
          Save settings
        </button>
      </div>
    </Dialog>
  )
}

function displayName(code: string) {
  return (
    names[code] ??
    code
      .split('/')
      .at(-1)!
      .replace(/([a-z])([A-Z])/g, '$1 $2')
  )
}

export function Exchange({
  settings,
  feed,
  configure,
  close,
}: {
  settings: Settings
  feed: Feed
  configure: () => void
  close: () => void
}) {
  const { snapshot, stale, status, label } = feed
  const links = compareLinks(settings.league)
  const [query, search] = useState('')
  const [order, sort] = useState('volume')
  const [error, warn] = useState('')
  const items = useMemo(() => {
    const codes = Object.keys(snapshot?.volume || {})
    return codes
      .map((code) => ({
        code,
        name: snapshot!.names?.[code] || displayName(code),
        volume: snapshot!.volume[code],
        price: Number(snapshot!.prices[code]) || 0,
        via: snapshot!.via[code],
      }))
      .filter((x) => (x.name + ' ' + x.code).toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) =>
        order === 'name'
          ? a.name.localeCompare(b.name)
          : order === 'price'
            ? b.price - a.price
            : b.volume - a.volume,
      )
  }, [snapshot, query, order])
  function launch(url: string) {
    desktop('external', url).catch((e) => warn(e.message))
  }
  return (
    <Dialog title="Currency Exchange" wide close={close}>
      <div className="row exchangeHead">
        <div>
          <b>{settings.league}</b>
          <small className={stale ? 'goldText' : ''}>{label}</small>
        </div>
        <div className="push">
          <RefreshPrices feed={feed} configure={configure} />
        </div>
        <button onClick={configure}>
          <Settings2 />
          Exchange settings
        </button>
      </div>
      {feed.notice && <small role="status">{feed.notice}</small>}
      {feed.source !== 'file' && !settings.manual && !status && feed.nextCheck > 0 && (
        <small>Hourly updates enabled · Next check around {stamp(feed.nextCheck)}</small>
      )}
      {(status || error) && (
        <p role="status" className="goldText">
          {error || status}
        </p>
      )}
      {snapshot ? (
        <>
          <div className="row exchangeFilters">
            <input
              type="search"
              aria-label="Search currencies"
              placeholder="Search currencies or IDs"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select aria-label="Sort currencies" value={order} onChange={(e) => sort(e.target.value)}>
              <option value="volume">Highest volume</option>
              <option value="price">Highest price</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
          <div className="exchangeScroll" key={query + order}>
            <table className="exchangeTable">
              <thead>
                <tr>
                  <th>Currency · {items.length}</th>
                  <th>Exalted</th>
                  <th>Chaos</th>
                  <th>Divine</th>
                  <th>Volume</th>
                </tr>
              </thead>
              <tbody>
                {items.map(({ name, code, volume, price, via }) => {
                  const art = currencyArt(code)
                  return (
                    <tr key={code}>
                      <td title={code}>
                        <div className="row">
                          {art ? (
                            <img alt="" src={art} width={30} height={30} />
                          ) : (
                            <span className="unknownArt">◇</span>
                          )}
                          <div>
                            {name}
                            {via && via !== EX && <small>via {displayName(via)}</small>}
                          </div>
                        </div>
                      </td>
                      {[EX, CHAOS, DIV].map((unit) => (
                        <td key={unit}>
                          {code === unit
                            ? '1'
                            : price && snapshot.prices[unit]
                              ? currencyNumber(
                                  price / Number(snapshot.prices[unit]),
                                  unit === EX ? 'ex' : unit === DIV ? 'div' : 'chaos',
                                )
                              : '—'}
                        </td>
                      ))}
                      <td>{volume.toLocaleString('en-US')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!items.length && <p>No matching currencies.</p>}
          </div>
          <p className="note">
            Price per unit from traded quantities. Volume counts units across all pairs for the hour. A dash
            means no supported conversion.
          </p>
        </>
      ) : (
        <div className="exchangeEmpty">
          <h3>{feed.book ? 'No trades for ' + settings.league : 'No prices loaded'}</h3>
          <p>
            {feed.book
              ? 'Choose a league present in the digest.'
              : 'Open Options to import a GGG digest or enable hourly updates.'}
          </p>
        </div>
      )}
      <div className="row actions">
        <small>Compare in your browser</small>
        <button className="push" onClick={() => launch(links.scout)}>
          PoE2 Scout <ArrowUpRight />
        </button>
        <button onClick={() => launch(links.ninja)}>
          poe.ninja <ArrowUpRight />
        </button>
      </div>
    </Dialog>
  )
}
