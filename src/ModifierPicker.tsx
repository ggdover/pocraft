import { useMemo, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, LockKeyhole, Search, Plus, Sigma, X } from 'lucide-react'
import { modifierLabel, statUnit, type Target } from './engine'
import { PriceInput } from './controls'
import { bounds, rankOf, shape, type Item } from './item'
import type { Unit } from './market'
import { affixSets, resolveGoals } from './finals'
import { GroupCard, GroupEditor, groupName, MemberOption, Minimum } from './GroupEditor'
import type { Group, Plan, Route, Wish } from './routes'

const views = ['pseudo', 'explicit'] as const
type View = (typeof views)[number]

type Props = {
  item: Item
  choices: Target[]
  wishes: Wish[]
  edit: (wishes: Wish[]) => void
  plan: Plan
  result?: Route
  searchSale?: { key: string; trade: () => void }
  trade: (row: Route) => void
  quote: (key: string, value: string, unit: Unit) => void
}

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
  remove,
}: {
  item: Item
  target: Target
  selected?: number
  pick: (min: number) => void
  remove: () => void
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
        const roll = range(low, high) + statUnit(target)
        const locked = t.level > item.level
        const included = !locked && selected !== undefined && rank <= selected
        const active = rank === selected
        const explanation = locked
          ? 'Requires item level ' + t.level
          : active
            ? 'Selected minimum · Click to remove this modifier'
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
            onClick={active ? remove : () => pick(low)}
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

export function ModifierPicker({
  item,
  choices,
  wishes,
  edit,
  plan,
  result,
  searchSale,
  trade,
  quote,
}: Props) {
  const [query, search] = useState('')
  const [expanded, expand] = useState<string[]>([])
  const [view, setView] = useState<View>('explicit')
  // Static uses the standalone wishes. Only Count and Weight groups need an index.
  const groups = wishes.filter((w): w is Group => !!w.members)
  const [activeIndex, activate] = useState<number>()
  const group = activeIndex === undefined ? undefined : groups[activeIndex]
  const fields = useRef<HTMLDivElement>(null)
  const pool = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState('')
  const staticCount = wishes.length - groups.length
  const previous = useRef(staticCount)
  useLayoutEffect(() => {
    const form = fields.current
    if (!form) return
    if (activeIndex !== undefined) {
      const current = form.querySelector('.activeGroup')
      const last = current?.querySelector('.groupMember:last-child')
      const row = current && current.clientHeight > form.clientHeight ? last : current
      row?.scrollIntoView({ block: 'nearest' })
    } else if (staticCount > previous.current) {
      const rows = form.querySelectorAll('.modifierRow')
      rows[rows.length - 1]?.scrollIntoView({ block: 'nearest' })
    }
    previous.current = staticCount
  }, [activeIndex, group?.members.length, staticCount])
  // Only a shortcut from the summary should navigate the list. Opening
  // a row in place leaves it and all rows above it at their current positions.
  useLayoutEffect(() => {
    if (!jump) return
    revealTiers(
      pool.current?.querySelector<HTMLButtonElement>('[data-family="' + jump + '"]')?.closest('.poolRow') ??
        null,
    )
    setJump('')
  }, [jump])

  const goals = useMemo(() => resolveGoals(choices, wishes), [choices, wishes])
  const layout = useMemo(() => affixSets(item, choices, goals), [item, choices, goals])
  const filter = query.trim().toLowerCase()
  const retained = baseModifiers(item)
  const matches = (t: { label: string; tier: Target['tier'] }) =>
    [t.label, t.tier.side, t.tier.text].some((text) => text.toLowerCase().includes(filter))
  const explicit = choices.filter((t) => !t.pseudo && t.fixed === undefined)
  const matching = [...retained, ...explicit].filter(matches)
  const totalFilter = filter.replace(/\bmax\b/, 'maximum')
  const totals = choices.filter((t) => t.pseudo && t.label.toLowerCase().includes(totalFilter))
  const singles = goals.filter((g) => !g.target.group && !g.target.pseudo)
  const selected = new Map(
    singles.map(({ target, min }) => [target, target.tiers.find((r) => r.low === min)!.rank]),
  )
  const summary = [
    ...retained,
    ...singles.map(({ target, min }) => ({
      target,
      family: target.family,
      label: target.label,
      tier: target.tier,
      badge: tierLabel(selected.get(target)!),
      value: min + statUnit(target),
    })),
  ]
  const key = searchSale?.key ?? result?.saleKey
  function showTiers(t: Target) {
    if (!matching.includes(t)) search('')
    activate(undefined)
    setView('explicit')
    if (!expanded.includes(t.family)) expand([...expanded, t.family])
    setJump(t.family)
  }
  function change(t: Target, min: number) {
    const wish = { family: t.family, min }
    if (wishes.some((w) => w.family === t.family)) edit(wishes.map((w) => (w.family === t.family ? wish : w)))
    else edit([...wishes, wish])
  }
  function remove(family: string) {
    edit(wishes.filter((w) => w.family !== family))
  }
  function selectStatic() {
    activate(undefined)
    if (fields.current) fields.current.scrollTop = 0
  }
  function addGroup(family: Group['family']) {
    edit([...wishes, { family, min: family === 'count' ? 1 : 40, members: [] }])
    activate(groups.length)
  }
  function changeGroup(next: Group) {
    edit(wishes.map((w) => (w === group ? next : w)))
  }
  function removeGroup(index: number) {
    edit(wishes.filter((w) => w !== groups[index]))
    if (activeIndex === index) selectStatic()
    else if (activeIndex !== undefined && activeIndex > index) activate(activeIndex - 1)
  }
  function memberOption(t: Target, g: Group) {
    const { family } = t
    const selected = g.members.some((m) => m.family === family)
    return (
      <MemberOption
        target={t}
        selected={selected}
        toggle={() =>
          changeGroup({
            ...g,
            members: selected
              ? g.members.filter((m) => m.family !== family)
              : [...g.members, g.family === 'count' ? { family } : { family, weight: 1 }],
          })
        }
      />
    )
  }
  return (
    <div className="builder">
      <div ref={fields} className="modifierFields">
        <GroupCard name="Static" active={!group} activate={selectStatic} controls={<span>All required</span>}>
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
                    onClick={() => remove(family)}
                  >
                    <X />
                  </button>
                )}
              </div>
            )
          })}
          {goals.map(({ target: t, min }) => {
            if (t.pseudo)
              return (
                <div key={t.family} className="modifierRow pseudoGoal">
                  <Sigma />
                  <span className="modName">{t.label}</span> <span className="operator">≥</span>
                  <Minimum
                    label={t.label + ' minimum'}
                    value={min || undefined}
                    change={(n) => change(t, n ?? 0)}
                  />
                  <button className="icon" aria-label={'Remove ' + t.label} onClick={() => remove(t.family)}>
                    <X />
                  </button>
                </div>
              )
          })}
        </GroupCard>
        {groups.map((g, i) => (
          <GroupEditor
            key={i}
            name={groupName(g, i)}
            active={activeIndex === i}
            activate={() => activate(i)}
            group={g}
            choices={choices}
            change={changeGroup}
            remove={() => removeGroup(i)}
          />
        ))}
      </div>
      <div className="groupTools groupActions" role="group" aria-label="Manage modifier groups">
        <button type="button" aria-label="Add Count group" onClick={() => addGroup('count')}>
          <Plus />
          Count
        </button>
        <button type="button" aria-label="Add Weight group" onClick={() => addGroup('weight')}>
          <Plus />
          Weight
        </button>
        <button
          type="button"
          className="text"
          title="Clear all selected modifiers and groups"
          disabled={!wishes.length}
          onClick={() => {
            search('')
            expand([])
            selectStatic()
            setView('explicit')
            edit([])
          }}
        >
          Clear
        </button>
      </div>
      <div className="groupTools" role="group" aria-label="Modifier view">
        {views.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={view === name}
            onClick={() => {
              if (view !== name) {
                setView(name)
                search('')
              }
            }}
          >
            {name === 'pseudo' ? 'Pseudo' : 'Explicit'}
          </button>
        ))}
      </div>
      <label className="modFilter">
        <Search />
        <input
          type="search"
          aria-label="Search modifiers"
          placeholder={
            'Add to ' + (group && activeIndex !== undefined ? groupName(group, activeIndex) : 'Static')
          }
          value={query}
          onChange={(e) => {
            search(e.target.value)
            expand([])
          }}
        />
      </label>
      <div className="modPool" ref={pool} key={'pool-' + view + '-' + filter}>
        {view === 'pseudo' && (
          <section aria-label="Pseudo modifiers">
            <h3 className="poolHeading pseudoHeading">Pseudo modifiers</h3>
            {totals.map((t) => {
              const active = wishes.some((w) => w.family === t.family)
              const { base, description } = t.pseudo!
              return (
                <div className="poolRow pseudoOption" key={t.family} title={group ? description : undefined}>
                  {group ? (
                    memberOption(t, group)
                  ) : (
                    <button
                      className={'modOption' + (active ? ' chosen' : '')}
                      data-family={t.family}
                      aria-label={t.label}
                      aria-pressed={active}
                      onClick={() =>
                        active
                          ? remove(t.family)
                          : change(
                              t,
                              Math.min(
                                t.max,
                                Math.max(base + 1, t.family === 'PseudoMaximumLife' ? 100 : 40),
                              ),
                            )
                      }
                    >
                      {active ? <Check /> : <Plus />}
                      <span className="modName">{t.label}</span>
                    </button>
                  )}
                  {!group && (
                    <small>
                      Base {base}
                      {statUnit(t)} · Max {t.max}
                      {statUnit(t)}
                      <br />
                      {description}
                    </small>
                  )}
                </div>
              )
            })}
            {!totals.length && <small>No matching pseudo modifiers on this base.</small>}
          </section>
        )}
        {view === 'explicit' &&
          (['Prefix', 'Suffix'] as const).map((side) => {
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
                  if (group) {
                    const target = choices.find((c) => c.family === t.family)
                    if (target)
                      return (
                        <div className="poolRow" key={t.family}>
                          {memberOption(target, group)}
                        </div>
                      )
                  }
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
                  const full = !rank && summary.filter((row) => row.tier.side === side).length >= 3
                  const open = !full && expanded.includes(t.family)
                  const close = () => expand(expanded.filter((family) => family !== t.family))
                  return (
                    <div
                      className="poolRow"
                      key={t.family}
                      onKeyDown={(e) => {
                        if (open && e.key === 'Escape') {
                          close()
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
                        onClick={() => (open ? close() : expand([...expanded, t.family]))}
                      >
                        {full ? <LockKeyhole /> : <ChevronDown />}
                        <span className="modName">{t.label}</span>
                        {rank ? (
                          <span className="goalTier">{tierLabel(rank)}</span>
                        ) : (
                          <span className="modRange">{range(t.min, t.max) + statUnit(t)}</span>
                        )}
                      </button>
                      {open && (
                        <TierList
                          item={item}
                          target={t}
                          selected={rank}
                          pick={(min) => change(t, min)}
                          remove={() => remove(t.family)}
                        />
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
        {view === 'explicit' && filter && !matching.length && <small>No available modifiers match.</small>}
      </div>
      {(result || searchSale) && key && (
        <div className="targetActions">
          <div className="priceStrip">
            <button
              className="text tradeResult"
              aria-label="Trade finished item"
              onClick={() => (searchSale ? searchSale.trade() : trade(result!))}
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
