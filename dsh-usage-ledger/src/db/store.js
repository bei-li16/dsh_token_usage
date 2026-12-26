// Session logs are authoritative. SQLite keeps rolling detail and permanent
// anchors, the host KV domain keeps lifetime aggregates. The write queue
// coalesces bursts and orders checkpoints behind durable batches.
import {
  dayKey, todayKey, dayMinus, emptyDayRollup, emptyDayModelRollup,
  emptyDayKindRollup, emptyDayToolRollup, emptySessionIndexRow,
  normalizeRequestFact, normalizeToolFact,
} from '../contract.js'
import { openFactsBackend, resolveFactsDbPath, FAILURE_STATUSES } from './sqlite.js'
import { openKvBackend, modelRefOf } from './kv.js'
import { migrateReceipts, pruneDeferred, receiptContributions, receiptId, receiptPages, retryWrite, writeFacts } from './receipts.js'
import { createQueries } from './queries.js'

export const STORE_VERSION = 9
const BATCH_SIZE = 128
const TABLES = ['days', 'dayModel', 'dayKind', 'dayTool', 'sessions']
const REQUEST_FIELDS = [
  'tokens', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens',
  'reasoningTokens', 'requests', 'failures',
]
const DAY_FIELDS = [
  ...REQUEST_FIELDS, 'firstTokenMsSum', 'firstTokenCount', 'decodeMsSum',
  'decodeCount', 'decodeTokens', 'turns', 'toolCalls', 'toolFailures',
]
const SESSION_FIELDS = [...REQUEST_FIELDS, 'turns', 'toolCalls']
const KIND_FIELDS = ['tokens', 'requests', 'failures', 'turns']
const TOOL_FIELDS = ['calls', 'failures', 'durationMsSum', 'durationCount']
const COMMON_KEYS = ['sessionId', 'parentId', 'kind', 'time', 'day', 'status']
const REQUEST_KEYS = [
  ...COMMON_KEYS, 'provider', 'model', 'computedTotal', 'inputTokens', 'outputTokens',
  'reasoningTokens', 'cacheReadTokens', 'cacheWriteTokens', 'firstTokenMs', 'decodeMs',
]
const TOOL_KEYS = [...COMMON_KEYS, 'name', 'durationMs']

function sanitizeError(err) {
  return String(err?.message ?? err).replace(/\s+/g, ' ').replace(/(['"])[A-Za-z]:[\\/].*?\1/g, '<path>').slice(0, 300)
}

function accumulate(row, fields, contribution, sign) {
  for (const key of fields) {
    const value = contribution[key]
    if (value) row[key] = Math.max(0, (row[key] ?? 0) + sign * value)
  }
}

function contribute(type, f, sign, edit) {
  const day = edit('days', f.day, emptyDayRollup)
  const session = edit('sessions', f.sessionId, emptySessionIndexRow)
  if (type === 'tool') {
    const calls = { toolCalls: 1, toolFailures: Number(f.status === 'failed') }
    const tool = edit('dayTool', `${f.day}|${f.name}`, () => emptyDayToolRollup(f.day, f.name))
    tool.durationCount ??= tool.calls
    accumulate(tool, TOOL_FIELDS, {
      calls: 1, failures: calls.toolFailures, durationMsSum: f.durationMs,
      durationCount: Number(f.durationMs !== null),
    }, sign)
    accumulate(day, DAY_FIELDS, calls, sign)
    accumulate(session, SESSION_FIELDS, calls, sign)
  } else {
    const kind = edit('dayKind', `${f.day}|${f.kind}`, () => emptyDayKindRollup(f.day, f.kind))
    let contribution = { turns: 1 }
    if (type === 'request') {
      const ref = modelRefOf(f.provider, f.model)
      const model = edit('dayModel', `${f.day}|${ref}`, () => emptyDayModelRollup(f.day, ref))
      const completed = f.status === 'completed'
      const timed = completed && f.decodeMs > 0
      contribution = {
        tokens: f.computedTotal, inputTokens: f.inputTokens, outputTokens: f.outputTokens,
        reasoningTokens: f.reasoningTokens, cacheReadTokens: f.cacheReadTokens, cacheWriteTokens: f.cacheWriteTokens,
        requests: 1, failures: Number(FAILURE_STATUSES.has(f.status)),
        firstTokenMsSum: completed ? f.firstTokenMs : 0,
        firstTokenCount: Number(completed && f.firstTokenMs !== null),
        decodeMsSum: timed ? f.decodeMs : 0, decodeCount: Number(timed), decodeTokens: timed ? f.outputTokens : 0,
      }
      accumulate(model, REQUEST_FIELDS, contribution, sign)
    }
    accumulate(kind, KIND_FIELDS, contribution, sign)
    accumulate(day, DAY_FIELDS, contribution, sign)
    accumulate(session, SESSION_FIELDS, contribution, sign)
  }

  if (sign > 0) {
    day.lastSeen = Math.max(day.lastSeen, f.time)
    session.parentId = f.parentId ?? session.parentId
    session.kind = f.kind
    session.firstDay = !session.firstDay || f.day < session.firstDay ? f.day : session.firstDay
    session.lastDay = f.day > session.lastDay ? f.day : session.lastDay
    session.lastSeen = Math.max(session.lastSeen, f.time)
  } else if (!(session.requests || session.turns || session.toolCalls)) {
    session.firstDay = session.lastDay = ''
    session.lastSeen = 0
  }
}

function normalize(type, fact) {
  if (type === 'request') return normalizeRequestFact(fact)
  if (type === 'tool') return normalizeToolFact(fact)
  const time = Number.isFinite(fact.time) ? fact.time : Date.now()
  return {
    sessionId: fact.sessionId, parentId: fact.parentId ?? null, kind: fact.kind || 'main',
    day: fact.day || dayKey(time), time, seq: Number.isFinite(fact.seq) ? Math.round(fact.seq) : undefined,
  }
}

function equalFields(row, next, keys = Object.keys(next)) {
  return row && keys.every(key => row[key] === next[key])
}

// Warm opens only compare the resident indexes and SQLite's permanent counts.
// A missed tool may be absent from *all* rollups, even when they agree.
function rollupsDisagree(kv, anchorCount) {
  let requests = 0, tokens = 0, calls = 0
  for (const [, row] of kv.days.entries()) {
    requests += row.requests
    tokens += row.tokens
    calls += row.toolCalls
  }
  if (anchorCount !== undefined && anchorCount !== requests + calls) return true
  for (const [, row] of kv.sessions.entries()) {
    requests -= row.requests
    tokens -= row.tokens
    calls -= row.toolCalls
  }
  if (requests || tokens || calls) return true
  for (const table of [kv.dayModel, kv.dayKind, kv.dayTool]) {
    const tools = table === kv.dayTool
    const byDay = new Map()
    for (const [, row] of table.entries()) {
      if (!kv.days.get(row.day)) return true
      const sum = byDay.get(row.day) ?? { count: 0, failures: 0, tokens: 0 }
      sum.count += tools ? row.calls : row.requests
      sum.failures += row.failures
      sum.tokens += row.tokens ?? 0
      byDay.set(row.day, sum)
    }
    for (const [day, row] of kv.days.entries()) {
      const sum = byDay.get(day)
      if ((sum?.count ?? 0) !== (tools ? row.toolCalls : row.requests)) return true
      if ((sum?.failures ?? 0) !== (tools ? row.toolFailures : row.failures)) return true
      if (!tools && (sum?.tokens ?? 0) !== row.tokens) return true
    }
  }
  return false
}

// Pre-journal writers could persist just the subtraction half of an upsert.
// Reuse the live accounting rules, but only replace fact-derived counters.
// Never reduce history on the strength of an incomplete legacy anchor set.
async function repairRows(kv, anchorCount) {
  const totals = Object.fromEntries(TABLES.map(name => [name, new Map()]))
  function edit(table, key, create) {
    const rows = totals[table]
    if (!rows.has(key)) rows.set(key, create(key))
    return rows.get(key)
  }
  let count = 0
  for (const [type, fact] of receiptContributions(kv)) {
    contribute(type, fact, 1, edit)
    if (++count % 512 === 0) await new Promise(resolve => setImmediate(resolve))
  }
  if (anchorCount !== undefined && count < anchorCount) return null
  const rows = []
  const fields = { days: DAY_FIELDS, dayModel: REQUEST_FIELDS, dayKind: KIND_FIELDS, dayTool: TOOL_FIELDS, sessions: SESSION_FIELDS }
  for (const table of TABLES) {
    const sums = totals[table]
    for (const [key, old] of kv[table].entries()) {
      const sum = sums.get(key)
      for (const field of ['requests', 'tokens', 'calls', 'toolCalls']) {
        if ((old[field] ?? 0) > (sum?.[field] ?? 0)) return null
      }
    }
    for (const [key, sum] of sums) {
      const old = kv[table].get(key)
      const next = { ...(old ?? sum) }
      for (const field of fields[table]) if (field !== 'turns') next[field] = sum[field]
      if (!equalFields(old, next)) rows.push([table, key, next])
    }
  }
  return rows
}

function planBatch(kv, sqlite, items, cutoff) {
  let ambiguousHistory = false
  const changes = new Map()
  const facts = []
  const pages = receiptPages(kv)
  function edit(table, key, create) {
    let rows = changes.get(table)
    if (!rows) changes.set(table, rows = new Map())
    if (!rows.has(key)) {
      const row = kv[table].get(key)
      rows.set(key, row ? { ...row } : create(key))
    }
    return rows.get(key)
  }

  for (const [type, source] of items.values()) {
    if (type === 'meta') {
      const row = edit('sessions', source.id, emptySessionIndexRow)
      if (source.parentId !== undefined) row.parentId = source.parentId || null
      if (source.kind) row.kind = source.kind
      if (source.name) row.name = source.name
      continue
    }
    const f = normalize(type, source)
    let sqlAnchor
    if (sqlite) {
      if (type === 'turn') sqlAnchor = f.seq !== undefined && sqlite.hasTurnAnchor(f.sessionId, f.seq)
      else sqlAnchor = type === 'request' ? sqlite.getRequestAnchor(f.id) : sqlite.getToolAnchor(f.id)
    }
    // Switching back to an earlier SQL file can expose a stale anchor. The
    // profile's receipt reflects what actually contributed to its KV totals.
    const old = pages.get(type, f) || sqlAnchor
    if (old) {
      if (type === 'turn') {
        if (sqlite && !sqlAnchor && f.seq !== undefined) facts.push([type, f])
        continue
      }
      if (f.status === 'running' && old.status !== 'running') continue
      // A cold log can lack the route that the live session supplied.
      if (type === 'request' && !f.provider && !f.model) {
        f.provider = old.provider
        f.model = old.model
      }
      const fields = type === 'request' ? REQUEST_KEYS : TOOL_KEYS
      if (equalFields(old, f, fields)) {
        if (sqlite && !equalFields(sqlAnchor, f, fields)) {
          facts.push([type, f])
        } else if (sqlite && f.day >= cutoff) {
          const detail = type === 'request' ? sqlite.getRequest(f.id) : sqlite.getTool(f.id)
          if (!equalFields(detail, f)) facts.push([type, f])
        }
        continue
      }
      contribute(type, old, -1, edit)
    } else if (!sqlite && !kv.journal.get('seeded') && kv.sessions.get(f.sessionId)?.lastSeen >= f.time) {
      // A v0.1.x upgrade while SQL is inaccessible has no usable per-fact
      // identities. Preserve its cursor and retry the ambiguous history on reopen.
      ambiguousHistory = true
      continue
    }
    contribute(type, f, 1, edit)
    facts.push([type, f])
  }

  const rows = []
  for (const [table, entries] of changes) {
    for (const [key, row] of entries) {
      if (!equalFields(kv[table].get(key), row)) rows.push([table, key, row])
    }
  }
  return { rows, facts, ambiguousHistory }
}

export function createLedgerStore({ storageDomain, config, logger, waitForClose }) {
  const retentionDays = Number.isFinite(config?.retentionDays)
    ? Math.max(1, Math.min(3650, Math.round(config.retentionDays))) : 30
  const cutoff = () => dayMinus(todayKey(), retentionDays - 1)
  let sqlite = null
  let kv = null
  let sqliteError = null
  let kvError = null
  let recordFailures = 0
  const recentFailures = []
  let lastPruneDay = null
  let closing
  let version = 0
  let counts
  let queries
  let blockedCheckpoint = false
  let pending
  let collecting
  let chain = Promise.resolve()
  let yieldedAt = performance.now()

  function warn(message) {
    try { logger?.warn?.(`[dsh-usage-ledger] ${message}`) } catch { /* logging is observational */ }
  }
  function fail(error) {
    recordFailures++
    const message = sanitizeError(error)
    recentFailures.push(`${new Date().toISOString()} ${message}`)
    if (recentFailures.length > 8) recentFailures.shift()
    warn(`record job failed: ${message}`)
  }

  function invalidate(membership = false) {
    version++
    counts = undefined
    queries?.invalidate(membership)
  }

  function degrade(error) {
    sqliteError = sanitizeError(error)
    sqlite?.close()
    sqlite = null
    queries = createQueries(kv, null)
    warn(`SQLite facts backend unavailable, detail degraded: ${sqliteError}`)
  }

  // The pending document holds absolute target values. On a partial failure
  // replaying it (including after a restart) cannot add a delta a second time.
  async function commit(plan) {
    if (plan.reset) {
      if (sqlite) sqlite.clearAll()
      else await retryWrite(() => kv.journal.put('clear_sql', { pending: true }))
      for (const table of [...TABLES, 'pages']) {
        const keys = [...kv[table].keys()]
        if (keys.length) await retryWrite(() => kv[table].deleteMany(keys))
      }
      await retryWrite(() => kv.globalHandle.set({ backfilledSessions: [], liveFirstSeq: plan.reset }))
      await retryWrite(() => kv.journal.put('seeded', { done: true }))
      lastPruneDay = null
      blockedCheckpoint = false
      invalidate(true)
    } else {
      if (sqlite && plan.facts.length) {
        try { writeFacts(sqlite, plan.facts, cutoff()) } catch (error) { degrade(error) }
      }
      const pages = receiptPages(kv, cutoff())
      for (const [type, f] of plan.facts) pages.put(type, f, !sqlite)
      await pages.persist()
      let membershipChanged = false
      for (const [table, key, row] of plan.rows) {
        const previous = kv[table].get(key)
        if (table === 'sessions' && previous?.parentId !== row.parentId) membershipChanged = true
        if (!equalFields(previous, row)) await retryWrite(() => kv[table].put(key, row))
      }
      invalidate(membershipChanged)
    }
    await retryWrite(() => kv.journal.delete('pending'))
    pending = undefined
  }

  async function save(plan) {
    pending = plan
    await retryWrite(() => kv.journal.put('pending', plan))
    await commit(plan)
  }

  async function verifyRollups() {
    if (!kv.journal.get('seeded')?.done) return
    const first = !kv.journal.get('rollup_audit')?.done
    const anchorCount = sqlite?.rowCounts().anchorRows
    if (!first && !rollupsDisagree(kv, anchorCount)) return
    const rows = await repairRows(kv, anchorCount)
    if (!rows) {
      warn('Incomplete receipt coverage. Preserving existing rollups and checkpoints.')
      return
    }
    if (rows.length) await save({ rows, facts: [] })
    if (first) {
      // An old checkpoint can also hide a fact missing from both backends.
      // Requeue existing logs once, without clearing any data or live limits.
      // Only a completed scan marks a session backfilled again.
      const cursor = readCursor()
      if (cursor.backfilledSessions.length) await setGlobal({ ...cursor, backfilledSessions: [] })
      await retryWrite(() => kv.journal.put('rollup_audit', { done: true }))
    }
  }

  const readyPromise = (async () => {
    if (waitForClose) await Promise.resolve(waitForClose).catch(fail)
    try {
      kv = await openKvBackend(storageDomain)
    } catch (error) {
      kvError = sanitizeError(error)
      warn(`KV domain unavailable: ${kvError}`)
    }
    try {
      sqlite = openFactsBackend(resolveFactsDbPath(config?.factsDbPath))
    } catch (error) {
      degrade(error)
    }
    queries = createQueries(kv, sqlite)
    if (!kv) return
    try {
      pending = kv.journal.get('pending')
      // Restore older outage writes first; a pending document may supersede them.
      await migrateReceipts(kv, sqlite, cutoff())
      if (pending) await commit(pending)
      while (sqlite) {
        const items = sqlite.pendingRollups(BATCH_SIZE)
        if (!items.size) break
        const plan = planBatch(kv, sqlite, items, cutoff())
        if (plan.facts.length || plan.rows.length) await save(plan)
        sqlite?.acknowledgeRollups(items)
      }
      await verifyRollups()
    } catch (error) {
      kvError = sanitizeError(error)
      blockedCheckpoint = true
      fail(error)
    }
  })()

  function enqueue(job, { checkpoint = false, propagate = false, allowSqlOnly = false } = {}) {
    collecting = null
    if (closing) return Promise.resolve()
    const run = chain.then(async () => {
      await readyPromise
      if (performance.now() - yieldedAt > 12) {
        await new Promise(resolve => setImmediate(resolve))
        yieldedAt = performance.now()
      }
      const recovering = Boolean(pending)
      try {
        if (!kv && !(allowSqlOnly && sqlite)) throw new Error('KV domain unavailable')
        if (pending) {
          await save(pending)
          queries.invalidate(true)
        }
        if (checkpoint && blockedCheckpoint) return
        return await job()
      } catch (error) {
        // A failed recovery can skip the incoming batch; keep checkpoints
        // behind that gap. A failed boundary provider made no mutation.
        if (!checkpoint && !propagate && (recovering || !pending)) blockedCheckpoint = true
        fail(error)
        if (propagate) throw error
      }
    })
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  async function prune() {
    const today = todayKey()
    try {
      if (sqlite?.pruneOlderThan(dayMinus(today, retentionDays - 1))) invalidate()
    } catch (error) {
      degrade(error)
      invalidate()
    }
    if (!sqlite && kv) await pruneDeferred(kv, dayMinus(today, retentionDays - 1))
    lastPruneDay = today
  }

  async function saveSequence(id, seq, revision) {
    if (!Number.isFinite(seq) || seq < 0) return
    const row = kv.sessions.get(id)
    if (!row) return
    const lastSeq = Math.round(seq)
    const previous = row.lastSeq ?? -1
    if (lastSeq < previous || (lastSeq === previous && (!revision || revision === row.revision))) return
    const next = { ...row, lastSeq, revision: typeof revision === 'string' ? revision : undefined }
    await retryWrite(() => kv.sessions.put(id, next))
    invalidate()
  }

  function record(type, fact) {
    if (closing || !fact || typeof (type === 'meta' ? fact.id : fact.sessionId) !== 'string') return
    if (!collecting || collecting.items.size >= BATCH_SIZE) {
      const batch = { items: new Map(), checkpoints: new Map() }
      const { items, checkpoints } = batch
      void enqueue(async () => {
        if (collecting === batch) collecting = null
        if (lastPruneDay !== todayKey()) await prune()
        if (!kv) {
          for (const [id, [kind, source]] of items) {
            if (kind !== 'meta') items.set(id, [kind, normalize(kind, source)])
          }
          sqlite.stageRollups(items)
          invalidate()
          return
        }
        const plan = planBatch(kv, sqlite, items, cutoff())
        if (plan.facts.length || plan.rows.length) await save(plan)
        if (plan.ambiguousHistory) {
          throw new Error('Legacy anchors unavailable; restore SQLite to reconcile this session')
        }
        // Commit only the last high-water per session in an uninterrupted burst.
        if (!blockedCheckpoint) {
          for (const [id, { seq, revision }] of checkpoints) await saveSequence(id, seq, revision)
        }
      }, { allowSqlOnly: true })
      collecting = batch
    }
    const key = receiptId(type, fact)
    const prior = collecting.items.get(key)?.[1]
    if (fact.status === 'running' && prior && prior.status !== 'running') return
    collecting.items.set(key, [type, fact])
  }

  function readCursor() {
    const value = kv?.globalHandle.get()
    return {
      backfilledSessions: value?.backfilledSessions ?? [],
      liveFirstSeq: value?.liveFirstSeq ?? {},
    }
  }

  function setGlobal(value) {
    return retryWrite(() => kv.globalHandle.set(value))
  }

  const store = {
    storeVersion: STORE_VERSION,
    revision: () => version,
    ready: () => readyPromise,
    recordRequest: fact => record('request', fact),
    recordToolCall: fact => record('tool', fact),
    recordTurn: fact => record('turn', fact),
    recordSessionMeta: meta => record('meta', meta),
    prune: () => enqueue(prune),

    reset(boundaries) {
      return enqueue(async () => {
        // Sample inside the serial write slot. A failed provider cannot prove
        // where the live stream begins: abort before either backend is cleared.
        const sampled = typeof boundaries === 'function' ? await boundaries() : boundaries
        const reset = {}
        if (sampled instanceof Map) {
          for (const [id, seq] of sampled) {
            if (typeof id === 'string' && Number.isFinite(seq)) {
              Object.defineProperty(reset, id, { value: Math.round(seq), enumerable: true })
            }
          }
        }
        await save({ reset })
      }, { propagate: true })
    },

    async liveSequences() {
      await readyPromise
      return new Map(Object.entries(readCursor().liveFirstSeq))
    },

    markLiveSequence(id, seq) {
      return enqueue(async () => {
        if (typeof id !== 'string' || !Number.isFinite(seq)) return
        const cursor = readCursor()
        const prior = cursor.liveFirstSeq
        if (!Object.hasOwn(prior, id) || seq < prior[id]) {
          await setGlobal({ ...cursor, liveFirstSeq: { ...prior, [id]: Math.round(seq) } })
        }
      }, { checkpoint: true })
    },

    sessionHighSeq(id) {
      return enqueue(() => {
        const row = kv.sessions.get(id)
        return row ? row.lastSeq ?? -1 : null
      })
    },

    sessionRevision(id) {
      return enqueue(() => kv.sessions.get(id)?.revision)
    },

    markSessionSeq(id, seq, revision) {
      if (collecting && Number.isSafeInteger(seq) && seq >= 0) {
        const { checkpoints } = collecting
        if (seq >= (checkpoints.get(id)?.seq ?? -1)) checkpoints.set(id, { seq, revision })
        return chain
      }
      return enqueue(() => saveSequence(id, seq, revision), { checkpoint: true })
    },

    async cursorState() {
      await readyPromise
      const cursor = readCursor()
      return {
        cursor: {
          backfilledSessions: [...cursor.backfilledSessions],
          liveFirstSeq: { ...cursor.liveFirstSeq },
        },
      }
    },

    markBackfilled(ids) {
      return enqueue(async () => {
        const cursor = readCursor()
        const seen = new Set(cursor.backfilledSessions)
        for (const id of ids ?? []) {
          if (typeof id === 'string') seen.add(id)
        }
        if (seen.size !== cursor.backfilledSessions.length) {
          await setGlobal({ ...cursor, backfilledSessions: [...seen] })
        }
      }, { checkpoint: true })
    },

    status() {
      if (!counts && sqlite) {
        try { counts = sqlite.rowCounts() } catch (error) { sqliteError = sanitizeError(error) }
      }
      return {
        backend: sqlite ? 'sqlite' : 'kv',
        degraded: !sqlite || !kv || Boolean(kvError),
        backendError: sqliteError ?? kvError,
        retentionDays,
        requestRows: counts?.requestRows ?? 0,
        toolRows: counts?.toolRows ?? 0,
        anchorRows: counts?.anchorRows ?? 0,
        kvDays: kv?.days.size ?? 0,
        kvSessions: kv?.sessions.size ?? 0,
        recordFailures, recentFailures: [...recentFailures], lastPruneDay,
        backfill: { running: false, total: 0, done: 0, scannedSessions: 0 },
        sqliteOk: sqlite !== null, kvOk: kv !== null && !kvError,
        sqliteError, kvError,
      }
    },

    flush() {
      collecting = null
      return chain
    },

    dispose() {
      // Stop admission synchronously, but commit all jobs already accepted.
      closing ??= (async () => {
        await readyPromise
        await chain
        sqlite?.close()
        await kv?.close()
        queries = undefined
      })()
      return closing
    },
  }

  for (const method of ['summary', 'daily', 'heatmap', 'sessions', 'sessionDetail', 'tools']) {
    store[method] = async (...args) => {
      await readyPromise
      await chain
      if (pending) throw new Error('Ledger write pending recovery')
      return queries.read(method, args)
    }
  }
  return store
}

export default createLedgerStore
