import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { currencyArt, itemArt } from './art'
import { units, type Unit } from './market'
import type { Item, Rarity } from './item'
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

type Preview = { item: Item; result?: { rarity: Rarity; mods: string[] } }

// Preserve the rolled value and tint only its possible range.
function Roll({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\([\d.]+-[\d.]+\))/).map((part, i) =>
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

function Properties({ item, card, result }: Preview & { card: boolean }) {
  const values = [...item.stats, ...item.baseStats.map((s) => 'Base ' + s)]
  return (
    <span className="itemFacts">
      {card && <ItemSlot item={item} />}
      <span className="baseValues">
        <span className="identityLine">
          {!result && item.rarity === 'Magic' && item.name !== item.base ? item.base : item.kind}{' '}
          <span className="itemLevel">
            iLvl <b>{item.level || '?'}</b>
          </span>
        </span>
        {values.length > 0 && (
          <span className="propertyList">
            {values.map((line, i) => {
              const colon = line.indexOf(':')
              return (
                <span key={i}>
                  {line.slice(0, colon + 1)} <b>{line.slice(colon + 1).trim()}</b>
                </span>
              )
            })}
          </span>
        )}
        {item.requires && (
          <span className="requires">
            {item.baseRequires ? 'Base requires' : 'Requires'} <b>{item.requires}</b>
          </span>
        )}
      </span>
    </span>
  )
}

const nonAffixes = ['Implicit', 'Rune', 'Enchant', 'Scourge']
function Modifiers({ item }: { item: Item }) {
  const explicit = item.mods.filter((m) => !nonAffixes.includes(m.side))
  return (
    <>
      {nonAffixes.map((type) => {
        const mods = item.mods.filter((m) => m.side === type)
        if (!mods.length) return null
        return (
          <span key={type} className="affixGroup">
            <span className="groupLabel">{type}</span>
            {mods.map((mod, i) => (
              <span key={i} className="modLine">
                <Roll text={mod.display || mod.text} />
              </span>
            ))}
          </span>
        )
      })}
      {item.baseImplicit.length > 0 && (
        <span className="affixGroup baseReference">
          <span className="groupLabel">Base implicit</span>
          {item.baseImplicit.map((s, i) => (
            <span key={i} className="modLine">
              <Roll text={s} />
            </span>
          ))}
        </span>
      )}
      {explicit.length > 0 && (
        <span className="affixGroup">
          <span className="groupLabel">Explicit</span>
          {explicit.map((mod, i) => {
            const ranked = item.rarity !== 'Unique' || mod.rank != null
            const title = [
              mod.affix,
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
            return (
              <span key={i} className={'modLine' + (ranked ? ' explicitLine' : '')} title={title}>
                {ranked && <span className="affixSide">{mod.side === 'Unknown' ? '—' : mod.side}</span>}
                <span>
                  <Roll text={mod.display || mod.text} />
                  {mod.origin && <span className="modOrigin"> ({mod.origin})</span>}
                </span>
                {ranked && <span className="modTier">{mod.rank == null ? 'T?' : 'T' + mod.rank}</span>}
              </span>
            )
          })}
        </span>
      )}
    </>
  )
}

export function ItemDetails({ item, result, card = false }: Preview & { card?: boolean }) {
  return (
    <span className="outcome inventoryDetails">
      {result ? (
        <ItemTitle rarity={result.rarity}>{item.base}</ItemTitle>
      ) : (
        <ItemTitle rarity={item.rarity} base={item.base}>
          {item.name}
        </ItemTitle>
      )}
      <Properties item={item} card={card} result={result} />
      <Modifiers item={item} />
      {result?.mods.map((text, i) => (
        <span className="positive" key={i}>
          {text}
        </span>
      ))}
      {item.flags.map((flag, i) => (
        <span className="negative" key={i}>
          {flag}
        </span>
      ))}
    </span>
  )
}

// Keep the full item accessible from its picture without expanding the rows.
export function ItemSlot({ item, result }: Preview) {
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
      className={result ? 'itemArt' : 'mini'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onMouseDown={() => setOpen(false)}
    >
      <Art item={item} size={result ? 84 : 45} />
      {open &&
        createPortal(
          <span ref={tip} role="tooltip" className="gearTip">
            <ItemDetails item={item} result={result} />
          </span>,
          document.body,
        )}
    </span>
  )
}

export function Material({ method, size = 48 }: { method: Method; size?: number }) {
  const [anchor, hover] = useState<HTMLSpanElement>()
  const tier = method.code.endsWith('3') ? 'III' : method.code.endsWith('2') ? 'II' : ''
  const rect = anchor?.getBoundingClientRect()
  return (
    <span
      className="token"
      aria-label={method.label}
      role="img"
      onMouseEnter={(event) => hover(event.currentTarget)}
      onMouseLeave={() => hover(undefined)}
    >
      <img
        alt=""
        className="material"
        src={currencyArt(method.code)}
        width={size}
        height={size}
        draggable={false}
      />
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
              ...(rect.top > 108 ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
            }}
          >
            <ItemTitle rarity="Currency">{method.label}</ItemTitle>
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
