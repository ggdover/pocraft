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

export function ItemDetails({ item, result }: Preview) {
  return (
    <span className="outcome inventoryDetails">
      {result ? (
        <ItemTitle rarity={result.rarity}>{item.base}</ItemTitle>
      ) : (
        <ItemTitle rarity={item.rarity} base={item.base}>
          {item.name}
        </ItemTitle>
      )}
      <span className="properties">
        {item.kind} · Item level {item.level || '?'}
        {item.stats.map((line, i) => (
          <span key={i}>{line}</span>
        ))}
      </span>
      {item.mods.map((mod, i) => (
        <span key={i}>{mod.text}</span>
      ))}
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
