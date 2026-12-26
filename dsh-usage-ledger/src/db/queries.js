import { todayKey, dayMinus, daysInRange, cacheHitRateOf, decodeRateOf } from '../contract.js'
import { modelRefOf, splitDayGroupKey } from './kv.js'

const DEFAULT_HEATMAP_WEEKS = 52
const SESSION_RECORDS_CAP = 500

// Only whole query results are cached, with a bound on both entries and
// payload size. A successful mutation swaps the snapshot; local midnight is
// an implicit invalidation even if the ledger was idle all night.
export function createQueries(kv, sqlite) {
  let orderedSessions
  let recentSessions
  let childrenByParent
  const results = new Map()
  const queries = {
    summary() {
      const rows = kv?.days.entries() ?? []
      let tokens = 0; let inputTokens = 0; let outputTokens = 0; let reasoningTokens = 0
      let cacheReadTokens = 0; let cacheWriteTokens = 0; let requests = 0; let failures = 0
      let turns = 0; let toolCalls = 0; let activeDays = 0
      let firstTokenMsSum = 0; let firstTokenCount = 0; let decodeMsSum = 0; let decodeTokens = 0
      let firstDay = null; let lastDay = null; let peakDay = null
      const today = todayKey()
      let todayTokens = 0; let todayRequests = 0
      const activeByDay = new Map()
      for (const [, row] of rows) {
        tokens += row.tokens; inputTokens += row.inputTokens; outputTokens += row.outputTokens
        reasoningTokens += row.reasoningTokens ?? 0
        cacheReadTokens += row.cacheReadTokens; cacheWriteTokens += row.cacheWriteTokens
        requests += row.requests; failures += row.failures; turns += row.turns; toolCalls += row.toolCalls
        firstTokenMsSum += row.firstTokenMsSum; firstTokenCount += row.firstTokenCount
        decodeMsSum += row.decodeMsSum; decodeTokens += row.decodeTokens
        if (row.day === today) { todayTokens = row.tokens; todayRequests = row.requests }
        const active = row.tokens > 0 || row.requests > 0
        if (active) activeDays += 1
        activeByDay.set(row.day, active)
        if (!active && !row.turns && !row.toolCalls) continue
        if (firstDay === null || row.day < firstDay) firstDay = row.day
        if (lastDay === null || row.day > lastDay) lastDay = row.day
        if (row.tokens > 0 && (peakDay === null || row.tokens > peakDay.tokens)) {
          peakDay = { day: row.day, tokens: row.tokens }
        }
      }
      // streak：今天活跃则从今天往回数，否则从昨天往回数。
      let streakDays = 0
      let cursorDay = today
      if (!activeByDay.get(cursorDay)) cursorDay = dayMinus(cursorDay, 1)
      while (activeByDay.get(cursorDay)) {
        streakDays += 1
        cursorDay = dayMinus(cursorDay, 1)
      }
      return {
        tokens, inputTokens, outputTokens, reasoningTokens, cacheReadTokens, cacheWriteTokens,
        requests, failures, turns, toolCalls, activeDays, firstDay, lastDay, peakDay, streakDays,
        todayTokens, todayRequests,
        avgFirstTokenMs: firstTokenCount > 0 ? Math.round(firstTokenMsSum / firstTokenCount) : null,
        cacheHitRate: cacheHitRateOf(inputTokens, cacheReadTokens, cacheWriteTokens),
        errorRate: requests > 0 ? (failures / requests) * 100 : null,
        tokensPerSecond: decodeRateOf(decodeTokens, decodeMsSum),
        degraded: !sqlite || !kv,
      }
    },

    daily(query = {}) {
      const to = typeof query.to === 'string' && query.to !== '' ? query.to : todayKey()
      const from = typeof query.from === 'string' && query.from !== '' ? query.from : dayMinus(to, 29)
      const group = query.group === 'model' || query.group === 'kind' || query.group === 'tool' ? query.group : 'model'
      const granularity = query.granularity === 'hour' ? 'hour' : 'day'

      // hour 粒度在纯 KV 降级下没有数据来源：回退 day 桶并打 degraded 标记。
      if (granularity === 'hour' && sqlite) {
        return hourlyDaily(sqlite, from, to, group)
      }
      const degraded = !kv || (granularity === 'hour' && !sqlite)
      const days = daysInRange(from, to)
      const buckets = new Map(days.map((day) => [day, { key: day, tokens: 0, requests: 0, failures: 0, turns: 0, cacheHitRate: null, groups: {} }]))
      const totals = new Map()
      if (kv) {
        for (const [day, bucket] of buckets) {
          const row = kv.days.get(day)
          if (!row) continue
          bucket.tokens = row.tokens
          bucket.requests = row.requests
          bucket.failures = row.failures
          bucket.turns = row.turns
          bucket.cacheHitRate = cacheHitRateOf(row.inputTokens, row.cacheReadTokens, row.cacheWriteTokens)
        }
        const groupTable = group === 'model' ? kv.dayModel : group === 'kind' ? kv.dayKind : kv.dayTool
        for (const [key, row] of groupTable.entries()) {
          const split = splitDayGroupKey(key)
          if (!split) continue
          const bucket = buckets.get(split.day)
          if (!bucket) continue
          const value = group === 'tool' ? row.calls : row.tokens
          const count = group === 'tool' ? row.calls : row.requests
          if (!value && !count) continue
          addGroup(bucket, totals, split.group, value, count)
        }
      }
      const groupTotals = percentages(totals)
      return { from, to, granularity: 'day', group, buckets: [...buckets.values()], groupTotals, degraded }
    },

    heatmap(query = {}) {
      const raw = Number(query.weeks)
      const weeks = Number.isFinite(raw) && raw > 0 ? Math.min(260, Math.round(raw)) : DEFAULT_HEATMAP_WEEKS
      const to = todayKey()
      const from = dayMinus(to, weeks * 7 - 1)
      let maxTokens = 0
      const days = daysInRange(from, to).map((day) => {
        const row = kv?.days.get(day)
        const tokens = row?.tokens ?? 0
        if (tokens > maxTokens) maxTokens = tokens
        return { day, tokens, requests: row?.requests ?? 0 }
      })
      return { weeks, days, maxTokens }
    },

    sessions(query = {}) {
      const limit = Number.isFinite(Number(query.limit)) && Number(query.limit) > 0 ? Math.round(Number(query.limit)) : 50
      const offset = Number.isFinite(Number(query.offset)) && Number(query.offset) > 0 ? Math.round(Number(query.offset)) : 0
      const needle = typeof query.q === 'string' && query.q !== '' ? query.q.toLowerCase() : null
      const recent = query.sort === 'recent'
      let rows = recent ? recentSessions : orderedSessions
      if (!rows) {
        rows = []
        if (kv) for (const [, row] of kv.sessions.entries()) rows.push(row)
        const byRecent = (a, b) => b.lastSeen - a.lastSeen || a.id.localeCompare(b.id)
        rows.sort(recent ? byRecent : (a, b) => b.tokens - a.tokens || byRecent(a, b))
        if (recent) recentSessions = rows
        else orderedSessions = rows
      }
      if (needle !== null) {
        rows = rows.filter((row) => row.id.toLowerCase().includes(needle) || (row.name ?? '').toLowerCase().includes(needle))
      }
      return { total: rows.length, rows: rows.slice(offset, offset + limit) }
    },

    sessionDetail(id, { compact = false } = {}) {
      const index = kv ? (kv.sessions.get(id) ?? null) : null
      const memberIds = [id]
      const memberRows = []
      if (kv) {
        if (!childrenByParent) {
          childrenByParent = new Map()
          for (const [, row] of kv.sessions.entries()) {
            if (!row.parentId) continue
            let children = childrenByParent.get(row.parentId)
            if (!children) {
              children = []
              childrenByParent.set(row.parentId, children)
            }
            children.push(row.id)
          }
        }
        const seen = new Set(memberIds)
        // The output array doubles as an O(n) BFS queue. Defend against cycles
        // and keep traversing even when the root has no index row.
        for (const current of memberIds) {
          const row = kv.sessions.get(current)
          if (row) memberRows.push(row)
          for (const child of childrenByParent.get(current) ?? []) {
            if (seen.has(child)) continue
            seen.add(child)
            memberIds.push(child)
          }
        }
      }
      const totals = { tokens: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }
      let requests = 0; let failures = 0
      for (const row of memberRows) {
        totals.tokens += row.tokens; totals.inputTokens += row.inputTokens; totals.outputTokens += row.outputTokens
        totals.cacheReadTokens += row.cacheReadTokens; totals.cacheWriteTokens += row.cacheWriteTokens
        totals.reasoningTokens += row.reasoningTokens ?? 0
        requests += row.requests; failures += row.failures
      }
      const children = memberRows
        .filter((row) => row.id !== id)
        .map((row) => ({
          id: row.id,
          parentId: row.parentId ?? null,
          kind: row.kind,
          name: row.name ?? '',
          requests: row.requests,
          failures: row.failures,
          turns: row.turns,
          tokens: row.tokens,
          inputTokens: row.inputTokens,
          outputTokens: row.outputTokens,
          cacheReadTokens: row.cacheReadTokens,
          cacheWriteTokens: row.cacheWriteTokens,
        }))
      if (!sqlite) {
        return {
          id, index, totals, requests, failures, children,
          avgFirstTokenMs: null, tokensPerSecond: null,
          byModel: [], records: [], tools: [], degraded: true, sqliteOk: false, kvOk: Boolean(kv),
        }
      }
      const ids = JSON.stringify(memberIds)
      const records = compact ? [] : sqlite.sessionRecords(ids, SESSION_RECORDS_CAP)
      const tools = sqlite.sessionToolAgg(ids).map(row => ({ ...row }))
      // Latencies use all completed rows in the retained window. The 500-row
      // cap applies only to the optional response payload, never to aggregates.
      let ftmSum = 0
      let ftmCount = 0
      let decodeMsSum = 0
      let decodeOutput = 0
      const byModel = sqlite.sessionModelAgg(ids)
        .map(({ waitMs, waits, decodeMs, decodeTokens, ...model }) => {
          ftmSum += waitMs ?? 0
          ftmCount += waits
          decodeMsSum += decodeMs ?? 0
          decodeOutput += decodeTokens ?? 0
          return model
        })
        .sort((a, b) => b.tokens - a.tokens)
      return {
        id, index, totals, requests, failures, children,
        avgFirstTokenMs: ftmCount > 0 ? Math.round(ftmSum / ftmCount) : null,
        tokensPerSecond: decodeRateOf(decodeOutput, decodeMsSum),
        byModel, records, tools, degraded: !kv, sqliteOk: true, kvOk: Boolean(kv),
      }
    },

    tools(query = {}) {
      const to = typeof query.to === 'string' && query.to !== '' ? query.to : todayKey()
      const from = typeof query.from === 'string' && query.from !== '' ? query.from : dayMinus(to, 29)
      const byName = new Map()
      if (kv) {
        for (const [key, row] of kv.dayTool.entries()) {
          const split = splitDayGroupKey(key)
          if (!split || split.day < from || split.day > to) continue
          if (!row.calls) continue
          const agg = byName.get(row.tool) ?? { name: row.tool, calls: 0, failures: 0, durationMsSum: 0, durationCount: 0 }
          agg.durationCount += row.durationCount ?? row.calls
          agg.calls += row.calls
          agg.failures += row.failures
          agg.durationMsSum += row.durationMsSum
          byName.set(row.tool, agg)
        }
      }
      let totalCalls = 0
      for (const agg of byName.values()) totalCalls += agg.calls
      const tools = [...byName.values()]
        .map((agg) => ({
          name: agg.name,
          calls: agg.calls,
          failures: agg.failures,
          avgDurationMs: agg.durationCount > 0 ? Math.round(agg.durationMsSum / agg.durationCount) : null,
          percent: totalCalls > 0 ? (agg.calls / totalCalls) * 100 : 0,
        }))
        .sort((a, b) => b.calls - a.calls || (a.name < b.name ? -1 : 1))
      return { tools }
    },

  }

  function read(method, args) {
    const key = JSON.stringify([todayKey(), method, ...args])
    if (results.has(key)) return results.get(key)
    const value = queries[method](...args)
    const size = (value.buckets?.length ?? 0) + (value.children?.length ?? 0)
      + (value.byModel?.length ?? 0) + (value.groupTotals?.length ?? 0)
      + (value.tools?.length ?? 0) + (value.days?.length ?? 0)
      + (value.records?.length ?? 0) + (value.rows?.length ?? 0)
    if (size < 2048 && key.length < 1024) {
      if (results.size >= 12) results.delete(results.keys().next().value)
      results.set(key, value)
    }
    return value
  }

  return {
    read,
    invalidate(membershipChanged) {
      orderedSessions = recentSessions = undefined
      if (membershipChanged) childrenByParent = undefined
      results.clear()
    },
  }
}

function addGroup(bucket, totals, key, value, count) {
  // Tool names come from session events and may be arbitrary object keys.
  const previous = Object.hasOwn(bucket.groups, key) ? bucket.groups[key] : 0
  Object.defineProperty(bucket.groups, key, { value: previous + value, enumerable: true, configurable: true })
  const agg = totals.get(key) ?? { key, tokens: 0, requests: 0 }
  agg.tokens += value
  agg.requests += count
  totals.set(key, agg)
}

function percentages(totals) {
  let sum = 0
  for (const agg of totals.values()) sum += agg.tokens
  return [...totals.values()]
    .map((agg) => ({ ...agg, percent: sum > 0 ? (agg.tokens / sum) * 100 : 0 }))
    .sort((a, b) => b.tokens - a.tokens || a.key.localeCompare(b.key))
}

/** hour 粒度：SQLite GROUP BY hour（±分组键），24×天数零填充。
 *  turn 标记只折进日级 rollup，hour 桶的 turns 恒为 0（明细表无对应列可还原）。 */
function hourlyDaily(sqlite, from, to, group) {
  const days = daysInRange(from, to)
  const bucketKeys = []
  for (const day of days) {
    for (let h = 0; h < 24; h += 1) bucketKeys.push(`${day}T${String(h).padStart(2, '0')}`)
  }
  const buckets = new Map(bucketKeys.map((key) => [key, { key, tokens: 0, requests: 0, failures: 0, turns: 0, cacheHitRate: null, groups: {} }]))
  const agg = sqlite.hourly(from, to, group)
  for (const row of agg.base) {
    const bucket = buckets.get(row.hour)
    if (!bucket) continue
    bucket.tokens = Number(row.tokens)
    bucket.requests = Number(row.requests)
    bucket.failures = Number(row.failures)
    bucket.cacheHitRate = cacheHitRateOf(Number(row.inputTokens ?? 0), Number(row.cacheReadTokens ?? 0), Number(row.cacheWriteTokens ?? 0))
  }
  const totals = new Map()
  for (const row of agg.grouped) {
    const bucket = buckets.get(row.hour)
    if (!bucket) continue
    const key = group === 'model' ? modelRefOf(row.provider, row.model) : group === 'kind' ? row.kind : row.name
    const value = group === 'tool' ? Number(row.calls) : Number(row.tokens)
    addGroup(bucket, totals, key, value, group === 'tool' ? Number(row.calls) : Number(row.requests))
  }
  return { from, to, granularity: 'hour', group, buckets: [...buckets.values()], groupTotals: percentages(totals), degraded: false }
}
