import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, ChevronRight, ClipboardPaste, Copy, Search, X } from 'lucide-react'
import { desktop } from './bridge'
import { parseItem, type Item } from './item'
import { resistanceBoots, samples, swiftBoots } from './samples'
import {
  parsePrice,
  type Unit,
  retainedMinimum,
  searchGoal,
  tradeLink,
  tradeTypes,
  type Settings,
  type Goal,
} from './market'
import type { Target } from './engine'
import { Art, ItemTitle } from './inventory'

export const pct = (p: number) => {
  if (p > 0 && p < 0.001) return +(100 * p).toPrecision(3) + '%'
  if (p < 1 && p > 0.9999) return '>99.99%'
  return (p * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%'
}
export const decimal = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
        {[...samples, resistanceBoots, swiftBoots].map((s) => (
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

export function PriceInput({
  label,
  value = '',
  unit = 'ex',
  onQuote,
  hint,
}: {
  label: string
  value?: string
  unit?: string
  onQuote: (value: string, unit: Unit) => void
  hint?: string
}) {
  const [draft, setDraft] = useState<string>()
  const fallback = unit as Unit
  const invalid = !!draft?.trim() && !parsePrice(draft, fallback)
  const help = 'Enter 0.5d, 17e or 51.5c. A plain number uses the selected unit.'
  return (
    <div className="amount convertible" title={invalid ? help : [hint, help].filter(Boolean).join(' ')}>
      <input
        aria-label={label}
        aria-invalid={invalid}
        aria-description={help}
        type="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={32}
        placeholder="—"
        value={draft ?? value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const text = e.currentTarget.value
          setDraft(text)
          const parsed = parsePrice(text, fallback)
          onQuote(parsed?.value ?? '', parsed?.unit ?? fallback)
        }}
        onBlur={() => setDraft(undefined)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <select
        aria-label={label + ' unit'}
        value={unit}
        onChange={(e) => onQuote(value, e.currentTarget.value as Unit)}
      >
        <option value="ex">ex</option>
        <option value="chaos">chaos</option>
        <option value="div">div</option>
      </select>
    </div>
  )
}

export type SearchProps = {
  item: Item
  settings: Settings
  rarity: Item['rarity']
  target?: Target
  extra?: Goal[]
  min?: number
  exact?: boolean
  miss?: boolean
}
export function SearchDialog({ data, close }: { data: SearchProps; close: () => void }) {
  const [error, setError] = useState(false)
  const { item, settings, rarity, target, min, miss } = data
  const url = tradeLink(item, settings, rarity, target, min, data.extra, !!target, data.exact)
  const omitted =
    item.mods.some((m) => m.side === 'Unknown' || (m.tier && !m.tier.stat)) ||
    (target && (!target.tier.stat || target.alternatives?.some((t) => !t.stat))) ||
    data.extra?.some((g) => !g.target.tier.stat || g.target.alternatives?.some((t) => !t.stat))
  return (
    <Dialog
      title={
        target ? 'Search successful crafts' : miss ? 'Search lower-value outcomes' : 'Search starting item'
      }
      close={close}
    >
      <p>
        {settings.league} · {tradeTypes[settings.tradeStatus]}
      </p>
      <section className="outcome">
        <ItemTitle rarity={rarity}>{item.base}</ItemTitle>
        {item.mods
          .filter((m) => m.tier)
          .map((m, i) => (
            <div key={i}>
              {target && m.number !== undefined
                ? m.text.replace(/\d+(?:\.\d+)?/, String(retainedMinimum(m)))
                : m.text}
            </div>
          ))}
        {target && min !== undefined && (
          <div className="positive">{searchGoal({ target, min, exact: data.exact })}</div>
        )}
        {data.extra?.map((g) => (
          <div key={g.target.family} className="positive">
            {searchGoal(g)}
          </div>
        ))}
      </section>
      {target && (
        <p className="note">
          Finished item searches use your requested minimums. Retained modifiers use their tier floors. Check
          the total on the trade site.
        </p>
      )}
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
