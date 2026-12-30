import { useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { type Pick } from './catalog'
import { compareMethods, pricedMethods } from './comparison'
import { pct } from './controls'
import { type PriceMap } from './engine'
import { bounds, rankOf, type Item } from './item'
import { moneyFor, type Unit } from './market'
import type { Special } from './special'
import { Material } from './inventory'

type Props = {
  item: Item
  list: Special[]
  open: (pick: Pick) => void
  amounts: PriceMap
  startCost: number | null
  unit: Unit
  approximate?: boolean
  estimate?: (value: boolean) => void
  goal?: { family: string; min: number }
}
export function Compare({ item, list, open, amounts, startCost, unit, goal, approximate, estimate }: Props) {
  const pool = useMemo(() => item.pool.filter((t) => t.level <= item.level), [item])
  const [index, select] = useState(
    Math.max(
      0,
      pool.findIndex((t) => t.family === goal?.family && bounds(t.text)?.low === goal.min),
    ),
  )
  const [better, setBetter] = useState(true)
  const [onlyOmens, toggle] = useState(false)
  const [loss, setLoss] = useState('all')
  const tier = pool[index]
  const rank = tier && rankOf(tier, item.pool)
  const rows = useMemo(
    () => (tier ? compareMethods(item, list, tier, better, approximate) : []),
    [item, list, tier, better, approximate],
  )
  const options = pricedMethods(rows, amounts, startCost).filter(
    (row) =>
      (!onlyOmens || row.pick.stack?.length) &&
      (loss === 'all' || (loss === 'keep' ? !row.loss : !!row.loss)),
  )
  const money = moneyFor(amounts, unit)
  return (
    <section className="comparison">
      <div className="row compareFilters">
        <label className="field">
          Desired tier
          <select value={index} onChange={(e) => select(+e.target.value)}>
            {pool.map((t, i) => {
              const r = rankOf(t, item.pool)
              return (
                <option key={i} value={i}>
                  {t.side} · {r ? 'T' + r + ' · ' : ''}
                  {t.text}
                </option>
              )
            })}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={!!rank && better}
            disabled={!rank}
            onChange={(e) => setBetter(e.target.checked)}
          />
          Or better
        </label>
      </div>
      <div className="row compareFilters">
        <select aria-label="Existing modifiers" value={loss} onChange={(e) => setLoss(e.target.value)}>
          <option value="all">All compatible methods</option>
          <option value="keep">Keep existing modifiers</option>
          <option value="replace">Replace modifiers</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={onlyOmens} onChange={(e) => toggle(e.target.checked)} />
          With Omens only
        </label>
      </div>
      {rows.some((r) => r.missing) && (
        <label className="check">
          <input type="checkbox" checked={!!approximate} onChange={(e) => estimate?.(e.target.checked)} />
          Estimate missing weights at 1,000
        </label>
      )}
      <p className="note">
        Compare one application for this tier on {item.base}. Each replacement requires losing the named
        modifier. Open a row to enter missing prices or estimate unverified odds.
      </p>
      <div className="comparisonRow overline">
        <span>{options.length} methods</span>
        <span>Chance</span>
        <span>Materials</span>
        <span>Avg. total</span>
      </div>
      <div className="comparisonList" key={[index, better, onlyOmens, loss].join('/')}>
        {!options.length && <p>No matching method. Check the filters, selected tier and available slots.</p>}
        {options.map((r, i) => (
          <button className="comparisonRow" key={i} onClick={() => open(r.pick)}>
            <div>
              <div className="row">
                {r.materials.map((m) => (
                  <Material key={m.code} method={m} size={27} />
                ))}
                <span>{r.materials.map((m) => m.label.replace('Omen of ', '')).join(' + ')}</span>
              </div>
              {r.loss && <small>{r.loss}</small>}
            </div>
            <span>
              {r.probability === null ? '—' : pct(r.probability)}
              {r.probability !== null && (r.missing || r.pick.craft === 'Forgemark') && (
                <small className="estimateLabel">Estimated</small>
              )}
            </span>
            <span>{money(r.cost)}</span>
            <span>{money(r.average)}</span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <small>Materials per attempt · Average total includes the base and repeats through one success.</small>
    </section>
  )
}
