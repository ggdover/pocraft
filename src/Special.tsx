import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Dialog, Amount } from './controls'
import { ItemDetails, Material } from './inventory'
import { currencyAmount, rate, type Unit } from './market'
import { quote, type PriceMap } from './engine'
import type { Item } from './item'
import { previewSpecial, specialCost, specialCrafts, specialResults } from './special'
import { amount } from './CostPanel'

type Props = {
  item: Item
  amounts: PriceMap
  unit: Unit
  close: () => void
  startCost: number | null
  attempts?: number
  exchangeLabel: string
  fromResult: boolean
}
export function SpecialDialog({
  item,
  amounts,
  unit,
  close,
  startCost,
  attempts = 1,
  exchangeLabel,
  fromResult,
}: Props) {
  const list = specialCrafts(item)
  const [index, choose] = useState(0)
  const [grade, select] = useState(0)
  const [remove, replace] = useState(0)
  const [target, pick] = useState(0)
  const [omen, activate] = useState('')
  const action = list[index]
  if (!action)
    return (
      <Dialog title="Special crafts" close={close}>
        <p>{item.blocked || 'This item has no compatible special crafts.'}</p>
      </Dialog>
    )
  const orb = action.materials[grade]
  const removed = action.remove[remove]
  const results = specialResults(item, action, orb.code, removed, omen)
  const added = results[target]
  const valid = !!added || action.kind === 'Annulment'
  const extra = action.omens.find((m) => m.code === omen)
  const materials = extra ? (omen === 'OmenOnAbyssRerollOptions' ? [orb, extra] : [extra, orb]) : [orb]
  const cost = specialCost(materials, amounts)
  const total = startCost === null || cost === null ? null : cost + startCost
  const factor = rate(amounts, unit)
  const money = (n: number | null) => (n === null || !factor ? '—' : currencyAmount(n / factor, unit))
  const randomRemoval = action.kind === 'Chaos Orb' || action.kind === 'Annulment'
  return (
    <Dialog title="Special crafts" wide close={close}>
      <div className="specialGrid">
        <section>
          <label className="field">
            Craft
            <select
              value={index}
              onChange={(e) => {
                choose(+e.target.value)
                select(0)
                replace(0)
                pick(0)
                activate('')
              }}
            >
              {list.map((a, i) => (
                <option key={a.kind} value={i}>
                  {a.kind}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Material
            <select
              value={grade}
              onChange={(e) => {
                select(+e.target.value)
                pick(0)
              }}
            >
              {action.materials.map((m, i) => (
                <option key={m.code} value={i}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {action.omens.length > 0 && (
            <label className="field">
              Omen
              <select
                value={omen}
                onChange={(e) => {
                  activate(e.target.value)
                  pick(0)
                }}
              >
                <option value="">None</option>
                {action.omens.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {action.remove.length > 0 && (
            <label className="field">
              {randomRemoval ? 'Desired removal' : 'Modifier to replace'}
              <select
                value={remove}
                onChange={(e) => {
                  replace(+e.target.value)
                  pick(0)
                }}
              >
                {action.remove.map((m, i) => (
                  <option key={i} value={i}>
                    {m.text}
                  </option>
                ))}
              </select>
            </label>
          )}
          {results.length > 0 && (
            <label className="field">
              Preview outcome
              <select value={target} onChange={(e) => pick(+e.target.value)}>
                {results.map((m, i) => (
                  <option key={i} value={i}>
                    {m.rank ? 'T' + m.rank + ' · ' : ''}
                    {m.tier?.text || m.display}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="note">
            {action.note}{' '}
            {omen === 'OmenOnAbyssRerollOptions' &&
              'Use Abyssal Echoes at reveal to reroll the choices once.'}
          </p>
          {item.rarity !== 'Rare' && (
            <small>
              For Desecration or Chaos, start with a rare item or open Special crafts on a rare result.
            </small>
          )}
        </section>
        <section>
          <div className="row specialSequence">
            {materials.map((m, i) => (
              <span key={m.code} className="row">
                {i > 0 && <ArrowRight />}
                <Material method={m} />
              </span>
            ))}
          </div>
          {valid ? (
            <>
              <ItemDetails item={previewSpecial(item, action.kind, removed, added)} />
              <small>Example outcome · {added?.origin || action.kind}</small>
            </>
          ) : (
            <p>No compatible outcomes at this level. Choose a different modifier or material.</p>
          )}
          <div className="overline ruled">Cost per attempt</div>
          <div className="row quote">
            {fromResult ? 'Avg. cost of prior craft' : 'Starting item'}
            <b className="push">{money(startCost)}</b>
          </div>
          {materials.map((m) => (
            <div key={m.code} className="row quote">
              {m.label}
              <b className="push">{money(quote(amounts[m.code]))}</b>
            </div>
          ))}
          <div className="row quote goldText">
            Total<b className="push">{money(total)}</b>
          </div>
          <small>{exchangeLabel}</small>
        </section>
      </div>
      {valid && (
        <Scenario
          key={[index, grade, remove, target, omen].join('/')}
          total={total}
          money={money}
          attempts={attempts}
          unit={unit}
          factor={factor}
        />
      )}
    </Dialog>
  )
}

function Scenario({
  total,
  money,
  attempts,
  unit,
  factor,
}: {
  total: number | null
  money: (n: number | null) => string
  attempts: number
  unit: Unit
  factor: number | null
}) {
  const [percent, setPercent] = useState('')
  const [sale, setSale] = useState('')
  const chance = Number(percent) / 100
  const cost = total !== null && chance > 0 && chance <= 1 ? total / chance : null
  const price = quote(sale)
  return (
    <details>
      <summary>Odds unknown · Test your own estimate</summary>
      <p className="note">
        No verified odds for this outcome. Your percentage applies to this final action on the displayed item.
        Each miss starts over with no resale. Earlier steps keep their average costs.
      </p>
      <div className="row quote">
        Your success chance{' '}
        <Amount label="Your success chance" unit="%" value={percent} update={setPercent} />
      </div>
      <div className="row quote">
        Finished item sale <Amount label="Finished item sale" unit={unit} value={sale} update={setSale} />
      </div>
      {chance > 0 && chance <= 1 ? (
        <div className="summary">
          <div>
            Average fresh bases <b>{amount(attempts / chance)}</b>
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
  )
}
