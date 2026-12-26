// Rolling SQLite detail and permanent upsert anchors. SQLite is optional even
// at module load time: some Electron builds omit the node:sqlite builtin.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** 解析 SQLite 文件位置：config.factsDbPath 优先，否则落到 DSH_HOME /
 *  DSH_PROFILE_DIR / cwd 的 storages 下。目录递归预建。 */
export function resolveFactsDbPath(configured) {
  if (typeof configured === 'string' && configured !== '') return configured
  const base = process.env.DSH_HOME ?? process.env.DSH_PROFILE_DIR ?? process.cwd()
  return join(base, 'storages', 'usage-ledger-facts.db')
}

const DDL = `
-- Only populated while the host KV domain cannot open. Detail remains
-- queryable and the last unacknowledged fact per id survives a restart.
CREATE TABLE IF NOT EXISTS pending_rollup (
  identity TEXT PRIMARY KEY,
  payload TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS request (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  parent_id TEXT,
  kind TEXT NOT NULL DEFAULT 'main',
  turn INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL DEFAULT 0,
  time INTEGER NOT NULL,
  finished_at INTEGER,
  day TEXT NOT NULL,
  hour TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  effort TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  provider_total INTEGER,
  computed_total INTEGER NOT NULL DEFAULT 0,
  first_token_ms INTEGER,
  decode_ms INTEGER,
  estimated INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_request_day ON request(day);
CREATE INDEX IF NOT EXISTS idx_request_session_time ON request(session_id, time);
DROP INDEX IF EXISTS idx_request_day_model;

CREATE TABLE IF NOT EXISTS tool_call (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  parent_id TEXT,
  kind TEXT NOT NULL DEFAULT 'main',
  turn INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  time INTEGER NOT NULL,
  finished_at INTEGER,
  day TEXT NOT NULL,
  hour TEXT NOT NULL,
  status TEXT NOT NULL,
  duration_ms INTEGER
);
CREATE INDEX IF NOT EXISTS idx_tool_call_day ON tool_call(day);
CREATE INDEX IF NOT EXISTS idx_tool_call_session_time ON tool_call(session_id, time);

-- Pruning must never delete the delta base for a previously applied rollup.
CREATE TABLE IF NOT EXISTS request_anchor (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  parent_id TEXT,
  kind TEXT NOT NULL DEFAULT 'main',
  day TEXT NOT NULL,
  time INTEGER NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  computed_total INTEGER NOT NULL DEFAULT 0,
  first_token_ms INTEGER,
  decode_ms INTEGER
);
CREATE TABLE IF NOT EXISTS tool_anchor (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  parent_id TEXT,
  kind TEXT NOT NULL DEFAULT 'main',
  day TEXT NOT NULL,
  time INTEGER NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  duration_ms INTEGER
);
-- Turn markers carry no fact id; their replay guard is (session, seq).
CREATE TABLE IF NOT EXISTS turn_anchor (
  session_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (session_id, seq)
);
`

/** failures 口径：只计 status='failed' 的请求行（interrupted 多为用户主动
 *  取消，不计入错误率）。store 与查询共用同一判断，避免两侧漂移。 */
export const FAILURE_STATUSES = new Set(['failed'])

/** @param {string} path SQLite 文件路径；打开/DDL 失败直接 throw（由 store 降级）。 */
export function openFactsBackend(path) {
  mkdirSync(dirname(path), { recursive: true })
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout=250')
    db.exec('PRAGMA journal_mode=WAL')
    db.exec('PRAGMA journal_size_limit=4194304')
    return prepareBackend(db, path)
  } catch (error) {
    db.close()
    throw error
  }
}

function prepareBackend(db, path) {
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      work()
      db.exec('COMMIT')
    } catch (error) {
      if (db.isTransaction !== false) db.exec('ROLLBACK')
      throw error
    }
  }

  transaction(() => {
    db.exec(DDL)
    // Legacy installations can have detail rows but no anchors. All new
    // detail / anchor pairs commit together. Avoid full scans on normal open.
    const needsSeed = db.prepare(`
      SELECT (EXISTS(SELECT 1 FROM request) AND NOT EXISTS(SELECT 1 FROM request_anchor))
          OR (EXISTS(SELECT 1 FROM tool_call) AND NOT EXISTS(SELECT 1 FROM tool_anchor)) AS yes
    `).get().yes
    if (needsSeed && !db.prepare('SELECT 1 FROM pending_rollup LIMIT 1').get()) db.exec(`
    INSERT OR IGNORE INTO request_anchor (id, session_id, parent_id, kind, day, time,
      provider, model, status, input_tokens, output_tokens, reasoning_tokens,
      cache_read_tokens, cache_write_tokens, computed_total, first_token_ms, decode_ms)
    SELECT id, session_id, parent_id, kind, day, time,
      provider, model, status, input_tokens, output_tokens, reasoning_tokens,
      cache_read_tokens, cache_write_tokens, computed_total, first_token_ms, decode_ms
    FROM request;
    INSERT OR IGNORE INTO tool_anchor (id, session_id, parent_id, kind, day, time,
      name, status, duration_ms)
    SELECT id, session_id, parent_id, kind, day, time, name, status, duration_ms
    FROM tool_call;
    `)
  })

  const upsertRequestStmt = db.prepare(`
    INSERT INTO request (id, session_id, parent_id, kind, turn, step, attempt, time, finished_at,
      day, hour, provider, model, effort, status,
      input_tokens, output_tokens, reasoning_tokens, cache_read_tokens, cache_write_tokens,
      provider_total, computed_total, first_token_ms, decode_ms, estimated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      session_id=excluded.session_id, parent_id=excluded.parent_id, kind=excluded.kind,
      turn=excluded.turn, step=excluded.step, attempt=excluded.attempt,
      time=excluded.time, finished_at=excluded.finished_at, day=excluded.day, hour=excluded.hour,
      provider=excluded.provider, model=excluded.model, effort=excluded.effort, status=excluded.status,
      input_tokens=excluded.input_tokens, output_tokens=excluded.output_tokens,
      reasoning_tokens=excluded.reasoning_tokens, cache_read_tokens=excluded.cache_read_tokens,
      cache_write_tokens=excluded.cache_write_tokens, provider_total=excluded.provider_total,
      computed_total=excluded.computed_total, first_token_ms=excluded.first_token_ms,
      decode_ms=excluded.decode_ms, estimated=excluded.estimated
  `)
  const getRequestStmt = db.prepare('SELECT * FROM request WHERE id = ?')
  const upsertToolStmt = db.prepare(`
    INSERT INTO tool_call (id, session_id, parent_id, kind, turn, step, name, time, finished_at,
      day, hour, status, duration_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      session_id=excluded.session_id, parent_id=excluded.parent_id, kind=excluded.kind,
      turn=excluded.turn, step=excluded.step, name=excluded.name, time=excluded.time,
      finished_at=excluded.finished_at, day=excluded.day, hour=excluded.hour,
      status=excluded.status, duration_ms=excluded.duration_ms
  `)
  const getToolStmt = db.prepare('SELECT * FROM tool_call WHERE id = ?')
  // Anchor statements: the aliased SELECTs reshape a minimal anchor row into
  // the detail-row shape, so rowToRequestFact/rowToToolFact serve both.
  const getRequestAnchorStmt = db.prepare(`
    SELECT id, session_id, parent_id, kind, 0 AS turn, 0 AS step, 0 AS attempt,
      time, NULL AS finished_at, day, '' AS hour, provider, model, '' AS effort, status,
      input_tokens, output_tokens, reasoning_tokens, cache_read_tokens, cache_write_tokens,
      NULL AS provider_total, computed_total, first_token_ms, decode_ms, 0 AS estimated
    FROM request_anchor WHERE id = ?
  `)
  const upsertRequestAnchorStmt = db.prepare(`
    INSERT INTO request_anchor (id, session_id, parent_id, kind, day, time,
      provider, model, status, input_tokens, output_tokens, reasoning_tokens,
      cache_read_tokens, cache_write_tokens, computed_total, first_token_ms, decode_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      session_id=excluded.session_id, parent_id=excluded.parent_id, kind=excluded.kind,
      day=excluded.day, time=excluded.time, provider=excluded.provider, model=excluded.model,
      status=excluded.status, input_tokens=excluded.input_tokens, output_tokens=excluded.output_tokens,
      reasoning_tokens=excluded.reasoning_tokens, cache_read_tokens=excluded.cache_read_tokens,
      cache_write_tokens=excluded.cache_write_tokens, computed_total=excluded.computed_total,
      first_token_ms=excluded.first_token_ms, decode_ms=excluded.decode_ms
  `)
  const getToolAnchorStmt = db.prepare(`
    SELECT id, session_id, parent_id, kind, 0 AS turn, 0 AS step, name, time,
      NULL AS finished_at, day, '' AS hour, status, duration_ms
    FROM tool_anchor WHERE id = ?
  `)
  const upsertToolAnchorStmt = db.prepare(`
    INSERT INTO tool_anchor (id, session_id, parent_id, kind, day, time, name, status, duration_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      session_id=excluded.session_id, parent_id=excluded.parent_id, kind=excluded.kind,
      day=excluded.day, time=excluded.time, name=excluded.name, status=excluded.status,
      duration_ms=excluded.duration_ms
  `)
  const hasTurnAnchorStmt = db.prepare('SELECT 1 FROM turn_anchor WHERE session_id = ? AND seq = ?')
  const addTurnAnchorStmt = db.prepare('INSERT OR IGNORE INTO turn_anchor (session_id, seq) VALUES (?, ?)')
  const pruneRequestStmt = db.prepare('DELETE FROM request WHERE day < ?')
  const pruneToolStmt = db.prepare('DELETE FROM tool_call WHERE day < ?')
  const expireRequest = db.prepare('DELETE FROM request WHERE id = ?')
  const expireTool = db.prepare('DELETE FROM tool_call WHERE id = ?')
  const countRequestStmt = db.prepare('SELECT COUNT(*) AS n FROM request')
  const countToolStmt = db.prepare('SELECT COUNT(*) AS n FROM tool_call')
  const countAnchorStmt = db.prepare('SELECT (SELECT COUNT(*) FROM request_anchor) + (SELECT COUNT(*) FROM tool_anchor) AS n')
  // hour 粒度聚合：按 (hour, provider, model) / (hour, kind) / (hour, tool) 三视角。
  // 范围天然被 retention 窗口限制，全量 GROUP BY 代价可控。
  const hourModelStmt = db.prepare(`
    SELECT hour, provider, model,
      SUM(computed_total) AS tokens, COUNT(*) AS requests,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures
    FROM request WHERE day >= ? AND day <= ? GROUP BY hour, provider, model
  `)
  const hourKindStmt = db.prepare(`
    SELECT hour, kind,
      SUM(computed_total) AS tokens, COUNT(*) AS requests,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures
    FROM request WHERE day >= ? AND day <= ? GROUP BY hour, kind
  `)
  const hourBaseStmt = db.prepare(`
    SELECT hour,
      SUM(computed_total) AS tokens, COUNT(*) AS requests,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures,
      SUM(input_tokens) AS inputTokens,
      SUM(cache_read_tokens) AS cacheReadTokens,
      SUM(cache_write_tokens) AS cacheWriteTokens
    FROM request WHERE day >= ? AND day <= ? GROUP BY hour
  `)
  const hourToolStmt = db.prepare(`
    SELECT hour, name, COUNT(*) AS calls,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures
    FROM tool_call WHERE day >= ? AND day <= ? GROUP BY hour, name
  `)

  // json_each keeps a fixed prepared statement for any subtree size, including
  // trees larger than SQLite's maximum number of host parameters.
  const members = 'SELECT value FROM json_each(?)'
  const sessionRecords = db.prepare(`
    SELECT * FROM request WHERE session_id IN (${members})
    ORDER BY time DESC, id DESC LIMIT ?
  `)
  const sessionTools = db.prepare(`
    SELECT name, COUNT(*) AS calls, SUM(status = 'failed') AS failures
    FROM tool_call WHERE session_id IN (${members}) GROUP BY name ORDER BY calls DESC, name ASC
  `)
  const sessionModels = db.prepare(`
    SELECT provider, model, COUNT(*) AS requests, SUM(status = 'failed') AS failures,
      SUM(computed_total) AS tokens, SUM(input_tokens) AS inputTokens,
      SUM(output_tokens) AS outputTokens, SUM(cache_read_tokens) AS cacheReadTokens,
      SUM(cache_write_tokens) AS cacheWriteTokens,
      SUM(first_token_ms) FILTER (WHERE status='completed') AS waitMs,
      COUNT(first_token_ms) FILTER (WHERE status='completed') AS waits,
      SUM(decode_ms) FILTER (WHERE status='completed' AND decode_ms > 0) AS decodeMs,
      SUM(output_tokens) FILTER (WHERE status='completed' AND decode_ms > 0) AS decodeTokens
    FROM request WHERE session_id IN (${members}) GROUP BY provider, model
  `)
  const pending = db.prepare('SELECT * FROM pending_rollup LIMIT ?')
  const stage = db.prepare('INSERT OR REPLACE INTO pending_rollup VALUES (?, ?)')
  const applied = db.prepare('DELETE FROM pending_rollup WHERE identity = ?')
  const backend = {
    stageRollups(items) {
      transaction(() => {
        for (const [id, [type, f]] of items) {
          if (type === 'request') backend.upsertRequest(f)
          if (type === 'tool') backend.upsertTool(f)
          stage.run(id, JSON.stringify([type, f]))
        }
      })
    },
    pendingRollups(limit) {
      return new Map(pending.all(limit).map(row => [row.identity, JSON.parse(row.payload)]))
    },
    acknowledgeRollups(items) {
      transaction(() => {
        for (const id of items.keys()) applied.run(id)
      })
    },
    transaction,
    *anchors() {
      for (const row of db.prepare('SELECT * FROM request_anchor ORDER BY id').iterate()) {
        yield ['request', rowToRequestFact(row)]
      }
      for (const row of db.prepare('SELECT * FROM tool_anchor ORDER BY id').iterate()) {
        yield ['tool', rowToToolFact(row)]
      }
      for (const row of db.prepare('SELECT * FROM turn_anchor ORDER BY session_id, seq').iterate()) {
        yield ['turn', { sessionId: row.session_id, seq: row.seq }]
      }
    },
    path,
    /** @returns {object|undefined} 驼峰映射后的 request 行（delta 基准/详情共用）。 */
    getRequest(id) {
      const row = getRequestStmt.get(id)
      return row === undefined ? undefined : rowToRequestFact(row)
    },
    upsertRequest(f) {
      upsertRequestStmt.run(
        f.id, f.sessionId, f.parentId, f.kind, f.turn, f.step, f.attempt, f.time, f.finishedAt,
        f.day, f.hour, f.provider, f.model, f.effort, f.status,
        f.inputTokens, f.outputTokens, f.reasoningTokens, f.cacheReadTokens, f.cacheWriteTokens,
        f.providerTotal, f.computedTotal, f.firstTokenMs, f.decodeMs, f.estimated ? 1 : 0,
      )
    },
    getTool(id) {
      const row = getToolStmt.get(id)
      return row === undefined ? undefined : rowToToolFact(row)
    },
    upsertTool(f) {
      upsertToolStmt.run(
        f.id, f.sessionId, f.parentId, f.kind, f.turn, f.step, f.name, f.time, f.finishedAt,
        f.day, f.hour, f.status, f.durationMs,
      )
    },
    /** Permanent delta anchor for one request fact (prune-proof delta base). */
    getRequestAnchor(id) {
      const row = getRequestAnchorStmt.get(id)
      return row === undefined ? undefined : rowToRequestFact(row)
    },
    upsertRequestAnchor(f) {
      upsertRequestAnchorStmt.run(
        f.id, f.sessionId, f.parentId, f.kind, f.day, f.time,
        f.provider, f.model, f.status,
        f.inputTokens, f.outputTokens, f.reasoningTokens, f.cacheReadTokens, f.cacheWriteTokens,
        f.computedTotal, f.firstTokenMs, f.decodeMs,
      )
    },
    /** Permanent delta anchor for one tool fact. */
    getToolAnchor(id) {
      const row = getToolAnchorStmt.get(id)
      return row === undefined ? undefined : rowToToolFact(row)
    },
    upsertToolAnchor(f) {
      upsertToolAnchorStmt.run(
        f.id, f.sessionId, f.parentId, f.kind, f.day, f.time, f.name, f.status, f.durationMs,
      )
    },
    /** Turn-marker replay guard: was (session, seq) already counted? */
    hasTurnAnchor(sessionId, seq) {
      return hasTurnAnchorStmt.get(sessionId, seq) !== undefined
    },
    addTurnAnchor(sessionId, seq) {
      addTurnAnchorStmt.run(sessionId, seq)
    },
    expireRequest: id => expireRequest.run(id),
    expireTool: id => expireTool.run(id),
    pruneOlderThan(cutoffDay) {
      let changed = false
      transaction(() => {
        const requests = pruneRequestStmt.run(cutoffDay).changes
        const tools = pruneToolStmt.run(cutoffDay).changes
        changed = Boolean(requests || tools)
      })
      return changed
    },
    clearAll() {
      transaction(() => db.exec(`
        DELETE FROM pending_rollup;
        DELETE FROM request;
        DELETE FROM tool_call;
        DELETE FROM request_anchor;
        DELETE FROM tool_anchor;
        DELETE FROM turn_anchor;
      `))
    },
    rowCounts() {
      return {
        requestRows: Number(countRequestStmt.get().n),
        toolRows: Number(countToolStmt.get().n),
        anchorRows: Number(countAnchorStmt.get().n),
      }
    },
    /** hour 粒度三视角聚合（from/to 为闭区间 day key）。 */
    hourly(from, to, group) {
      const query = group === 'model' ? hourModelStmt : group === 'kind' ? hourKindStmt : hourToolStmt
      return { base: hourBaseStmt.all(from, to), grouped: query.all(from, to) }
    },
    sessionRecords(ids, limit) {
      return sessionRecords.all(ids, limit).map(rowToRequestFact)
    },
    sessionToolAgg(ids) {
      return sessionTools.all(ids)
    },
    sessionModelAgg(ids) {
      return sessionModels.all(ids)
    },
    close() {
      try { db.close() } catch { /* 重复 close 无害 */ }
    },
  }
  return backend
}

/** SQLite 行 → contract.js RequestFact 形状（snake_case → camelCase）。 */
export function rowToRequestFact(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    parentId: row.parent_id ?? null,
    kind: row.kind,
    turn: Number(row.turn),
    step: Number(row.step),
    attempt: Number(row.attempt),
    time: Number(row.time),
    finishedAt: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
    day: row.day,
    hour: row.hour,
    provider: row.provider ?? '',
    model: row.model ?? '',
    effort: row.effort ?? '',
    status: row.status,
    inputTokens: Number(row.input_tokens),
    outputTokens: Number(row.output_tokens),
    reasoningTokens: Number(row.reasoning_tokens),
    cacheReadTokens: Number(row.cache_read_tokens),
    cacheWriteTokens: Number(row.cache_write_tokens),
    providerTotal: row.provider_total === null || row.provider_total === undefined ? null : Number(row.provider_total),
    computedTotal: Number(row.computed_total),
    firstTokenMs: row.first_token_ms === null || row.first_token_ms === undefined ? null : Number(row.first_token_ms),
    decodeMs: row.decode_ms === null || row.decode_ms === undefined ? null : Number(row.decode_ms),
    estimated: Number(row.estimated) === 1,
  }
}

/** SQLite 行 → contract.js ToolCallFact 形状。 */
export function rowToToolFact(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    parentId: row.parent_id ?? null,
    kind: row.kind,
    turn: Number(row.turn),
    step: Number(row.step),
    name: row.name,
    time: Number(row.time),
    finishedAt: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
    day: row.day,
    hour: row.hour,
    status: row.status,
    durationMs: row.duration_ms === null || row.duration_ms === undefined ? null : Number(row.duration_ms),
  }
}
