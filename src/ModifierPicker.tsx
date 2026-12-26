import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, LockKeyhole, Search, X } from 'lucide-react'
import { modifierLabel, type Target } from './engine'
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
  plan: Plan
  result?: Route
  trade: (row: Route) => void
  quote: (key: string, value: string, unit: Unit) => void
}

const unit = (t: Target) => (t.tier.text.includes('%') ? '%' : '')
const range = (low: number, high: number) => (low === high ? String(low) : low + '–' + high)
const tierLabel = (rank: number) => 'T' + rank + (rank === 1 ? '' : '+')

// These rows are for display only. The solver already accounts for their slots.
function baseModifiers(item: Item) {
  return item.mods.flatMap((mod) => {
    const { tier, rank, number, text } = mod
    if (!tier) return []
    // Keep multi-stat affixes intact instead of reducing them to the first number.
    const simple = number !== undefined && /^\+?#%? [^#]+$/.test(shape(tier.text))
    return [
      {
        tier,
        family: tier.family,
        label: simple ? modifierLabel(tier) : text,
        value: simple ? number + (text.includes('%') ? '%' : '') : '',
        badge: 'T' + (rank ?? '?'),
        description: 'Fixed on base · ' + (mod.display || text),
      },
    ]
  })
}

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

export function ModifierPicker({ item, choices, wishes, edit, plan, result, trade, quote }: Props) {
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
  const retained = baseModifiers(item)
  const matching = [...retained, ...choices].filter((t) =>
    [t.label, t.tier.side, t.tier.text].some((text) => text.toLowerCase().includes(filter)),
  )
  const selected = new Map(
    goals.map(({ target, min }) => [target, target.tiers.find((r) => r.low === min)!.rank]),
  )
  const summary = [
    ...retained,
    ...goals.map(({ target, min }) => ({
      target,
      family: target.family,
      label: target.label,
      tier: target.tier,
      badge: tierLabel(selected.get(target)!),
      value: min + unit(target),
    })),
  ]
  const key = result?.saleKey
  function showTiers(t: Target) {
    if (!matching.includes(t)) search('')
    if (expanded === t.family) revealTiers(openRow.current)
    expand(t.family)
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
                edit([])
              }}
            >
              Clear
            </button>
          )}
        </div>
        {summary.map((row) => {
          const fixed = 'description' in row
          const {
            family,
            label,
            badge,
            value,
            tier: { side },
          } = row
          const title = fixed ? row.description : 'Edit ' + label + ' tiers'
          return (
            <div className={'modifierRow ' + (fixed ? 'lockedMod' : 'wanted')} key={family} title={title}>
              <button
                className="goalLine"
                disabled={fixed}
                aria-label={title}
                onClick={fixed ? undefined : () => showTiers(row.target)}
              >
                <b className={side} title={side}>
                  {side[0]}
                </b>
                <span className="modName">{label}</span>
                <span className="goalTier">{badge}</span>
                {value && (
                  <span className="goalMin">
                    {!fixed && <span>≥ </span>}
                    {value}
                  </span>
                )}
              </button>
              {fixed ? (
                <LockKeyhole aria-label="On base" />
              ) : (
                <button
                  className="icon"
                  aria-label={'Remove ' + label}
                  title={'Remove ' + label}
                  onClick={() => edit(wishes.filter((w) => w.family !== family))}
                >
                  <X />
                </button>
              )}
            </div>
          )
        })}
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
                if ('description' in t)
                  return (
                    <div className="poolRow" key={t.family} title={t.description}>
                      <button
                        className="modOption fromBase"
                        disabled
                        data-family={t.family}
                        aria-label={t.label + ' · Fixed on base'}
                      >
                        <LockKeyhole />
                        <span className="modName">{t.label}</span>
                        <span className="goalTier">{t.badge}</span>
                        {t.value && <span>{t.value}</span>}
                      </button>
                    </div>
                  )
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
      {result && key && (
        <div className="targetActions">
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
        </div>
      )}
    </div>
  )
}
