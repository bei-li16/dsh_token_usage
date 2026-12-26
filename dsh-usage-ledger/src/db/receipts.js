// Durable fallback for the permanent SQL anchors. The host keeps domain rows
// resident in memory. Each row stores a compressed block of small contributions,
// never a session log. Only the pages touched by the current batch are decoded.
import { deflateRawSync, inflateRawSync } from 'node:zlib'

const encode = (rows) => deflateRawSync(JSON.stringify(rows), { level: 1 }).toString('base64')
const decode = (data) => JSON.parse(inflateRawSync(Buffer.from(data, 'base64')).toString('utf8'))

// Keys of per-record storage units must be safe as Windows path components.
// A page collision only shares storage; the identity inside is still exact.
function pageKey(type, f) {
  const session = Buffer.from(f.sessionId).toString('base64url').slice(0, 72)
  const suffix = type === 'turn' ? String(f.seq ?? 0) : f.id.slice(f.sessionId.length + 1)
  if (type === 'tool') {
    // Tool IDs are opaque. Spread long sessions' calls across a small fixed
    // set of buckets without depending on their (correctable) turn number.
    let bucket = 0
    for (const char of suffix) bucket = (bucket * 31 + char.charCodeAt(0)) & 15
    return `s_${session}_t${bucket}`
  }
  const ordinal = Number.parseInt(suffix.replace(/^compaction:/, ''), 10)
  const range = Number.isSafeInteger(ordinal) && ordinal >= 0 ? Math.floor(ordinal / 512) : 0
  return `s_${session}_${range}`
}

export function receiptId(type, f) {
  if (type === 'turn') return `turn:${f.sessionId}:${f.seq ?? 't' + f.time}`
  return `${type}:${f.id}`
}

// Stream one page at a time. A turn receipt is only a presence bit and
// cannot reconstruct its day. Its counters must survive a rollup repair.
export function* receiptContributions(kv) {
  for (const [key, row] of kv.pages.entries()) {
    for (const [id, fact] of Object.entries(decode(row.data))) {
      if (id.startsWith('turn:') && fact === true) continue
      const type = id.slice(0, id.indexOf(':'))
      if ((type !== 'request' && type !== 'tool') || !fact?.sessionId || !fact.day
        || pageKey(type, { ...fact, id: id.slice(type.length + 1) }) !== key) {
        throw new Error('Invalid ledger receipt during rollup verification')
      }
      yield [type, fact]
    }
  }
}

function anchor(type, f) {
  if (type === 'turn') return true
  // Match SQL's permanent contribution fields. Detail-only attributes such as
  // finishedAt, effort and providerTotal follow the configured retention.
  const common = { sessionId: f.sessionId, parentId: f.parentId, kind: f.kind, day: f.day, time: f.time, status: f.status }
  if (type === 'tool') return { ...common, name: f.name, durationMs: f.durationMs }
  return {
    ...common, provider: f.provider, model: f.model, computedTotal: f.computedTotal,
    inputTokens: f.inputTokens, outputTokens: f.outputTokens, reasoningTokens: f.reasoningTokens,
    cacheReadTokens: f.cacheReadTokens, cacheWriteTokens: f.cacheWriteTokens,
    firstTokenMs: f.firstTokenMs, decodeMs: f.decodeMs,
  }
}

// Work on copies. Domain.get returns the authoritative in-memory record itself.
export function receiptPages(kv, cutoff) {
  const touched = new Map()
  function page(type, f) {
    const key = pageKey(type, f)
    if (!touched.has(key)) {
      const stored = kv.pages.get(key)
      touched.set(key, {
        entries: stored ? decode(stored.data) : {},
        deferred: stored?.deferred ? decode(stored.deferred) : {},
      })
    }
    return touched.get(key)
  }
  return {
    get(type, fact) {
      return page(type, fact).entries[receiptId(type, fact)]
    },
    put(type, fact, deferred) {
      const rows = page(type, fact)
      const id = receiptId(type, fact)
      rows.entries[id] = anchor(type, fact)
      if (deferred) {
        // Once detail expires keep only a reference to the permanent anchor.
        const detail = type === 'turn' ? { sessionId: fact.sessionId, seq: fact.seq }
          : fact.day < cutoff ? fact.id : fact
        rows.deferred[id] = [type, detail]
      }
      else delete rows.deferred[id]
    },
    async persist() {
      for (const [key, rows] of touched) {
        const data = encode(rows.entries)
        await savePage(kv, key, data, rows.deferred)
      }
    },
  }
}

async function savePage(kv, key, data, queue) {
  let earliest
  for (const [, f] of Object.values(queue)) {
    if (f.day && (!earliest || f.day < earliest)) earliest = f.day
  }
  const deferred = Object.keys(queue).length ? encode(queue) : undefined
  await retryWrite(() => kv.pages.put(key, { data, deferred, earliest }))
}

// Outages may last longer than the SQLite detail window. Skip pages with no
// expiring rows rather than inflating every block on each daily prune.
export async function pruneDeferred(kv, cutoff) {
  for (const [key, row] of kv.pages.entries()) {
    if (!row.earliest || row.earliest >= cutoff) continue
    const queue = decode(row.deferred)
    for (const entry of Object.values(queue)) {
      if (entry[1].day < cutoff) entry[1] = entry[1].id
    }
    await savePage(kv, key, row.data, queue)
  }
}

// DSH's single-document JSON backend can encounter transient rename locks on Windows.
export async function retryWrite(write) {
  for (let attempt = 1; ; attempt++) {
    try { return await write() } catch (err) {
      if (attempt >= 4 || !/EPERM|EBUSY/i.test(String(err?.message ?? err))) throw err
      await new Promise((resolve) => setTimeout(resolve, 100 * attempt))
    }
  }
}

export function writeFacts(sqlite, facts, cutoff) {
  sqlite.transaction(() => {
    for (const [type, f] of facts) {
      if (type === 'request') {
        if (!f.expired && (!cutoff || f.day >= cutoff)) sqlite.upsertRequest(f)
        else sqlite.expireRequest(f.id)
        sqlite.upsertRequestAnchor(f)
      } else if (type === 'tool') {
        if (!f.expired && (!cutoff || f.day >= cutoff)) sqlite.upsertTool(f)
        else sqlite.expireTool(f.id)
        sqlite.upsertToolAnchor(f)
      } else if (Number.isSafeInteger(f.seq)) {
        sqlite.addTurnAnchor(f.sessionId, f.seq)
      }
    }
  })
}

// Populate new fallback pages once from surviving v0.1.x SQL anchors. The
// completion marker is written last, so an interrupted import can be repeated.
export async function migrateReceipts(kv, sqlite, cutoff) {
  if (!kv.journal.get('seeded') && sqlite && kv.days.size) {
    let pages = receiptPages(kv)
    let count = 0
    for (const [type, fact] of sqlite.anchors()) {
      if (!pages.get(type, fact)) pages.put(type, fact, false)
      if (++count % 512 === 0) {
        await pages.persist()
        await new Promise(resolve => setImmediate(resolve))
        pages = receiptPages(kv)
      }
    }
    await pages.persist()
  }
  if (!kv.journal.get('seeded') && (sqlite || !kv.days.size)) {
    await retryWrite(() => kv.journal.put('seeded', { done: true }))
  }
  if (!sqlite) return
  // A reset during an outage is applied before restoring the first queued fact.
  if (kv.journal.get('clear_sql')) {
    sqlite.clearAll()
    await retryWrite(() => kv.journal.delete('clear_sql'))
  }
  for (const [key, row] of kv.pages.entries()) {
    if (!row.deferred) continue
    let entries
    const facts = Object.entries(decode(row.deferred)).map(([key, [type, fact]]) => {
      if (typeof fact !== 'string') return [type, fact]
      entries ??= decode(row.data)
      return [type, { ...entries[key], id: fact, expired: true }]
    })
    writeFacts(sqlite, facts, cutoff)
    await retryWrite(() => kv.pages.put(key, { data: row.data }))
  }
}

