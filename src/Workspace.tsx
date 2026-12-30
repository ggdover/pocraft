import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'

type Widths = { left: number; right: number }
type Edge = keyof Widths
type Drag = { id: number; edge: Edge; offset: number; current: Widths }
const storageKey = 'columnWidths'
const minLeft = 224
const minCenter = 300
const minRight = 232

// Keep the outer panes at the user's chosen sizes. When space runs out,
// shrink both towards their minimums without overwriting the preference.
export function fitColumns(width: number, preferred?: Widths): Widths {
  const left = preferred?.left ?? Math.max(236, Math.min(440, Math.round(width * 0.26)))
  const right = preferred?.right ?? Math.round((width - left) * (width <= 1040 ? 0.43 : 0.4))
  const room = width - minCenter
  if (left + right <= room) return { left, right }
  const fraction = (room - minLeft - minRight) / (left + right - minLeft - minRight)
  const fitted = minLeft + Math.round((left - minLeft) * fraction)
  return { left: fitted, right: room - fitted }
}

function readWidths(): Widths | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (
      Number.isSafeInteger(saved?.left) &&
      saved.left >= minLeft &&
      Number.isSafeInteger(saved.right) &&
      saved.right >= minRight
    )
      return saved
  } catch {
    // Missing or inaccessible storage leaves the responsive defaults in place.
  }
}

// Keep resize state here so pointer movement never rerenders the craft list.
export function Workspace({
  children,
  hasPicker,
  merged = false,
}: {
  children: ReactNode
  hasPicker: boolean
  merged?: boolean
}) {
  const [width, setWidth] = useState(() => document.body.clientWidth)
  const [preferred, setPreferred] = useState(readWidths)
  const [drag, setDrag] = useState<Drag>()
  useLayoutEffect(() => {
    function resize() {
      setWidth(document.body.clientWidth)
      setDrag(undefined)
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const saved = fitColumns(width, preferred)
  const sizes = drag?.current ?? saved
  const center = width - sizes.left - sizes.right

  function save(next?: Widths) {
    setPreferred(next)
    setDrag(undefined)
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next))
      else localStorage.removeItem(storageKey)
    } catch {
      // The layout is still usable for the current session.
    }
  }

  function divider(edge: Edge) {
    const left = edge === 'left'
    const min = left ? minLeft : merged ? minLeft + minCenter : sizes.left + minCenter
    const max = left ? width - sizes.right - minCenter : width - minRight
    const position = left ? sizes.left : width - sizes.right
    const label = left ? 'Item bases' : 'Final modifiers'
    function move(x: number): Widths {
      const next = Math.max(min, Math.min(max, Math.round(x)))
      return left ? { ...sizes, left: next } : { ...sizes, right: width - next }
    }
    return (
      <div
        role="separator"
        tabIndex={0}
        className={'divider ' + edge + (drag?.edge === edge ? ' dragging' : '')}
        style={{ left: position }}
        aria-label={label}
        aria-controls={left ? 'item-bases' : 'final-modifiers'}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={position}
        aria-valuetext={label + ' width ' + sizes[edge] + ' pixels'}
        title="Drag to resize · Double-click to reset all widths"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary || drag) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setDrag({ id: e.pointerId, edge, offset: e.clientX - position, current: sizes })
        }}
        onPointerMove={(e) => {
          if (drag?.id !== e.pointerId || drag.edge !== edge) return
          setDrag({ ...drag, current: move(e.clientX - drag.offset) })
        }}
        onPointerUp={(e) => {
          if (drag?.id !== e.pointerId || drag.edge !== edge) return
          const next = move(e.clientX - drag.offset)
          if (next[edge] !== saved[edge]) save(next)
          else setDrag(undefined)
        }}
        onLostPointerCapture={() => setDrag(undefined)}
        onDoubleClick={() => save()}
        onKeyDown={(e) => {
          if (drag) {
            if (e.key === 'Escape') setDrag(undefined)
            return
          }
          const step = e.shiftKey ? 1 : 10
          const keys: Record<string, number> = {
            ArrowLeft: position - step,
            ArrowRight: position + step,
            Home: min,
            End: max,
          }
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault()
            save(move(keys[e.key]))
          } else if (e.key === 'Enter') save()
        }}
      />
    )
  }

  return (
    <div
      className={
        'app' + (merged ? ' merged' : '') + (drag ? ' resizing' : '') + (center < 420 ? ' narrowRoutes' : '')
      }
      style={{ '--rail': sizes.left + 'px', '--picker': sizes.right + 'px' } as CSSProperties}
    >
      {children}
      {!merged && divider('left')}
      {hasPicker && divider('right')}
    </div>
  )
}
