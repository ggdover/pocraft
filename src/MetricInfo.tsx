import { Info, Pin } from 'lucide-react'
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { createPortal } from 'react-dom'

type Active = { id: string; pinned: boolean } | null
const Help = createContext<[Active, Dispatch<SetStateAction<Active>>] | null>(null)

// Keep a single explanation visible, even with multiple expanded crafts.
export function MetricHelp({ children }: { children: ReactNode }) {
  const state = useState<Active>(null)
  return <Help.Provider value={state}>{children}</Help.Provider>
}

export function MetricInfo({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const [active, setActive] = useContext(Help)!
  const open = active?.id === id
  const pinned = open && active.pinned
  const button = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const leave = useRef<number | undefined>(undefined)
  const close = () => setActive((current) => (current?.id === id ? null : current))
  function preview() {
    window.clearTimeout(leave.current)
    setActive((current) => (current?.pinned ? current : { id, pinned: false }))
  }
  function dismiss() {
    setActive((current) => (current?.id === id && !current.pinned ? null : current))
  }

  useLayoutEffect(() => {
    if (!open) return
    const anchor = button.current!
    const node = tip.current!
    const list = anchor.closest('.choices')!
    const metric = anchor.closest('.successMetric')
    function position() {
      const rect = anchor.getBoundingClientRect()
      const visible = list.getBoundingClientRect()
      if (rect.bottom <= visible.top || rect.top >= visible.bottom) return close()
      const width = node.offsetWidth,
        height = node.offsetHeight
      let x = rect.left + rect.width / 2 - width / 2
      const bounds = metric?.getBoundingClientRect() ?? rect
      let y = rect.top >= height + 16 ? rect.top - height - 6 : bounds.bottom + 6
      // In a short window, put the explanation beside the control so it can
      // still be unpinned and the number of tries can still be edited.
      if (y + height > innerHeight - 8) {
        const edge = bounds.left
        x =
          edge >= width + 14
            ? edge - width - 6
            : rect.left >= width + 14
              ? rect.left - width - 6
              : rect.right + 6
        y = rect.top + (rect.height - height) / 2
      }
      node.style.left = Math.max(8, Math.min(x, innerWidth - width - 8)) + 'px'
      node.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px'
    }
    function outside(e: Event) {
      if (!node.contains(e.target as Node) && !(metric ?? anchor).contains(e.target as Node)) close()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(node)
    window.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(leave.current)
      observer.disconnect()
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', escape)
      close()
    }
  }, [open])

  return (
    <span
      className="metricHelp"
      onMouseEnter={preview}
      onMouseLeave={() => {
        leave.current = window.setTimeout(dismiss, 130)
      }}
    >
      <button
        ref={button}
        type="button"
        className="metricInfo"
        aria-label={'Explain ' + label.toLowerCase()}
        aria-pressed={pinned}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={preview}
        onBlur={dismiss}
        onClick={() => (pinned ? close() : setActive({ id, pinned: true }))}
      >
        <Info aria-hidden />
      </button>
      {open &&
        createPortal(
          <div ref={tip} id={id} role="tooltip" className="metricTip">
            <h3>{label}</h3>
            {children}
            <small>
              <Pin aria-hidden />
              {pinned ? 'Pinned · Click the icon again or press Esc to close' : 'Click the info icon to pin'}
            </small>
          </div>,
          document.body,
        )}
    </span>
  )
}
