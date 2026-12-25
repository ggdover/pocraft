import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, FileUp, Settings2 } from 'lucide-react'
import { desktop } from './bridge'
import { Dialog } from './controls'
import { currencyArt } from './art'
import { CHAOS, DIV, EX, HOUR, compareLinks, digest, latestHour, type Digest, type Settings } from './market'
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
function cached(): Digest | undefined {
  try {
    const data: Digest = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      Array.isArray(data?.snapshots) &&
      data.snapshots.every((s) => s.prices && s.volume && s.via && s.hour === data.hour)
    )
      return data
  } catch {
    /* Ignore incomplete local storage. */
  }
}

export function useExchange(settings: Settings) {
  const [book, setBook] = useState(cached)
  const [status, setStatus] = useState('')
  const [paused, pause] = useState(false)
  const [hour, setHour] = useState(latestHour)
  const attempted = useRef<number | undefined>(undefined)
  const accept = useCallback((data: Digest) => {
    try {
      localStorage.setItem(key, JSON.stringify(data))
      setStatus('')
    } catch {
      setStatus('Storage full. Quotes available for this session only.')
    }
    setBook(data)
  }, [])
  useEffect(() => {
    // Local checks also handle waking a suspended laptop. Only one request
    // is made per completed hour. Both native hosts enforce this separately.
    let alive = true
    if (!settings.auto) {
      pause(false)
      setStatus('')
    }
    const tick = () => {
      const now = Date.now(),
        target = latestHour(now)
      setHour(target)
      if (
        !settings.auto ||
        paused ||
        !valid(settings) ||
        attempted.current === target ||
        book?.hour === target ||
        now < target + HOUR + 10000
      )
        return
      attempted.current = target
      setStatus('Updating from GGG…')
      desktop('market', { client: settings.client, contact: settings.contact })
        .then((raw) => {
          if (alive) accept(digest(JSON.parse(raw), 'api', target))
        })
        .catch((e) => {
          if (!alive) return
          if (/Exchange responded (400|401|403)\b/.test(e.message)) {
            pause(true)
            setStatus(
              'GGG rejected the request. Updates paused. Check the client registration before re-enabling.',
            )
          } else setStatus(e.message || 'Exchange unavailable.')
        })
    }
    tick()
    const timer = setInterval(tick, 10000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [settings.auto, settings.client, settings.contact, book, accept, paused])
  const snapshot = book?.snapshots.find((s) => s.league === settings.league)
  const stale = !!book && book.hour < hour
  const label =
    book && !snapshot
      ? 'No trades for ' + settings.league
      : book
        ? (book.source === 'file' ? 'Imported GGG JSON' : 'GGG Exchange') +
          ' · ' +
          stamp(book.hour) +
          ' – ' +
          new Date(book.hour + HOUR).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
          (stale ? ' · Out of date' : '')
        : 'No exchange data'
  return { book, snapshot, label, stale, status, accept }
}
type Feed = ReturnType<typeof useExchange>

export function Market({
  settings,
  feed,
  close,
  apply,
}: {
  settings: Settings
  feed: Feed
  close: () => void
  apply: (s: Settings) => void
}) {
  const [form, set] = useState(settings)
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
  const leagues = book?.snapshots.map((s) => s.league) ?? ['Standard', 'Conquerors of Wraeclast']
  const update = (k: keyof Settings, v: string | boolean) => set({ ...form, [k]: v })
  async function load(file: File) {
    wait(true)
    warn('')
    stage(undefined)
    try {
      if (file.size > 48000000) throw Error('Digest exceeds 48 MB.')
      const data = digest(JSON.parse(await file.text()))
      if (feed.book && data.hour < feed.book.hour) throw Error('This file is older than the current digest.')
      stage(data)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog title="Market settings" close={close}>
      <label className="field">
        Trade league
        <input
          aria-label="Trade league"
          maxLength={70}
          list="leagues"
          value={form.league}
          onChange={(e) => update('league', e.target.value)}
        />
        <datalist id="leagues">
          {leagues.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </datalist>
      </label>
      {current.league !== settings.league && (
        <p className="goldText">
          Changing leagues clears equipment prices for the selected base. Saved plans stay intact.
        </p>
      )}
      <h3 className="ruled">Currency Exchange</h3>
      <p>{feed.label}</p>
      <p>
        GGG publishes completed hours only. Import the official JSON file or enable hourly checks while
        PoCraft is open.
      </p>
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
          Ready to import · {stamp(pending.hour)} · {leagues.length} leagues
        </p>
      )}
      {book && !leagues.includes(current.league) && (
        <p className="goldText">
          No trades for this league. Available leagues include {leagues.slice(0, 6).join(', ')}.
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={!!form.auto} onChange={(e) => update('auto', e.target.checked)} />
        Update automatically each hour
      </label>
      {form.auto && (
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
            Use only a GGG public client registered for PoCraft. The ID and contact go in the request header.
            Never enter a secret or session cookie.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="negative">
          {error}
        </p>
      )}
      <div className="row actions">
        <button
          className="gold"
          disabled={
            busy ||
            !current.league ||
            (!!pending && !!feed.book && pending.hour < feed.book.hour) ||
            (!!form.auto && !valid(current))
          }
          onClick={() => {
            if (pending) feed.accept(pending)
            apply(current)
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
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 })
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
        name: displayName(code),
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
        <button className="push" onClick={configure}>
          <Settings2 />
          Market settings
        </button>
      </div>
      {settings.auto && !status && (
        <small>Hourly updates enabled · Next check around {stamp(latestHour() + 2 * HOUR)}</small>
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
                              ? number.format(price / Number(snapshot.prices[unit]))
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
              : 'Open Market settings to import a GGG digest or enable hourly updates.'}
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
