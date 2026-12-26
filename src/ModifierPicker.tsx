import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, ChevronLeft, LockKeyhole, Search, X } from 'lucide-react'
import type { Target } from './engine'
import { PriceInput } from './controls'
import { bounds, rankOf, shape, type Item } from './item'
import type { Unit } from './market'
import { affixSets, resolveGoals } from './finals'
import type { Plan, Route, Wish } from './routes'

type Props = {
  item: Item
  choices: Target[]
  wishes: Wish[]
  edit: (wishes: Wish[]) => void
  find: (wishes: Wish[]) => void
  plan: Plan
  result?: Route
  trade: (row: Route) => void
  quote: (key: string, value: string, unit: Unit) => void
}

const unit = (t: Target) => (t.tier.text.includes('%') ? '%' : '')
const range = (low: number, high: number) => (low === high ? String(low) : low + '–' + high)
const tierLabel = (rank: number) => 'T' + rank + (rank === 1 ? '' : '+')

function revealTiers(row: HTMLDivElement | null) {
  row?.scrollIntoView({ block: 'start' })
  row?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
}

function TierList({
  item,
  target,
  selected,
  pick,
}: {
  item: Item
  target: Target
  selected?: number
  pick: (min: number) => void
}) {
  // Include higher-level tiers for context without changing the eligible roll pool.
  const tiers = item.pool
    .filter(
      (t) =>
        t.family === target.family &&
        t.side === target.tier.side &&
        shape(t.text) === shape(target.tier.text),
    )
    .sort((a, b) => b.level - a.level)
  return (
    <div className="tierList" id={'tiers-' + target.family} role="group" aria-label={target.label + ' tiers'}>
      <div className="tierColumns" aria-hidden="true">
        <span>Tier</span>
        <span>Roll</span>
        <span title="Minimum item level">iLvl</span>
        <span title="Base spawn weight before crafting restrictions">Weight</span>
      </div>
      {tiers.map((t) => {
        const rank = rankOf(t, item.pool)!
        const { low, high } = bounds(t.text)!
        const roll = range(low, high) + unit(target)
        const locked = t.level > item.level
        const included = !locked && selected !== undefined && rank <= selected
        const active = rank === selected
        const explanation = locked
          ? 'Requires item level ' + t.level
          : active
            ? 'Selected minimum'
            : included
              ? 'Included'
              : 'Choose this tier or better'
        return (
          <button
            key={rank}
            type="button"
            className={'tierChoice' + (included ? ' included' : '')}
            data-rank={rank}
            disabled={locked}
            aria-pressed={active}
            title={t.name + ' · ' + explanation}
            aria-label={target.label + ' T' + rank + ', ' + roll + ', ' + explanation}
            onClick={() => pick(low)}
          >
            <span>
              {locked ? <LockKeyhole /> : included && <Check />}T{rank}
            </span>
            <span>{roll}</span>
            <span>{t.level}</span>
            <span>{t.weight > 1 ? t.weight.toLocaleString('en-US') : '—'}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ModifierPicker({ item, choices, wishes, edit, find, plan, result, trade, quote }: Props) {
  const [query, search] = useState('')
  const [expanded, expand] = useState('')
  const fields = useRef<HTMLDivElement>(null)
  const openRow = useRef<HTMLDivElement>(null)
  const previous = useRef(wishes.length)
  useLayoutEffect(() => {
    const form = fields.current
    if (form && wishes.length > previous.current) form.scrollTop = form.scrollHeight
    previous.current = wishes.length
    revealTiers(openRow.current)
  }, [wishes.length, expanded, query, result?.saleKey])

  const goals = resolveGoals(choices, wishes)
  const layout = affixSets(item, choices, goals)
  const filter = query.trim().toLowerCase()
  const matching = choices.filter((t) =>
    [t.label, t.tier.side, t.tier.text].some((text) => text.toLowerCase().includes(filter)),
  )
  const selected = new Map(
    goals.map(({ target, min }) => [target, target.tiers.find((r) => r.low === min)!.rank]),
  )
  const key = result?.saleKey
  function remove(t: Target) {
    const next = wishes.filter((w) => w.family !== t.family)
    if (next.length) edit(next)
    else find([])
  }
  function change(t: Target, min: number) {
    const wish = { family: t.family, min }
    if (selected.has(t)) edit(wishes.map((w) => (w.family === t.family ? wish : w)))
    else edit([...wishes, wish])
  }
  return (
    <div className="builder">
      <div ref={fields} className="modifierFields">
        <div className="targetHeading row">
          <h2>Final modifiers</h2>
          {!!wishes.length && (
            <button
              className="text push"
              onClick={() => {
                search('')
                expand('')
                find([])
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="retained" aria-label="On the base">
          {item.mods
            .filter((m) => m.tier)
            .map((m, i) => (
              <div
                className="lockedMod"
                key={i}
                title={'On base · ' + m.side + ' · ' + (m.display || m.text)}
              >
                <LockKeyhole aria-label="On base" />
                <span>{m.text}</span>
                <b className={m.side}>{m.side[0] + (m.rank ?? '?')}</b>
              </div>
            ))}
        </div>
        {goals.map(({ target: t, min }) => (
          <div className="wanted" key={t.family}>
            <button
              className="goalLine"
              aria-label={'Edit ' + t.label + ' tiers'}
              title={'Edit ' + t.label + ' tiers'}
              onClick={() => {
                if (!matching.includes(t)) search('')
                if (expanded === t.family) revealTiers(openRow.current)
                expand(t.family)
              }}
            >
              <b className={t.tier.side} title={t.tier.side}>
                {t.tier.side[0]}
              </b>
              <span className="modName">{t.label}</span>
              <span className="goalTier">{tierLabel(selected.get(t)!)}</span>
              <span className="goalMin">
                <span>≥</span> {min}
                {unit(t)}
              </span>
            </button>
            <button
              className="icon"
              aria-label={'Remove ' + t.label}
              title={'Remove ' + t.label}
              onClick={() => remove(t)}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      <label className="modFilter">
        <Search />
        <input
          type="search"
          aria-label="Search modifiers"
          placeholder="Search modifiers"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            expand('')
          }}
        />
      </label>
      <div className="modPool" key={filter}>
        {(['Prefix', 'Suffix'] as const).map((side) => {
          const used = side === 'Prefix' ? layout.prefixes : layout.suffixes
          const mods = matching.filter((t) => t.tier.side === side)
          if (!mods.length && filter) return null
          return (
            <section key={side} aria-label={side + 'es'}>
              <h3 className={'poolHeading ' + side}>
                {side}es
                <span title="Slots used by the base and your target">{used} / 3</span>
              </h3>
              {mods.map((t) => {
                const rank = selected.get(t)
                const full = !rank && used >= 3
                const open = expanded === t.family
                return (
                  <div
                    className="poolRow"
                    key={t.family}
                    ref={open ? openRow : null}
                    onKeyDown={(e) => {
                      if (open && e.key === 'Escape') {
                        expand('')
                        e.currentTarget.querySelector('button')?.focus()
                      }
                    }}
                  >
                    <button
                      className={'modOption' + (rank ? ' chosen' : '')}
                      data-family={t.family}
                      disabled={full}
                      aria-label={t.label}
                      aria-expanded={open}
                      aria-controls={open ? 'tiers-' + t.family : undefined}
                      title={
                        full
                          ? 'No free ' + side.toLowerCase() + ' slots'
                          : t.label + ' · Choose a tier or better'
                      }
                      onClick={() => expand(open ? '' : t.family)}
                    >
                      {full ? <LockKeyhole /> : <ChevronDown />}
                      <span className="modName">{t.label}</span>
                      {rank ? (
                        <span className="goalTier">{tierLabel(rank)}</span>
                      ) : (
                        <span className="modRange">{range(t.min, t.max) + unit(t)}</span>
                      )}
                    </button>
                    {open && (
                      <TierList item={item} target={t} selected={rank} pick={(min) => change(t, min)} />
                    )}
                  </div>
                )
              })}
              {!mods.length && (
                <small>{used === 3 ? 'All slots filled' : 'No more modifiers available'}</small>
              )}
            </section>
          )
        })}
        {filter && !matching.length && <small>No available modifiers match.</small>}
      </div>
      <div className="targetActions">
        {result && key && (
          <div className="priceStrip">
            <button
              className="text tradeResult"
              aria-label="Trade finished item"
              onClick={() => trade(result)}
            >
              Trade <ArrowUpRight />
            </button>
            <span className="push">Sell</span>
            <PriceInput
              key={plan.league + key}
              label="Sale price"
              value={plan.amounts[key]}
              unit={plan.amounts[key + 'Unit']}
              hint="One sale price for all routes to this target."
              onQuote={(v, u) => quote(key, v, u)}
            />
          </div>
        )}
        <button className="gold find" onClick={() => find(wishes)} disabled={!wishes.length}>
          <ChevronLeft /> Find crafts
        </button>
      </div>
    </div>
  )
}
