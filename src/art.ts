import exchangeArt from './data/exchangeArt.json'
import catalog from './data/art.json'
import type { Item } from './item'

// Only trusted catalog entries become local URLs. Pasted names never form paths.
function lookup(table: Record<string, string>, key: string) {
  return Object.hasOwn(table, key) ? './poe2/' + table[key] + '.webp' : undefined
}

export function itemArt(item: Pick<Item, 'rarity' | 'name' | 'base'>) {
  return item.rarity === 'Unique' ? lookup(catalog.uniques, item.name) : lookup(catalog.bases, item.base)
}

export function currencyArt(code: string) {
  return lookup(catalog.currencies, code) ?? lookup(exchangeArt, code)
}
