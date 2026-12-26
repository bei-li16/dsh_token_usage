import { todayKey } from '../contract.js'
import { createTrustFence } from './fence.js'

const PREFIX = '/usage-ledger/api'

const MAX_JSON_BODY_BYTES = 64 * 1024
const MAX_CUSTOM_SPAN_DAYS = 366

const METHODS = new Set(['summary', 'daily', 'heatmap', 'sessions', 'session', 'tools', 'status', 'reset'])
const GROUPS = new Set(['model', 'kind', 'tool'])
const GRANULARITIES = new Set(['day', 'hour'])

class LedgerApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength
    if (bytes > maxBytes) {
      throw new LedgerApiError(413, 'payload_too_large', `usage ledger: request body exceeds ${maxBytes} bytes`)
    }
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  if (!bytes) return undefined
  const body = Buffer.concat(chunks, bytes).toString('utf8')
  try {
    return JSON.parse(body)
  } catch {
    throw new LedgerApiError(400, 'bad_request', 'usage ledger: invalid json body')
  }
}

function writeJson(res, value, status = 200) {
  const data = JSON.stringify(value)
  res.statusCode = status
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(data)
}

function writeError(res, err) {
  const status = err instanceof LedgerApiError ? err.status : 500

  const message = err instanceof LedgerApiError ? err.message : 'internal error'
  const code = err instanceof LedgerApiError ? err.code : 'internal_error'
  writeJson(res, { ok: false, error: { code, message } }, status)
}

function parseDayKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? { y, m, d } : null
}

// Compare civil days in UTC so a DST change cannot affect the span.
function resolveDateRange(body) {
  const hasFrom = body.from !== undefined
  const hasTo = body.to !== undefined
  const fromParts = hasFrom && typeof body.from === 'string' ? parseDayKey(body.from) : null
  const to = hasTo ? body.to : todayKey()
  const toParts = typeof to === 'string' ? parseDayKey(to) : null
  if (hasFrom && fromParts === null) {
    throw new LedgerApiError(400, 'bad_request', 'usage ledger: from must be a valid YYYY-MM-DD date')
  }
  if (hasTo && toParts === null) {
    throw new LedgerApiError(400, 'bad_request', 'usage ledger: to must be a valid YYYY-MM-DD date')
  }
  if (fromParts !== null && toParts !== null) {
    if (to < body.from) {
      throw new LedgerApiError(400, 'bad_request', 'usage ledger: to must be >= from')
    }

    const spanDays = (Date.UTC(toParts.y, toParts.m - 1, toParts.d) - Date.UTC(fromParts.y, fromParts.m - 1, fromParts.d)) / 86_400_000 + 1
    if (spanDays > MAX_CUSTOM_SPAN_DAYS) {
      throw new LedgerApiError(400, 'bad_request', `usage ledger: date range spans more than ${MAX_CUSTOM_SPAN_DAYS} days`)
    }
  }
  const out = {}
  if (hasFrom) out.from = body.from
  if (hasTo) out.to = body.to
  return out
}

function clampInt(value, fallback, min, max) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function splitModelRef(ref) {
  const i = ref.indexOf('/')
  return i >= 0 ? { provider: ref.slice(0, i), model: ref.slice(i + 1) } : { provider: '', model: ref }
}

// Model metadata is optional. Coalesce concurrent requests, cache misses
// briefly, and never keep the timers alive after a response or a teardown.
function createModelResolver(getService, signal) {
  const cache = new Map()
  const inFlight = new Map()
  const catalogs = new Map()

  async function timed(operation, deadline) {
    if (signal?.aborted || Date.now() >= deadline) return
    let timer
    let abort
    try {
      const timeout = new Promise(resolve => {
        abort = () => resolve(undefined)
        timer = setTimeout(abort, Math.max(1, deadline - Date.now()))
        signal?.addEventListener('abort', abort, { once: true })
      })
      return await Promise.race([operation(), timeout])
    } catch {
      return undefined
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }

  async function lookup(service, ref, deadline) {
    const { provider, model } = splitModelRef(ref)
    const info = await timed(() => service.resolveModelInfo?.(provider, model), deadline)
    if (typeof info?.name === 'string' && info.name.trim()) return info.name.trim()
    if (typeof service.listModels !== 'function') return
    if (!catalogs.has(provider)) {
      const task = timed(() => service.listModels(provider), deadline).finally(() => catalogs.delete(provider))
      catalogs.set(provider, task)
    }
    const list = await catalogs.get(provider)
    const name = Array.isArray(list) && list.find(row => row?.id === model)?.name
    return typeof name === 'string' ? name.trim() : undefined
  }

  return async function resolveNames(refs) {
    const names = Object.create(null)
    const todo = []
    const now = Date.now()
    for (const ref of new Set(refs)) {
      if (typeof ref !== 'string' || !ref || ref === '(unknown)') continue
      const hit = cache.get(ref)
      if (!hit || hit.until <= now) todo.push(ref)
      else if (hit.name) names[ref] = hit.name
    }
    if (!todo.length || signal?.aborted) return names
    let service
    try { service = getService?.() } catch { return names }
    if (!service) return names
    let cursor = 0
    const deadline = now + 2000
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => {
      while (cursor < todo.length && Date.now() < deadline && !signal?.aborted) {
        const ref = todo[cursor++]
        if (!inFlight.has(ref)) {
          const task = lookup(service, ref, deadline).then(name => {
            cache.delete(ref)
            cache.set(ref, { name, until: Date.now() + (name ? 300_000 : 15_000) })
            if (cache.size > 512) cache.delete(cache.keys().next().value)
            return name
          }).finally(() => inFlight.delete(ref))
          inFlight.set(ref, task)
        }
        const name = await inFlight.get(ref)
        if (name) names[ref] = name
      }
    }))
    return names
  }
}

function modelRef(row) {
  if (typeof row?.model !== 'string' || !row.model) return ''
  return row.provider ? row.provider + '/' + row.model : row.model
}

export function buildLedgerRoute(deps) {
  const { store, collector, trust, isRebuilding, resetAndRescan } = deps
  const config = deps.config ?? {}
  const logger = deps.logger
  const resolveNames = createModelResolver(deps.llm, deps.signal)
  const fence = createTrustFence(typeof trust === 'function' ? trust : () => ({ trustedHosts: [] }))
  const defaultHeatmapWeeks = clampInt(config.heatmapWeeks, 52, 1, 260)

  const logWarn = (err) => {
    try {
      logger?.warn?.(err instanceof Error ? err : new Error(String(err)))
    } catch { /* Logging is optional. */ }
  }

  const currentStatus = () => {
    const st = store.status()
    const live = collector?.status ?? {}
    return { ...st, version: deps.version, backfill: { ...(st?.backfill ?? {}), ...live } }
  }

  const handlers = {
    summary: async () => store.summary(),

    daily: async (body) => {
      const q = resolveDateRange(body)
      if (body.group !== undefined) {
        if (!GROUPS.has(body.group)) {
          throw new LedgerApiError(400, 'bad_request', 'usage ledger: group must be one of model|kind|tool')
        }
        q.group = body.group
      }
      if (body.granularity !== undefined) {
        if (!GRANULARITIES.has(body.granularity)) {
          throw new LedgerApiError(400, 'bad_request', 'usage ledger: granularity must be one of day|hour')
        }
        q.granularity = body.granularity
      }
      const result = await store.daily(q)
      if ((q.group ?? result.group) === 'model') {
        const keys = result.groupTotals?.map(g => g.key)
          ?? result.buckets?.flatMap(b => Object.keys(b.groups ?? {}))
        const groupNames = await resolveNames(keys)
        if (Object.keys(groupNames).length) return { ...result, groupNames }
      }
      return result
    },

    heatmap: async (body) => store.heatmap({ weeks: clampInt(body.weeks, defaultHeatmapWeeks, 1, 260) }),

    sessions: async (body) => {
      const q = {
        limit: clampInt(body.limit, 50, 1, 200),
        offset: clampInt(body.offset, 0, 0, Number.MAX_SAFE_INTEGER),
      }
      if (typeof body.q === 'string' && body.q !== '') q.q = body.q
      if (body.sort === 'tokens' || body.sort === 'recent') q.sort = body.sort
      return store.sessions(q)
    },

    session: async (body) => {
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      if (id === '') {
        throw new LedgerApiError(400, 'bad_request', 'usage ledger: session needs a non-empty id')
      }
      const detail = await store.sessionDetail(id, { compact: body.compact === true })
      const childIds = detail.children?.map(row => row?.id).filter(Boolean) ?? []
      const [extra, names] = await Promise.all([
        Promise.resolve().then(() => deps.sessionView?.calculate(id, childIds)).catch(logWarn),
        resolveNames(detail.byModel?.map(modelRef)),
      ])

      // Decorate a fresh response so the store cache stays unchanged.
      const rates = extra?.childRates
      return {
        ...detail,
        context: extra?.context ?? null,
        composition: extra?.composition ?? null,
        partial: Boolean(extra?.partial || (deps.sessionView && !extra)),
        children: detail.children?.map(child => {
          const rate = rates instanceof Map ? rates.get(child.id) : rates?.[child.id]
          return {
            ...child,
            avgFirstTokenMs: Number.isFinite(rate?.avgFirstTokenMs) ? rate.avgFirstTokenMs : null,
            tokensPerSecond: Number.isFinite(rate?.tokensPerSecond) ? rate.tokensPerSecond : null,
          }
        }),
        byModel: detail.byModel?.map(row => {
          const name = names[modelRef(row)]
          return name ? { ...row, name } : row
        }),
      }
    },

    tools: async (body) => store.tools(resolveDateRange(body)),

    status: async () => currentStatus(),

    reset: async () => {

      if (collector?.status?.running && !isRebuilding()) {
        throw new LedgerApiError(409, 'conflict', 'usage ledger: backfill already running')
      }
      await resetAndRescan()
      return currentStatus()
    },
  }

  const handler = async (req, res) => {
    try {

      let trusted = false
      try {
        trusted = fence.isTrusted(req)
      } catch (err) {
        logWarn(err)
        trusted = false
      }
      if (!trusted) {
        writeJson(res, { ok: false, error: { code: 'forbidden', message: 'untrusted host' } }, 403)
        return
      }

      const url = req.url ?? ''
      const path = url.split(/[?#]/, 1)[0] ?? ''
      const rest = path.startsWith(PREFIX) ? path.slice(PREFIX.length) : ''
      const sub = rest.startsWith('/') ? rest.slice(1).split('/')[0] : ''
      if (!METHODS.has(sub)) {
        throw new LedgerApiError(404, 'not_found', `unknown endpoint ${sub === '' ? path : `${PREFIX}/${sub}`}`)
      }
      const method = req.method ?? 'GET'
      if (method !== 'POST') {
        throw new LedgerApiError(405, 'method_not_allowed', 'usage ledger: POST only')
      }
      const parsed = await readJsonBody(req)
      const body = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      const value = await handlers[sub](body)
      writeJson(res, { ok: true, value })
    } catch (err) {

      if (!(err instanceof LedgerApiError)) logWarn(err)
      if (!res.headersSent && !res.destroyed) writeError(res, err)
    }
  }

  return { kind: 'prefix', path: PREFIX, handler }
}
