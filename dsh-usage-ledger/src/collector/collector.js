/**
 * Live appends and historical scans use the same per-session state machine.
 * A high-water is committed only after recording the corresponding facts.
 * Prefixes below it can still be needed to interpret a retry or tool result.
 */
import { RequestFold } from './fold.js'

const MARK_BATCH = 32
const WRITE_BATCH = 256
const READ_PAGE = 512
const HIGH_SEQ_EVERY = 128
const DEFERRED_LIST_CAP = 50

function validSeq(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function parentOf(header) {
  // Recent hosts also link rewinds and side conversations to their source.
  // They own their new requests and are not delegated child work.
  if (header?.origin === 'rewind' || header?.origin === 'side') return null
  const parent = header?.parentSession ?? header?.parentId
  return typeof parent === 'string' && parent ? parent : null
}

function sessionHeader(session) {
  const header = session.header ?? session
  return { ...header, id: session.id, parentSession: header.parentSession ?? session.parentSession }
}

function makeFold(header, firstType, route) {
  const parentId = parentOf(header)
  const kind = firstType === 'tool-workflow/agent-start' ? 'workflow'
    : parentId || header.origin === 'subagent' ? 'subagent' : 'main'
  return new RequestFold({ sessionId: header.id, parentId, kind, route })
}

/**
 * DSH logs have contiguous, zero-based offsets. The actual inherited cut
 * (even with no parentSession) owns the entire seeded prefix. Bound each
 * live read to the captured exclusive end, including unflushed host events.
 */
async function* pages(persistence, id, signal, live, end) {
  if (typeof live?.readEvents === 'function' && Number.isFinite(end)) {
    let offset = validSeq(live.inheritedEventCount) ? live.inheritedEventCount : 0
    while (offset < end) {
      signal.throwIfAborted()
      const events = await live.readEvents(offset, Math.min(offset + READ_PAGE, end))
      if (!events.length) break
      yield events
      offset += events.length
    }
    return
  }
  if (typeof persistence?.open === 'function') {
    const handle = await persistence.open(id, 'read', { signal })
    try {
      let offset = validSeq(handle.inheritedEventCount) ? handle.inheritedEventCount : 0
      while (offset < end) {
        signal.throwIfAborted()
        const { events } = await handle.read(offset, Math.min(READ_PAGE, end - offset), { signal })
        if (!Array.isArray(events)) throw new Error('Invalid session event slice')
        if (!events.length) break
        yield events
        offset += events.length
      }
    } finally {
      await handle.close()
    }
    return
  }
  if (typeof persistence?.inspect !== 'function') throw new Error('No readable session log')
  const inspection = await persistence.inspect(id, signal)
  if (!Array.isArray(inspection?.events)) throw new Error('Invalid session inspection')
  const start = validSeq(inspection.inheritedEventCount) ? inspection.inheritedEventCount : 0
  for (let offset = start; offset < Math.min(inspection.events.length, end); offset += READ_PAGE) {
    signal.throwIfAborted()
    yield inspection.events.slice(offset, Math.min(offset + READ_PAGE, end))
  }
}

export class LedgerCollector {
  constructor({ store, concurrency = 4, logger, onChange }) {
    this.store = store
    this.logger = logger
    this.onChange = onChange
    this.concurrency = Number.isFinite(concurrency) && concurrency >= 1 ? Math.min(16, Math.round(concurrency)) : 4
    this.status = { running: false, total: 0, done: 0, scannedSessions: 0, deferredSessions: [] }
    this.live = new Map()
    this.liveContiguous = new Set()
    this.lifetime = new AbortController()
    this.gaps = new AbortController()
  }

  liveHighSeqOf(id) {
    return this.live.get(id)?.high
  }

  reportError(stage, error) {
    if (this.lifetime.signal.aborted || this.status.error) return
    // Host errors can include full paths or user content.
    const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,48}$/.test(error.code) ? error.code : 'failed'
    this.status.error = `${stage}: ${code}`
    try { this.logger?.warn?.(`[dsh-usage-ledger] ${this.status.error}`) } catch { /* optional logger */ }
  }

  start(ctx) {
    this.persistence = ctx?.sessionPersistence
    const listeners = []
    if (typeof ctx?.on === 'function') {
      listeners.push(ctx.on('session/event', (session, event) => {
        try { this.onSessionEvent(session, event) } catch (error) { this.reportError('live', error) }
      }))
      listeners.push(ctx.on('session/disposed', (session) => {
        try { this.onSessionDisposed(session) } catch (error) { this.reportError('dispose', error) }
      }))
    } else {
      this.logger?.warn?.('[dsh-usage-ledger] Live events unavailable, using historical replay')
    }
    return () => {
      this.lifetime.abort()
      for (const off of listeners) {
        try { off?.() } catch { /* host may already have detached this listener */ }
      }
      this.live.clear()
      this.liveContiguous.clear()
      this.persistence = null
    }
  }

  onSessionEvent(session, event) {
    const id = session?.id
    if (this.lifetime.signal.aborted || !id || typeof event?.type !== 'string') return
    const seq = validSeq(event.seq) ? event.seq : undefined
    if (seq !== undefined && seq < session.inheritedEventCount) return
    let state = this.live.get(id)
    if (!state) {
      const header = sessionHeader(session)
      let route
      try { route = session.requestContext?.() } catch { /* route will arrive in the log */ }
      const readable = typeof session.readEvents === 'function'
      state = { first: seq, high: undefined, fold: makeFold(header, event.type, route), pending: null, readable }
      this.live.set(id, state)
      Promise.resolve(this.store.markLiveSequence(id, seq ?? -1)).catch((e) => this.reportError('boundary', e))
      if (seq === 0 || (seq !== undefined && seq === session.inheritedEventCount)) {
        this.liveContiguous.add(id)
      } else if (seq !== undefined) {
        // A plugin can attach mid-attempt. Restore the unfinished turn before
        // consuming its settlement so retry IDs, timing and call names survive.
        const midStep = event.type.startsWith('assistant/') || event.type === 'tool/result' || event.type === 'llm/retry-started'
        if ((readable && event.type !== 'turn/start') || (this.persistence && midStep)) {
          state.pending = []
          this.seedLive(state, session, header).catch((e) => this.reportError('resume', e))
        }
        if (this.persistence || readable) {
          this.catchUp(header, state, session).catch((e) => this.reportError('gap', e))
        }
      }
    }
    if (seq !== undefined) {
      if (seq <= state.high) return
      // A missed notification must not be hidden by a later turn/end.
      // Keep the last contiguous checkpoint until the log can fill the gap.
      if (state.high !== undefined && seq > state.high + 1) {
        state.gap = true
        this.liveContiguous.delete(id)
      }
      state.high = seq
    }
    if (state.pending) state.pending.push(event)
    else this.recordLive(id, state, event)
    this.onChange?.(id)
  }

  /** Restore just the open turn. readEvents returns immutable references,
   * and its last fully closed turn bounds any older attempt's state. */
  async seedLive(state, session, header) {
    const cut = session.inheritedEventCount ?? 0
    let start = state.first
    const parts = []
    try {
      if (!state.readable) {
        for await (const page of pages(this.persistence, header.id, this.lifetime.signal, null, start)) {
          for (const event of page) {
            if (event.seq < start) state.fold.fold(event, false)
          }
          state.fold.discardSettled()
        }
        return
      }
      while (start > cut) {
        const from = Math.max(cut, start - READ_PAGE)
        const events = await session.readEvents(from, start)
        if (this.lifetime.signal.aborted) return
        const lastEnd = events.findLastIndex((e) => e.type === 'turn/end')
        parts.push(lastEnd < 0 ? events : events.slice(lastEnd + 1))
        if (lastEnd >= 0 || !events.length) break
        start = from
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        for (const event of parts[i]) state.fold.fold(event, false)
      }
    } finally {
      const pending = state.pending
      state.pending = null
      if (!this.lifetime.signal.aborted) {
        for (const event of pending) this.recordLive(header.id, state, event)
      }
    }
  }

  recordLive(id, state, event) {
    const fold = state.fold
    for (const output of fold.fold(event)) {
      switch (output.type) {
        case 'request': this.store.recordRequest(output.fact); break
        case 'tool': this.store.recordToolCall(output.fact); break
        case 'turn': this.store.recordTurn(output.marker); break
        case 'meta': this.store.recordSessionMeta(output.meta); break
      }
    }
    if (event.type === 'turn/end' || event.seq % HIGH_SEQ_EVERY === 0) {
      if (this.live.get(id) === state && this.liveContiguous.has(id)) this.recordHigh(id, event.seq)
      if (state.readable && fold.requests.size + fold.tools.size + fold.turns.length >= WRITE_BATCH) {
        fold.discardSettled()
      }
    }
  }

  recordHigh(id, seq, revision) {
    if (!validSeq(seq) || this.lifetime.signal.aborted) return
    return Promise.resolve(this.store.markSessionSeq?.(id, seq, revision))
      .catch((e) => this.reportError('high-water', e))
  }

  onSessionDisposed(session) {
    const id = session?.id
    if (!id || this.lifetime.signal.aborted) return
    const state = this.live.get(id)
    if (state && !state.pending && this.liveContiguous.has(id)) this.recordHigh(id, state.high)
    this.live.delete(id)
    this.liveContiguous.delete(id)
    this.onChange?.(id)
    // Deferred sessions and interrupted live streams need a final log read.
    if ((!state || state.gap) && this.persistence) {
      this.catchUp(sessionHeader(session)).catch((e) => this.reportError('close', e))
    }
  }

  /** Called in the serial wipe job. A pre-reset replay must not enqueue its
   * old tail or advance the new cursor after the wipe. */
  beginReset() {
    this.gaps.abort()
    this.gaps = new AbortController()
    this.liveContiguous.clear()
  }

  /** Re-record the undrained span when reset clears the persistent store. */
  snapshotLiveFacts() {
    const result = { requests: [], tools: [], turns: [], metas: [] }
    for (const { fold } of this.live.values()) {
      const facts = fold.flush()
      for (const row of facts.requests) result.requests.push(row)
      for (const row of facts.tools) result.tools.push(row)
      for (const row of facts.turns) result.turns.push(row)
      if (facts.meta) result.metas.push(facts.meta)
    }
    return result
  }

  async catchUp(header, state, session) {
    const signal = AbortSignal.any([this.lifetime.signal, this.gaps.signal])
    try {
      await this.reconcileGap(header, state, session, signal)
    } catch (error) {
      if (!signal.aborted) throw error
    }
  }

  async reconcileGap(header, state, session, signal) {
    const id = header.id
    const high = await this.store.sessionHighSeq?.(id) ?? -1
    const end = state?.first ?? Infinity
    if (signal.aborted) return
    if (high + 1 < end) {
      const { maxSeq, complete } = await this.replay(header, { after: high, end, live: session, signal })
      if (signal.aborted) return
      if (maxSeq > high) await this.recordHigh(id, maxSeq)
      if (!complete) return
    }
    if (signal.aborted) return
    this.status.deferredSessions = this.status.deferredSessions.filter((sid) => sid !== id)
    if (!state && !this.live.has(id)) await this.store.markBackfilled([id])
    if (state && !state.gap && this.live.get(id) === state) {
      this.liveContiguous.add(id)
      if (!state.pending) await this.recordHigh(id, state.high)
    }
  }

  async writeBatch(fold, after, dropRunning, final, signal) {
    signal.throwIfAborted()
    const facts = fold.flush({ afterSeq: after, dropRunning, drain: true })
    for (const row of facts.requests) this.store.recordRequest(row)
    for (const row of facts.tools) this.store.recordToolCall(row)
    for (const row of facts.turns) this.store.recordTurn(row)
    if (final && (facts.meta || after < 0)) {
      // Startup-only sessions can have nothing but permission events. Store
      // their identity too, so the high-water survives the next mount.
      this.store.recordSessionMeta(facts.meta ?? { id: fold.sessionId, parentId: fold.parentId, kind: fold.kind })
    }
    if (facts.requests.length || facts.tools.length || facts.turns.length) await this.store.flush?.()
  }

  /** Fold in pages to keep log payloads and pending store writes bounded.
   * If a high-water bisects an attempt, its earlier events still supply the
   * original attempt key, start time and model. Only the new span is saved. */
  async replay(header, { after = -1, end = Infinity, live, signal }) {
    let fold
    let maxSeq = -1
    let reachedEnd = !Number.isFinite(end) || end === 0 || end === live?.inheritedEventCount
    let count = 0
    outer: for await (const page of pages(this.persistence, header.id, signal, live, end)) {
      signal.throwIfAborted()
      for (const event of page) {
        if (!event || typeof event.type !== 'string') continue
        const seq = event.seq
        if (validSeq(seq)) {
          if (seq <= maxSeq) continue
          if (seq >= end) {
            reachedEnd = true
            break outer
          }
          if (maxSeq >= 0 && seq !== maxSeq + 1) throw new Error('Non-contiguous session log')
          maxSeq = Math.max(maxSeq, seq)
        }
        fold ??= makeFold(header, event.type)
        fold.fold(event, false)
        if (++count >= WRITE_BATCH) {
          count = 0
          await this.writeBatch(fold, after, true, false, signal)
        }
      }
    }
    signal.throwIfAborted()
    if (fold) await this.writeBatch(fold, after, Number.isFinite(end), true, signal)
    return { maxSeq, complete: reachedEnd || maxSeq >= end - 1 }
  }

  async backfill(persistence, sessions, signal, resetBoundaries) {
    if (this.status.running || signal?.aborted || this.lifetime.signal.aborted) return
    this.persistence = persistence
    signal = signal ? AbortSignal.any([this.lifetime.signal, signal]) : this.lifetime.signal
    this.status = { running: true, total: 0, done: 0, scannedSessions: 0, deferredSessions: [] }
    try {
      const { cursor } = await this.store.cursorState()
      const backfilled = new Set(cursor.backfilledSessions)
      const rows = await persistence.list(typeof persistence.open === 'function' ? { signal } : signal)
      signal.throwIfAborted()
      const entries = new Map()
      for (const item of rows ?? []) {
        const header = item?.header ?? item
        if (typeof header?.id === 'string' && header.id) entries.set(header.id, { header, snapshot: item })
      }
      // New sessions can have many committed events before the first
      // persistence flush. They also need a full prefix scan on reset,
      // because settled live facts are released in bounded batches.
      const active = new Map()
      for (const session of sessions?.list?.() ?? []) {
        const id = session?.id
        if (!id) continue
        active.set(id, session)
        if (!entries.has(id) && typeof session.readEvents === 'function' && validSeq(session.seq) && session.seq > 0) {
          entries.set(id, { header: sessionHeader(session), snapshot: {} })
        }
      }
      const current = (id) => typeof sessions?.get === 'function' ? sessions.get(id) : active.get(id)
      const targets = [...entries.values()].filter(({ header }) => !backfilled.has(header.id))
      this.status.total = targets.length
      const completed = []
      const flushCompleted = async () => {
        if (!signal.aborted && completed.length) await this.store.markBackfilled(completed.splice(0))
      }
      let next = 0
      const worker = async () => {
        while (!signal.aborted && next < targets.length) {
          const item = targets[next++]
          const { id } = item.header
          this.status.lastSessionId = id
          try {
            const live = current(id)
            const result = await this.scan(item, live, signal, resetBoundaries)
            if (signal.aborted) return
            if (result.complete) {
              completed.push(id)
              if (completed.length >= MARK_BATCH) await flushCompleted()
              this.status.scannedSessions++
            } else {
              const deferred = this.status.deferredSessions
              deferred.push(id)
              if (deferred.length > DEFERRED_LIST_CAP) deferred.shift()
            }
          } catch (error) {
            if (!signal.aborted) this.reportError('backfill', error)
          } finally {
            this.status.done++
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(this.concurrency, targets.length) }, worker))
      await flushCompleted()
      signal.throwIfAborted()
      await this.reconcileSweep(current, backfilled, entries, signal)
      if (!signal.aborted) await this.store.prune()
    } catch (error) {
      if (!signal.aborted) this.reportError('scan', error)
    } finally {
      this.status.running = false
    }
  }

  async scan({ header, snapshot }, live, signal, resetBoundaries, after = -1, previousRevision) {
    const id = header.id
    const state = this.live.get(id)
    // A previous activation's live boundary never owns this boot's tail.
    // A reset instead supplies the exact pre-wipe exclusive cutoff.
    let end = Infinity
    if (live) {
      const boundary = resetBoundaries?.get(id) ?? state?.first
        ?? (typeof live.readEvents === 'function' ? live.seq : undefined)
      if (!validSeq(boundary)) return { complete: false }
      end = boundary
    }
    const result = await this.replay(header, { after, end, live, signal })
    signal.throwIfAborted()
    const revision = !live && typeof snapshot.revision === 'string' ? snapshot.revision : undefined
    if (result.maxSeq > after || (result.maxSeq === after && revision && revision !== previousRevision)) {
      await this.recordHigh(id, result.maxSeq, revision)
    }
    if (state && !state.gap && this.live.get(id) === state && result.complete && live) {
      this.liveContiguous.add(id)
      if (!state.pending) await this.recordHigh(id, state.high)
    }
    return result
  }

  async reconcileSweep(current, backfilled, entries, signal) {
    const sweep = this.status.sweep = { checked: 0, replayed: 0 }
    if (typeof this.store.sessionHighSeq !== 'function') return
    for (const id of backfilled) {
      signal.throwIfAborted()
      const item = entries.get(id)
      if (!item) continue
      const live = current(id)
      if (live && typeof live.readEvents !== 'function') continue
      try {
        const high = await this.store.sessionHighSeq(id) ?? -1
        const { snapshot } = item
        sweep.checked++
        if (high >= 0) {
          const count = live ? live.seq : snapshot.eventCount
          if (validSeq(count) && count <= high + 1) continue
        }
        // JSONL exposes an opaque revision even when eventCount is absent.
        // File size alone cannot prove the content has stayed the same.
        const revision = !live && high >= 0 && typeof snapshot.revision === 'string'
          ? await this.store.sessionRevision?.(id) : undefined
        if (revision && revision === snapshot.revision) continue
        const { maxSeq } = await this.scan(item, live, signal, undefined, high, revision)
        if (maxSeq > high) sweep.replayed++
      } catch (error) {
        if (!signal.aborted) this.reportError('reconcile', error)
      }
    }
  }
}
