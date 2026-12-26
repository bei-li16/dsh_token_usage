// One bounded-memory pass over ordered pages. Retain block sizes for pruning,
// never message contents or the full event stream.
import { estimateTokens, decodeRateOf, usageOf } from '../contract.js'
import { RequestFold, streamUsage } from '../collector/fold.js'

export const COMPOSITION_BUCKETS = ['systemPrompt', 'user', 'skill', 'toolResult', 'toolDef', 'injected', 'assistant', 'output']
/** 当前上下文的 7 桶（output 从不占用窗口）。 */
export const CONTEXT_BUCKETS = COMPOSITION_BUCKETS.filter((key) => key !== 'output')

/** JSON 值的近似 token：只数字符串与叶子标量，跳过 provider 记账签名。 */
function valueTokens(value) {
  if (typeof value === 'string') return estimateTokens(value)
  if (typeof value === 'number' || typeof value === 'boolean') return 1
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + valueTokens(item), 0)
  if (value !== null && typeof value === 'object') {
    let sum = 0
    for (const [key, item] of Object.entries(value)) {
      // replay/thinking 签名是 provider 记账不回传的内容，计它只会虚高。
      if (key === 'replayState' || key === 'thinkingSignature' || key === 'textSignature') continue
      sum += valueTokens(item)
    }
    return sum
  }
  return 0
}

/** 一条回放消息的近似 token（内容 + 每消息 4 token 框架费）。 */
export function messageTokens(message) {
  const content = message?.content
  const blocks = Array.isArray(content) ? content : content === undefined ? [] : [content]
  let sum = 4
  for (const block of blocks) {
    const kind = block?.type
    if (kind === 'image' || kind === 'image-url') { sum += 1100; continue }
    // 文本块的 type 判别符是聊天框架而非内容：把 "text" 字面量计进去会给
    // 每个块加一个幻影 token。
    if (kind === 'text' && typeof block?.text === 'string') {
      sum += valueTokens(block.text)
      continue
    }
    sum += valueTokens(block)
  }
  return sum
}

/** 一个工具定义的近似 token：名字 + 描述 + JSON schema + 每节点框架费。 */
export function toolTokens(tool) {
  const name = typeof tool?.name === 'string' ? tool.name : ''
  if (name === '') return 0
  return estimateTokens(name) + valueTokens(tool?.description)
    + estimateTokens(JSON.stringify(tool?.parameters ?? {})) + 8
}

function blockBucketOf(type, data) {
  switch (type) {
    case 'system/message': {
      const kind = String(data?.message?.source?.kind ?? data?.source?.kind ?? 'system-prompt')
      return kind === 'system-prompt' ? 'systemPrompt' : 'injected'
    }
    case 'developer/message':
      return 'injected'
    case 'user/message': {
      const kind = String(data?.source?.kind ?? data?.message?.source?.kind ?? 'user')
      if (kind === 'user') return 'user'
      if (kind === 'skill-catalog') return 'skill'
      return 'injected'
    }
    case 'assistant/message':
      return 'assistant'
    case 'tool/result':
      return 'toolResult'
    default:
      return null
  }
}

const emptyTotals = () => ({
  tokens: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
})

function rows(keys, sizes) {
  return keys.map((key) => ({ key, tokens: sizes[key] ?? 0 }))
}

function addTotals(destination, source) {
  for (const key of Object.keys(destination)) destination[key] += source[key] ?? 0
}

// Ordered host logs need no copy. Legacy inspect() and public array helpers
// may receive unsorted events; preserve the caller's array in that case.
function ordered(events) {
  if (!Array.isArray(events)) return []
  const sequence = (event) => event?.seq ?? 0
  for (let i = 1; i < events.length; i++) {
    if (sequence(events[i]) < sequence(events[i - 1])) {
      return [...events].sort((a, b) => sequence(a) - sequence(b))
    }
  }
  return events
}

function createRates() {
  const fold = new RequestFold({ sessionId: 'session-view-rates' })
  let firstSum = 0
  let firstCount = 0
  let outputSum = 0
  let decodeSum = 0
  return {
    push(event) { fold.fold(event, false) },
    drain() {
      const batch = fold.flush({ dropRunning: true, drain: true })
      for (const fact of batch.requests) {
        if (fact.status !== 'completed') continue
        if (fact.firstTokenMs !== null) {
          firstSum += fact.firstTokenMs
          firstCount++
        }
        if (fact.decodeMs > 0 && fact.outputTokens > 0) {
          outputSum += fact.outputTokens
          decodeSum += fact.decodeMs
        }
      }
    },
    result() {
      return {
        avgFirstTokenMs: firstCount ? Math.round(firstSum / firstCount) : null,
        tokensPerSecond: decodeRateOf(outputSum, decodeSum),
      }
    },
  }
}

/** Estimates belong only to the coloured buckets. All billed counts use the
 * same provider normalization as the ledger, including paid failed attempts. */
export function createSessionAccumulator(withRates = false) {
  const rates = withRates ? createRates() : null
  const live = new Map()
  const current = Object.create(null)
  const paid = Object.create(null)
  const totals = emptyTotals()
  let promptTokens = null
  let lastUsage = null
  let requests = 0
  let count = 0
  let route
  let headerRoute
  let pendingUsage

  function drop(seq) {
    const block = live.get(seq)
    if (!block) return
    live.delete(seq)
    current[block.key] -= block.tokens
  }

  function prune(data) {
    if (Array.isArray(data.shadowedSeqs)) {
      for (const seq of data.shadowedSeqs) drop(Number(seq))
    }
    const { start, end } = data.shadowedRange ?? {}
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return
    // Do not expand sparse or corrupt ranges into an unbounded array.
    if (end - start < live.size) {
      for (let seq = start; seq <= end; seq++) drop(seq)
    } else {
      for (const seq of live.keys()) if (seq >= start && seq <= end) drop(seq)
    }
  }

  function add(seq, key, tokens) {
    if (tokens <= 0) return
    // Older logs can contain unnumbered messages. Each still has its own cost.
    const id = Number.isSafeInteger(seq) ? seq : -count
    if (live.has(id)) drop(id)
    live.set(id, { key, tokens })
    current[key] = (current[key] ?? 0) + tokens
  }

  function account(raw, failed = false) {
    if (!raw) return
    const usage = usageOf(raw)
    if (failed && !usage.computedTotal) return
    for (const key of CONTEXT_BUCKETS) paid[key] = (paid[key] ?? 0) + (current[key] ?? 0)
    paid.output = (paid.output ?? 0) + usage.outputTokens
    addTotals(totals, usage)
    totals.tokens += usage.computedTotal
    requests++
    if (!failed) {
      lastUsage = usage
      const prompt = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      const reported = usage.providerTotal - usage.outputTokens
      promptTokens = reported > 0 ? reported : prompt || null
    }
  }

  function finishStream() {
    if (pendingUsage) account(pendingUsage, true)
    pendingUsage = undefined
  }

  function push(event) {
    if (!event || typeof event.type !== 'string') return
    count++
    rates?.push(event)
    const { type, seq } = event
    const data = event.data ?? {}
    switch (type) {
      case 'turn/end':
      case 'step/start':
      case 'llm/retry-started':
        finishStream()
        return
      case 'assistant/chunk': {
        const chunk = data.chunk?.chunk ?? data.chunk
        if (chunk?.type === 'usage') pendingUsage = chunk.usage ?? chunk
        return
      }
      case 'assistant/attempt':
      case 'assistant/message':
        account(data.usage ?? streamUsage(data.stream) ?? pendingUsage, type === 'assistant/attempt')
        pendingUsage = undefined
        break
      case 'compaction/summary':
      case 'compaction/prune':
        // The summarizer pays for the pre-compaction prompt. A later prune
        // may also shadow the summary itself.
        if (type === 'compaction/summary') account(data.usage)
        prune(data)
        if (type === 'compaction/summary') add(seq, 'injected', messageTokens({ content: data.summary }))
        return
      case 'request/header': {
        const header = data.header ?? {}
        if (Array.isArray(header.tools)) {
          current.toolDef = 0
          for (const tool of header.tools) current.toolDef += toolTokens(tool)
        }
        if (header.config) headerRoute = { provider: header.config.provider, model: header.config.model }
        return
      }
      case 'request/context':
        route = { provider: data.provider, model: data.model, contextWindow: data.contextWindow }
        return
    }
    const key = blockBucketOf(type, data)
    if (key) add(seq, key, messageTokens(data.message ?? { content: data.content }))
  }

  return {
    page(events, inheritedCut = 0) {
      for (const event of events) {
        if (inheritedCut > 0 && typeof event?.seq === 'number' && event.seq < inheritedCut) continue
        push(event)
      }
      rates?.drain()
    },
    result() {
      finishStream()
      const buckets = rows(CONTEXT_BUCKETS, current)
      return {
        context: count === 0 ? null : {
          totalTokens: buckets.reduce((sum, row) => sum + row.tokens, 0),
          contextWindow: Number.isFinite(route?.contextWindow) && route.contextWindow > 0 ? route.contextWindow : null,
          provider: route?.provider || headerRoute?.provider || '',
          model: route?.model || headerRoute?.model || '',
          promptTokens,
          cacheHitTokens: lastUsage?.cacheReadTokens ?? 0,
          cacheMissTokens: lastUsage ? lastUsage.inputTokens + lastUsage.cacheWriteTokens : 0,
          cacheKnown: lastUsage !== null,
          buckets,
        },
        composition: requests === 0 ? null : {
          buckets: rows(COMPOSITION_BUCKETS, paid),
          billedTokens: totals.tokens, totals, requests,
        },
        rates: rates?.result(),
      }
    },
  }
}

export function mergeUsageCompositions(parts) {
  const totals = emptyTotals()
  const sums = Object.create(null)
  let requests = 0
  let billedTokens = 0
  let found = false
  for (const part of parts ?? []) {
    if (!part) continue
    found = true
    for (const bucket of part.buckets ?? []) sums[bucket.key] = (sums[bucket.key] ?? 0) + bucket.tokens
    addTotals(totals, part.totals ?? {})
    billedTokens += part.billedTokens ?? 0
    requests += part.requests ?? 0
  }
  return found ? { buckets: rows(COMPOSITION_BUCKETS, sums), billedTokens, totals, requests } : null
}

export function buildContextWindow(events) {
  const accumulator = createSessionAccumulator()
  accumulator.page(ordered(events))
  return accumulator.result().context
}

export function buildUsageComposition(events) {
  const accumulator = createSessionAccumulator()
  accumulator.page(ordered(events))
  return accumulator.result().composition
}

export function buildRates(events) {
  const rates = createRates()
  for (const event of ordered(events)) rates.push(event)
  rates.drain()
  return rates.result()
}
