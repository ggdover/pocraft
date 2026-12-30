import { useMemo, useState } from 'react'
import { ChevronRight, Gem, Search } from 'lucide-react'
import { currencyArt } from './art'
import { labels } from './currencies'
import { type PriceMap, quote } from './engine'
import type { Item } from './item'
import { moneyFor, type Unit } from './market'
import { omens, omenByCode } from './omens'
import { actionsFor, materials, catalog, type Pick } from './catalog'
import type { Special } from './special'
import type { itemRecipes } from './recipes'

type Props = {
  item: Item
  list: Special[]
  amounts: PriceMap
  unit: Unit
  onlyOmens: boolean
  recipes: ReturnType<typeof itemRecipes>
  open: (pick: Pick) => void
}

export function Library({ item, list, amounts, unit, onlyOmens, recipes, open }: Props) {
  const links = useMemo(() => actionsFor(item, list, recipes), [item, list, recipes])
  const [query, search] = useState('')
  const [group, filter] = useState('')
  const [available, toggle] = useState(false)
  const money = moneyFor(amounts, unit)
  const options = onlyOmens ? catalog.filter((row) => omenByCode.has(row.code)) : materials
  const groups = [...new Set(options.map((o) => o.group))]
  const matches = options
    .filter((row) => {
      if ((group && row.group !== group) || (available && !links.has(row.code))) return false
      const text = [
        row.group,
        labels[row.code],
        row.effect,
        omenByCode.get(row.code)?.trigger,
        ...(links.get(row.code) ?? []).map((l) => l.name),
      ]
        .join(' ')
        .toLowerCase()
      return query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((term) => text.includes(term))
    })
    .sort((a, b) => Number(links.has(b.code)) - Number(links.has(a.code)))
  const total = options.filter((o) => links.has(o.code)).length
  return (
    <section className="materialLibrary">
      <div className="row libraryHead">
        <span>
          {item.rarity} {item.base} · Level {item.level || '—'}
        </span>
        <span className="push">
          {total} usable · {options.length} total
        </span>
      </div>
      <div className="libraryFilters row">
        <label className="row">
          <Search size={16} />
          <input
            aria-label={onlyOmens ? 'Find Omen' : 'Find material'}
            type="search"
            autoFocus
            placeholder={onlyOmens ? 'Name, effect or currency' : 'Name or crafting method'}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Material group" value={group} onChange={(e) => filter(e.target.value)}>
          <option value="">All groups</option>
          {groups.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={available} onChange={(e) => toggle(e.target.checked)} />
          Usable only
        </label>
      </div>
      {onlyOmens && (
        <p className="note">
          Select a craft to activate its Omen. Add compatible Omens before using the currency. Utility Omens
          and Expedition Sagas have separate triggers.
        </p>
      )}
      {onlyOmens &&
        item.rarity !== 'Rare' &&
        list.some((a) => a.kind === 'Regal Orb' || a.kind === 'Transmutation') && (
          <div className="row upgradeHint">
            Most crafting Omens need a rare item.
            <button
              className="text push"
              onClick={() => open({ craft: item.rarity === 'Magic' ? 'Regal Orb' : 'Transmutation' })}
            >
              Start an upgrade <ChevronRight size={14} />
            </button>
          </div>
        )}
      <div className="libraryList" key={[group, query, available].join('/')}>
        {matches.length === 0 && <p>No matches. Check the group or clear the search.</p>}
        {matches.map((row) => {
          const { code } = row
          const options = links.get(code)
          const art = currencyArt(code)
          const info = omenByCode.get(code)
          return (
            <article key={code} className={'libraryRow' + (options ? ' available' : '')}>
              {art ? <img alt="" src={art} width={36} height={36} /> : <Gem className="goldText" size={26} />}
              <div>
                <div className="row">
                  <strong>{labels[code]}</strong>
                  <span className="push">{money(quote(amounts[code]))}</span>
                </div>
                <small>
                  {row.group}
                  {info ? ' · ' + info.trigger : ''}
                </small>
                {row.effect && <div className="effect">{row.effect}</div>}
                {options ? (
                  <div className="row linkList">
                    {options.map((l) => (
                      <button
                        className="text"
                        key={l.name}
                        aria-label={'Use ' + labels[code] + ' with ' + l.name}
                        onClick={() => open(l.pick)}
                      >
                        {l.name} <ChevronRight size={14} />
                      </button>
                    ))}
                  </div>
                ) : (
                  !row.utility && <small className="need">{row.need}</small>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

export function LibraryLinks({ open }: { open: (method: string) => void }) {
  return (
    <div className="row libraryLinks">
      <button onClick={() => open('omens')} aria-label="Browse all Omens">
        <img alt="" width={24} height={24} src={currencyArt('OmenOnChaosLowestLevelMod')} />
        Omens <span>{omens.length}</span>
      </button>
      <button onClick={() => open('materials')}>
        All materials <span>{materials.length}</span>
      </button>
      <button className="text" onClick={() => open('recipes')}>
        Recipes
      </button>
    </div>
  )
}
