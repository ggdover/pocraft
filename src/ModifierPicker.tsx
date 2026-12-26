import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, LockKeyhole, Plus, Search, X } from 'lucide-react'
import { cutoff, type Target } from './engine'
import { PriceInput } from './controls'
import type { Item } from './item'
import { searchGoal, totalRes, type Unit } from './market'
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

const unit = (t: Target) => (t.family === totalRes || t.tier.text.includes('%') ? '%' : '')
const range = (low: number, high: number) => (low === high ? String(low) : low + '–' + high)
function TierMenu({ target, min, pick }: { target: Target; min?: number; pick: (n: number) => void }) {
  const match = target.tiers.find((r) => r.low === min)
  const label = match ? 'T' + match.rank + (match.rank === 1 ? '' : '+') : min === undefined ? 'Tier' : 'Min'
  return (
    <label className="tierMenu" title="Choose a tier or better">
      {label}
      <ChevronDown />
      <select
        aria-label={target.label + ' tier or better'}
        value={match?.low ?? ''}
        onChange={(e) => pick(+e.target.value)}
      >
        <option value="" disabled>
          {min === undefined ? 'Tier or better' : 'Custom minimum'}
        </option>
        {target.tiers
          .slice()
          .reverse()
          .map((r) => (
            <option key={r.rank} value={r.low}>
              T{r.rank} · {range(r.low, r.high)}
              {unit(target)}
            </option>
          ))}
      </select>
    </label>
  )
}

export function ModifierPicker({ item, choices, wishes, edit, find, plan, result, trade, quote }: Props) {
  const [query, search] = useState('')
  const fields = useRef<HTMLFormElement>(null)
  const previous = useRef(wishes.length)
  useLayoutEffect(() => {
    const form = fields.current
    if (form && wishes.length > previous.current && wishes.at(-1)?.family !== totalRes)
      form.scrollTop = form.scrollHeight
    previous.current = wishes.length
  }, [wishes])
  const total = choices.find((t) => t.family === totalRes)
  const goals = resolveGoals(choices, wishes)
  const layout = affixSets(item, choices, goals, true)
  const { base } = layout
  const minimum = layout.sum?.min ?? base
  const invalid = goals.some(
    ({ min, target }) => !Number.isFinite(min) || min < target.min || (target !== total && min > target.max),
  )
  const available = choices.filter((t) => t !== total && !goals.some((g) => g.target === t))
  const filter = query.trim().toLowerCase()
  const matching = available.flatMap((t) => {
    const min = cutoff(t)
    const { sets, candidates } = affixSets(item, choices, [...goals, { target: t, min }])
    const fits = sets.length > 0
    const alternatives = t.alternatives?.filter(
      (r) =>
        !fits || candidates.some((c, i) => c.family === r.family && sets.some((mask) => mask & (1 << i))),
    )
    const terms = [t.label, t.tier.side, ...(alternatives?.map((r) => r.family) ?? [t.tier.text])]
    if (!terms.some((text) => text.toLowerCase().includes(filter))) return []
    return [{ t, min, fits, alternatives }]
  })
  const key = result?.saleKey
  function remove(t: Target) {
    const next = wishes.filter((w) => w.family !== t.family)
    if (next.length) edit(next)
    else find([])
  }
  function change(t: Target, min: number) {
    if (t === total && min === base) return remove(t)
    const wish = { family: t.family, min }
    if (wishes.some((w) => w.family === t.family)) edit(wishes.map((w) => (w.family === t.family ? wish : w)))
    else edit([...wishes, wish])
  }
  function minimumField(t: Target, min: number) {
    return (
      <label className="goalMin">
        <span aria-hidden="true">≥</span>
        <input
          type="number"
          aria-label={t.label}
          min={t.min}
          max={t === total ? undefined : t.max}
          step={t === total ? 1 : 'any'}
          required
          value={Number.isFinite(min) ? min : ''}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => change(t, e.target.valueAsNumber)}
          onBlur={() => {
            if (t === total && (!Number.isFinite(min) || min < base)) change(t, base)
          }}
        />
        {unit(t)}
      </label>
    )
  }
  return (
    <div className="builder">
      <form
        ref={fields}
        className="modifierFields"
        id="modifiers"
        onSubmit={(e) => {
          e.preventDefault()
          if (wishes.length && !invalid) find(wishes)
        }}
      >
        <div className="targetHeading row">
          <h2>Final modifiers</h2>
          {!!wishes.length && (
            <button
              className="text push"
              type="button"
              onClick={() => {
                search('')
                find([])
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="retained" aria-label="On the base">
          {item.mods.map((m, i) => (
            <div className="lockedMod" key={i} title={'On base · ' + m.side + ' · ' + (m.display || m.text)}>
              <LockKeyhole aria-label="On base" />
              <span>{m.text}</span>
              <b className={m.side}>{m.tier ? m.side[0] + (m.rank ?? '?') : m.side}</b>
            </div>
          ))}
        </div>
        {total && (
          <div className={'totalGoal' + (minimum > base ? ' active' : '')}>
            <div className="goalLine">
              <span className="modName" title="Fire + cold + lightning. Chaos does not count.">
                Total elemental res.
              </span>
              {minimumField(total, minimum)}
            </div>
            <div className={'resBalance' + (minimum > layout.max ? ' limit' : '')} role="status">
              {base}% on base ·{' '}
              {minimum > base && minimum <= layout.max && minimum - base + '% more needed · '}
              {layout.max}% max
            </div>
          </div>
        )}
        {goals.map(
          ({ target: t, min }) =>
            t !== total && (
              <div className="goalLine wanted" key={t.family}>
                <b className={t.tier.side} title={t.tier.side}>
                  {t.tier.side[0]}
                </b>
                <span className="modName" title={t.alternatives ? searchGoal({ target: t, min }) : t.label}>
                  {t.label}
                </span>
                {!t.alternatives && (
                  <>
                    <TierMenu target={t} min={min} pick={(n) => change(t, n)} />
                    {minimumField(t, min)}
                  </>
                )}
                <button
                  type="button"
                  className="icon"
                  aria-label={'Remove ' + t.label}
                  title={'Remove ' + t.label}
                  onClick={() => remove(t)}
                >
                  <X />
                </button>
              </div>
            ),
        )}
      </form>
      <label className="modFilter">
        <Search />
        <input
          type="search"
          aria-label="Search modifiers"
          placeholder="Search modifiers"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="modPool" key={filter}>
        {(['Prefix', 'Suffix'] as const).map((side) => {
          const used = side === 'Prefix' ? layout.prefixes : layout.suffixes
          const mods = matching
            .filter(({ t }) => t.tier.side === side)
            .sort((a, b) => Number(!!b.alternatives) - Number(!!a.alternatives))
          if (!mods.length && filter) return null
          return (
            <section key={side} aria-label={side + 'es'}>
              <h3 className={'poolHeading ' + side}>
                {side}es
                <span title="Slots used by the base and your target">{used} / 3</span>
              </h3>
              {mods.map(({ t, min, fits, alternatives }) => {
                const tooltip = alternatives
                  ? searchGoal({ target: { ...t, alternatives }, min })
                  : t.tier.side + ' · ' + t.label
                return (
                  <div
                    className="poolRow"
                    key={t.family}
                    title={fits ? tooltip : 'No room with the current requirements'}
                  >
                    <button
                      className="modOption"
                      data-family={t.family}
                      disabled={!fits}
                      aria-label={'Add ' + t.label}
                      onClick={() => change(t, min)}
                    >
                      {fits ? <Plus /> : <LockKeyhole />}
                      <span className="modName">{t.label}</span>
                      <span className="modRange">
                        {alternatives
                          ? alternatives.map((r) => r.family.replace('Resistance', '')).join(' / ')
                          : range(t.min, t.max) + unit(t)}
                      </span>
                    </button>
                    {fits && !t.alternatives && <TierMenu target={t} pick={(n) => change(t, n)} />}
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
        <button className="gold find" type="submit" form="modifiers" disabled={!wishes.length || invalid}>
          Find crafts <ChevronRight />
        </button>
      </div>
    </div>
  )
}
