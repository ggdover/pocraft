import { graph, page, report, type Paths, type Summary } from './pathSearch'
import { pageSize, prepareJob, type Pricing, type SearchRequest, type SearchResponse } from './searchJob'

// The calculation stays in an offline worker. Time slices let a different
// base, quote, page request or pause interrupt a long comparison.
let data: ReturnType<typeof prepareJob>, model: ReturnType<typeof graph>
const variations = new Map<string, ReturnType<typeof graph>>()
let pricing: Pricing,
  version = 0,
  index = 0,
  paused = false,
  scheduled = false
let requested = '',
  offset = 0,
  last = '',
  shown: Paths | undefined
let task: ReturnType<typeof model.explore> | undefined, browsing: typeof task
let expanded = 0
// An equipment quote affects the rank of only that starting variant.
const finished = new Map<string, Summary>()
function send(m: SearchResponse) {
  postMessage(m)
}
function failure(e: unknown) {
  send({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
}
function schedule() {
  if (!scheduled && !paused && pricing) {
    scheduled = true
    setTimeout(() => {
      scheduled = false
      try {
        tick()
      } catch (e) {
        failure(e)
      }
    }, 0)
  }
}
function tick() {
  if (paused) return
  const until = performance.now() + 85
  while (performance.now() < until) {
    const current = data.starts[index]
    if (requested) {
      const start = data.starts.find((s) => s.key === requested)!
      const cost = pricing.bases[requested]
      if (!shown || last !== requested) {
        browsing ??= (variations.get(start.key) ?? model).explore(
          start.item,
          cost,
          pricing.prices,
          pricing.order,
          true,
        )
        const n = browsing.next()
        if (!n.done) continue
        last = requested
        shown = n.value
        browsing = undefined
      }
      send({ kind: 'results', key: requested, version, offset, rows: page(shown, cost, offset, pageSize) })
      requested = ''
      continue
    }
    if (!current) return
    const key = current.key,
      base = pricing.bases[key]
    const completed = finished.get(key)
    if (completed) {
      send({ kind: 'update', version, index, summary: completed, expanded, positions: 0, done: true })
      index++
      continue
    }
    task ??= (variations.get(key) ?? model).explore(
      current.item,
      base,
      pricing.prices,
      pricing.order,
      !data.starts[1],
    )
    const step = task.next()
    if (!step.done) expanded = step.value.expanded
    if (!step.done && performance.now() < until) continue
    const paths = step.done ? step.value : step.value.paths
    const summary = {
      key,
      count: String(paths.count),
      best: report(paths, base),
      depth: step.done ? 0 : step.value.depth,
    }
    send({
      kind: 'update',
      version,
      index,
      summary,
      expanded,
      positions: step.done ? 0 : step.value.positions,
      done: !!step.done,
    })
    if (step.done) {
      if (data.starts[1]) finished.set(key, summary)
      if (!data.starts[1]) {
        shown = paths
        last = key
        send({ kind: 'results', version, key, offset: 0, rows: page(paths, base, 0, pageSize) })
      }
      task = undefined
      index++
    }
  }
  schedule()
}
self.onmessage = (event: MessageEvent<SearchRequest>) => {
  try {
    const req = event.data
    switch (req.kind) {
      case 'start':
        data = prepareJob(req.job)
        model = graph(data.goal, req.job.config)
        for (const [key, goal] of data.variations) variations.set(key, graph(goal, req.job.config))
        return
      case 'price':
        if (
          !pricing ||
          pricing.order !== req.pricing.order ||
          JSON.stringify(pricing.prices) !== JSON.stringify(req.pricing.prices)
        )
          finished.clear()
        else
          for (const key of finished.keys())
            if (pricing.bases[key] !== req.pricing.bases[key]) finished.delete(key)
        pricing = req.pricing
        version = req.version
        index = 0
        shown = task = browsing = undefined
        last = requested = ''
        break
      case 'pause':
        paused = req.paused
        break
      case 'browse':
        if (requested !== req.key) browsing = undefined
        requested = req.key
        offset = req.offset
        break
    }
    schedule()
  } catch (e) {
    failure(e)
  }
}
