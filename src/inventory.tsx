import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Gem } from 'lucide-react'
import { createPortal } from 'react-dom'
import { currencyArt, itemArt } from './art'
import { units, type Unit } from './market'
import { tradeClass, type Item, type Mod, type Rarity } from './item'
import type { Method } from './engine'

export function Art({ item, size = 64 }: { item: Item; size?: number }) {
  const src = itemArt(item)
  return src ? (
    <img alt="" className="gear" src={src} width={size} height={size} draggable={false} />
  ) : (
    <span className="unlisted" title="No verified artwork for this item">
      ?
    </span>
  )
}

export function Orb({ unit, size = 21 }: { unit: Unit; size?: number }) {
  return (
    <img
      alt=""
      className="material"
      src={currencyArt(units[unit].code)}
      width={size}
      height={size}
      draggable={false}
    />
  )
}

// Each end cap retains its own aspect ratio. Only the center texture tiles.
export function ItemTitle({
  rarity,
  children,
  base,
}: {
  rarity: Rarity | 'Currency'
  children: ReactNode
  base?: string
}) {
  const double = base && (rarity === 'Rare' || rarity === 'Unique')
  const path = './headers/header-' + (double ? 'double-' : '') + rarity.toLowerCase()
  return (
    <strong
      className={'itemTitle ' + rarity + (double ? ' double' : '')}
      style={{
        backgroundImage: ['left', 'right', 'middle']
          .map((part) => 'url("' + path + '-' + part + '.png")')
          .join(','),
      }}
    >
      {children}
      {double && <span>{base}</span>}
    </strong>
  )
}

// An unrolled base range is the only value we have. Only hide ranges
// attached to an actual roll, never an unknown or fixed value.
function Roll({ text }: { text: string }) {
  return (
    <>
      {text.split(/((?<=\d)\([\d.]+-[\d.]+\))/).map((part, i) =>
        i % 2 ? (
          <span className="rollRange" key={i}>
            {part.replace('-', '–')}
          </span>
        ) : (
          part
        ),
      )}
    </>
  )
}

const referenceHint = 'Base value from the catalog. The copied item omitted this field.'
function Property({ line, augmented, reference }: { line: string; augmented: string[]; reference: boolean }) {
  const colon = line.indexOf(':')
  const label = line.slice(0, colon)
  const value = line.slice(colon + 1).trim()
  const modified = augmented.includes(label) || /^Quality/i.test(label)
  return (
    <span className={reference ? 'baseReference' : undefined} title={reference ? referenceHint : undefined}>
      {label}: <b className={modified ? 'augmented' : undefined}>{value}</b>
    </span>
  )
}

function Properties({ item }: { item: Item }) {
  const values = item.stats.filter((s) => !/^Sockets:/i.test(s))
  return (
    <>
      <span className="propertyList">
        <span className="identityLine">{tradeClass(item.kind)}</span>
        {values.map((line, i) => (
          <Property key={i} line={line} augmented={item.augmented} reference={false} />
        ))}
        {item.baseStats.map((line, i) => (
          <Property key={i} line={line} augmented={item.augmented} reference />
        ))}
      </span>
      <span className="requirements">
        <span className="itemLevel">
          Item Level: <b>{item.level || '?'}</b>
        </span>
        {item.requires && (
          <span
            className={'requires' + (item.baseRequires ? ' baseReference' : '')}
            title={item.baseRequires ? referenceHint : undefined}
          >
            Requires: {item.requires.split(/(\d+)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
          </span>
        )}
      </span>
    </>
  )
}

const nonAffixes = ['Enchant', 'Rune', 'Implicit', 'Scourge']
function Modifier({ mod, unique }: { mod: Mod; unique: boolean }) {
  const explicit = !nonAffixes.includes(mod.side)
  const ranked = explicit && (!unique || mod.rank != null)
  const side = mod.side === 'Prefix' ? 'P' : mod.side === 'Suffix' ? 'S' : ''
  const rank = mod.rank ?? '?'
  const title = [
    mod.added && 'Added by this craft',
    mod.side !== 'Unknown' && mod.side,
    mod.affix,
    mod.origin,
    mod.rankSource === 'catalog'
      ? 'Tier from modifier pool'
      : mod.rankSource === 'copied'
        ? 'Tier from item text'
        : ranked
          ? 'Unverified tier'
          : '',
  ]
    .filter(Boolean)
    .join(' · ')
  // The pool joins both lines of a hybrid into one matched affix. Display
  // its stat lines separately with one shared tier.
  const text = mod.display || mod.text
  const lines =
    mod.tier && /^[+\d]/.test(text) ? text.split(/ (?=\+\d|\d+(?:\([\d.]+-[\d.]+\))?% increased )/) : [text]
  return (
    <span
      className={'modLine' + (explicit ? ' explicitLine' : '') + (mod.added ? ' added' : '')}
      title={title || undefined}
    >
      {ranked && side && (
        <span className={'modTier ' + mod.side}>
          {side}
          {rank}
        </span>
      )}
      <span className={'modText ' + (mod.origin?.toLowerCase() || '')} data-affix={mod.affix}>
        {lines.map((line, i) => (
          <span key={i}>
            <Roll text={line} />
          </span>
        ))}
      </span>
      {ranked && (
        <span className="tierLabel" aria-hidden={!!side}>
          T{rank}
        </span>
      )}
    </span>
  )
}

function Modifiers({ item }: { item: Item }) {
  const groups = nonAffixes.map((type) => item.mods.filter((m) => m.side === type))
  const explicit = item.mods.filter((m) => !nonAffixes.includes(m.side))
  const order = (side: string) => (side === 'Prefix' ? 0 : side === 'Suffix' ? 1 : 2)
  // Sort a copy for display only. Crafting and trade queries use the original order.
  explicit.sort((a, b) => order(a.side) - order(b.side))
  return (
    <>
      {groups.map(
        (mods, i) =>
          mods.length > 0 && (
            <span key={i} className="affixGroup" aria-label={nonAffixes[i]}>
              {mods.map((mod, j) => (
                <Modifier key={j} mod={mod} unique={item.rarity === 'Unique'} />
              ))}
            </span>
          ),
      )}
      {item.baseImplicit.length > 0 && (
        <span className="affixGroup baseReference" title={referenceHint} aria-label="Base implicit">
          {item.baseImplicit.map((s, i) => (
            <span key={i} className="modLine">
              <Roll text={s} />
            </span>
          ))}
        </span>
      )}
      {explicit.length > 0 && (
        <span className="affixGroup" aria-label="Explicit">
          {explicit.map((mod, i) => (
            <Modifier key={i} mod={mod} unique={item.rarity === 'Unique'} />
          ))}
        </span>
      )}
    </>
  )
}

function ItemSheet({ item, preview = false }: { item: Item; preview?: boolean }) {
  const sockets = item.stats.find((s) => /^Sockets:/i.test(s))
  // A copied asking price belongs only to the base, never to its crafted example.
  const note =
    !item.mods.some((m) => m.added) && item.raw.match(/^\s*Note:\s*(~(?:price|b\/o) [^\r\n]+)/im)?.[1]
  return (
    <span className="outcome inventoryDetails" data-rarity={item.rarity}>
      <ItemTitle rarity={item.rarity} base={item.base}>
        {item.name}
      </ItemTitle>
      <Properties item={item} />
      <Modifiers item={item} />
      {item.flags.length > 0 && (
        <span className="itemFlags">
          {item.flags.map((flag, i) => (
            <span key={i}>{flag}</span>
          ))}
        </span>
      )}
      {note && <span className="listingNote">{note}</span>}
      {preview && sockets && <span className="socketInfo">{sockets}</span>}
    </span>
  )
}

export function ItemDetails({ item }: { item: Item }) {
  return (
    <span className="itemListing">
      <ItemSlot item={item} />
      <ItemSheet item={item} />
    </span>
  )
}

// Keep the full item accessible from its picture without expanding the rows.
function ItemSlot({ item }: { item: Item }) {
  const result = item.mods.some((m) => m.added)
  const [open, setOpen] = useState(false)
  const slot = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!open || !tip.current || !slot.current) return
    const node = tip.current
    const box = slot.current.getBoundingClientRect()
    const x = result ? box.left - node.offsetWidth - 8 : box.right + 8
    const y = box.top + (box.height - node.offsetHeight) / 2
    node.style.left = Math.max(8, Math.min(x, window.innerWidth - node.offsetWidth - 8)) + 'px'
    node.style.top = Math.max(8, Math.min(y, window.innerHeight - node.offsetHeight - 8)) + 'px'
    const dismiss = () => setOpen(false)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [open, result, item])
  return (
    <span
      ref={slot}
      className={result ? 'mini itemArt' : 'mini'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onMouseDown={() => setOpen(false)}
    >
      <Art item={item} size={['Rings', 'Amulets'].includes(item.kind) ? 42 : 80} />
      {open &&
        createPortal(
          <span ref={tip} role="tooltip" className="gearTip">
            <ItemSheet item={item} preview />
          </span>,
          slot.current?.closest('dialog') || document.body,
        )}
    </span>
  )
}

export function Material({ method, size = 48 }: { method: Method; size?: number }) {
  const [anchor, hover] = useState<HTMLSpanElement>()
  const src = currencyArt(method.code)
  const tier =
    !/^(?:Greater|Perfect) (?:Exalted Orb|Chaos Orb|Regal Orb|Orb of (?:Augmentation|Transmutation))$/.test(
      method.label,
    )
      ? ''
      : method.code.endsWith('3')
        ? 'III'
        : method.code.endsWith('2')
          ? 'II'
          : ''
  const rect = anchor?.getBoundingClientRect()
  return (
    <span
      className="token"
      aria-label={method.label}
      role="img"
      onMouseEnter={(event) => hover(event.currentTarget)}
      onMouseLeave={() => hover(undefined)}
    >
      {src ? (
        <img alt="" className="material" src={src} width={size} height={size} draggable={false} />
      ) : (
        <Gem size={size} className="material goldText" />
      )}
      {tier && (
        <span className="tier" aria-hidden>
          {tier}
        </span>
      )}
      {anchor &&
        rect &&
        createPortal(
          <span
            role="tooltip"
            className="materialTip"
            style={{
              left: Math.max(8, Math.min(rect.left + rect.width / 2 - 150, window.innerWidth - 308)),
              ...(rect.top > 170 ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
            }}
          >
            <ItemTitle rarity="Currency">{method.label}</ItemTitle>
            {method.restrict && (
              <span>
                {method.restrict === 'Prefix' ? 'Prefixes' : 'Suffixes'} only with {method.omen?.label}
              </span>
            )}
            {method.fixed ? (
              <span>{method.fixed.text}</span>
            ) : (
              method.floor > 0 && <span>Minimum modifier level {method.floor}</span>
            )}
          </span>,
          anchor.closest('dialog') || document.body,
        )}
    </span>
  )
}
