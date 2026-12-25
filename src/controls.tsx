import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Search,
  X,
  Shield,
  Sword,
  Shirt,
  Crown,
  Gem,
  Wand,
  Crosshair,
} from 'lucide-react'
import { desktop } from './bridge'
import { parseItem, type Item } from './item'
import { samples } from './samples'
import { tradeLink, type Settings, type Goal, type Unit } from './market'
import type { Target, Method } from './engine'

export const pct = (p: number) => (p * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%'
export const decimal = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function Sprite({ index, size = 34 }: { index: number; size?: number }) {
  return (
    <span
      aria-hidden
      className="sprite"
      style={{
        width: size,
        height: size,
        backgroundPosition: (index % 3) * 50 + '% ' + Math.floor(index / 3) * 50 + '%',
      }}
    />
  )
}
export function Art({ item, size = 120 }: { item: Item; size?: number }) {
  const idx = ['Boots', 'Rings', 'Gloves'].indexOf(item.kind)
  const Shape = /Shield|Targe|Buckler/.test(item.kind)
    ? Shield
    : /Helmet/.test(item.kind)
      ? Crown
      : /Armour/.test(item.kind)
        ? Shirt
        : /Amulet|Belt/.test(item.kind)
          ? Gem
          : /Bow|Quiver/.test(item.kind)
            ? Crosshair
            : /Wand|Staves|Sceptre/.test(item.kind)
              ? Wand
              : Sword
  return idx !== -1 ? (
    <Sprite index={idx} size={size} />
  ) : (
    <Shape aria-hidden style={{ width: size * 0.63, height: size * 0.63 }} className="goldText" />
  )
}
function Tile({ index, size }: { index: number; size: number }) {
  return (
    <span
      aria-hidden
      className="material"
      style={{
        width: size,
        height: size,
        backgroundPosition: ((index % 4) * 100) / 3 + '% ' + (Math.floor(index / 4) * 100) / 3 + '%',
      }}
    />
  )
}
export function Orb({ unit, size = 21 }: { unit: Unit; size?: number }) {
  return unit === 'ex' ? (
    <Tile index={3} size={size} />
  ) : (
    <Sprite index={unit === 'div' ? 8 : 7} size={size} />
  )
}
export function Material({ method, size = 46 }: { method: Method; size?: number }) {
  const code = method.code
  const group = code.includes('UpgradeToMagic')
    ? 0
    : code.includes('AddModToMagic')
      ? 1
      : code.includes('UpgradeMagicToRare')
        ? 2
        : 3
  const index = method.fixed
    ? /Life/.test(code)
      ? 12
      : /Mana|Chaos/.test(code)
        ? 13
        : /Cold/.test(code)
          ? 14
          : 15
    : group + (code.endsWith('3') ? 8 : code.endsWith('2') ? 4 : 0)
  return (
    <span className="token" title={method.label} aria-label={method.label} role="img">
      <Tile index={index} size={size} />
    </span>
  )
}
export function Dialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const d = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = d.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={d}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === d.current) close()
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Import({
  item,
  close,
  accept,
  edit,
  initial,
}: {
  item: Item
  close: () => void
  accept: (raw: string, sample: boolean) => void
  edit: boolean
  initial?: string
}) {
  const [raw, setRaw] = useState(initial ?? (edit ? item.raw : ''))
  const [error, setError] = useState('')
  const [level, setLevel] = useState('')
  let preview: Item | undefined
  try {
    preview = parseItem(raw)
  } catch {
    /* Validate incomplete input on submit. */
  }
  const missingLevel = preview && !preview.level && preview.rarity !== 'Unique'
  async function paste() {
    try {
      const data = await desktop('paste')
      if (!data) throw Error()
      setRaw(data)
      setLevel('')
      setError('')
    } catch {
      setError('Paste into the box with Ctrl+V instead.')
    }
  }
  function submit() {
    try {
      parseItem(raw)
      if (missingLevel && level && (!Number.isInteger(+level) || +level < 1 || +level > 100))
        throw Error('Use an item level from 1 to 100.')
      const corrected =
        missingLevel && level
          ? raw.replace(/^Item Level:.*$/gim, '').trimEnd() + '\n--------\nItem Level: ' + level
          : raw
      accept(corrected, false)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Dialog title={edit ? 'Edit base' : 'Add base'} close={close}>
      <p>
        Paste English text from PoE 2, the trade site or Path of Building. Include the item level to calculate
        odds.
      </p>
      <textarea
        autoFocus
        aria-label="Item text"
        placeholder={'Item Class: Boots\nRarity: Magic\n…'}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value)
          setError('')
          setLevel('')
        }}
        spellCheck={false}
      />
      {preview && (
        <p className="note">
          {preview.source} · {preview.base} · {preview.rarity}{' '}
          {preview.level ? ' · iLvl ' + preview.level : ''}
        </p>
      )}
      {missingLevel && (
        <label className="field">
          Item level missing · optional for inspection
          <input
            type="number"
            min={1}
            max={100}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            placeholder="Enter the actual level to calculate odds"
          />
        </label>
      )}
      {error && (
        <p className="negative" role="alert">
          {error}
        </p>
      )}
      <div className="row actions">
        <button onClick={paste}>
          <ClipboardPaste />
          Paste clipboard
        </button>
        <button className="gold" disabled={!raw.trim()} onClick={submit}>
          {edit ? 'Update base' : 'Add to list'}
          <ChevronRight />
        </button>
      </div>
      <div className="overline ruled">Try a sample</div>
      <div className="examples">
        {samples.map((s) => (
          <button key={s.title} onClick={() => accept(s.raw, true)}>
            <Art item={parseItem(s.raw)} size={40} />
            <span>
              {s.title}
              <small>{s.source}</small>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

export function Amount({
  label,
  value,
  update,
  unit = 'ex',
  setUnit,
}: {
  label: string
  value?: string
  update: (s: string) => void
  unit?: string
  setUnit?: (s: string) => void
}) {
  return (
    <div className={'amount' + (setUnit ? ' convertible' : '')}>
      <input
        aria-label={label}
        type="number"
        min={0}
        step="any"
        placeholder="—"
        value={value ?? ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => update(e.target.value)}
      />
      {setUnit ? (
        <select aria-label={label + ' unit'} value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="ex">ex</option>
          <option value="chaos">chaos</option>
          <option value="div">div</option>
        </select>
      ) : (
        <span>{unit}</span>
      )}
    </div>
  )
}

export type SearchProps = {
  item: Item
  settings: Settings
  rarity: string
  target?: Target
  extra?: Goal[]
  min?: number
  miss?: boolean
}
export function SearchDialog({ data, close }: { data: SearchProps; close: () => void }) {
  const [error, setError] = useState(false)
  const { item, settings, rarity, target, min, miss } = data
  const url = tradeLink(item, settings.league, rarity, target, min, data.extra)
  const omitted =
    item.mods.some((m) => m.side === 'Unknown' || (m.tier && !m.tier.stat)) ||
    (target && !target.tier.stat) ||
    data.extra?.some((g) => !g.target.tier.stat)
  return (
    <Dialog
      title={
        target ? 'Search successful crafts' : miss ? 'Search lower-value outcomes' : 'Search starting item'
      }
      close={close}
    >
      <p>
        Check asking prices in {settings.league}. Compare several similar listings, then enter a conservative
        resale value.
      </p>
      <section className="outcome">
        <strong>
          {rarity} · {item.base}
        </strong>
        {item.mods
          .filter((m) => m.tier)
          .map((m, i) => (
            <div key={i}>{m.text}</div>
          ))}
        {target && (
          <div className="positive">
            {target.label} ≥ {min}
          </div>
        )}
        {data.extra?.map((g) => (
          <div key={g.target.family} className="positive">
            {g.target.label} ≥ {g.min}
          </div>
        ))}
      </section>
      {miss && (
        <p>
          This broad search retains the original modifiers. Exclude successful rolls by eye when estimating
          recovery.
        </p>
      )}
      {omitted && (
        <p className="goldText">Some modifiers lack a trade ID. Add those filters manually on the site.</p>
      )}
      <p>
        Prefilled links are experimental. Verify the base, rarity and modifiers when the official page opens.
        PoCraft does not read the results.
      </p>
      {error && <p className="negative">Could not launch the browser. Copy the search URL below.</p>}
      <div className="row actions">
        <CopyButton text={url} />
        <button
          className="gold"
          onClick={async () => {
            try {
              await desktop('trade', url)
              close()
            } catch {
              setError(true)
            }
          }}
        >
          <Search />
          Open PoE 2 trade
          <ArrowUpRight />
        </button>
      </div>
    </Dialog>
  )
}
function CopyButton({ text }: { text: string }) {
  const [copied, set] = useState(false)
  const [manual, show] = useState(false)
  if (manual)
    return (
      <input aria-label="Search URL" readOnly autoFocus onFocus={(e) => e.target.select()} value={text} />
    )
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set(true)
        } catch {
          show(true)
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? 'Copied' : 'Copy URL'}
    </button>
  )
}
