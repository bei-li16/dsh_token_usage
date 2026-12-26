/** Fold one canonical session log into idempotent request, tool and turn facts.
 * A live caller consumes immutable updates. Replay callers accumulate mutable
 * records and normalize them once per batch, preserving in-flight step state.
 */
import { normalizeRequestFact, normalizeToolFact, dayKey, usageOf } from '../contract.js'

/** Route extraction: message.source is authoritative per call, else request/context shapes. */
function routeOf(x) {
  const source = x?.message?.source ?? x?.source ?? x?.request ?? x?.context ?? x
  return {
    provider: typeof source?.provider === 'string' ? source.provider : '',
    model: typeof source?.model === 'string' ? source.model : '',
  }
}

/** Whether one stream chunk carries the model's first output token (mirrors isTokenDelta). */
function isTokenDelta(chunk) {
  switch (chunk?.type) {
    case 'text-delta': case 'reasoning-delta': return typeof chunk.text === 'string' && chunk.text !== ''
    case 'tool-call-delta': return Boolean(chunk.argumentsDelta || chunk.name)
    default: return false
  }
}

/** First-token time of one packed delta run (mirrors runFirstTokenTime). */
function runFirstTokenTime(run) {
  if (run?.type === 'tool-call-chunks' && run.name !== undefined) return run.time0
  const fragments = run?.type === 'tool-call-chunks' ? run.args : run?.texts
  if (!Array.isArray(fragments)) return undefined
  let time = Number(run.time0)
  for (let i = 0; i < fragments.length; i++) {
    if (i > 0) time += Number(run.dt?.[i - 1]) || 0
    if (fragments[i] !== '') return time
  }
  return undefined
}

/** First-token time of one compact attempt stream (mirrors streamFirstTokenTime). */
function streamFirstTokenTime(stream) {
  for (const r of Array.isArray(stream) ? stream : []) {
    const t = r?.type === 'chunk' ? (isTokenDelta(r.chunk) ? r.time : undefined) : runFirstTokenTime(r)
    if (typeof t === 'number' && Number.isFinite(t)) return t
  }
  return undefined
}

/** First-token time carried by one live `assistant/chunk` payload (mirrors chunkFirstTokenTime). */
function chunkFirstTokenTime(data, fallback) {
  const c = data?.chunk
  if (!c) return undefined
  const timed = c.chunk && typeof c.time === 'number' ? c : null
  if (!isTokenDelta(timed ? timed.chunk : c)) return undefined
  return timed ? timed.time : typeof c.time === 'number' ? c.time : fallback
}

/** Last usage chunk inside one compact stream (final report wins). */
export function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let i = stream.length - 1; i >= 0; i--) {
    const record = stream[i]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') return record.chunk.usage ?? record.chunk
  }
}

/** Provider-reported completion tokens, or null when unreported/invalid. */
function usageOutputTokens(x) {
  const u = x?.usage ?? x
  const value = u?.outputTokens ?? u?.output_tokens ?? u?.completion_tokens
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

// ── the fold ────────────────────────────────────────────────────────────────

export class RequestFold {
  /**
   * @param {{sessionId: string, parentId?: string|null, kind?: 'main'|'subagent'|'workflow',
   *          route?: {provider?: string, model?: string}}} opts
   */
  constructor(opts) {
    this.sessionId = opts.sessionId
    this.parentId = typeof opts.parentId === 'string' && opts.parentId !== '' ? opts.parentId : null
    this.kind = opts.kind === 'workflow' || opts.kind === 'subagent' ? opts.kind : (this.parentId ? 'subagent' : 'main')
    /** Current route, seeded by the caller (live requestContext()) when known. */
    this.route = { provider: opts.route?.provider ?? '', model: opts.route?.model ?? '' }
    this.effort = ''
    /** @type {Map<string, object>} newest request record per `${turn}:${step}` */
    this.byKey = new Map()
    /** @type {Map<string, object>} every MUTABLE request record by fact id
     *  (the flush source; normalized copies are emitted, never stored) */
    this.requests = new Map()
    this.lastSeq = -1
    this.metaSeq = -1
    /** @type {Map<string, object>} tool facts by callId */
    this.tools = new Map()
    /** @type {object[]} turn markers, in event order */
    this.turns = []
    this.label = ''
    this.title = ''
    this.lastMetaName = ''
  }

  /** Base fields shared by every fact this fold emits. */
  base() {
    return { sessionId: this.sessionId, parentId: this.parentId, kind: this.kind }
  }

  emitRequest(rec, out) {
    rec.seq = this.lastSeq
    this.requests.set(rec.id, rec)
    out?.push({ type: 'request', fact: normalizeRequestFact(rec) })
  }

  emitTool(rec, out) {
    rec.seq = this.lastSeq
    out?.push({ type: 'tool', fact: normalizeToolFact(rec) })
  }

  /**
   * Fold one session-log event. Never throws. Returns an array of outputs:
   * `{type:'request',fact}` / `{type:'tool',fact}` / `{type:'turn',marker}` /
   * `{type:'meta',meta}` — empty for unknown or evidence-free events.
   */
  fold(ev, emit = true) {
    const out = emit ? [] : null
    if (!ev || typeof ev.type !== 'string') return out
    if (Number.isSafeInteger(ev.seq) && ev.seq >= 0) this.lastSeq = ev.seq
    try {
      return this.foldUnsafe(ev, out)
    } catch {
      return out
    }
  }

  foldUnsafe(ev, out) {
    const d = ev.data ?? {}
    const turn = Number.isFinite(d.turn) ? d.turn : 0
    const step = Number.isFinite(d.step) ? d.step : 0
    const key = `${turn}:${step}`

    switch (ev.type) {
      case 'request/context': {
        const r = routeOf(d)
        if (r.provider) this.route.provider = r.provider
        if (r.model) this.route.model = r.model
        for (const rec of this.byKey.values()) {
          if (rec.status !== 'running') continue
          if (r.provider) rec.provider = r.provider
          if (r.model) rec.model = r.model
        }
        return out
      }
      case 'request/header': {
        const e = d.header?.config?.reasoningEffort
        if (d.header?.config && this.effort !== e) {
          this.effort = typeof e === 'string' ? e : ''
          for (const rec of this.byKey.values()) {
            if (rec.status === 'running' && rec.effort !== this.effort) {
              rec.effort = this.effort
              this.emitRequest(rec, out)
            }
          }
        }
        return out
      }
      case 'step/start': {
        if (!this.byKey.has(key)) this.openRecord(key, turn, step, 0, ev, d, out)
        return out
      }
      case 'llm/retry-started': {
        const previous = this.byKey.get(key)
        if (previous && previous.status === 'running') {
          previous.status = 'failed'
          previous.finishedAt = ev.time
          this.emitRequest(previous, out)
        }
        const attempt = previous ? previous.attempt + 1 : (Number.isSafeInteger(d.retry) ? d.retry : 0)
        this.openRecord(key, turn, step, attempt, ev, d, out, previous?.stepFirst)
        return out
      }
      case 'assistant/chunk':
        return this.foldStreamEvidence(ev, d, key, turn, step, out, 'chunk')
      case 'assistant/message':
        return this.foldStreamEvidence(ev, d, key, turn, step, out, 'message')
      case 'assistant/attempt':
        return this.foldStreamEvidence(ev, d, key, turn, step, out, 'attempt')
      case 'turn/end': {
        for (const [stepKey, rec] of this.byKey) {
          if (rec.turn !== turn) continue
          this.byKey.delete(stepKey)
          if (rec.status === 'running') {
            rec.status = 'interrupted'
            rec.finishedAt = ev.time
            this.emitRequest(rec, out)
          }
        }
        const marker = {
          ...this.base(), time: ev.time, day: dayKey(ev.time),
          seq: typeof ev.seq === 'number' && Number.isFinite(ev.seq) ? ev.seq : undefined,
        }
        this.turns.push(marker)
        out?.push({ type: 'turn', marker })
        return out
      }
      case 'compaction/summary': {
        const u = usageOf(d.usage ?? d)
        const rec = {
          ...this.base(),
          id: `${this.sessionId}:compaction:${typeof ev.seq === 'number' ? ev.seq : this.requests.size}`,
          turn: 0, step: 0, attempt: 0,
          time: ev.time, finishedAt: ev.time,
          provider: typeof d.provider === 'string' ? d.provider : '',
          model: typeof d.model === 'string' ? d.model : '',
          effort: '', status: 'completed',
          ...u, firstTokenMs: null, decodeMs: null, estimated: false,
          compaction: true,
        }
        this.emitRequest(rec, out)
        return out
      }
      case 'tool/call': {
        const callId = typeof d.callId === 'string' ? d.callId : ''
        if (callId === '') return out
        const rec = {
          ...this.base(),
          id: `${this.sessionId}:${callId}`,
          turn, step, name: String(d.name ?? ''),
          time: ev.time, finishedAt: null, status: 'running', durationMs: null,
        }
        this.tools.set(callId, rec)
        this.emitTool(rec, out)
        return out
      }
      case 'tool/result': {
        const callId = d.message?.source?.callId ?? d.message?.toolCallId ?? d.callId
        if (typeof callId !== 'string' || !callId) return out
        let rec = this.tools.get(callId)
        if (!rec) {
          rec = {
            ...this.base(),
            id: `${this.sessionId}:${callId}`,
            turn, step, name: typeof d.message?.name === 'string' ? d.message.name : '',
            time: ev.time, finishedAt: null, status: 'running', durationMs: null,
          }
          this.tools.set(callId, rec)
        }
        rec.finishedAt = ev.time
        rec.status = (d.message?.isError === true || d.error) ? 'failed' : 'completed'
        rec.durationMs = rec.finishedAt - rec.time
        this.emitTool(rec, out)
        return out
      }
      case 'subagent/descriptor': {
        const label = typeof d.label === 'string' ? d.label.trim() : ''
        if (!label) return out
        if (!this.label) this.label = label
        return this.metaOutput(out)
      }
      case 'session/title': {
        const title = typeof d.title === 'string' ? d.title.trim() : ''
        if (!title) return out
        this.title = title
        return this.metaOutput(out)
      }
      default:
        return out
    }
  }

  /** Open one running request record (`${sessionId}:${turn}:${step}:${attempt}`). */
  openRecord(key, turn, step, attempt, ev, d, out, stepFirst) {
    const r = routeOf(d)
    const rec = {
      ...this.base(),
      id: `${this.sessionId}:${turn}:${step}:${attempt}`,
      turn, step, attempt, stepFirst,
      time: ev.time, finishedAt: null,
      provider: r.provider || this.route.provider || '',
      model: r.model || this.route.model || '',
      effort: this.effort, status: 'running',
      inputTokens: 0, outputTokens: 0, reasoningTokens: 0,
      cacheReadTokens: 0, cacheWriteTokens: 0, providerTotal: null,
      firstTokenMs: null, decodeMs: null, estimated: false,
    }
    this.byKey.set(key, rec)
    this.emitRequest(rec, out)
    return rec
  }

  /** A stream can contain thousands of deltas. After TTFT is known,
   * only a changed route, usage report or settlement modifies the fact. */
  foldStreamEvidence(ev, d, key, turn, step, out, phase) {
    const chunk = d.chunk?.chunk ?? d.chunk
    const isChunk = phase === 'chunk'
    const current = this.byKey.get(key)
    const rec = current ?? this.openRecord(key, turn, step, 0, ev, d, null)
    if (isChunk && rec.status !== 'running') return out
    let changed = !current
    const route = routeOf(d)
    if (route.provider && route.provider !== rec.provider) {
      rec.provider = route.provider
      changed = true
    }
    if (route.model && route.model !== rec.model) {
      rec.model = route.model
      changed = true
    }
    const usage = isChunk
      ? (chunk?.type === 'usage' ? chunk : undefined)
      : (d.usage ?? streamUsage(d.stream))
    if (usage) {
      Object.assign(rec, usageOf(usage))
      changed = true
    }
    if (rec.firstTokenMs === null) {
      const tokenAt = streamFirstTokenTime(d.stream) ?? chunkFirstTokenTime(d, ev.time)
      if (Number.isFinite(tokenAt)) {
        rec.stepFirst ??= tokenAt
        rec.firstTokenMs = Math.max(0, tokenAt - rec.time)
        changed = true
      }
    }
    if (isChunk) {
      if (changed) this.emitRequest(rec, out)
      return out
    }
    rec.finishedAt = ev.time
    rec.status = phase === 'attempt' ? 'failed' : d.interrupted === true ? 'interrupted' : 'completed'
    // The step's earliest token survives retries. DSH closes the decode
    // window only on an assembled message with top-level completion usage.
    if (rec.status === 'completed' && rec.stepFirst !== undefined && usageOutputTokens(d.usage) !== null) {
      rec.decodeMs = Math.max(0, rec.finishedAt - rec.stepFirst)
    }
    this.emitRequest(rec, out)
    return out
  }

  /** Session-name hint output (label beats title), deduped by emitted name. */
  metaOutput(out) {
    const name = this.label || this.title
    if (!name || name === this.lastMetaName) return out
    this.lastMetaName = name
    this.metaSeq = this.lastSeq
    out?.push({ type: 'meta', meta: { id: this.sessionId, parentId: this.parentId, kind: this.kind, name } })
    return out
  }

  /** Modern live sessions can replay their committed in-memory prefix
   * during reset. Retain only open work between these checkpoints. */
  discardSettled() {
    for (const [id, rec] of this.requests) {
      if (rec.status !== 'running') this.requests.delete(id)
    }
    for (const [id, rec] of this.tools) {
      if (rec.status !== 'running') this.tools.delete(id)
    }
    this.turns.length = 0
  }

  /** Only publish changes above the committed high-water. The older
   * prefix seeds the active attempt/route, first-token time and tool names.
   * A batch drain frees settled rows, retaining all out-of-window openers. */
  flush({ dropRunning = false, afterSeq = -1, drain = false } = {}) {
    const requests = []
    const tools = []
    const include = (rec) => afterSeq < 0 || rec.seq > afterSeq
    for (const [id, rec] of this.requests) {
      if (dropRunning && rec.status === 'running') continue
      if (include(rec)) requests.push(normalizeRequestFact(rec))
      if (drain) this.requests.delete(id)
    }
    for (const [id, rec] of this.tools) {
      if (dropRunning && rec.status === 'running') continue
      if (include(rec)) tools.push(normalizeToolFact(rec))
      if (drain) this.tools.delete(id)
    }
    const turns = afterSeq < 0 ? this.turns.slice() : this.turns.filter(include)
    if (drain) this.turns.length = 0
    const meta = this.lastMetaName && (afterSeq < 0 || this.metaSeq > afterSeq)
      ? { id: this.sessionId, parentId: this.parentId, kind: this.kind, name: this.lastMetaName }
      : null
    return { requests, tools, turns, meta }
  }
}
