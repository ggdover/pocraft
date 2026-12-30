import { useMemo, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Dialog, PriceInput, pct } from './controls'
import { ItemDetails, Material } from './inventory'
import { moneyFor, rate, type Unit } from './market'
import { quote, type Method, type PriceMap } from './engine'
import type { Item } from './item'
import {
  accepts,
  missingWeights,
  divineRolls,
  sanctifiedRolls,
  outcomeOdds,
  previewSpecial,
  removals,
  rollChance,
  specialCrafts,
  specialResults,
  secondExalt,
  type Special,
} from './special'
import { expectedCost, labels, material, specialCost } from './currencies'
import { materials, type Pick } from './catalog'
import {
  omens,
  catalysts,
  catalystMatches,
  catalysing,
  supplies,
  greater,
  echoes,
  ancients,
  putrefaction,
  protection,
  sanctify,
  lordPrefix,
  omenByCode,
  compatible,
} from './omens'
import { Library } from './Library'
import { Compare } from './Compare'
import { estimateStep, priorCrafts, type Completed } from './sequence'
import { ingredients, itemRecipes, liquids, otherCrafts, waystoneOmens } from './recipes'
import { amount } from './CostPanel'

type Props = {
  item: Item
  amounts: PriceMap
  unit: Unit
  close: () => void
  startCost: number | null
  attempts?: number | null
  approximate?: boolean
  estimate?: (value: boolean) => void
  pick?: Pick
  exchangeLabel: string
  trade: (item: Item) => void
  fromResult: boolean
  initial?: string
  goal?: { family: string; min: number }
  manual?: PriceMap
  setManual?: (next: PriceMap) => void
}

export function SpecialDialog(props: Props) {
  const { close } = props
  const [manual, setManual] = useState<PriceMap>({})
  const [approximate, estimate] = useState(!!props.approximate)
  const [base, setBase] = useState('')
  const [history, record] = useState<Completed[]>([])
  const item = history.at(-1)?.result ?? props.item
  const list = useMemo(() => specialCrafts(item), [item])
  const recipes = useMemo(() => itemRecipes(item), [item])
  const [first, code, omen] = props.initial?.split('/') ?? []
  const [pick, setPick] = useState<Pick>({ craft: first, code, omen })
  const [tab, setTab] = useState(
    ['omens', 'materials', 'recipes', 'compare'].includes(first) ? first : list.length ? 'item' : 'materials',
  )
  const index = Math.max(
    0,
    list.findIndex((a) => a.kind === pick.craft),
  )
  const action = list[index]
  const amounts = { ...manual, ...props.amounts }
  const prior = priorCrafts(history, amounts, props.startCost ?? quote(base), props.attempts)
  const money = moneyFor(amounts, props.unit)
  const quoted = {
    ...props,
    amounts,
    approximate,
    estimate,
    manual,
    setManual,
    item,
    startCost: prior.cost,
    attempts: prior.attempts,
    fromResult: !!history.length || props.fromResult,
    pick,
  }
  const top = useRef<HTMLDivElement>(null)
  function show(next: string) {
    setTab(next)
    top.current?.closest('dialog')?.scrollTo(0, 0)
  }
  function open(p: Pick) {
    setPick(p)
    show(p.recipe ? 'recipes' : 'item')
  }
  function step(next: Completed[]) {
    record(next)
    setPick({})
    show('omens')
  }
  const priorPrice = props.startCost === null && (
    <label className="row manualQuote priorPrice">
      {props.fromResult ? 'Prior craft cost' : 'Base price'} in ex
      <input
        type="number"
        step="any"
        min={0}
        placeholder="—"
        value={base}
        onChange={(e) => setBase(e.target.value)}
      />
    </label>
  )
  return (
    <Dialog title="Special crafts" wide close={close}>
      <div className="row craftTabs" ref={top}>
        <button className="text" aria-pressed={tab === 'item'} onClick={() => show('item')}>
          Item crafts · {list.length}
        </button>
        <button className="text" aria-pressed={tab === 'compare'} onClick={() => show('compare')}>
          Compare
        </button>
        <button className="text" aria-pressed={tab === 'omens'} onClick={() => show('omens')}>
          Omens · {omens.length}
        </button>
        <button className="text" aria-pressed={tab === 'materials'} onClick={() => show('materials')}>
          All materials · {materials.length}
        </button>
        <button className="text" aria-pressed={tab === 'recipes'} onClick={() => show('recipes')}>
          Recipes &amp; other items
        </button>
      </div>
      {!!history.length && (
        <section className="chain">
          {history.map((h, i) => (
            <div className="row" key={i}>
              <span>
                {i + 1}.{' '}
                {h.materials
                  .map((m) => (m.quantity && m.quantity > 1 ? m.quantity + ' × ' : '') + m.label)
                  .join(' + ')}
                {!!h.cleanup?.length && ' · Light + Annulment on miss'}
              </span>
              <span className="push">
                {prior.lines[i].chance
                  ? (h.estimated ? 'Estimated ' : '') + pct(prior.lines[i].chance)
                  : 'Unknown'}
              </span>
              <b>{money(prior.lines[i].cost)}</b>
            </div>
          ))}
          <div className="row">
            <small>
              Cost through each step · {item.rarity} {item.base}
            </small>
            <button className="text push" onClick={() => step(history.slice(0, -1))}>
              Undo last step
            </button>
          </div>
        </section>
      )}
      {(tab === 'item' || tab === 'compare') && priorPrice}
      {tab === 'compare' ? (
        <Compare {...quoted} list={list} open={open} />
      ) : tab === 'omens' || tab === 'materials' ? (
        <Library
          key={tab}
          {...quoted}
          recipes={recipes}
          list={list}
          onlyOmens={tab === 'omens'}
          open={open}
        />
      ) : tab === 'recipes' ? (
        <Recipes {...quoted} recipes={recipes} priorPrice={priorPrice} />
      ) : !action ? (
        <p>{item.blocked || 'No compatible item crafts.'}</p>
      ) : (
        <ItemCraft
          {...quoted}
          key={index}
          action={action}
          advance={(s) => step([...history, s])}
          selector={
            <label className="field">
              Craft
              <select value={index} onChange={(e) => open({ craft: list[+e.target.value].kind })}>
                {list.map((a, i) => (
                  <option key={a.kind} value={i}>
                    {a.kind}
                  </option>
                ))}
              </select>
            </label>
          }
        />
      )}
    </Dialog>
  )
}
function ItemCraft(
  props: Props & { action: Special; selector: React.ReactNode; advance: (step: Completed) => void },
) {
  const { item, action, trade, selector, pick: initial } = props
  const [grade, select] = useState(
    Math.max(
      0,
      action.materials.findIndex((m) => m.code === initial?.code),
    ),
  )
  const [remove, replace] = useState(initial?.remove ?? 0)
  const [target, pick] = useState(initial?.target ?? 0)
  const [active, activate] = useState<string[]>(initial?.stack ?? (initial?.omen ? [initial.omen] : []))
  const [minimum, change] = useState('')
  const [better, setBetter] = useState(!!initial?.orBetter)
  const [quantity, count] = useState('1')
  const orb = action.materials[grade]
  const allowed = removals(item, action, orb.code, active)
  const removed = allowed[remove]
  const results = useMemo(
    () => specialResults(item, action, orb.code, removed, active),
    [item, action, orb, removed, active],
  )
  const added = results[target]
  const omen = active[0] ?? ''
  const divine =
    omen === sanctify ? sanctifiedRolls(item) : action.kind === 'Divine Orb' ? divineRolls(item, omen) : []
  const range = divine[target]
  const putrefy = active.includes(putrefaction)
  const double = active.includes(greater)
  const boost = active.includes(catalysing)
  const [partner, pair] = useState(-1)
  const others = double && added ? secondExalt(item, results, added) : []
  const second = others[partner]
  const [anyUnique, setGoal] = useState(true)
  const [anyCorruption, setCorrupt] = useState(false)
  const [repeat, retry] = useState(false)
  const recoverable = action.kind === 'Desecration' && !action.remove.length && !putrefy
  const cleanup =
    recoverable && repeat ? [material('OmenOnAnnulRemoveAbyssMod'), material('CurrencyRemoveMod')] : []
  const options = useMemo(() => catalysts(item), [item])
  const [type, setType] = useState(options.find((c) => c.quality)?.code ?? options[0]?.code)
  const catalyst = options.find((c) => c.code === type)!
  const [uses, setUses] = useState(catalyst?.quality ? '0' : '1')
  const [multiplier, setMultiplier] = useState('')
  const matches = useMemo(() => catalystMatches(item, catalyst?.type), [item, catalyst])
  const limit =
    action.kind === 'Catalyst' ? options.find((c) => c.code === orb.code)?.remaining : action.quantity
  const extra = boost && +uses > 0 ? { ...material(type), quantity: +uses } : undefined
  const ready =
    !boost ||
    (uses !== '' &&
      +uses + catalyst.quality > 0 &&
      Number.isSafeInteger(+uses) &&
      +uses >= 0 &&
      +uses <= catalyst.remaining)
  const valid =
    ready &&
    (!limit || (+quantity >= 1 && +quantity <= limit && Number.isSafeInteger(+quantity))) &&
    (!!added || !!action.previewOnly || putrefy || action.kind === 'Annulment')
  const consumedQuality = boost && /^Quality.*:\s*\+?[1-9]/im.test(item.raw)
  const preview =
    valid &&
    !action.previewOnly &&
    !putrefy &&
    (!double || second) &&
    action.kind !== 'Alchemy' &&
    !consumedQuality
      ? previewSpecial(item, action.kind, removed, added, second)
      : undefined
  const materials = supplies({ ...orb, quantity: +quantity }, active, extra)
  const auto = useMemo(
    () =>
      outcomeOdds(item, action, orb.code, removed, added, active, {
        bias: boost ? { matches, multiplier: +multiplier } : undefined,
        orBetter: better,
        second,
        approximate: props.approximate,
      }),
    [
      action,
      item,
      orb,
      removed,
      added,
      active,
      boost,
      matches,
      multiplier,
      better,
      props.approximate,
      second,
    ],
  )
  const probability = range
    ? rollChance(range, minimum ? +minimum : range.high)
    : (omen === ancients && anyUnique) || (putrefy && anyCorruption)
      ? 1
      : auto
  const keep = !!cleanup.length || omen === protection || (action.kind === 'Divine Orb' && omen !== sanctify)
  const allowedOmens = action.omens.filter((m) => accepts(item, action, orb.code, m.code))
  const extras = allowedOmens.filter(
    (m) => active.slice(1).includes(m.code) || accepts(item, action, orb.code, [...active, m.code]),
  )
  const money = moneyFor(props.amounts, props.unit)
  function reset() {
    replace(0)
    pair(-1)
    pick(0)
    change('')
  }
  function apply(next: string[]) {
    activate(next)
    reset()
  }
  return (
    <>
      <div className="specialGrid">
        <section>
          {selector}
          <label className="field">
            Material
            <select
              value={grade}
              onChange={(e) => {
                select(+e.target.value)
                count('1')
                apply(
                  active.filter((_, i) =>
                    accepts(item, action, action.materials[+e.target.value].code, active.slice(0, i + 1)),
                  ),
                )
              }}
            >
              {action.materials.map((m, i) => (
                <option key={m.code} value={i}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {!!allowedOmens.length && (
            <>
              <label className="field">
                Omen
                <select value={omen} onChange={(e) => apply(e.target.value ? [e.target.value] : [])}>
                  <option value="">None</option>
                  {allowedOmens.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              {!!omen && !!extras.length && (
                <fieldset className="stack">
                  <legend>Combine with</legend>
                  {extras.map((m) => (
                    <label key={m.code} className="row check">
                      <input
                        type="checkbox"
                        checked={active.includes(m.code)}
                        onChange={(e) =>
                          apply(e.target.checked ? [...active, m.code] : active.filter((c) => c !== m.code))
                        }
                      />
                      {m.label}
                      <small className="push">{money(quote(props.amounts[m.code]))}</small>
                    </label>
                  ))}
                </fieldset>
              )}
              {active.map((code) => (
                <small className="omenEffect" key={code}>
                  {omenByCode.get(code)?.effect}
                </small>
              ))}
            </>
          )}
          {putrefy && (
            <label className="check">
              <input type="checkbox" checked={anyCorruption} onChange={(e) => setCorrupt(e.target.checked)} />
              Any corrupted result qualifies
            </label>
          )}
          {omen === sanctify && (
            <small className="omenEffect">
              Estimate one current integer roll. Each factor from 78% through 122% is assumed equally likely.
              The result rounds up. All affected modifiers can change.
            </small>
          )}
          {omen === ancients && (
            <label className="field">
              Unique target
              <select
                value={anyUnique ? 'any' : 'specific'}
                onChange={(e) => setGoal(e.target.value === 'any')}
              >
                <option value="any">Any unique of this class</option>
                <option value="specific">A specific unique of this class</option>
              </select>
            </label>
          )}
          {boost && (
            <>
              <label className="field">
                Catalyst type
                <select
                  value={type}
                  onChange={(e) => {
                    setType(e.target.value)
                    setUses(options.find((c) => c.code === e.target.value)?.quality ? '0' : '1')
                    setMultiplier('')
                  }}
                >
                  {options.map((c) => (
                    <option key={c.code} value={c.code}>
                      {labels[c.code]} · {c.type}
                      {c.quality ? ' (already ' + c.quality + '%)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Additional catalysts
                <input
                  type="number"
                  min={catalyst.quality ? 0 : 1}
                  max={catalyst.remaining}
                  value={uses}
                  onChange={(e) => {
                    setUses(e.target.value)
                    setMultiplier('')
                  }}
                />
              </label>
              <label className="field">
                Estimated weight multiplier
                <input
                  type="number"
                  step="any"
                  min={1}
                  placeholder="Unknown"
                  value={multiplier}
                  onChange={(e) => setMultiplier(e.target.value)}
                />
              </label>
              <small className="omenEffect">
                {catalyst.quality}% existing quality · up to {catalyst.remaining} more applications.{' '}
                {results.filter((m) => matches.has(m.tier!)).length} matching tiers. Supply a factor above 1
                for the quality consumed or enter your own odds. The factor applies to matching tags on each
                draw.
              </small>
            </>
          )}
          {!!allowed.length && (
            <label className="field">
              {action.kind === 'Fracture'
                ? 'Desired fracture'
                : action.kind === 'Resistance Flux'
                  ? 'Resistance to convert'
                  : action.random
                    ? 'Desired removal'
                    : 'Modifier to replace'}
              <select
                value={remove}
                onChange={(e) => {
                  replace(+e.target.value)
                  pick(0)
                }}
              >
                {allowed.map((m, i) => (
                  <option key={i} value={i}>
                    {m.text}
                    {m.tier ? ' · ' + m.side + ' · Level ' + m.tier.level : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {results.length > 0 && (
            <label className="field">
              {action.kind === 'Alchemy'
                ? 'Desired tier among four rolls'
                : double
                  ? 'Desired tier on either roll'
                  : 'Preview outcome'}
              <select
                value={target}
                onChange={(e) => {
                  pick(+e.target.value)
                  pair(-1)
                }}
              >
                {results.map((m, i) => (
                  <option key={i} value={i}>
                    {m.rank ? 'T' + m.rank + ' · ' : ''}
                    {m.tier?.text || m.display}
                    {' · ' + m.side}
                    {boost && m.tier && matches.has(m.tier) ? ' · boosted' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!others.length && (
            <label className="field">
              Other modifier
              <select value={partner} onChange={(e) => pair(+e.target.value)}>
                <option value={-1}>Any legal second roll</option>
                {others.map((m, i) => (
                  <option key={i} value={i}>
                    {m.rank ? 'T' + m.rank + ' · ' : ''}
                    {m.tier?.text} · {m.side}
                  </option>
                ))}
              </select>
              {second && <small>Both roll orders count. This second tier must match exactly.</small>}
            </label>
          )}
          {!!added?.rank &&
            added.rank > 1 &&
            [
              'Chaos Orb',
              'Exalted Orb',
              'Alchemy',
              'Forgemark',
              'Transmutation',
              'Augmentation',
              'Regal Orb',
              'Desecration',
              'Reveal',
            ].includes(action.kind) && (
              <label className="check">
                <input type="checkbox" checked={better} onChange={(e) => setBetter(e.target.checked)} />
                Include better tiers of this modifier
              </label>
            )}
          {missingWeights(action, results) && (
            <label className="check">
              <input
                type="checkbox"
                checked={!!props.approximate}
                onChange={(e) => props.estimate?.(e.target.checked)}
              />
              Estimate missing weights at 1,000
            </label>
          )}
          {range && (
            <>
              <label className="field">
                Roll to improve
                <select
                  value={target}
                  onChange={(e) => {
                    pick(+e.target.value)
                    change('')
                  }}
                >
                  {divine.map((m, i) => (
                    <option value={i} key={i}>
                      {m.text} · Roll {m.position}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Minimum value
                <input
                  type="number"
                  step={range.step}
                  min={range.low}
                  max={range.high}
                  value={minimum || range.high}
                  onChange={(e) => change(e.target.value)}
                />
              </label>
            </>
          )}
          {recoverable && (
            <label className="check lightRetry">
              <input type="checkbox" checked={repeat} onChange={(e) => retry(e.target.checked)} />
              Reuse base after a miss with Light + Annulment
            </label>
          )}
          {limit !== undefined && <Uses limit={limit} value={quantity} set={count} />}
          <p className="note">
            {putrefy || omen === sanctify || omen === ancients ? '' : action.note}{' '}
            {active.some((c) => c.startsWith(lordPrefix)) && 'Only the guaranteed lord’s pool is shown.'}
          </p>
          {consumedQuality ? (
            <small>
              Existing quality affects the displayed rolls. Paste the result after consuming it to continue.
            </small>
          ) : double && !second ? (
            <small>Choose the other modifier to preview both rolls and continue crafting.</small>
          ) : preview && better && added?.rank && added.rank > 1 ? (
            <small>Turn off better tiers to carry this exact tier into the next step.</small>
          ) : null}
          {!putrefy && action.random && allowed.length > 0 && (
            <p className="note">
              Selected modifier · 1 in {allowed.length} eligible{' '}
              {allowed.length === 1 ? 'modifier' : 'modifiers'}.
            </p>
          )}
          {valid && auto !== null && (action.kind === 'Chaos Orb' || action.kind === 'Forgemark') && (
            <small>
              Model uses ordinary spawn weights after removal. Any value in the selected tier qualifies.
            </small>
          )}
        </section>
        <section>
          <div className="row specialSequence">
            {materials.map((m) => (
              <Material key={m.code} method={m} />
            ))}
          </div>
          {preview ? (
            <>
              <ItemDetails item={preview} />
              <div className="row">
                <small>Example outcome · {added?.origin || action.kind}</small>
                <button
                  className="text jump push"
                  onClick={() => trade(preview)}
                  aria-label="Trade special outcome"
                >
                  Trade <ArrowUpRight />
                </button>
              </div>
              {preview.mods.some((m) => !m.tier?.stat || m.number === undefined || m.origin) && (
                <small className="goldText">
                  Check the trade filters. Some special modifiers or properties can't be matched.
                </small>
              )}
            </>
          ) : valid ? (
            <div className="recipeName">
              {item.name}
              <small>{added?.tier?.text || action.kind}</small>
              {second && <small>{second.tier?.text}</small>}
            </div>
          ) : (
            <p>
              {!ready
                ? 'Check the catalyst quantity and existing quality.'
                : 'Choose an eligible modifier, outcome and application count.'}
            </p>
          )}
          <Cost {...props} materials={materials} cleanup={cleanup} />
        </section>
      </div>
      {valid && (
        <Scenario
          {...props}
          key={[
            grade,
            remove,
            target,
            active.join('+'),
            partner,
            quantity,
            minimum,
            boost && type,
            uses,
            multiplier,
            anyUnique,
            anyCorruption,
            better,
          ].join('/')}
          next={
            preview && !(better && added?.rank && added.rank > 1)
              ? (s) => props.advance({ ...s, result: preview })
              : undefined
          }
          cleanup={cleanup}
          estimated={
            boost || omen === sanctify || action.kind === 'Forgemark' || missingWeights(action, results)
          }
          probability={probability}
          keep={keep}
          removalChance={action.random && allowed.length ? 1 / allowed.length : 1}
          materials={materials}
        />
      )}
    </>
  )
}
function Uses({ limit, value, set }: { limit: number; value: string; set: (v: string) => void }) {
  return (
    <label className="field">
      Applications
      <input
        type="number"
        min={1}
        max={limit}
        value={value}
        onChange={(e) => set(e.target.value === '' ? '' : String(Math.min(limit, +e.target.value)))}
      />
    </label>
  )
}
type Priced = Props & { materials: Method[]; cleanup?: Method[] }
function Cost({
  materials,
  cleanup = [],
  amounts,
  unit,
  startCost,
  fromResult,
  exchangeLabel,
  manual = {},
  setManual,
}: Priced) {
  const cost = specialCost(materials, amounts)
  const money = moneyFor(amounts, unit)
  const total = startCost === null || cost === null ? null : cost + startCost
  return (
    <>
      <div className="overline ruled">
        {materials.some((m) => m.code === echoes) ? 'Cost if you reroll' : 'Cost per attempt'}
      </div>
      <div className="row quote">
        {fromResult ? 'Avg. cost of prior craft' : 'Starting item'}
        <b className="push">{money(startCost)}</b>
      </div>
      {materials.map((m) => (
        <div key={m.code} className="row quote">
          {(m.quantity ?? 1) !== 1 ? m.quantity + ' × ' : ''}
          {m.label}
          <b className="push">{money(specialCost([m], amounts))}</b>
        </div>
      ))}
      <div className="row quote goldText">
        Total<b className="push">{money(total)}</b>
      </div>
      {!!cleanup.length && (
        <>
          <div className="overline ruled">Only after a failed attempt</div>
          {cleanup.map((m) => (
            <div key={m.code} className="row quote">
              {m.label}
              <b className="push">{money(specialCost([m], amounts))}</b>
            </div>
          ))}
        </>
      )}
      <small>{exchangeLabel}</small>
      {materials
        .concat(cleanup)
        .filter((m) => quote(amounts[m.code]) === null || Object.hasOwn(manual, m.code))
        .map((m) => (
          <label key={m.code} className="row quote manualQuote">
            <small>{m.label} · ex each</small>
            <input
              aria-label={m.label + ' price in ex'}
              min="0"
              type="number"
              step="any"
              placeholder="—"
              value={manual[m.code] ?? ''}
              onChange={(e) => setManual?.({ ...manual, [m.code]: e.target.value })}
            />
          </label>
        ))}
    </>
  )
}

function Scenario({
  materials,
  cleanup,
  startCost,
  unit,
  amounts,
  attempts = 1,
  probability,
  keep = false,
  removalChance = 1,
  estimated,
  next,
}: Priced & {
  probability: number | null
  keep?: boolean
  removalChance?: number
  estimated?: boolean
  next?: (step: Omit<Completed, 'result'>) => void
}) {
  const [percent, setPercent] = useState('')
  const [sale, setSale] = useState('')
  const [saleUnit, setSaleUnit] = useState(unit)
  const factor = rate(amounts, saleUnit)
  const entered = Number(percent) / 100
  const echo = materials.some((m) => m.code === echoes)
  const step = {
    probability,
    materials,
    entered,
    keep,
    removalChance,
    cleanup,
    estimated: estimated || probability === null,
  }
  const { chance, materials: spend } = estimateStep(step, amounts)
  const cost = expectedCost(startCost, spend, chance, keep)
  const price = quote(sale)
  const money = moneyFor(amounts, unit)
  return (
    <>
      <details open={probability !== null} className="craftScenario">
        <summary>
          {probability === null
            ? 'Odds unknown · Test your own estimate'
            : (estimated ? 'Estimated success per attempt · ' : 'Success per attempt · ') + pct(probability)}
        </summary>
        {probability === null && (
          <>
            <p className="note">
              No verified odds for this outcome.{' '}
              {echo
                ? 'Enter the chance per reveal after the selected removal, if any. The second reveal is independent in this estimate. Pay for Echoes only on a first miss after reaching that reveal.'
                : removalChance < 1
                  ? 'Enter the chance of this replacement after the selected removal. The model separately charges for misses on the removal.'
                  : 'Your percentage applies to the final action on this item.'}
            </p>
            <div className="row quote">
              Your success chance
              <div className="amount">
                <input
                  aria-label="Your success chance"
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={percent}
                  onChange={(e) => setPercent(e.target.value)}
                />
                <span>%</span>
              </div>
            </div>
          </>
        )}
        {chance !== 1 && (
          <p className="note">
            {keep
              ? 'Keep the item after a miss. Only the materials are paid again.'
              : 'Each miss starts over with no resale. Earlier steps keep their average costs.'}
          </p>
        )}
        <div className="row quote">
          Finished item sale
          <PriceInput
            label="Finished item sale"
            value={sale}
            unit={saleUnit}
            onQuote={(v, u) => {
              setSale(v)
              setSaleUnit(u)
            }}
          />
        </div>
        {chance > 0 && chance <= 1 ? (
          <div className="summary">
            <div>
              Average attempts <b>{amount(1 / chance)}</b>
            </div>
            {probability === null && (
              <div>
                Estimated chance per attempt <b>{pct(chance)}</b>
              </div>
            )}
            <div>
              Average materials per attempt <b>{money(spend)}</b>
            </div>
            {echo && (
              <div>
                Echoes per success <b>{amount((removalChance * (1 - entered)) / chance)}</b>
              </div>
            )}
            {!!cleanup?.length && (
              <div>
                Light + Annulment uses per success <b>{amount(1 / chance - 1)}</b>
              </div>
            )}
            <div>
              Materials per success <b>{money(spend === null ? null : spend / chance)}</b>
            </div>
            <div>
              Starting items per success{' '}
              <b>{money(startCost === null ? null : keep ? startCost : startCost / chance)}</b>
            </div>
            <div>
              Average fresh bases{' '}
              <b>{attempts === null ? '—' : amount(keep ? attempts : attempts / chance)}</b>
            </div>
            <div>
              Average cost <b>{money(cost)}</b>
            </div>
            <div>
              Estimated total profit{' '}
              <b>{money(cost === null || price === null || !factor ? null : price * factor - cost)}</b>
            </div>
          </div>
        ) : (
          <small>Enter a percentage above 0 and up to 100.</small>
        )}
      </details>
      {next && (
        <div className="row continueCraft">
          <small>
            {chance
              ? 'Use the selected outcome and carry forward its average cost.'
              : 'Enter odds to carry forward the cost, or continue with unknown cost.'}
          </small>
          <button onClick={() => next(step)}>Continue crafting</button>
        </div>
      )}
    </>
  )
}

type RecipeProps = Props & { recipes: ReturnType<typeof itemRecipes>; priorPrice: React.ReactNode }
function Recipes(props: RecipeProps) {
  const all = { ...props.recipes, ...otherCrafts, 'Waystone instilling': [] }
  const keys = Object.keys(all)
  const [group, pick] = useState(props.pick?.recipe ?? keys[0])
  return (
    <>
      <label className="field">
        Recipe type
        <select value={group} onChange={(e) => pick(e.target.value)}>
          {keys.map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </label>
      <RecipePicker {...props} key={group} group={group} />
    </>
  )
}
function RecipePicker(props: RecipeProps & { group: string }) {
  const { recipes, group, unit, amounts } = props
  const [index, select] = useState(props.pick?.recipe === group ? (props.pick.index ?? 0) : 0)
  const [filter, search] = useState('')
  const [uses, count] = useState('1')
  const [price, setPrice] = useState('')
  const [currency, denominate] = useState(unit)
  const [boosters, arm] = useState<string[]>([])
  const [parts, choose] = useState([props.pick?.liquid ?? liquids[0], '', ''])
  const custom = group === 'Waystone instilling'
  const list = (recipes[group] ?? otherCrafts[group] ?? []).filter((r) =>
    r.name.toLowerCase().includes(filter.toLowerCase()),
  )
  const row = custom
    ? {
        name: 'Instil a Waystone',
        note: 'Apply up to three Liquid Emotions. Repeated inputs are charged separately.',
        independent: true,
        certain: true,
        quantity: undefined,
        allInputs: false,
        output: undefined,
        materials: ingredients(parts.filter(Boolean)),
      }
    : list[index]
  const inputs = row?.materials.map((m) => (row.quantity ? { ...m, quantity: +uses } : m)) ?? []
  const optional = group === 'Waystones' ? waystoneOmens[inputs[0]?.code] : undefined
  const materials = optional && boosters.length ? supplies(inputs[0], boosters) : inputs
  const factor = rate(amounts, currency)
  const startCost = row?.allInputs
    ? 0
    : row?.independent
      ? quote(price) === null || !factor
        ? null
        : +price * factor
      : props.startCost
  const priced = {
    ...props,
    startCost,
    materials,
    fromResult: !row?.independent && props.fromResult,
    attempts: row?.independent ? 1 : props.attempts,
  }
  return (
    <>
      {row && !row.independent && props.priorPrice}
      <div className="specialGrid recipeGrid">
        <section>
          {custom ? (
            parts.map((code, i) => (
              <label className="field" key={i}>
                Liquid {i + 1}
                <select
                  value={code}
                  onChange={(e) => choose(parts.map((c, j) => (i === j ? e.target.value : c)))}
                >
                  {i > 0 && <option value="">None</option>}
                  {liquids.map((c) => (
                    <option key={c} value={c}>
                      {labels[c]}
                    </option>
                  ))}
                </select>
              </label>
            ))
          ) : (
            <>
              <label className="field">
                Find recipe
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => {
                    search(e.target.value)
                    arm([])
                    count('1')
                    select(0)
                  }}
                />
              </label>
              <label className="field">
                Recipe
                <select
                  value={index}
                  onChange={(e) => {
                    select(+e.target.value)
                    arm([])
                    count('1')
                  }}
                >
                  {list.map((r, i) => (
                    <option value={i} key={i}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {optional && (
            <fieldset className="stack">
              <legend>Waystone Omens</legend>
              {optional.map((m) => (
                <label key={m.code} className="row check">
                  <input
                    type="checkbox"
                    checked={boosters.includes(m.code)}
                    disabled={!boosters.includes(m.code) && !compatible(optional, [...boosters, m.code])}
                    onChange={(e) =>
                      arm(e.target.checked ? [...boosters, m.code] : boosters.filter((c) => c !== m.code))
                    }
                  />
                  {m.label}
                </label>
              ))}
              <small>
                Cost scenario only. Check the Waystone’s slots and Omen compatibility in game. Enter the
                chance after applying these effects.
              </small>
            </fieldset>
          )}
          {row?.output && (
            <div className="row quote">
              Output exchange value <b>{moneyFor(amounts, unit)(quote(amounts[row.output]))}</b>
            </div>
          )}
          {row?.quantity && <Uses limit={row.quantity} value={uses} set={count} />}
          <p className="note">{row?.note ?? 'No matching recipes.'}</p>
          {row?.independent && !row.allInputs && (
            <div className="row quote">
              Starting item{' '}
              <PriceInput
                label="Recipe base cost"
                unit={currency}
                value={price}
                onQuote={(v, u) => {
                  setPrice(v)
                  denominate(u)
                }}
              />
            </div>
          )}
        </section>
        {row && (
          <section>
            <div className="row specialSequence">
              {materials.map((m) => (
                <Material method={m} key={m.code} />
              ))}
            </div>
            <Cost {...priced} />
          </section>
        )}
      </div>
      {row && (
        <Scenario
          {...priced}
          key={row.name + index + parts.join('/') + boosters.join('/') + uses}
          probability={row.certain ? 1 : null}
        />
      )}
    </>
  )
}
