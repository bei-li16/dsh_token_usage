import { setImmediate as yieldLoop } from 'node:timers/promises'
import { createSessionAccumulator, mergeUsageCompositions } from './compose.js'

const PAGE_SIZE = 500
const MAX_PARTS = 1024
const MAX_TREES = 32

function stamp(snapshot) {
  if (snapshot?.revision != null) return snapshot.revision
  if (snapshot?.eventCount == null && snapshot?.sizeBytes == null) return null
  return String(snapshot.eventCount) + '/' + String(snapshot.sizeBytes)
}

function remember(map, key, value, limit) {
  map.delete(key)
  map.set(key, value)
  if (map.size > limit) map.delete(map.keys().next().value)
}

async function readPart(persistence, id, withRates, signal) {
  const accumulator = createSessionAccumulator(withRates)
  if (typeof persistence.open === 'function') {
    const handle = await persistence.open(id, 'read', { signal })
    try {
      const cut = Number.isSafeInteger(handle.inheritedEventCount) ? Math.max(0, handle.inheritedEventCount) : 0
      let offset = cut
      let deadline = performance.now() + 8
      while (!signal.aborted) {
        const slice = await handle.read(offset, PAGE_SIZE, { signal })
        if (!Array.isArray(slice?.events)) throw new Error('Invalid session page')
        if (!slice.events.length) break
        accumulator.page(slice.events, cut)
        offset += slice.events.length
        if (performance.now() >= deadline) {
          await yieldLoop()
          deadline = performance.now() + 8
        }
      }
    } finally {
      await handle.close()
    }
  } else if (typeof persistence.inspect === 'function') {
    const log = await persistence.inspect(id)
    accumulator.page(log?.events ?? [], log?.inheritedEventCount)
  } else {
    return null
  }
  return signal.aborted ? null : accumulator.result()
}

const emptyView = () => ({ context: null, composition: null, childRates: new Map() })

/** Cache only small, derived values. A change in one descendant does not
 * invalidate the rest of the tree. Host events invalidate immediately;
 * revision probes also detect updates made while no listener was attached. */
export function createSessionViewCalculator(deps = {}) {
  const ttl = deps.ttlMs > 0 ? deps.ttlMs : 60_000
  const probeInterval = deps.metadataTtlMs ?? 0
  const parts = new Map()
  const trees = new Map()
  const pending = new Map()
  const running = new Map()
  let controller = new AbortController()
  let lastSource
  let listInFlight

  function clear() {
    controller.abort()
    controller = new AbortController()
    pending.clear()
    running.clear()
    trees.clear()
    parts.clear()
    listInFlight = undefined
    lastSource = undefined
  }

  function invalidate(id) {
    parts.delete(id)
    // Don't repopulate from a read started before an event was delivered.
    pending.delete(id)
  }

  async function revisions(source, ids, signal) {
    if (typeof source.stat === 'function' && (ids.length <= 4 || !source.list)) {
      const stamps = new Map()
      for (const id of ids) stamps.set(id, stamp(await source.stat(id, { signal })))
      return stamps
    }
    if (typeof source.list !== 'function') return new Map()
    if (!listInFlight) {
      const task = Promise.resolve().then(async () => {
        const snapshots = await source.list(typeof source.open === 'function' ? { signal } : signal)
        const stamps = new Map()
        for (const row of snapshots ?? []) stamps.set(row?.header?.id ?? row?.id, stamp(row))
        return stamps
      }).finally(() => {
        if (listInFlight === task) listInFlight = undefined
      })
      listInFlight = task
    }
    return listInFlight
  }

  async function part(source, id, revision, withRates, signal) {
    const old = parts.get(id)
    if (old && old.revision === revision && (!withRates || old.value.rates)
        && (revision != null || Date.now() - old.at < ttl)) {
      remember(parts, id, old, MAX_PARTS)
      return old.value
    }
    const active = pending.get(id)
    if (active && active.revision === revision && (!withRates || active.withRates)) return active.task
    const entry = { revision, withRates }
    entry.task = readPart(source, id, withRates, signal).then(value => {
      if (value && pending.get(id) === entry) {
        remember(parts, id, { revision, at: Date.now(), value }, MAX_PARTS)
      }
      return value
    }).catch(() => null).finally(() => {
      if (pending.get(id) === entry) pending.delete(id)
    })
    pending.set(id, entry)
    return entry.task
  }

  async function assemble(source, id, ids, signal) {
    const last = trees.get(id)
    const sameTree = last && last.ids.length === ids.length && ids.every((member, i) => last.ids[i] === member)
    const canReuse = sameTree && ids.every((member, i) => parts.get(member)?.value === last.members[i])
    // Only the mounted host enables a grace period. Its live event listener
    // immediately invalidates the changed member, even inside this window.
    if (canReuse && Date.now() - last.at < Math.min(ttl, probeInterval)) {
      return last.result
    }
    let stamps
    try {
      stamps = await revisions(source, ids, signal)
    } catch {
      stamps = new Map()
    }
    const members = []
    const childRates = new Map()
    let complete = true
    for (const member of ids) {
      if (signal.aborted) return emptyView()
      const value = await part(source, member, stamps.get(member) ?? null, member !== id, signal)
      if (!value) complete = false
      members.push(value)
      if (member !== id && value?.rates) childRates.set(member, value.rates)
    }
    if (signal.aborted) return emptyView()
    if (complete && sameTree && members.every((value, i) => value === last.members[i])) {
      last.at = Date.now()
      return last.result
    }
    const result = {
      context: members[0]?.context ?? null,
      composition: mergeUsageCompositions(members.map(value => value?.composition)),
      partial: !complete,
      childRates,
    }
    if (complete && ids.length <= MAX_PARTS) {
      remember(trees, id, { at: Date.now(), ids, members, result }, MAX_TREES)
    }
    return result
  }

  return {
    invalidate,
    clear,
    async calculate(id, childIds = []) {
      if (typeof id !== 'string' || !id) return emptyView()
      try {
        const source = deps.getPersistence?.()
        if (!source) return emptyView()
        if (lastSource && lastSource !== source) clear()
        lastSource = source
        const ids = [id]
        const seen = new Set(ids)
        for (const child of Array.isArray(childIds) ? childIds : []) {
          if (typeof child !== 'string' || !child || seen.has(child)) continue
          seen.add(child)
          ids.push(child)
        }
        const key = JSON.stringify(ids)
        const existing = running.get(key)
        if (existing) return await existing
        const task = assemble(source, id, ids, controller.signal).finally(() => {
          if (running.get(key) === task) running.delete(key)
        })
        running.set(key, task)
        return await task
      } catch {
        return emptyView()
      }
    },
  }
}
