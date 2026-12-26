import { useState, useMemo, useRef, useEffect } from 'react'
import { ArrowUpRight, LockKeyhole, Plus, X, Trash2, TriangleAlert, ChevronRight } from 'lucide-react'
import { cutoff, type Target } from './engine'
import { PriceInput } from './controls'
import { ItemDetails } from './inventory'
import type { Item } from './item'
import { totalRes, type Unit } from './market'
import { finalKey, goalLabel, resolveGoals, resistanceLimits } from './finals'
import { successfulItem } from './outcome'
import type { Plan, Route, Wish } from './routes'
import { solve } from './solver'

type Props = { item: Item; choices: Target[] }
export function FinalEditor({
  item,
  choices,
  initial,
  find,
}: Props & { initial: Wish[]; find: (wishes: Wish[]) => void }) {
  const { base, max, available: elementTypes } = resistanceLimits(item, choices)
  const total = choices.find((t) => t.family === totalRes)
  const [values, set] = useState<Record<string, string>>(() => ({
    ...(total ? { [totalRes]: String(base) } : {}),
    ...Object.fromEntries(initial.map((w) => [w.family, String(w.min)])),
  }))
  const available = choices.filter((t) => !(t.family in values))
  const fields = Object.keys(values).flatMap((f) => choices.filter((t) => t.family === f))
  const fieldList = useRef<HTMLDivElement>(null)
  const previousCount = useRef(fields.length)
  useEffect(() => {
    const list = fieldList.current
    if (list && fields.length > previousCount.current) list.scrollTop = list.scrollHeight
    previousCount.current = fields.length
  }, [fields.length])
  const wanted = fields.flatMap((t) => {
    const min = values[t.family] === '' ? NaN : +values[t.family]
    if (t.family === totalRes && (min === base || !Number.isFinite(min))) return []
    return [{ family: t.family, min }]
  })
  const invalid = wanted.some((w) => !Number.isFinite(w.min))
  const minimum = +values[totalRes] || base
  const sources = elementTypes.map((t) =>
    t.family === 'AllResistances' ? 'all elements' : t.family.replace('Resistance', '').toLowerCase(),
  )
  const kept = item.mods.map((m) =>
    m.text.replace(' increased Movement Speed', ' movement speed').replace(' to ', ' '),
  )
  return (
    <form
      className="builder"
      onSubmit={(e) => {
        e.preventDefault()
        if (wanted.length && !invalid) find(wanted)
      }}
    >
      <div className="modifierFields" ref={fieldList}>
        {!!kept.length && (
          <div className="retained" aria-label="Retained modifiers">
            <LockKeyhole aria-label="On base" />
            {kept.map((m, i) => (
              <b key={i} title={item.mods[i].text}>
                {m}
              </b>
            ))}
          </div>
        )}
        <div className="conditions">
          {fields.map((t) => {
            const isTotal = t === total
            const percent = t.tier.text.includes('%')
            const v = values[t.family]
            const tier = t.tiers.find((r) => r.low === +v)
            const id = 'tiers-' + t.family
            return (
              <div key={t.family} className={'condition' + (isTotal && minimum === base ? ' inherited' : '')}>
                <label title={isTotal ? 'Fire + cold + lightning. Chaos does not count.' : t.label}>
                  <span className="conditionName">{isTotal ? 'Total elemental res.' : t.label}</span>
                  {tier && <span className="tierMark">T{tier.rank}+</span>}
                  {!t.alternatives && (
                    <>
                      <span className="atLeast">min</span>
                      <input
                        type="number"
                        aria-label={t.label}
                        min={isTotal ? base : t.min}
                        required={!isTotal}
                        step={isTotal ? 1 : 'any'}
                        placeholder={isTotal ? String(base) : 'Min'}
                        list={isTotal ? undefined : id}
                        value={v}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={() => {
                          if (isTotal && (v === '' || +v < base)) set({ ...values, [t.family]: String(base) })
                        }}
                        onChange={(e) => set({ ...values, [t.family]: e.target.value })}
                      />
                      {percent && <span className="suffix">%</span>}
                      {!isTotal && (
                        <datalist id={id}>
                          {t.tiers
                            .slice()
                            .reverse()
                            .map((r) => (
                              <option key={r.rank} value={r.low}>
                                T{r.rank} · {r.low}–{r.high}
                              </option>
                            ))}
                        </datalist>
                      )}
                    </>
                  )}
                </label>
                {!isTotal && (
                  <button
                    type="button"
                    className="icon"
                    title={'Remove ' + t.label}
                    aria-label={'Remove ' + t.label}
                    onClick={() => {
                      const next = { ...values }
                      delete next[t.family]
                      set(next)
                    }}
                  >
                    <X />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {total && minimum > base && (
          <small className={minimum > max ? 'limit' : 'balance'} role="status">
            {minimum > max
              ? 'Regular affixes can reach ' + max + '% on this base. You can still save the target.'
              : base + '% on base · ' + (minimum - base) + '% more needed · ' + sources.join(' / ')}
          </small>
        )}
      </div>
      <div className="findActions">
        {!!available.length && (
          <label className="addCondition">
            <Plus /> Modifier
            <select
              aria-label="Add modifier"
              value=""
              onChange={(e) => {
                const t = choices.find((t) => t.family === e.target.value)
                if (t) set({ ...values, [t.family]: String(cutoff(t)) })
              }}
            >
              <option value="" disabled>
                Add modifier
              </option>
              {available.map((t) => (
                <option key={t.family} value={t.family}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="gold find"
          title="Add this finished item or select an existing match"
          type="submit"
          disabled={!wanted.length || invalid}
        >
          Find crafts <ChevronRight />
        </button>
      </div>
    </form>
  )
}

export function FinalCard({
  item,
  choices,
  plan,
  wishes,
  selected,
  select,
  trade,
  remove,
  quote,
}: Props & {
  plan: Plan
  wishes: Wish[]
  selected: boolean
  select: () => void
  trade: (r: Route) => void
  remove: () => void
  quote: (v: string, u: Unit) => void
}) {
  const key = finalKey(wishes)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected) button.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const { row, example, reason } = useMemo(() => {
    const result = solve(item, choices, wishes, plan.approx, true)
    const row = result.rows[0]
    return {
      row,
      example: row ? successfulItem(item, row) : undefined,
      reason: result.reason || (result.missing ? 'Missing modifier weights' : 'No matching methods'),
    }
  }, [item, choices, wishes, plan.approx])
  const label = resolveGoals(choices, wishes).map(goalLabel).join(' · ')
  return (
    <div className="baseCard finalCard">
      <button
        className={'base finalItem' + (selected ? ' selected' : '')}
        ref={button}
        onClick={select}
        aria-label={'Select ' + label}
        aria-pressed={selected}
      >
        <span className="goalTitle">{label}</span>
        {example ? (
          <ItemDetails item={example} />
        ) : (
          <span className="unavailable">
            <TriangleAlert />
            {reason}
          </span>
        )}
      </button>
      <div className="priceStrip">
        <button
          className="icon"
          title="Remove target"
          aria-label={'Remove target · ' + label}
          onClick={remove}
        >
          <Trash2 />
        </button>
        {row && (
          <>
            <button
              className="text tradeResult"
              aria-label={'Trade finished item · ' + label}
              onClick={() => trade(row)}
            >
              Trade <ArrowUpRight />
            </button>
            <span className="push">Sell</span>
            <PriceInput
              key={plan.league}
              label={'Sale price · ' + label}
              value={plan.amounts[key]}
              unit={plan.amounts[key + 'Unit']}
              hint="One sale price for all routes to this target."
              onQuote={quote}
            />
          </>
        )}
      </div>
    </div>
  )
}
