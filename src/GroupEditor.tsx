import { Check, Circle, CircleDot, Plus, Trash2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { statUnit, type Target } from './engine'
import { resolveMembers } from './finals'
import { groupMembers } from './market'
import type { Group } from './routes'

export function Minimum({
  label,
  value,
  change,
  count = false,
  optional = false,
}: {
  label: string
  value?: number
  change: (n?: number) => void
  count?: boolean
  optional?: boolean
}) {
  return (
    <input
      className="requirementValue"
      aria-label={label}
      type="number"
      min={count ? 1 : 0}
      step={count ? 1 : 'any'}
      placeholder={optional ? 'Any' : 'Min'}
      value={value ?? ''}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => change(e.target.value === '' ? undefined : e.target.valueAsNumber)}
      aria-invalid={
        value === undefined
          ? !optional
          : value < 0 || (!optional && value === 0) || (count && !Number.isInteger(value))
      }
    />
  )
}

export function groupName(group: Group, index: number) {
  return (group.family === 'count' ? 'Count ' : 'Weight ') + (index + 1)
}

type GroupSelection = {
  name: string
  active: boolean
  activate: () => void
}

export function GroupCard({
  name,
  active,
  activate,
  controls,
  children,
}: GroupSelection & { controls: ReactNode; children: ReactNode }) {
  return (
    <section className={'groupEditor' + (active ? ' activeGroup' : '')} aria-label={name}>
      <div className="groupTitle">
        <button type="button" className="groupSelect" aria-pressed={active} onClick={activate}>
          {active ? <CircleDot /> : <Circle />}
          {name}
        </button>
        {controls}
      </div>
      {children}
    </section>
  )
}

export function GroupEditor({
  group,
  name,
  active,
  activate,
  choices,
  change,
  remove,
}: GroupSelection & {
  group: Group
  choices: Target[]
  change: (group: Group) => void
  remove: () => void
}) {
  const count = group.family === 'count'
  const { members } = group
  const rows = resolveMembers(choices, members)
  const summary = groupMembers({ type: group.family, members: rows }) || 'Empty group'
  return (
    <GroupCard
      name={name}
      active={active}
      activate={activate}
      controls={
        <>
          <span className="operator">≥</span>
          {active ? (
            <Minimum
              label={(count ? 'Count' : 'Weight') + ' minimum'}
              value={group.min || undefined}
              count={count}
              change={(n) => change({ ...group, min: n ?? 0 })}
            />
          ) : (
            <span>{group.min}</span>
          )}
          {count && <span>of {members.length}</span>}
          <button
            className="icon push"
            title={'Remove ' + name}
            aria-label={'Remove ' + name}
            onClick={remove}
          >
            <Trash2 />
          </button>
        </>
      }
    >
      {!active ? (
        <button
          className="groupSummary"
          onClick={activate}
          title={summary}
          aria-label={'Select ' + name + ' · ' + summary}
        >
          {summary}
        </button>
      ) : !members.length ? (
        <small>
          {count
            ? 'Add mods below. Leave a minimum blank for any roll.'
            : 'Add mods below. Each roll is multiplied by its weight.'}
        </small>
      ) : (
        rows.map(({ target: t, min, weight }) => {
          return (
            <div className="groupMember" key={t.family}>
              <span className="modName">
                {t.pseudo && <b>Σ </b>}
                {t.label}
                {t.fixed !== undefined && (
                  <span>
                    {' '}
                    · {t.fixed}
                    {statUnit(t)} fixed
                  </span>
                )}
              </span>
              <span className="operator">{count ? '≥' : '×'}</span>
              <Minimum
                label={t.label + (count ? ' minimum' : ' weight')}
                optional={count}
                value={count ? min : weight || undefined}
                change={(n) =>
                  change({
                    ...group,
                    members: members.map((m) =>
                      m.family !== t.family ? m : count ? { ...m, min: n } : { ...m, weight: n ?? 0 },
                    ),
                  })
                }
              />
              <button
                className="icon"
                aria-label={'Remove ' + t.label + ' from group'}
                onClick={() => change({ ...group, members: members.filter((m) => m.family !== t.family) })}
              >
                <X />
              </button>
            </div>
          )
        })
      )}
    </GroupCard>
  )
}

export function MemberOption({
  target: t,
  selected,
  toggle,
}: {
  target: Target
  selected: boolean
  toggle: () => void
}) {
  return (
    <button
      className={'modOption memberOption' + (selected ? ' chosen' : '')}
      data-family={t.family}
      aria-label={t.label}
      aria-pressed={selected}
      onClick={toggle}
    >
      {selected ? <Check /> : <Plus />}
      <span className="modName">{t.label}</span>
      <span className="modRange">
        {t.fixed !== undefined ? t.fixed + statUnit(t) + ' fixed' : t.min + '–' + t.max + statUnit(t)}
      </span>
    </button>
  )
}
