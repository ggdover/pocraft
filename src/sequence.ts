import type { Item } from './item'
import type { Method, PriceMap } from './engine'
import { expectedCost, specialCost } from './currencies'
import { echoes, revealCost } from './omens'

export type CraftStep = {
  materials: Method[]
  keep: boolean
  probability: number | null
  estimated?: boolean
  entered: number
  removalChance: number
  cleanup?: Method[]
}
export type Completed = CraftStep & { result: Item }

export function estimateStep(step: CraftStep, amounts: PriceMap) {
  const { probability, entered, removalChance, materials } = step
  const estimate = materials.some((m) => m.code === echoes)
    ? revealCost(entered, removalChance, materials, amounts)
    : {
        chance: probability ?? (entered > 0 && entered <= 1 ? entered * removalChance : 0),
        materials: specialCost(materials, amounts),
      }
  if (!step.cleanup?.length || estimate.chance === 1) return estimate
  const clear = specialCost(step.cleanup, amounts)
  return {
    chance: estimate.chance,
    materials:
      estimate.materials === null || clear === null
        ? null
        : estimate.materials + (1 - estimate.chance) * clear,
  }
}

// Recompute the whole chain when prices change. A step that destroys its
// input on a miss also repeats every step needed to create that input.
export function priorCrafts(
  steps: CraftStep[],
  amounts: PriceMap,
  base: number | null,
  initial: number | null = 1,
) {
  let cost = base,
    attempts = initial
  const lines = steps.map((step) => {
    const { chance, materials } = estimateStep(step, amounts)
    cost = expectedCost(cost, materials, chance, step.keep)
    if (!step.keep) attempts = attempts !== null && chance > 0 ? attempts / chance : null
    return { cost, chance }
  })
  return { lines, cost, attempts }
}
