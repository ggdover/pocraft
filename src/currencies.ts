import names from './data/exchangeNames.json'
import { quote, type Method, type PriceMap } from './engine'
// These inputs are priced manually. They have no currency exchange pair.
export const growth = {
  Lavish: 'currency',
  Ornate: 'an amulet',
  Banded: 'a belt',
  Signet: 'a ring',
  Revelatory: 'a Breachstone',
}
export const labels: Record<string, string> = {
  ...names,
  ...Object.fromEntries(Object.keys(growth).map((k) => ['Wombgift/' + k, k + ' Wombgift'])),
}
export function material(code: string): Method {
  if (!Object.hasOwn(labels, code)) throw Error('Missing currency ' + code)
  return { code, label: labels[code], floor: 0, result: 'Rare' }
}
export function specialCost(materials: Method[], amounts: PriceMap) {
  let cost = 0
  for (const m of materials) {
    const value = quote(amounts[m.code])
    const count = m.quantity ?? 1
    if (value === null || !Number.isSafeInteger(count) || count < 1) return null
    cost += value * count
  }
  return cost
}

export function expectedCost(
  start: number | null,
  materials: number | null,
  chance: number | null,
  keep = false,
) {
  if (start === null || materials === null || !chance || chance <= 0 || chance > 1) return null
  return keep ? start + materials / chance : (start + materials) / chance
}

// A player can pay for a second reveal after seeing the first. The estimate
// assumes both sets of options have the same independent chance to qualify.
export function revealEstimate(single: number, bone: number | null, echo: number | null) {
  const valid = single > 0 && single <= 1
  const retry = 1 - single
  return {
    chance: valid ? single + retry * single : 0,
    materials: !valid || bone === null || (retry > 0 && echo === null) ? null : bone + retry * (echo ?? 0),
  }
}
