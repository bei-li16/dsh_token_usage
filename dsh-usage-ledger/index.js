import manifest from './package.json' with { type: 'json' }
import { createLedgerStore } from './src/db/store.js'
import { LedgerCollector } from './src/collector/collector.js'
import { buildLedgerRoute } from './src/routes/routes.js'
import { createSessionViewCalculator } from './src/session-view/calculator.js'

export const name = 'dsh-usage-ledger'
export const inject = ['webServer', 'sessionPersistence', 'sessions', 'storageDomain']

function integer(value, fallback, min, max) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return fallback
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

function normalizeConfig(c) {
  return {
    retentionDays: integer(c?.retentionDays, 30, 1, 3650),
    heatmapWeeks: integer(c?.heatmapWeeks, 52, 4, 260),
    backfillConcurrency: integer(c?.backfillConcurrency, 4, 1, 16),
    factsDbPath: typeof c?.factsDbPath === 'string' ? c.factsDbPath.trim() : '',
  }
}

// The log length is exclusive. The highest live sequence is inclusive and
// may be ahead of persistence while the host is collecting a write batch.
export function resetReplayBoundary(persistedEnd, liveHighSeq) {
  const end = Number.isSafeInteger(persistedEnd) && persistedEnd >= 0 ? persistedEnd : -1
  return Number.isSafeInteger(liveHighSeq) && liveHighSeq >= 0 ? Math.max(end, liveHighSeq + 1) : end
}

// A toggle can re-import this module before asynchronous cleanup has ended.
// Share only the closing promise. Never keep a mounted host or store globally.
const CLOSING = Symbol.for('dsh-usage-ledger.close')
function previousClose() {
  const legacy = globalThis.__dshUsageLedgerStoreV2
  if (!legacy) return globalThis[CLOSING]
  delete globalThis.__dshUsageLedgerStoreV2
  return Promise.resolve(globalThis[CLOSING]).then(() => legacy.dispose?.())
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  ctx.effect(() => {
    const { logger, sessionPersistence, sessions, storageDomain, webServer } = ctx
    const warn = error => logger?.warn?.('[dsh-usage-ledger] ' + (error?.message ?? String(error)))
    const store = createLedgerStore({ storageDomain, config, logger, waitForClose: previousClose() })
    const sessionView = createSessionViewCalculator({
      getPersistence: () => sessionPersistence,
      metadataTtlMs: 3000,
    })
    const collector = new LedgerCollector({
      store, logger, concurrency: config.backfillConcurrency, onChange: sessionView.invalidate,
    })
    const lifetime = new AbortController()
    const { signal } = lifetime
    let rebuilding
    let boot
    let stop
    let unregister
    let closing

    function scan(boundaries) {
      // Set backfill.running before the asynchronous domain open settles.
      // The collector waits on the store's cursor before reading any logs.
      return collector.backfill(sessionPersistence, sessions, signal, boundaries)
    }

    async function rebuild() {
      const previous = await store.liveSequences()
      signal.throwIfAborted()
      let boundaries
      await store.reset(() => {
        signal.throwIfAborted()
        boundaries = new Map()
        for (const { id, seq } of sessions.list()) {
          const end = Number.isSafeInteger(seq) && seq >= 0 ? seq : previous.get(id)
          boundaries.set(id, resetReplayBoundary(end, collector.liveHighSeqOf(id)))
        }
        // Sample inside the write queue. Enqueue these buffered facts behind
        // the wipe, before newer live events can supersede their final state.
        collector.beginReset()
        sessionView.clear()
        const live = collector.snapshotLiveFacts()
        for (const row of live.metas) store.recordSessionMeta(row)
        for (const row of live.requests) store.recordRequest(row)
        for (const row of live.tools) store.recordToolCall(row)
        for (const row of live.turns) store.recordTurn(row)
        return boundaries
      })
      await scan(boundaries)
      await store.flush()
    }

    function close() {
      if (closing) return closing
      lifetime.abort()
      try { unregister?.() } catch (error) { warn(error) }
      try { stop?.() } catch (error) { warn(error) }
      sessionView.clear()
      closing = Promise.allSettled([boot, rebuilding]).then(() => store.dispose()).catch(warn).finally(() => {
        if (globalThis[CLOSING] === closing) delete globalThis[CLOSING]
      })
      globalThis[CLOSING] = closing
      return closing
    }

    try {
      unregister = webServer.register(buildLedgerRoute({
        store, collector, sessionView, config, logger, signal, version: manifest.version,
        // Optional services must be looked up through the traced context.
        trust: () => ({
          trustedHosts: ctx.get('webRuntime')?.trustedHosts ?? ctx.get('webStartup')?.trustedHosts ?? [],
          bindHost: webServer.host,
          protocol: webServer.protocol ?? 'http:',
        }),
        llm: () => ctx.get('llm'),
        isRebuilding: () => Boolean(rebuilding),
        resetAndRescan: () => rebuilding ??= rebuild().finally(() => { rebuilding = undefined }),
      }))
      stop = collector.start(ctx)
      boot = scan().catch(error => { if (!signal.aborted) warn(error) })
      return close
    } catch (error) {
      void close()
      throw error
    }
  }, 'dsh-usage-ledger')
}
